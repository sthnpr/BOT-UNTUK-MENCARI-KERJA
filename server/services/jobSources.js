import * as cheerio from 'cheerio';
import { getSetting } from '../db/database.js';
import { stripHtml, extractEmailsFromText, guessCompanyDomain } from '../utils/text.js';
import { expandSearchTermsSmart } from '../utils/queryExpander.js';

const DEFAULT_TIMEOUT = 12000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(t);
  }
}

function parseLinkedInCards(html, fallbackLoc, tagTerms) {
  const items = [];
  if (!html || !html.includes('job-search-card')) return items;
  const $ = cheerio.load(html);
  $('li').each((_, el) => {
    const card = $(el).find('.job-search-card');
    if (!card.length) return;
    const urn = card.attr('data-entity-urn') || '';
    const jobId = urn.split(':').pop() || '';
    const title = card.find('.base-search-card__title').text().trim();
    const company = card.find('.base-search-card__subtitle').text().trim();
    const location = card.find('.job-search-card__location').text().trim() || fallbackLoc;
    const link = card.find('a.base-card__full-link').attr('href') || '';
    const logo =
      card.find('img.artdeco-entity-image').attr('data-delayed-url') ||
      card.find('img.artdeco-entity-image').attr('src') ||
      '';
    const postedAt = card.find('time').attr('datetime') || '';
    if (!title || !company) return;

    items.push({
      external_id: `linkedin:${jobId || `${company}:${title}`.toLowerCase().slice(0, 80)}`,
      source: 'linkedin',
      title,
      company,
      company_domain: guessCompanyDomain(company),
      company_logo: logo,
      location,
      work_type: /remote/i.test(`${title} ${location}`) ? 'remote' : 'full-time',
      salary: '',
      url: link.split('?')[0],
      description: `Lowongan publik LinkedIn: ${title} di ${company} (${location}). Ditemukan untuk kata kunci: ${tagTerms.slice(0, 4).join(', ')}. Klik "Cari Email HR" untuk menemukan kontak rekrutmen ${company} atau buka tautan asli LinkedIn.`,
      tags: [...new Set([...tagTerms.slice(0, 3), location, 'LinkedIn'])],
      posted_at: postedAt,
    });
  });
  return items;
}

/**
 * Smart LinkedIn Public Search using boolean OR queries to avoid HTTP 429 rate-limiting
 * while searching both Indonesian & English synonyms in a single clean request.
 */
