import express from 'express';
import { db, getProfile, updateProfile, getAutomationConfig, formatJobRow, logActivity } from '../db/database.js';
import {
  fetchAllEnabledJobSources,
  parseJobFromUrl,
  fetchLiveJobDetail,
  getDemoIndonesiaJobs,
  detectCountryTag,
} from '../services/jobSources.js';
import { discoverHrEmailsForJob, buildLinkedInHrSearchUrl } from '../services/hrEmailFinder.js';
import { upsertDiscoveredJobs } from '../services/scheduler.js';
import {
  computeJobMatch,
  detectExperienceFromSite,
  parseMonthlySalaryIdr,
  extractEmailsFromText,
  guessCompanyDomain,
} from '../utils/text.js';
import { matchesSmartQuery, expandSearchTerms } from '../utils/queryExpander.js';
import { runWithUserContext } from '../utils/userContext.js';

const router = express.Router();

function normalizeWorkType(workType = '', title = '', location = '') {
  const hay = `${workType} ${title} ${location}`.toLowerCase();
  if (/intern|magang|werkstudent|trainee/.test(hay)) return 'intern';
  if (/remote|wfh|work from home|anywhere/.test(hay)) return 'remote';
  if (/hybrid/.test(hay)) return 'hybrid';
  if (/contract|freelance|part[\s-]time/.test(hay)) return 'contract';
  return 'full-time';
}

