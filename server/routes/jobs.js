import express from 'express';
import { db, getProfile, getAutomationConfig, formatJobRow, logActivity } from '../db/database.js';
import { fetchAllEnabledJobSources, parseJobFromUrl, getDemoIndonesiaJobs, detectCountryTag } from '../services/jobSources.js';
import { discoverHrEmailsForJob, buildLinkedInHrSearchUrl } from '../services/hrEmailFinder.js';
import { upsertDiscoveredJobs } from '../services/scheduler.js';
import { computeJobMatch, extractEmailsFromText, guessCompanyDomain } from '../utils/text.js';
import { matchesSmartQuery, expandSearchTerms } from '../utils/queryExpander.js';

const router = express.Router();

router.get('/', (req, res) => {
  const { q = '', source = '', country = '', status = '', minScore = 0, limit = 250 } = req.query;
  const clauses = [];
  const params = [];

  if (source && source !== 'all') {
    clauses.push(`j.source = ?`);
    params.push(source);
  }
  if (status && status !== 'all') {
    clauses.push(`j.status = ?`);
    params.push(status);
  }
  if (Number(minScore) > 0) {
    clauses.push(`j.match_score >= ?`);
    params.push(Number(minScore));
  }

  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`
    SELECT j.*, a.id AS application_id, a.status AS application_status, a.ats_score_after
    FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id
    ${where}
    ORDER BY j.discovered_at DESC, j.match_score DESC
    LIMIT ?
  `).all(...params, Math.min(400, Number(limit) || 250));

  let formatted = rows.map((r) => {
    const j = formatJobRow(r);
    const resolvedCountry = j.country || detectCountryTag(j.location);
    return {
      ...j,
      country: resolvedCountry,
      linkedin_hr_url: j.linkedin_hr_url || buildLinkedInHrSearchUrl(j.company, j.location),
      application_id: r.application_id || null,
      application_status: r.application_status || null,
      ats_score_after: r.ats_score_after || null,
    };
  });

  const trimmedQuery = String(q || '').trim();
  const expandedTerms = trimmedQuery ? expandSearchTerms(trimmedQuery) : [];
  if (trimmedQuery) {
    formatted = formatted.filter((j) => matchesSmartQuery(j, trimmedQuery));
  }

  // Count per country BEFORE applying country pill filter so pills always show counts
  const countryCounts = {};
  for (const j of formatted) {
    const c = j.country || 'Global';
    countryCounts[c] = (countryCounts[c] || 0) + 1;
  }

  if (country && country !== 'all') {
    formatted = formatted.filter(
      (j) =>
        (j.country || '').toLowerCase() === String(country).toLowerCase() ||
        (j.location || '').toLowerCase().includes(String(country).toLowerCase())
    );
  }

  res.json({
    jobs: formatted,
    total: formatted.length,
    expandedTerms,
    countryCounts,
  });
});

/**
 * Automatically enrich top newly discovered jobs lacking HR email in parallel (fast 3.5s budget)
 */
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
    const profile = getProfile();
    const cfg = getAutomationConfig();

    const queryText = String(req.body?.query || '').trim();
    const locationText = String(req.body?.location || '').trim();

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

    const effectiveProfile = {
      ...profile,
      target_roles: queryText ? [...new Set([...roles, ...(profile.target_roles || [])])] : profile.target_roles,
      target_locations: locations,
    };

    logActivity(
      'search',
      `Global Radar aktif: mencari "${roles.join(', ')}" di [${locations.join(', ')}]...`,
      'info'
    );

    const { jobs, sourceSummary, expandedTerms } = await fetchAllEnabledJobSources({
      roles,
      locations,
      enabledSources,
    });
    const { added, updated } = upsertDiscoveredJobs(jobs, effectiveProfile);

    // Immediately auto-resolve company domains & HR emails for top newly discovered jobs!
    const hrFound = await autoEnrichTopMissingHrEmails(8);

    logActivity(
      'search',
      `Radar selesai: ${jobs.length} lowongan ditemukan (${added} baru, ${hrFound} email HR baru otomatis terdeteksi).`,
      'success',
      { sourceSummary, expandedTerms, locations }
    );
    res.json({ ok: true, fetched: jobs.length, added, updated, hrFound, sourceSummary, expandedTerms });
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
        salary, url, linkedin_hr_url, description, tags_json, posted_at, match_score, match_reasons_json,
        hr_email, hr_email_confidence, hr_candidates_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