export async function searchLinkedInPublic(expandedTerms = [], locations = []) {
  const results = [];
  const seenIds = new Set();
  const terms = expandedTerms.length ? expandedTerms : ['Software Engineer'];

  // Combine up to 5 terms into a single clean LinkedIn boolean OR query!
  const orQuery = terms
    .slice(0, 5)
    .map((t) => (t.includes(' ') ? `"${t}"` : t))
    .join(' OR ');

  const rawLocs = locations.length ? locations : ['Indonesia'];
  const normalizedLocs = rawLocs
    .map((l) => {
      const cleaned = l.replace(/remote\s*/i, '').trim();
      if (!cleaned || /worldwide|anywhere|global/i.test(cleaned)) return 'Indonesia';
      return cleaned;
    })
    .filter(Boolean);

  // Prioritize 'Indonesia' first so nationwide fields (like Geophysics/Mining/Oil&Gas across Kalimantan/Papua/Jakarta) are never missed!
  const searchLocs = [...new Set(['Indonesia', ...normalizedLocs])].slice(0, 2);

  for (let i = 0; i < searchLocs.length; i++) {
    const loc = searchLocs[i];
    if (i > 0) await sleep(1100); // respectful stagger

    for (const start of [0, 10]) {
      if (start > 0) await sleep(900);
      const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(orQuery)}&location=${encodeURIComponent(loc)}&start=${start}`;
      try {
        const res = await fetchWithTimeout(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
          },
        });
        if (!res.ok) break; // Gracefully stop if 429 or blocked — never bypass
        const html = await res.text();
        const cards = parseLinkedInCards(html, loc, terms);
        if (cards.length === 0) break;
        for (const c of cards) {
          if (!seenIds.has(c.external_id)) {
            seenIds.add(c.external_id);
            results.push(c);
          }
        }
      } catch {
        break;
      }
    }
    if (results.length >= 20) break;
  }

  return results.slice(0, 28);
}

export async function searchRemoteOk(expandedTerms = []) {
  const results = [];
  const tokens = expandedTerms.flatMap((t) => t.toLowerCase().split(/\s+/)).filter((t) => t.length > 2);
  try {
    const res = await fetchWithTimeout('https://remoteok.com/api', {
      headers: { 'User-Agent': 'LamarFlowJobAssistant/1.0' },
    });
    if (!res.ok) return [];
    const data = await res.json();
    const list = Array.isArray(data) ? data.slice(1) : [];
    for (const j of list) {
      const hay = `${j.position || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
      if (tokens.length > 0 && !tokens.some((tok) => hay.includes(tok))) continue;
      results.push({
        external_id: `remoteok:${j.id || j.slug}`,
        source: 'remoteok',
        title: j.position || '',
        company: j.company || '',
        company_domain: guessCompanyDomain(j.company || ''),
        company_logo: j.company_logo || '',
        location: j.location || 'Remote Worldwide',
        work_type: 'remote',
        salary: j.salary_min ? `USD ${j.salary_min}${j.salary_max ? ` - ${j.salary_max}` : ''}/yr` : '',
        url: j.apply_url || j.url || '',
        description: stripHtml(j.description || '').slice(0, 6000),
        tags: Array.isArray(j.tags) ? j.tags.slice(0, 7) : [],
        posted_at: (j.date || '').slice(0, 10),
      });
      if (results.length >= 12) break;
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchRemotive(expandedTerms = []) {
  const results = [];
  const seen = new Set();
  const probes = expandedTerms.slice(0, 2);
  for (const keyword of probes.length ? probes : ['engineer']) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(keyword)}&limit=12`
      );
      if (!res.ok) continue;
      const data = await res.json();
      for (const j of (data.jobs || []).slice(0, 12)) {
        const extId = `remotive:${j.id}`;
        if (seen.has(extId)) continue;
        seen.add(extId);
        results.push({
          external_id: extId,
          source: 'remotive',
          title: j.title || '',
          company: j.company_name || '',
          company_domain: guessCompanyDomain(j.company_name || ''),
          company_logo: j.company_logo_url || j.company_logo || '',
          location: j.candidate_required_location || 'Remote',
          work_type: j.job_type || 'remote',
          salary: j.salary || '',
          url: j.url || '',
          description: stripHtml(j.description || '').slice(0, 6000),
          tags: Array.isArray(j.tags) ? j.tags.slice(0, 8) : [],
          posted_at: (j.publication_date || '').slice(0, 10),
        });
      }
    } catch {
      // ignore
    }
  }
  return results.slice(0, 15);
}

export async function searchJobicy(expandedTerms = []) {
  const results = [];
  const tag = (expandedTerms[0] || '').split(/\s+/)[0] || '';
  try {
    const url = `https://jobicy.com/api/jobs?count=15${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    const tokens = expandedTerms.map((t) => t.toLowerCase());
    for (const j of (data.jobs || []).slice(0, 15)) {
      const title = stripHtml(j.jobTitle || '');
      const desc = stripHtml(j.jobDescription || j.jobExcerpt || '');
      const hay = `${title} ${desc}`.toLowerCase();
      if (tokens.length > 0 && !tokens.some((t) => hay.includes(t) || (t.length >= 6 && hay.includes(t.slice(0, 5))))) {
        continue;
      }
      results.push({
        external_id: `jobicy:${j.id}`,
        source: 'jobicy',
        title,
        company: stripHtml(j.companyName || ''),
        company_domain: guessCompanyDomain(j.companyName || ''),
        company_logo: j.companyLogo || '',
        location: j.jobGeo || 'Remote',
        work_type: Array.isArray(j.jobType) ? j.jobType.join(', ') : (j.jobType || 'remote'),
        salary: '',
        url: j.url || '',
        description: desc.slice(0, 6000),
        tags: Array.isArray(j.jobIndustry) ? j.jobIndustry.slice(0, 6) : [],
        posted_at: (j.pubDate || '').slice(0, 10),
      });
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchHimalayas(expandedTerms = []) {
  const results = [];
  const roleTokens = expandedTerms.flatMap((r) => r.toLowerCase().split(/\s+/)).filter((t) => t.length > 2);
  try {
    const res = await fetchWithTimeout('https://himalayas.app/jobs/api?limit=40');
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of data.jobs || []) {
      const hay = `${j.title || ''} ${(j.categories || []).join(' ')} ${j.excerpt || ''}`.toLowerCase();
      if (roleTokens.length > 0 && !roleTokens.some((tok) => hay.includes(tok))) continue;
      const locs = Array.isArray(j.locationRestrictions) && j.locationRestrictions.length
        ? j.locationRestrictions.join(', ')
        : 'Remote Worldwide';
      const salary = j.minSalary || j.maxSalary
        ? `${j.currency || 'USD'} ${j.minSalary || ''}${j.maxSalary ? ` - ${j.maxSalary}` : ''} / ${j.salaryPeriod || 'year'}`
        : '';
      results.push({
        external_id: `himalayas:${j.guid || j.applicationLink}`,
        source: 'himalayas',
        title: j.title || '',
        company: j.companyName || '',
        company_domain: j.companySlug ? `${j.companySlug}.com` : guessCompanyDomain(j.companyName || ''),
        company_logo: j.companyLogo || '',
        location: locs,
        work_type: j.employmentType || 'remote',
        salary,
        url: j.applicationLink || j.guid || '',
        description: stripHtml(j.description || j.excerpt || '').slice(0, 6000),
        tags: Array.isArray(j.categories) ? j.categories.slice(0, 6) : [],
        posted_at: j.pubDate ? new Date(j.pubDate * 1000).toISOString().slice(0, 10) : '',
      });
      if (results.length >= 10) break;
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchArbeitnow(expandedTerms = []) {
  const results = [];
  const roleTokens = expandedTerms.flatMap((r) => r.toLowerCase().split(/\s+/)).filter((t) => t.length > 2);
  try {
    const res = await fetchWithTimeout('https://www.arbeitnow.com/api/job-board-api');
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of data.data || []) {
      const hay = `${j.title || ''} ${(j.tags || []).join(' ')} ${j.description || ''}`.toLowerCase();
      if (roleTokens.length > 0 && !roleTokens.some((tok) => hay.includes(tok))) continue;
      results.push({
        external_id: `arbeitnow:${j.slug}`,
        source: 'arbeitnow',
        title: j.title || '',
        company: j.company_name || '',
        company_domain: guessCompanyDomain(j.company_name || ''),
        company_logo: '',
        location: j.remote ? `${j.location || 'Remote'} (Remote)` : (j.location || ''),
        work_type: j.remote ? 'remote' : ((j.job_types || [])[0] || 'full-time'),
        salary: '',
        url: j.url || '',
        description: stripHtml(j.description || '').slice(0, 6000),
        tags: Array.isArray(j.tags) ? j.tags.slice(0, 6) : [],
        posted_at: j.created_at ? new Date(j.created_at * 1000).toISOString().slice(0, 10) : '',
      });
      if (results.length >= 10) break;
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchSerpApiGoogleJobs(expandedTerms = [], locations = []) {
  const apiKey = getSetting('serpapi_key', '');
  if (!apiKey) return [];
  const results = [];
  const q = `${expandedTerms.slice(0, 2).join(' ')} ${locations[0] || 'Indonesia'}`;
  try {
    const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(q)}&gl=id&hl=id&api_key=${encodeURIComponent(apiKey)}`;
    const res = await fetchWithTimeout(url);
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of (data.jobs_results || []).slice(0, 15)) {
      const applyLink = j.apply_options?.[0]?.link || j.share_link || '';
      results.push({
        external_id: `serpapi:${j.job_id || `${j.company_name}:${j.title}`.slice(0, 80)}`,
        source: 'serpapi',
        title: j.title || '',
        company: j.company_name || '',
        company_domain: guessCompanyDomain(j.company_name || ''),
        company_logo: j.thumbnail || '',
        location: j.location || locations[0] || 'Indonesia',
        work_type: j.detected_extensions?.schedule_type || 'full-time',
        salary: j.detected_extensions?.salary || '',
        url: applyLink,
        description: (j.description || '').slice(0, 6000),
        tags: [j.via || 'Google Jobs Indonesia'].filter(Boolean),
        posted_at: j.detected_extensions?.posted_at || '',
      });
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchRapidApiJSearch(expandedTerms = [], locations = []) {
  const apiKey = getSetting('rapidapi_jsearch_key', '');
  if (!apiKey) return [];
  const results = [];
  const query = `${expandedTerms[0] || 'Engineer'} in ${locations[0] || 'Indonesia'}`;
  try {
    const url = `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(query)}&page=1&num_pages=1&country=id`;
    const res = await fetchWithTimeout(url, {
      headers: {
        'x-rapidapi-key': apiKey,
        'x-rapidapi-host': 'jsearch.p.rapidapi.com',
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of (data.data || []).slice(0, 15)) {
      results.push({
        external_id: `jsearch:${j.job_id}`,
        source: 'jsearch',
        title: j.job_title || '',
        company: j.employer_name || '',
        company_domain: j.employer_website
          ? j.employer_website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]
          : guessCompanyDomain(j.employer_name || ''),
        company_logo: j.employer_logo || '',
        location: [j.job_city, j.job_country].filter(Boolean).join(', ') || 'Indonesia',
        work_type: j.job_is_remote ? 'remote' : (j.job_employment_type || 'full-time'),
        salary: j.job_min_salary ? `${j.job_salary_currency || ''} ${j.job_min_salary}-${j.job_max_salary || ''}` : '',
        url: j.job_apply_link || '',
        description: (j.job_description || '').slice(0, 6000),
        tags: [j.job_publisher || 'JSearch'].filter(Boolean),
        posted_at: (j.job_posted_at_datetime_utc || '').slice(0, 10),
      });
    }
  } catch {
    // ignore
  }
  return results;
}

export async function searchJooble(expandedTerms = [], locations = []) {
  const apiKey = getSetting('jooble_api_key', '');
  if (!apiKey) return [];
  const results = [];
  try {
    const res = await fetchWithTimeout(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keywords: expandedTerms.slice(0, 2).join(' '),
        location: locations[0] || 'Indonesia',
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    for (const j of (data.jobs || []).slice(0, 15)) {
      results.push({
        external_id: `jooble:${j.id || j.link}`,
        source: 'jooble',
        title: j.title || '',
        company: j.company || 'Company',
        company_domain: guessCompanyDomain(j.company || ''),
        company_logo: '',
        location: j.location || locations[0] || 'Indonesia',
        work_type: j.type || 'full-time',
        salary: j.salary || '',
        url: j.link || '',
        description: stripHtml(j.snippet || '').slice(0, 6000),
        tags: [j.source || 'Jooble'].filter(Boolean),
        posted_at: (j.updated || '').slice(0, 10),
      });
    }
  } catch {
    // ignore
  }
  return results;
}

export async function fetchAllEnabledJobSources({ roles = [], locations = [], enabledSources = [] }) {
  // Smart bilingual expansion across all supplied keywords (e.g. "Geofisika" -> Geophysicist, Geophysics, Geoscience, Geologist)
  const rawInput = (roles.length ? roles : ['Software Engineer']).join(', ');
  const expandedTerms = await expandSearchTermsSmart(rawInput);

  const active = new Set(
    enabledSources.length ? enabledSources : ['linkedin', 'remoteok', 'remotive', 'jobicy', 'himalayas', 'arbeitnow']
  );
  // Always ensure remoteok works alongside other free sources when default sources are used
  if (active.has('remotive')) active.add('remoteok');

  const tasks = [];
  if (active.has('linkedin')) tasks.push({ name: 'linkedin', promise: searchLinkedInPublic(expandedTerms, locations) });
  if (active.has('remoteok')) tasks.push({ name: 'remoteok', promise: searchRemoteOk(expandedTerms) });
  if (active.has('remotive')) tasks.push({ name: 'remotive', promise: searchRemotive(expandedTerms) });
  if (active.has('jobicy')) tasks.push({ name: 'jobicy', promise: searchJobicy(expandedTerms) });
  if (active.has('himalayas')) tasks.push({ name: 'himalayas', promise: searchHimalayas(expandedTerms) });
  if (active.has('arbeitnow')) tasks.push({ name: 'arbeitnow', promise: searchArbeitnow(expandedTerms) });
  if (active.has('serpapi') && getSetting('serpapi_key')) tasks.push({ name: 'serpapi', promise: searchSerpApiGoogleJobs(expandedTerms, locations) });
  if (active.has('jsearch') && getSetting('rapidapi_jsearch_key')) tasks.push({ name: 'jsearch', promise: searchRapidApiJSearch(expandedTerms, locations) });
  if (active.has('jooble') && getSetting('jooble_api_key')) tasks.push({ name: 'jooble', promise: searchJooble(expandedTerms, locations) });

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const jobs = [];
  const sourceSummary = {};

  settled.forEach((res, idx) => {
    const sourceName = tasks[idx].name;
    if (res.status === 'fulfilled') {
      sourceSummary[sourceName] = { ok: true, count: res.value.length };
      jobs.push(...res.value);
    } else {
      sourceSummary[sourceName] = { ok: false, count: 0, error: res.reason?.message || 'Fetch error' };
    }
  });

  for (const job of jobs) {
    const emails = extractEmailsFromText(job.description || '');
    if (emails.length > 0) {
      job.hr_email = emails[0];
      job.hr_email_confidence = 'verified_jd';
      job.hr_candidates = emails.map((email) => ({
        email,
        source: 'Langsung dari Deskripsi Lowongan',
        confidence: 'verified_jd',
        mxValid: true,
      }));
    }
  }

  return { jobs, sourceSummary, expandedTerms };
}

export async function parseJobFromUrl(url) {
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'LamarFlowJobAssistant/1.0 (+https://github.com/sthnpr/BOT-UNTUK-MENCARI-KERJA)',
      Accept: 'text/html,application/xhtml+xml',
    },
  });
  if (!res.ok) {
    throw new Error(`Tidak dapat membuka URL (HTTP ${res.status}). Silakan paste teks deskripsi lowongannya secara langsung.`);
  }
  const html = await res.text();
  if (/cf-browser-verification|captcha|verify you are human|challenge-platform/i.test(html)) {
    throw new Error('Halaman dilindungi verifikasi anti-bot. Silakan salin dan tempel (paste) teks lowongan secara manual.');
  }
  const $ = cheerio.load(html);
  const title = $('meta[property="og:title"]').attr('content') || $('h1').first().text().trim() || $('title').text().trim();
  const siteName = $('meta[property="og:site_name"]').attr('content') || new URL(url).hostname.replace(/^www\./, '');
  const bodyText = stripHtml($('main, article, .job-description, body').first().html() || html).slice(0, 6000);
  const emails = extractEmailsFromText(bodyText);

  return {
    title: title.slice(0, 140),
    company: siteName,
    company_domain: new URL(url).hostname.replace(/^www\./, ''),
    url,
    description: bodyText,
    hr_email: emails[0] || '',
  };
}

export function getDemoIndonesiaJobs() {
  const today = new Date().toISOString().slice(0, 10);
  return [
    {
      external_id: 'demo:id-nusantara-geophysicist',
      source: 'demo',
      title: 'Exploration Geophysicist (Seismic & Subsurface)',
      company: 'PT Energi Nusantara Geoscience (Demo)',
      company_domain: 'energinusantara.example',
      company_logo: '',
      location: 'Jakarta Selatan / Kalimantan (Hybrid)',
      work_type: 'full-time',
      salary: 'Rp 16.000.000 - Rp 26.000.000 / bulan',
      url: 'https://example.com/careers/geophysicist',
      description: `PT Energi Nusantara Geoscience membuka posisi Exploration Geophysicist untuk interpretasi data seismik 2D/3D, pengolahan data gravitasi & magnetik, serta pemodelan subsurface cekungan Indonesia.\n\nKualifikasi:\n- S1/S2 Teknik Geofisika, Fisika, atau Geosains.\n- Menguasai interpretasi seismik (Petrel / Kingdom), GIS (ArcGIS/QGIS), serta pengolahan data dengan Python/MATLAB.\n- Bersedia melakukan kunjungan lapangan bila diperlukan.\n\nKirim CV terbaru Anda ke recruitment@energinusantara.example.`,
      tags: ['Geophysics', 'Geofisika', 'Seismic', 'Petrel', 'GIS', 'Python', 'Jakarta'],
      posted_at: today,
      hr_email: 'recruitment@energinusantara.example',
      hr_email_confidence: 'verified_jd',
      hr_candidates: [{ email: 'recruitment@energinusantara.example', source: 'Langsung dari Deskripsi Lowongan (Demo)', confidence: 'verified_jd', mxValid: false }],
    },
    {
      external_id: 'demo:id-nusantara-backend',
      source: 'demo',
      title: 'Backend Engineer (Node.js / PostgreSQL)',
      company: 'PT Nusantara FinTech Digital (Demo)',
      company_domain: 'nusantarafintech.example',
      company_logo: '',
      location: 'Jakarta Selatan (Hybrid)',
      work_type: 'hybrid',
      salary: 'Rp 15.000.000 - Rp 24.000.000 / bulan',
      url: 'https://example.com/careers/backend-engineer',
      description: `PT Nusantara FinTech Digital membuka lowongan Backend Engineer untuk memperkuat platform pembayaran real-time kami.\n\nKualifikasi:\n- Pengalaman minimal 2 tahun sebagai Backend / Fullstack Engineer.\n- Menguasai Node.js, TypeScript, PostgreSQL, Redis, Docker, dan Git.\n\nKirim CV terbaru Anda ke recruitment@nusantarafintech.example.`,
      tags: ['Node.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Docker', 'Jakarta'],
      posted_at: today,
      hr_email: 'recruitment@nusantarafintech.example',
      hr_email_confidence: 'verified_jd',
      hr_candidates: [{ email: 'recruitment@nusantarafintech.example', source: 'Langsung dari Deskripsi Lowongan (Demo)', confidence: 'verified_jd', mxValid: false }],
    },
    {
      external_id: 'demo:id-bandung-data-analyst',
      source: 'demo',
      title: 'Data & Business Intelligence Analyst',
      company: 'PT Sinar Logistik Nusantara (Demo)',
      company_domain: 'sinarlogistik.example',
      company_logo: '',
      location: 'Bandung / Jakarta (Hybrid)',
      work_type: 'hybrid',
      salary: 'Rp 10.000.000 - Rp 16.000.000 / bulan',
      url: 'https://example.com/careers/data-analyst',
      description: `Bergabunglah bersama tim Data PT Sinar Logistik Nusantara untuk mengolah data operasional pengiriman se-Indonesia.\n\nKualifikasi:\n- Menguasai SQL, Python (Pandas), Excel tingkat lanjut, dan dashboard Tableau / Power BI.\n\nLamaran dapat dikirim ke hrd@sinarlogistik.example.`,
      tags: ['SQL', 'Python', 'Tableau', 'Power BI', 'Bandung', 'Jakarta'],
      posted_at: today,
      hr_email: 'hrd@sinarlogistik.example',
      hr_email_confidence: 'verified_jd',
      hr_candidates: [{ email: 'hrd@sinarlogistik.example', source: 'Langsung dari Deskripsi Lowongan (Demo)', confidence: 'verified_jd', mxValid: false }],
    },
  ];
}