function parseCsvList(str = '') {
  return String(str || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

router.get('/', (req, res) => {
  const {
    q = '',
    countries = '',
    city = '',
    sources = '',
    experienceLevels = '',
    workTypes = '',
    minSalaryJt = 0,
    maxSalaryJt = 0,
    hasSalary = '',
    hasHrEmail = '',
    wishlisted = '',
    status = '',
    minScore = 0,
    sort = 'match',
    limit = 350,
  } = req.query;

  const onlyWishlisted = String(wishlisted) === '1' || String(wishlisted) === 'true';

  const rows = db.prepare(`
    SELECT j.*, a.id AS application_id, a.status AS application_status, a.ats_score_after
    FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id
    WHERE (j.external_id IS NULL OR j.external_id NOT LIKE 'corp:portal:%')
    ORDER BY j.is_wishlisted DESC, j.match_score DESC, j.discovered_at DESC
    LIMIT ?
  `).all(Math.min(500, Number(limit) || 350));

  let allFormatted = rows.map((r) => {
    const j = formatJobRow(r);
    const resolvedCountry = detectCountryTag(`${j.location || ''} ${j.country || ''}`);
    // If an older DB row lacks experience_label (legacy 'mid' guess), re-detect honestly from site text!
    const expInfo = j.experience_label
      ? { level: j.experience_level || 'unspecified', label: j.experience_label }
      : detectExperienceFromSite(j.title, j.description);
    const salaryMonthly = j.salary_monthly_idr || parseMonthlySalaryIdr(j.salary);
    const normWork = normalizeWorkType(j.work_type, j.title, j.location);
    return {
      ...j,
      country: resolvedCountry,
      experience_level: expInfo.level,
      experience_label: expInfo.label,
      salary_monthly_idr: salaryMonthly,
      normalized_work_type: normWork,
      linkedin_hr_url: j.linkedin_hr_url || buildLinkedInHrSearchUrl(j.company, j.location),
      application_id: r.application_id || null,
      application_status: r.application_status || null,
      ats_score_after: r.ats_score_after || null,
    };
  });

  // Always compute total workspace wishlist count BEFORE text query filtering so users see all saved jobs!
  const wishlistCount = allFormatted.filter((j) => j.is_wishlisted).length;

  // 1. If viewing Wishlist tab, show ALL wishlisted jobs across past searches; otherwise filter by search bar query
  const trimmedQuery = String(q || '').trim();
  const expandedTerms = trimmedQuery ? expandSearchTerms(trimmedQuery) : [];
  if (onlyWishlisted) {
    allFormatted = allFormatted.filter((j) => j.is_wishlisted);
  } else if (trimmedQuery) {
    allFormatted = allFormatted.filter((j) => matchesSmartQuery(j, trimmedQuery));
  }

  // Compute live Shopee/Tokopedia-style facets BEFORE sidebar checkbox filters
  const facets = {
    countries: {},
    experienceLevels: {},
    workTypes: {},
    sources: {},
    withSalary: 0,
    withHrEmail: 0,
    wishlisted: wishlistCount,
  };

  for (const j of allFormatted) {
    facets.countries[j.country] = (facets.countries[j.country] || 0) + 1;
    facets.experienceLevels[j.experience_level] = (facets.experienceLevels[j.experience_level] || 0) + 1;
    facets.workTypes[j.normalized_work_type] = (facets.workTypes[j.normalized_work_type] || 0) + 1;
    facets.sources[j.source] = (facets.sources[j.source] || 0) + 1;
    if (j.salary_monthly_idr > 0 || (j.salary || '').trim()) facets.withSalary++;
    if ((j.hr_email || '').trim()) facets.withHrEmail++;
  }

  // 2. Apply Shopee/Tokopedia sidebar filters strictly
  let filtered = allFormatted;

  const countryList = parseCsvList(countries).map((c) => c.toLowerCase());
  if (countryList.length > 0) {
    filtered = filtered.filter((j) => countryList.includes((j.country || '').toLowerCase()));
  }

  const cityFilter = String(city || '').trim().toLowerCase();
  if (cityFilter) {
    const cityTokens = cityFilter.split(/[,;]+/).map((s) => s.trim()).filter(Boolean);
    filtered = filtered.filter((j) => {
      const loc = `${j.location || ''} ${j.country || ''}`.toLowerCase();
      return cityTokens.some((ct) => loc.includes(ct));
    });
  }

  const sourceList = parseCsvList(sources).map((s) => s.toLowerCase());
  if (sourceList.length > 0) {
    filtered = filtered.filter((j) => sourceList.includes((j.source || '').toLowerCase()));
  }

  const levelList = parseCsvList(experienceLevels).map((s) => s.toLowerCase());
  if (levelList.length > 0) {
    filtered = filtered.filter((j) => levelList.includes((j.experience_level || '').toLowerCase()));
  }

  const workList = parseCsvList(workTypes).map((s) => s.toLowerCase());
  if (workList.length > 0) {
    filtered = filtered.filter((j) => workList.includes(j.normalized_work_type));
  }

  if (String(hasSalary) === '1' || String(hasSalary) === 'true') {
    filtered = filtered.filter((j) => j.salary_monthly_idr > 0 || Boolean((j.salary || '').trim()));
  }

  const minSal = Number(minSalaryJt) || 0;
  if (minSal > 0) {
    filtered = filtered.filter((j) => j.salary_monthly_idr >= minSal * 1_000_000);
  }

  const maxSal = Number(maxSalaryJt) || 0;
  if (maxSal > 0) {
    filtered = filtered.filter((j) => j.salary_monthly_idr > 0 && j.salary_monthly_idr <= maxSal * 1_000_000);
  }

  if (String(hasHrEmail) === '1' || String(hasHrEmail) === 'true') {
    filtered = filtered.filter((j) => Boolean((j.hr_email || '').trim()));
  }

  if (status && status !== 'all') {
    filtered = filtered.filter((j) => j.status === status);
  }

  if (Number(minScore) > 0) {
    filtered = filtered.filter((j) => j.match_score >= Number(minScore));
  }

  // 3. Sorting (Shopee / Tokopedia sort bar)
  if (sort === 'newest') {
    filtered.sort((a, b) => String(b.posted_at || b.discovered_at || '').localeCompare(String(a.posted_at || a.discovered_at || '')));
  } else if (sort === 'salary') {
    filtered.sort((a, b) => (b.salary_monthly_idr || 0) - (a.salary_monthly_idr || 0) || b.match_score - a.match_score);
  } else if (onlyWishlisted) {
    filtered.sort((a, b) => String(b.wishlisted_at || b.updated_at || '').localeCompare(String(a.wishlisted_at || a.updated_at || '')));
  } else {
    filtered.sort((a, b) => b.match_score - a.match_score || String(b.discovered_at || '').localeCompare(String(a.discovered_at || '')));
  }

  res.json({
    jobs: filtered,
    total: filtered.length,
    totalUnfiltered: allFormatted.length,
    wishlistCount,
    expandedTerms,
    facets,
    countryCounts: facets.countries,
  });
});

async function autoEnrichTopMissingHrEmails(limitCount = 8) {
  const missing = db.prepare(`
    SELECT * FROM jobs
    WHERE (hr_email IS NULL OR hr_email = '')
    ORDER BY discovered_at DESC, match_score DESC
    LIMIT ?
  `).all(limitCount).map(formatJobRow);

  if (missing.length === 0) return 0;
  let enrichedCount = 0;

  await Promise.allSettled(
    missing.map(async (job) => {
      const hrInfo = await discoverHrEmailsForJob(job);
      if (hrInfo.hr_email || hrInfo.career_portal_url) {
        db.prepare(`
          UPDATE jobs SET
            company_domain = COALESCE(NULLIF(?, ''), company_domain),
            company_logo = COALESCE(NULLIF(?, ''), company_logo),
            career_portal_url = COALESCE(NULLIF(?, ''), career_portal_url),
            linkedin_hr_url = COALESCE(NULLIF(?, ''), linkedin_hr_url),
            hr_email = COALESCE(NULLIF(?, ''), hr_email),
            hr_email_confidence = ?,
            hr_candidates_json = ?,
            updated_at = datetime('now')
          WHERE id = ?
        `).run(
          hrInfo.company_domain,
          hrInfo.company_logo || '',
          hrInfo.career_portal_url || '',
          hrInfo.linkedin_hr_url || '',
          hrInfo.hr_email,
          hrInfo.hr_email_confidence,
          JSON.stringify(hrInfo.hr_candidates),
          job.id
        );
        if (hrInfo.hr_email) enrichedCount++;
      }
    })
  );
  return enrichedCount;
}

router.post('/search', async (req, res) => {
  try {
    let profile = getProfile();
    const cfg = getAutomationConfig();

    const queryText = String(req.body?.query || '').trim();
    const locationText = String(req.body?.location || '').trim();
    const criteriaPatch = req.body?.criteria && typeof req.body.criteria === 'object' ? req.body.criteria : null;
    const clearOldUnapplied = Boolean(req.body?.replaceResults);

    // Save criteria form fields if user searched via Sistem A (Kriteria Tanpa CV)
    if (criteriaPatch) {
      profile = updateProfile({ search_criteria: criteriaPatch });
    }

    const roles = queryText
      ? queryText.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
      : Array.isArray(req.body?.roles) && req.body.roles.length
      ? req.body.roles
      : profile.target_roles;

    const locations = Array.isArray(req.body?.locations) && req.body.locations.length
      ? req.body.locations
      : locationText
      ? locationText.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)
      : profile.target_locations;

    const enabledSources = Array.isArray(req.body?.sources) && req.body.sources.length
      ? req.body.sources
      : cfg.sources;

    if (clearOldUnapplied) {
      // Clear previous unapplied & non-wishlisted discoveries so Wishlist items stay safely preserved!
      db.prepare(`
        DELETE FROM jobs
        WHERE id NOT IN (SELECT job_id FROM applications)
          AND COALESCE(is_wishlisted, 0) = 0
      `).run();
    }

    const effectiveProfile = {
      ...profile,
      target_roles: queryText ? [...new Set([...roles, ...(profile.target_roles || [])])] : profile.target_roles,
      target_locations: locations,
    };

    logActivity(
      'search',
      `Mencari "${roles.join(', ')}" khusus wilayah [${locations.join(', ')}] (mode: ${effectiveProfile.search_criteria?.mode === 'criteria' ? 'Form Kriteria' : 'Master CV'})...`,
      'info'
    );

    const experiencePref =
      effectiveProfile.search_criteria?.mode === 'criteria'
        ? (effectiveProfile.search_criteria?.years_experience || 'any')
        : (effectiveProfile.experience_level || 'any');

    const { jobs, sourceSummary, expandedTerms, requestedCountries } = await fetchAllEnabledJobSources({
      roles,
      locations,
      enabledSources,
      experiencePref,
    });
    const { added, updated } = upsertDiscoveredJobs(jobs, effectiveProfile);

    const hrFound = await autoEnrichTopMissingHrEmails(8);

    logActivity(
      'search',
      `Selesai: ${jobs.length} lowongan valid di [${requestedCountries.join(', ') || locations.join(', ')}] (${added} baru, ${hrFound} email HR terdeteksi).`,
      'success',
      { sourceSummary, expandedTerms, locations }
    );
    res.json({
      ok: true,
      fetched: jobs.length,
      added,
      updated,
      hrFound,
      sourceSummary,
      expandedTerms,
      requestedCountries,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/clear-unapplied', (_req, res) => {
  const info = db.prepare(`
    DELETE FROM jobs
    WHERE id NOT IN (SELECT job_id FROM applications)
      AND COALESCE(is_wishlisted, 0) = 0
  `).run();
  res.json({ ok: true, deleted: info.changes || 0 });
});

function csvEscapeCell(val = '') {
  const str = String(val ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (/[",\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function tsvEscapeCell(val = '') {
  return String(val ?? '')
    .replace(/\r\n/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const SOURCE_PRETTY = {
  maganghub: 'MagangHub Kemnaker',
  karirhub: 'KarirHub Kemnaker',
  dealls: 'Dealls Indonesia',
  telegram_loker: 'Sosmed Telegram Loker',
  jobstreet: 'JobStreet / SEEK',
  linkedin: 'LinkedIn',
  kalibrr: 'Kalibrr',
  corporate_portals: 'Portal Resmi Korporat',
  smartrecruiters: 'SmartRecruiters ATS',
  remoteok: 'RemoteOK',
  remotive: 'Remotive',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  manual: 'Manual / CSV',
};

/**
 * Export Wishlist (or All Jobs) to Google Sheets / Excel compatible CSV (UTF-8 BOM) or TSV (direct Ctrl+V paste into Google Sheets).
 */
router.get('/export-sheets', async (req, res) => {
  try {
    const scope = String(req.query?.scope || 'wishlist').toLowerCase();
    const format = String(req.query?.format || 'csv').toLowerCase() === 'tsv' ? 'tsv' : 'csv';

    const sql =
      scope === 'all'
        ? `
          SELECT j.*, a.status AS application_status
          FROM jobs j
          LEFT JOIN applications a ON a.job_id = j.id
          WHERE (j.external_id IS NULL OR j.external_id NOT LIKE 'corp:portal:%')
          ORDER BY j.is_wishlisted DESC, j.match_score DESC, j.discovered_at DESC
          LIMIT 300
        `
        : `
          SELECT j.*, a.status AS application_status
          FROM jobs j
          LEFT JOIN applications a ON a.job_id = j.id
          WHERE COALESCE(j.is_wishlisted, 0) = 1
          ORDER BY j.wishlisted_at DESC, j.match_score DESC
          LIMIT 300
        `;

    let rows = db.prepare(sql).all().map((r) => ({
      ...formatJobRow(r),
      application_status: r.application_status || '',
    }));

    // Auto-enrich up to 8 wishlisted jobs that still have short preview descriptions so Persyaratan in Sheets is complete!
    if (scope === 'wishlist' && rows.length > 0) {
      const toEnrich = rows
        .filter((j) => (j.description || '').length < 400 && j.url && ['dealls', 'maganghub', 'smartrecruiters'].includes(j.source))
        .slice(0, 8);
      if (toEnrich.length > 0) {
        await Promise.allSettled(
          toEnrich.map(async (job) => {
            const det = await fetchLiveJobDetail(job);
            if (det.fetched && det.description && det.description.length > (job.description || '').length) {
              job.description = det.description;
              if (!job.hr_email && det.emails?.[0]) job.hr_email = det.emails[0];
              db.prepare(`
                UPDATE jobs SET
                  description = ?,
                  hr_email = COALESCE(NULLIF(?, ''), hr_email),
                  updated_at = datetime('now')
                WHERE id = ?
              `).run(det.description, det.emails?.[0] || '', job.id);
            }
          })
        );
      }
    }

    const headers = [
      'No',
      'Posisi / Nama Lowongan',
      'Perusahaan',
      'Lokasi',
      'Negara',
      'Tipe Kerja',
      'Pengalaman (dari Situs)',
      'Gaji',
      'Skor Kecocokan (%)',
      'Sumber Portal',
      'Email HR',
      'Link Mendaftar / Web Asli',
      'Link HR LinkedIn',
      'Persyaratan & Deskripsi',
      'Catatan Pribadi',
      'Status Lamaran',
      'Tanggal Posting',
      'Tanggal Disimpan',
    ];

    const dataRows = rows.map((j, idx) => {
      const exp = j.experience_label || detectExperienceFromSite(j.title, j.description).label;
      const appStatus =
        j.application_status === 'sent'
          ? 'Terkirim'
          : j.application_status === 'interview'
          ? 'Interview'
          : j.application_status === 'offer'
          ? 'Offer'
          : j.application_status === 'ready_to_send'
          ? 'Draft Siap Kirim'
          : 'Belum Dilamar';

      return [
        idx + 1,
        j.title || '',
        j.company || '',
        j.location || '',
        j.country || detectCountryTag(j.location),
        j.work_type || '',
        exp,
        j.salary || '-',
        `${j.match_score || 0}%`,
        SOURCE_PRETTY[j.source] || j.source || '',
        j.hr_email || '-',
        j.url || '',
        j.linkedin_hr_url || buildLinkedInHrSearchUrl(j.company, j.location),
        (j.description || '').slice(0, 3500),
        j.wishlist_note || '',
        appStatus,
        j.posted_at || '',
        (j.wishlisted_at || j.discovered_at || '').slice(0, 10),
      ];
    });

    const dateTag = new Date().toISOString().slice(0, 10);
    const filename = `LamarFlow_${scope === 'all' ? 'Lowongan' : 'Wishlist'}_${dateTag}.${format}`;

    if (format === 'tsv') {
      const tsvContent = [
        headers.map(tsvEscapeCell).join('\t'),
        ...dataRows.map((row) => row.map(tsvEscapeCell).join('\t')),
      ].join('\n');
      res.setHeader('Content-Type', 'text/tab-separated-values; charset=utf-8');
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      return res.send(tsvContent);
    }

    // UTF-8 BOM (\uFEFF) ensures Google Sheets & Microsoft Excel open Indonesian text cleanly without garbled chars
    const csvContent =
      '\uFEFF' +
      [
        headers.map(csvEscapeCell).join(','),
        ...dataRows.map((row) => row.map(csvEscapeCell).join(',')),
      ].join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csvContent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/wishlist', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id);
    if (!existing) return res.status(404).json({ error: 'Lowongan tidak ditemukan.' });

    const hasExplicitFlag = typeof req.body?.is_wishlisted === 'boolean';
    const nextFlag = hasExplicitFlag ? (req.body.is_wishlisted ? 1 : 0) : existing.is_wishlisted ? 0 : 1;
    const hasNote = typeof req.body?.wishlist_note === 'string';
    const nextNote = hasNote ? req.body.wishlist_note.trim().slice(0, 500) : existing.wishlist_note || '';
    const nextWishlistedAt = nextFlag ? existing.wishlisted_at || new Date().toISOString() : '';

    db.prepare(`
      UPDATE jobs SET
        is_wishlisted = ?,
        wishlist_note = ?,
        wishlisted_at = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(nextFlag, nextNote, nextWishlistedAt, id);

    // If newly added to wishlist and description is short, enrich full requirements in background without slowing down UI
    if (nextFlag === 1 && !existing.is_wishlisted && (existing.description || '').length < 400 && existing.url) {
      const jobSnap = formatJobRow(existing);
      const userId = req.user?.id || 'default';
      fetchLiveJobDetail(jobSnap)
        .then((det) => {
          if (det.fetched && det.description && det.description.length > (existing.description || '').length) {
            runWithUserContext(userId, () => {
              db.prepare(`
                UPDATE jobs SET
                  description = ?,
                  hr_email = COALESCE(NULLIF(?, ''), hr_email),
                  updated_at = datetime('now')
                WHERE id = ?
              `).run(det.description, det.emails?.[0] || '', id);
            });
          }
        })
        .catch(() => {});
    }

    const updated = formatJobRow(db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id));
    const wishlistCount = db.prepare(`SELECT COUNT(*) AS cnt FROM jobs WHERE COALESCE(is_wishlisted, 0) = 1`).get().cnt;
    res.json({ ok: true, job: updated, wishlistCount });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/seed-demo', (_req, res) => {
  const profile = getProfile();
  const demoJobs = getDemoIndonesiaJobs();
  const { added, updated } = upsertDiscoveredJobs(demoJobs, profile);
  res.json({ ok: true, added, updated, count: demoJobs.length });
});

router.post('/parse-url', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return res.status(400).json({ error: 'Masukkan URL lowongan yang valid (diawali https://).' });
    }
    const parsed = await parseJobFromUrl(url);
    res.json({ ok: true, job: parsed });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/manual', async (req, res) => {
  try {
    const profile = getProfile();
    const {
      title = '',
      company = '',
      location = 'Indonesia',
      work_type = 'full-time',
      salary = '',
      url = '',
      description = '',
      hr_email = '',
      company_domain = '',
      tags = [],
    } = req.body || {};

    if (!title.trim() || !company.trim()) {
      return res.status(400).json({ error: 'Judul posisi dan nama perusahaan wajib diisi.' });
    }

    const extractedEmails = extractEmailsFromText(description);
    const resolvedEmail = hr_email.trim() || extractedEmails[0] || '';
    const externalId = `manual:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`;
    const country = detectCountryTag(location);

    const jobObj = {
      external_id: externalId,
      source: 'manual',
      title: title.trim(),
      company: company.trim(),
      company_domain: company_domain.trim() || guessCompanyDomain(company),
      location: location.trim(),
      country,
      work_type: work_type.trim(),
      salary: salary.trim(),
      url: url.trim(),
      linkedin_hr_url: buildLinkedInHrSearchUrl(company, location),
      description: description.trim(),
      tags: Array.isArray(tags) ? tags : [],
      posted_at: new Date().toISOString().slice(0, 10),
      hr_email: resolvedEmail,
      hr_email_confidence: hr_email.trim() ? 'manual' : (extractedEmails[0] ? 'verified_jd' : 'none'),
      hr_candidates: resolvedEmail
        ? [{ email: resolvedEmail, source: hr_email.trim() ? 'Input Manual' : 'Dari Deskripsi', confidence: hr_email.trim() ? 'manual' : 'verified_jd', mxValid: true }]
        : [],
    };

    const match = computeJobMatch(profile, jobObj);
    const info = db.prepare(`
      INSERT INTO jobs (
        external_id, source, title, company, company_domain, location, country, work_type,
        salary, experience_level, experience_label, salary_monthly_idr,
        url, linkedin_hr_url, description, tags_json, posted_at, match_score, match_reasons_json,
        hr_email, hr_email_confidence, hr_candidates_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      jobObj.external_id,
      jobObj.source,
      jobObj.title,
      jobObj.company,
      jobObj.company_domain,
      jobObj.location,
      jobObj.country,
      jobObj.work_type,
      jobObj.salary,
      match.experience_level || 'unspecified',
      match.experience_label || '',
      match.salary_monthly_idr || 0,
      jobObj.url,
      jobObj.linkedin_hr_url,
      jobObj.description,
      JSON.stringify(jobObj.tags),
      jobObj.posted_at,
      match.score,
      JSON.stringify(match.reasons),
      jobObj.hr_email,
      jobObj.hr_email_confidence,
      JSON.stringify(jobObj.hr_candidates)
    );

    const created = formatJobRow(db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(Number(info.lastInsertRowid)));
    logActivity('search', `Lowongan manual ditambahkan: ${created.title} @ ${created.company} (Match ${created.match_score}%).`, 'success');
    res.json({ ok: true, job: created });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/import-csv', (req, res) => {
  try {
    const csvText = String(req.body?.csv || '').trim();
    if (!csvText) return res.status(400).json({ error: 'Data CSV kosong.' });
    const profile = getProfile();
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const rawJobs = [];

    for (let i = 0; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (i === 0 && /title|posisi|company|perusahaan/i.test(cols.join(' '))) continue;
      const [title, company, location = 'Indonesia', hrEmail = '', url = '', description = ''] = cols;
      if (!title || !company) continue;
      rawJobs.push({
        external_id: `csv:${company.toLowerCase()}:${title.toLowerCase()}:${i}`,
        source: 'manual',
        title,
        company,
        company_domain: hrEmail.includes('@') ? hrEmail.split('@')[1] : guessCompanyDomain(company),
        location,
        country: detectCountryTag(location),
        work_type: 'full-time',
        salary: '',
        url,
        linkedin_hr_url: buildLinkedInHrSearchUrl(company, location),
        description: description || `Lowongan ${title} di ${company} (${location}).`,
        tags: ['CSV Import'],
        posted_at: new Date().toISOString().slice(0, 10),
        hr_email: hrEmail,
        hr_email_confidence: hrEmail ? 'manual' : 'none',
        hr_candidates: hrEmail ? [{ email: hrEmail, source: 'CSV Import', confidence: 'manual', mxValid: true }] : [],
      });
    }

    const { added, updated } = upsertDiscoveredJobs(rawJobs, profile);
    logActivity('search', `Import CSV selesai: ${added} lowongan ditambahkan.`, 'success');
    res.json({ ok: true, added, updated, totalParsed: rawJobs.length });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/:id/detail', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const row = db.prepare(`
      SELECT j.*, a.id AS application_id, a.status AS application_status, a.ats_score_after
      FROM jobs j
      LEFT JOIN applications a ON a.job_id = j.id
      WHERE j.id = ?
    `).get(id);
    if (!row) return res.status(404).json({ error: 'Lowongan tidak ditemukan.' });

    let job = formatJobRow(row);
    let liveFetched = false;

    // Fetch live full requirements from source site if description is short / summary-only
    const needsLiveDetail =
      (job.description || '').length < 450 ||
      ['dealls', 'maganghub', 'smartrecruiters'].includes(job.source);

    if (needsLiveDetail && job.url) {
      const detail = await fetchLiveJobDetail(job);
      if (detail.fetched && detail.description && detail.description.length > (job.description || '').length) {
        liveFetched = true;
        const expInfo = detectExperienceFromSite(
          job.title,
          detail.description,
          job.experience_level === 'unspecified' ? '' : job.experience_level,
          job.experience_label
        );
        const newHrEmail = job.hr_email || detail.emails?.[0] || '';
        const newHrConf = job.hr_email ? job.hr_email_confidence : (detail.emails?.[0] ? 'verified_jd' : job.hr_email_confidence || 'none');

        db.prepare(`
          UPDATE jobs SET
            description = ?,
            experience_level = ?,
            experience_label = ?,
            hr_email = COALESCE(NULLIF(?, ''), hr_email),
            hr_email_confidence = ?,
            updated_at = datetime('now')
          WHERE id = ?
        `).run(
          detail.description,
          expInfo.level,
          expInfo.label,
          newHrEmail,
          newHrConf,
          id
        );

        const refreshed = db.prepare(`
          SELECT j.*, a.id AS application_id, a.status AS application_status, a.ats_score_after
          FROM jobs j
          LEFT JOIN applications a ON a.job_id = j.id
          WHERE j.id = ?
        `).get(id);
        job = formatJobRow(refreshed);
      }
    }

    const expFallback = job.experience_label
      ? { level: job.experience_level || 'unspecified', label: job.experience_label }
      : detectExperienceFromSite(job.title, job.description);

    res.json({
      ok: true,
      liveFetched,
      job: {
        ...job,
        country: detectCountryTag(`${job.location || ''} ${job.country || ''}`),
        experience_level: expFallback.level,
        experience_label: expFallback.label,
        linkedin_hr_url: job.linkedin_hr_url || buildLinkedInHrSearchUrl(job.company, job.location),
        application_id: row.application_id || null,
        application_status: row.application_status || null,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/find-hr', async (req, res) => {
  try {
    const row = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Lowongan tidak ditemukan.' });
    const job = formatJobRow(row);
    if (req.body?.company_domain) {
      job.company_domain = String(req.body.company_domain).trim();
    }

    const hrInfo = await discoverHrEmailsForJob(job);
    db.prepare(`
      UPDATE jobs SET
        company_domain = COALESCE(NULLIF(?, ''), company_domain),
        company_logo = COALESCE(NULLIF(?, ''), company_logo),
        career_portal_url = COALESCE(NULLIF(?, ''), career_portal_url),
        linkedin_hr_url = COALESCE(NULLIF(?, ''), linkedin_hr_url),
        hr_email = COALESCE(NULLIF(?, ''), hr_email),
        hr_email_confidence = ?,
        hr_candidates_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      hrInfo.company_domain,
      hrInfo.company_logo || '',
      hrInfo.career_portal_url || '',
      hrInfo.linkedin_hr_url || '',
      hrInfo.hr_email,
      hrInfo.hr_email_confidence,
      JSON.stringify(hrInfo.hr_candidates),
      job.id
    );

    if (hrInfo.hr_email) {
      db.prepare(`UPDATE applications SET hr_email = COALESCE(NULLIF(hr_email, ''), ?) WHERE job_id = ?`).run(hrInfo.hr_email, job.id);
    }

    const updated = formatJobRow(db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(job.id));
    logActivity('hr_finder', `HR Scan ${job.company}: ${hrInfo.hr_email || 'Portal/LinkedIn HR tersedia'} (${hrInfo.hr_candidates.length} kandidat).`, 'info');
    res.json({ ok: true, job: updated, hrInfo });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id);
  if (!existing) return res.status(404).json({ error: 'Lowongan tidak ditemukan.' });

  const { status, hr_email, company_domain, description } = req.body || {};
  db.prepare(`
    UPDATE jobs SET
      status = COALESCE(?, status),
      hr_email = COALESCE(?, hr_email),
      hr_email_confidence = CASE WHEN ? IS NOT NULL AND ? != '' THEN 'manual' ELSE hr_email_confidence END,
      company_domain = COALESCE(?, company_domain),
      description = COALESCE(?, description),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    status ?? null,
    hr_email ?? null,
    hr_email ?? null,
    hr_email ?? null,
    company_domain ?? null,
    description ?? null,
    id
  );

  if (hr_email) {
    db.prepare(`UPDATE applications SET hr_email = ? WHERE job_id = ?`).run(hr_email, id);
  }

  res.json(formatJobRow(db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(id)));
});

router.delete('/:id', (req, res) => {
  db.prepare(`DELETE FROM jobs WHERE id = ?`).run(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
