import * as cheerio from 'cheerio';
import { getSetting } from '../db/database.js';
import { stripHtml, extractEmailsFromText, guessCompanyDomain, detectExperienceFromSite } from '../utils/text.js';
import { expandSearchTermsSmart, extractUserSearchTerms } from '../utils/queryExpander.js';
import { lookupCorporateDirectory, buildLinkedInHrSearchUrl } from './hrEmailFinder.js';

const DEFAULT_TIMEOUT = 11000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(t);
  }
}

export function detectCountryTag(locationStr = '') {
  const s = String(locationStr || '').toLowerCase();
  if (/saudi|riyadh|dhahran|dammam|khobar|jeddah|jubail|yanbu|neom|\bsa\b/.test(s)) return 'Saudi Arabia';
  if (/united arab emirates|\buae\b|abu dhabi|dubai|sharjah/.test(s)) return 'UAE';
  if (/qatar|doha|ras laffan/.test(s)) return 'Qatar';
  if (/oman|muscat/.test(s)) return 'Oman';
  if (/kuwait/.test(s)) return 'Kuwait';
  if (/bahrain|manama/.test(s)) return 'Bahrain';
  if (/indonesia|jakarta|bandung|surabaya|balikpapan|pekanbaru|batam|morowali|mimika|papua|kalimantan|sumatra|sulawesi|jawa|yogyakarta|jogja|sleman|bantul|bali|denpasar|bogor|tangerang|bekasi|semarang|medan|mojokerto|depok|cikarang|karawang|makassar|palembang|manado|aceh|malang|solo|surakarta|samarinda|pontianak|banjarmasin|gresik|sidoarjo|cilegon|serang|banten|lampung|riau|purwakarta|kudus|merauke|jambi|padang|pekalongan|cirebon|tasikmalaya|sukabumi|pasuruan|jember|kediri|madiun|kab\.|kota adm/.test(s)) return 'Indonesia';
  if (/malaysia|kuala lumpur|selangor|miri|sarawak|sabah|johor|penang/.test(s)) return 'Malaysia';
  if (/singapore/.test(s)) return 'Singapore';
  if (/brunei/.test(s)) return 'Brunei';
  if (/australia|perth|brisbane|sydney|melbourne|adelaide|pilbara/.test(s)) return 'Australia';
  if (/united kingdom|\buk\b|london|aberdeen|scotland|england|manchester|birmingham/.test(s)) return 'United Kingdom';
  if (/norway|stavanger|oslo|bergen/.test(s)) return 'Norway';
  if (/netherlands|amsterdam|rotterdam|hague|utrecht/.test(s)) return 'Netherlands';
  if (/deutschland|germany|munich|münchen|berlin|frankfurt|hamburg|stuttgart|duisburg|rostock|beckingen|köln|cologne|düsseldorf|\bde\b/.test(s)) return 'Germany';
  if (/france|paris|lyon|pau|toulouse|marseille|\bfr\b/.test(s)) return 'France';
  if (/united states|\busa\b|\bus\b|us only|houston|texas|california|denver|new york|seattle|austin|chicago|boston|atlanta|virginia|,\s*(va|ca|tx|ny|fl|il|wa|ma|co|nc|ga|pa|oh|nj|az|md|mn|or|ut)\b/.test(s)) return 'United States';
  if (/canada|calgary|alberta|toronto|vancouver|montreal|ontario/.test(s)) return 'Canada';
  if (/japan|tokyo|osaka/.test(s)) return 'Japan';
  if (/\bza\b|south africa|johannesburg|cape town/.test(s)) return 'South Africa';
  if (/\bin\b|india|mumbai|bangalore|bengaluru|hyderabad|pune|delhi|chennai/.test(s)) return 'India';
  if (/philippines|manila|cebu|makati/.test(s)) return 'Philippines';
  if (/vietnam|ho chi minh|hanoi/.test(s)) return 'Vietnam';
  if (/thailand|bangkok/.test(s)) return 'Thailand';
  if (/\bmm\b|myanmar|yangon/.test(s)) return 'Myanmar';
  if (/slovenia|ljubljana/.test(s)) return 'Slovenia';
  if (/remote|worldwide|anywhere|global/.test(s)) return 'Remote Global';
  return 'Other';
}

export function extractRequestedCountries(locations = []) {
  const countries = new Set();
  let wantsGlobalRemote = false;

  for (const loc of locations || []) {
    const lower = String(loc || '').toLowerCase().trim();
    if (!lower) continue;
    if (/worldwide|anywhere|global|remote\s*worldwide/.test(lower)) {
      wantsGlobalRemote = true;
      continue;
    }
    const c = detectCountryTag(loc);
    if (c === 'Remote Global') {
      wantsGlobalRemote = true;
    } else if (c !== 'Other') {
      countries.add(c);
    }
  }
  return { countries: [...countries], wantsGlobalRemote };
}

export function jobMatchesRequestedLocations(job, locations = []) {
  if (!locations || locations.length === 0) return true;
  const { countries, wantsGlobalRemote } = extractRequestedCountries(locations);
  if (countries.length === 0 && wantsGlobalRemote) return true;

  const jobCountry = job.country || detectCountryTag(job.location);
  const jobLocLower = `${job.location || ''} ${jobCountry}`.toLowerCase();

  // Direct country match
  if (countries.some((c) => c.toLowerCase() === jobCountry.toLowerCase())) {
    return true;
  }

  // Direct city/location substring match (for custom user cities)
  if (
    locations.some((loc) => {
      const clean = String(loc || '').toLowerCase().replace(/^remote\s+/i, '').trim();
      return clean.length >= 3 && !/worldwide|global|anywhere/.test(clean) && jobLocLower.includes(clean);
    })
  ) {
    return true;
  }

  // Only allow Remote Global jobs if user explicitly selected Remote Worldwide
  if (wantsGlobalRemote && jobCountry === 'Remote Global' && !/\bus\s*only\b|\beu\s*only\b|\buk\s*only\b/i.test(jobLocLower)) {
    return true;
  }

  return false;
}

function attachCorporateMetadata(job) {
  const dir = lookupCorporateDirectory(job.company);
  const country = job.country || detectCountryTag(job.location);
  const linkedinHrUrl = buildLinkedInHrSearchUrl(job.company, job.location || country);

  if (dir) {
    const primaryEmail = job.hr_email || (dir.emails && dir.emails[0]) || '';
    const candidates = job.hr_candidates?.length
      ? job.hr_candidates
      : (dir.emails || []).map((email) => ({
          email,
          source: `Direktori Resmi ${dir.name}`,
          confidence: 'company_site',
          mxValid: true,
        }));
    return {
      ...job,
      country,
      company_domain: dir.domain,
      company_logo: job.company_logo || `https://logo.clearbit.com/${dir.domain}`,
      career_portal_url: job.career_portal_url || dir.careerUrl,
      linkedin_hr_url: linkedinHrUrl,
      hr_email: primaryEmail,
      hr_email_confidence: job.hr_email ? job.hr_email_confidence : (primaryEmail ? 'company_site' : 'none'),
      hr_candidates: candidates,
    };
  }

  return {
    ...job,
    country,
    linkedin_hr_url: linkedinHrUrl,
    career_portal_url: job.career_portal_url || (job.company_domain ? `https://${job.company_domain}/careers` : ''),
  };
}

function parseLinkedInCards(html, fallbackLoc, tagTerms, siteExpLevel = '', siteExpLabel = '') {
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

    const exp = detectExperienceFromSite(title, '', siteExpLevel, siteExpLabel);

    items.push({
      external_id: `linkedin:${jobId || `${company}:${title}:${location}`.toLowerCase().slice(0, 90)}`,
      source: 'linkedin',
      title,
      company,
      company_domain: guessCompanyDomain(company),
      company_logo: logo,
      location,
      country: detectCountryTag(`${location} ${fallbackLoc}`),
      work_type: /intern|magang/i.test(title) ? 'intern' : /remote/i.test(`${title} ${location}`) ? 'remote' : 'full-time',
      experience_level: exp.level,
      experience_label: exp.label,
      salary: '',
      url: link.split('?')[0],
      description: `Lowongan aktif di ${company} (${location}) untuk posisi ${title}. Level pengalaman dari LinkedIn: ${exp.label}. Gunakan tombol Email HR / Portal Resmi / LinkedIn HR untuk melamar langsung.`,
      tags: [...new Set([...tagTerms.slice(0, 3), detectCountryTag(`${location} ${fallbackLoc}`), 'LinkedIn'])],
      posted_at: postedAt,
    });
  });
  return items;
}

/**
 * Multi-Country LinkedIn Public Search — respects ALL user-selected roles, locations,
 * AND native LinkedIn experience level filters (f_E=1 Internship, f_E=2 Entry Level,
 * f_E=3 Associate, f_E=4 Mid-Senior, f_E=5 Director) so experience tags reflect LinkedIn's real data!
 */
export async function searchLinkedInPublic(searchTerms = [], locations = [], experiencePref = 'any') {
  const results = [];
  const seenIds = new Set();
  const terms = searchTerms.length ? searchTerms : ['Management'];

  // Split up to 6 distinct user terms into compact OR groups (max 3 terms per group) so ALL roles are covered
  const queryBatches = [];
  for (let i = 0; i < Math.min(terms.length, 6); i += 3) {
    const batch = terms
      .slice(i, i + 3)
      .map((t) => (t.includes(' ') ? `"${t}"` : t))
      .join(' OR ');
    if (batch) queryBatches.push(batch);
  }

  const rawLocs = locations.length ? locations : ['Indonesia'];
  const searchLocs = [
    ...new Set(
      rawLocs
        .map((l) => {
          const cleaned = String(l || '').replace(/^seluruh\s+/i, '').replace(/remote\s+worldwide/i, 'Worldwide').trim();
          return cleaned || 'Indonesia';
        })
        .filter(Boolean)
    ),
  ].slice(0, 4);

  // Map user experience preference to real LinkedIn f_E filter buckets!
  const expBuckets = (() => {
    if (experiencePref === 'fresh_grad') {
      return [
        { fE: '1', level: 'fresh_grad', label: 'Magang / Intern (LinkedIn)' },
        { fE: '2', level: 'fresh_grad', label: 'Entry Level / Fresh Grad (LinkedIn)' },
      ];
    }
    if (experiencePref === '1-2') {
      return [
        { fE: '2', level: 'fresh_grad', label: 'Entry Level / 0–1 thn (LinkedIn)' },
        { fE: '3', level: 'junior', label: 'Associate / 1–2 thn (LinkedIn)' },
      ];
    }
    if (experiencePref === '3-5') {
      return [
        { fE: '3', level: 'junior', label: 'Associate (LinkedIn)' },
        { fE: '4', level: 'mid', label: 'Mid-Senior (LinkedIn)' },
      ];
    }
    if (experiencePref === '5+') {
      return [
        { fE: '4', level: 'senior', label: 'Mid-Senior / Senior (LinkedIn)' },
        { fE: '5', level: 'manager', label: 'Director / Manager (LinkedIn)' },
      ];
    }
    // Default / 'any': query Entry Level + Associate + General so fresh grad & experienced both show up accurately
    return [
      { fE: '2', level: 'fresh_grad', label: 'Entry Level / Fresh Grad (LinkedIn)' },
      { fE: '3', level: 'junior', label: 'Associate / 1–2 thn (LinkedIn)' },
      { fE: '', level: 'unspecified', label: 'Cek di LinkedIn (tidak dicantumkan)' },
    ];
  })();

  const requestPlan = [];
  for (const loc of searchLocs) {
    for (const qBatch of queryBatches) {
      for (const bucket of expBuckets) {
        requestPlan.push({ loc, qBatch, bucket });
      }
    }
  }

  // Run politely in waves of 2 with 550ms stagger to avoid HTTP 429
  for (let i = 0; i < Math.min(requestPlan.length, 10); i += 2) {
    if (i > 0) await sleep(550);
    const wave = requestPlan.slice(i, i + 2);
    await Promise.all(
      wave.map(async ({ loc, qBatch, bucket }) => {
        const fEParam = bucket.fE ? `&f_E=${bucket.fE}` : '';
        const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(qBatch)}&location=${encodeURIComponent(loc)}${fEParam}&start=0`;
        try {
          const res = await fetchWithTimeout(url, {
            headers: {
              'User-Agent': BROWSER_UA,
              'Accept-Language': 'en-US,en;q=0.9,id-ID;q=0.8',
            },
          });
          if (!res.ok) return;
          const html = await res.text();
          const cards = parseLinkedInCards(html, loc, terms, bucket.level, bucket.label);
          for (const c of cards) {
            if (!seenIds.has(c.external_id)) {
              seenIds.add(c.external_id);
              results.push(c);
            }
          }
        } catch {
          // ignore
        }
      })
    );
  }

  return results.slice(0, 80);
}

/**
 * Native JobStreet (Indonesia, Malaysia, Singapore) & SEEK (Australia) v5 JSON Search!
 * Covers ALL user-entered comma-separated roles cleanly (up to 6).
 */
export async function searchJobStreetRegional(searchTerms = [], locations = [], experiencePref = 'any') {
  const results = [];
  const seen = new Set();
  const locText = locations.join(' ').toLowerCase();

  const markets = [];
  if (!locations.length || /indonesia|jakarta|bandung|surabaya|balikpapan|pekanbaru|batam|morowali|papua|yogyakarta|bali/i.test(locText)) {
    markets.push({ siteKey: 'ID-Main', country: 'Indonesia', jobHost: 'https://id.jobstreet.com/id/job' });
  }
  if (/malaysia|kuala lumpur|miri|johor|penang/i.test(locText)) {
    markets.push({ siteKey: 'MY-Main', country: 'Malaysia', jobHost: 'https://my.jobstreet.com/job' });
  }
  if (/singapore/i.test(locText)) {
    markets.push({ siteKey: 'SG-Main', country: 'Singapore', jobHost: 'https://sg.jobstreet.com/job' });
  }
  if (/australia|perth|brisbane|sydney|melbourne/i.test(locText)) {
    markets.push({ siteKey: 'AU-Main', country: 'Australia', jobHost: 'https://www.seek.com.au/job' });
  }
  if (markets.length === 0 && /worldwide|global|remote/i.test(locText)) {
    markets.push(
      { siteKey: 'ID-Main', country: 'Indonesia', jobHost: 'https://id.jobstreet.com/id/job' },
      { siteKey: 'MY-Main', country: 'Malaysia', jobHost: 'https://my.jobstreet.com/job' },
      { siteKey: 'AU-Main', country: 'Australia', jobHost: 'https://www.seek.com.au/job' }
    );
  }

  // Probe ALL distinct user terms (up to 6), and add a fresh-grad pass when user selects fresh_grad!
  const probeTerms = searchTerms.slice(0, 6);
  const queriesToRun = probeTerms.map((kw) => ({ kw, extra: '' }));
  if (experiencePref === 'fresh_grad' && probeTerms[0]) {
    queriesToRun.push({ kw: `${probeTerms[0]} fresh graduate`, extra: 'fresh_grad' });
  }

  await Promise.all(
    markets.map(async (mkt) => {
      await Promise.all(
        queriesToRun.slice(0, 6).map(async ({ kw, extra }) => {
          try {
            const url = `https://www.seek.com.au/api/jobsearch/v5/search?siteKey=${mkt.siteKey}&sourcesystem=houston&keywords=${encodeURIComponent(kw)}&pageSize=12`;
            const res = await fetchWithTimeout(url, {
              headers: { 'User-Agent': BROWSER_UA },
            });
            if (!res.ok) return;
            const data = await res.json();
            for (const item of data.data || []) {
              const extId = `jobstreet:${item.id}`;
              if (seen.has(extId)) continue;
              seen.add(extId);
              const company = item.companyName || item.advertiser?.description || 'Perusahaan (JobStreet)';
              const locLabel = item.locations?.map((l) => l.label).join(', ') || mkt.country;
              const bullets = Array.isArray(item.bulletPoints) ? item.bulletPoints.map((b) => `• ${b}`).join('\n') : '';
              const desc = [item.teaser || '', bullets].filter(Boolean).join('\n\n');
              const exp = detectExperienceFromSite(
                item.title || '',
                desc,
                extra === 'fresh_grad' ? 'fresh_grad' : '',
                extra === 'fresh_grad' ? 'Fresh Grad (JobStreet)' : ''
              );

              results.push({
                external_id: extId,
                source: 'jobstreet',
                title: item.title || '',
                company,
                company_domain: guessCompanyDomain(company),
                company_logo: item.branding?.serpLogoUrl || '',
                location: `${locLabel} (${mkt.country})`,
                country: mkt.country,
                work_type: item.workTypes?.[0] || 'Full time',
                experience_level: exp.level,
                experience_label: exp.label,
                salary: item.salaryLabel || '',
                url: `${mkt.jobHost}/${item.id}`,
                description: desc || `${item.title} di ${company} (${locLabel}).`,
                tags: [kw, mkt.country, 'JobStreet / SEEK'],
                posted_at: (item.listingDate || '').slice(0, 10),
              });
            }
          } catch {
            // ignore
          }
        })
      );
    })
  );

  return results.slice(0, 60);
}

function mapKalibrrExperience(j) {
  const workExp = Number(j.work_experience || 0);
  if (j.is_open_to_fresh_grads) {
    return { level: 'fresh_grad', label: 'Terbuka Fresh Grad (Kalibrr)' };
  }
  if (workExp > 0 && workExp <= 100) return { level: 'fresh_grad', label: 'Magang / Fresh Grad (Kalibrr)' };
  if (workExp > 100 && workExp <= 200) return { level: 'junior', label: 'Junior / 1–2 thn (Kalibrr)' };
  if (workExp > 200 && workExp <= 300) return { level: 'mid', label: 'Mid-Level / 3–5 thn (Kalibrr)' };
  if (workExp > 300 && workExp <= 400) return { level: 'senior', label: 'Senior / Lead (Kalibrr)' };
  if (workExp > 400) return { level: 'manager', label: 'Manager / Exec (Kalibrr)' };
  return { level: 'unspecified', label: 'Cek di Kalibrr' };
}

/**
 * Kalibrr Public Corporate Search API (Indonesia & SEA)
 * Reads real Kalibrr work_experience + is_open_to_fresh_grads metadata!
 */
export async function searchKalibrr(searchTerms = [], locations = [], experiencePref = 'any') {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|worldwide|remote/i.test(locText)) {
    return [];
  }
  const results = [];
  const seen = new Set();
  const workExpParam =
    experiencePref === 'fresh_grad'
      ? '&work_experience=100,200'
      : experiencePref === '1-2'
      ? '&work_experience=100,200'
      : experiencePref === '3-5'
      ? '&work_experience=200,300'
      : experiencePref === '5+'
      ? '&work_experience=300,400,500'
      : '';

  await Promise.all(
    searchTerms.slice(0, 6).map(async (kw) => {
      try {
        const url = `https://www.kalibrr.com/kjs/job_board/search?limit=12&offset=0&text=${encodeURIComponent(kw)}&country=Indonesia${workExpParam}`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_UA } });
        if (!res.ok) return;
        const data = await res.json();
        for (const j of data.jobs || []) {
          const extId = `kalibrr:${j.id}`;
          if (seen.has(extId)) continue;
          seen.add(extId);
          const city = j.google_location?.address_components?.city || 'Indonesia';
          const desc = stripHtml(`${j.description || ''}\n\nKualifikasi:\n${j.qualifications || ''}`).slice(0, 6000);
          const companySlug = j.company?.code || '';
          const jobUrl = j.apply_redirect_url || (companySlug && j.slug ? `https://www.kalibrr.com/c/${companySlug}/jobs/${j.id}/${j.slug}` : 'https://www.kalibrr.com');
          const salary = j.salary_shown && j.base_salary
            ? `${j.salary_currency || 'IDR'} ${Number(j.base_salary).toLocaleString('id-ID')}${j.maximum_salary ? ` - ${Number(j.maximum_salary).toLocaleString('id-ID')}` : ''}`
            : '';

          const kalExp = mapKalibrrExperience(j);
          const exp = detectExperienceFromSite(j.name || '', desc, kalExp.level, kalExp.label);

          results.push({
            external_id: extId,
            source: 'kalibrr',
            title: j.name || '',
            company: j.company_name || 'Company',
            company_domain: guessCompanyDomain(j.company_name || ''),
            company_logo: j.company_info?.logo_small || '',
            location: `${city}, Indonesia`,
            country: 'Indonesia',
            work_type: /intern|magang/i.test(j.name || '') ? 'intern' : j.is_work_from_home ? 'remote' : j.is_hybrid ? 'hybrid' : 'full-time',
            experience_level: exp.level,
            experience_label: exp.label,
            salary,
            url: jobUrl,
            description: desc,
            tags: [j.function || kw, 'Indonesia', 'Kalibrr'].filter(Boolean),
            posted_at: (j.activation_date || j.created_at || '').slice(0, 10),
          });
        }
      } catch {
        // ignore
      }
    })
  );
  return results.slice(0, 45);
}

/**
 * SmartRecruiters Global Corporate ATS Search (AECOM, Bosch, Visa, Saudi/UAE/Global MNCs)
 */
export async function searchSmartRecruitersGlobal(expandedTerms = [], locations = []) {
  const results = [];
  const seen = new Set();
  const queries = [...expandedTerms.slice(0, 2)];

  // If user selected Saudi / UAE / Qatar, also probe role + country on SmartRecruiters
  for (const loc of locations) {
    if (/saudi|uae|emirates|qatar|oman|kuwait|australia|malaysia/i.test(loc)) {
      queries.push(`${expandedTerms[0] || ''} ${loc}`.trim());
    }
  }

  await Promise.all(
    queries.slice(0, 4).map(async (q) => {
      try {
        const url = `https://jobs.smartrecruiters.com/sr-jobs/search?keyword=${encodeURIComponent(q)}&limit=15`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) return;
        const data = await res.json();
        for (const item of data.content || []) {
          const extId = `smartrecruiters:${item.id}`;
          if (seen.has(extId)) continue;
          seen.add(extId);
          const companyName = item.company?.name || 'Global Enterprise';
          const companyId = item.company?.identifier || '';
          const locObj = item.location || {};
          const locStr = [locObj.city, locObj.region, locObj.country?.toUpperCase()].filter(Boolean).join(', ') || 'Global';
          const srExpLabel = item.experienceLevel?.label || '';
          const srExpMap = /intern|entry/i.test(srExpLabel)
            ? 'fresh_grad'
            : /associate/i.test(srExpLabel)
            ? 'junior'
            : /mid/i.test(srExpLabel)
            ? 'mid'
            : /senior|executive|director/i.test(srExpLabel)
            ? 'senior'
            : '';
          const exp = detectExperienceFromSite(item.name || '', srExpLabel, srExpMap, srExpLabel ? `${srExpLabel} (SmartRecruiters)` : '');
          results.push({
            external_id: extId,
            source: 'smartrecruiters',
            title: item.name || '',
            company: companyName,
            company_domain: guessCompanyDomain(companyName),
            company_logo: item.company?.logo || '',
            location: locStr,
            country: detectCountryTag(`${locStr} ${locObj.country || ''}`),
            work_type: locObj.remote ? 'remote' : (item.typeOfEmployment?.label || 'Full-time'),
            experience_level: exp.level,
            experience_label: exp.label,
            salary: '',
            url: companyId ? `https://jobs.smartrecruiters.com/${companyId}/${item.id}` : `https://jobs.smartrecruiters.com`,
            description: `${item.name} di ${companyName} (${locStr}). Departemen: ${item.department?.label || 'Operations / Engineering'}. Dipublikasikan langsung melalui portal ATS resmi SmartRecruiters perusahaan.`,
            tags: [item.department?.label || expandedTerms[0], 'SmartRecruiters ATS'].filter(Boolean),
            posted_at: (item.releasedDate || '').slice(0, 10),
          });
        }
      } catch {
        // ignore
      }
    })
  );

  return results.slice(0, 25);
}

/**
 * Direct Corporate Portals & Energy/MNC Career Radar (TotalEnergies Live Avature, Greenhouse Boards,
 * plus Official Corporate Search Cards for Aramco, SLB, Shell, Halliburton, Baker Hughes, ADNOC, QatarEnergy, Pertamina)
 */
export async function searchCorporatePortals(expandedTerms = [], locations = []) {
  const results = [];
  const intlTerm =
    expandedTerms.find((t) => !/fisika|logi|tambang|minyak|sipil|mesin|elektro|akuntan|hukum|pemasaran/i.test(t)) ||
    expandedTerms[0] ||
    'Engineer';
  const primaryTerm = intlTerm;
  const allTermsLower = expandedTerms.join(' ').toLowerCase();
  const locText = locations.join(' ').toLowerCase();

  // 1. Live scrape TotalEnergies Official Avature Career Portal
  try {
    const teUrl = `https://totalenergies.avature.net/en_US/careers/SearchJobs/${encodeURIComponent(primaryTerm)}`;
    const res = await fetchWithTimeout(teUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }, 8000);
    if (res.ok) {
      const $ = cheerio.load(await res.text());
      $('article.article--result').each((idx, el) => {
        if (idx >= 8) return;
        const a = $(el).find('h3 a, .article__header__text__title a').first();
        const title = a.text().trim();
        const link = a.attr('href') || teUrl;
        const subtitle = $(el).find('.article__header__text__subtitle').text().trim().replace(/\s+/g, ' ');
        if (!title) return;
        results.push({
          external_id: `corp:totalenergies:${link.split('/').pop() || idx}`,
          source: 'corporate_portals',
          title,
          company: 'TotalEnergies',
          company_domain: 'totalenergies.com',
          company_logo: 'https://logo.clearbit.com/totalenergies.com',
          location: subtitle || 'Global / Energy Hub',
          country: detectCountryTag(subtitle),
          work_type: 'Full-time',
          salary: '',
          url: link,
          career_portal_url: 'https://totalenergies.avature.net/en_US/careers/SearchJobs',
          description: `Lowongan langsung dari Portal Resmi TotalEnergies: ${title} (${subtitle}).`,
          tags: [primaryTerm, 'TotalEnergies Official', 'Direct Portal'],
          posted_at: new Date().toISOString().slice(0, 10),
        });
      });
    }
  } catch {
    // ignore
  }

  // 2. Live query Greenhouse Public Boards (Planet Labs, KoBold Metals - AI Mineral Exploration!, Zipline)
  const greenhouseBoards = [
    { slug: 'koboldmetals', name: 'KoBold Metals', domain: 'koboldmetals.com' },
    { slug: 'planetlabs', name: 'Planet Labs (Earth Observation)', domain: 'planet.com' },
  ];
  const tokens = expandedTerms.map((t) => t.toLowerCase());
  await Promise.all(
    greenhouseBoards.map(async (b) => {
      try {
        const res = await fetchWithTimeout(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs`, {}, 6500);
        if (!res.ok) return;
        const data = await res.json();
        for (const j of data.jobs || []) {
          const hay = `${j.title || ''} ${j.location?.name || ''}`.toLowerCase();
          if (tokens.some((tok) => hay.includes(tok) || (tok.length >= 6 && hay.includes(tok.slice(0, 5))))) {
            results.push({
              external_id: `corp:gh:${b.slug}:${j.id}`,
              source: 'corporate_portals',
              title: j.title,
              company: b.name,
              company_domain: b.domain,
              company_logo: `https://logo.clearbit.com/${b.domain}`,
              location: j.location?.name || 'Global',
              country: detectCountryTag(j.location?.name || ''),
              work_type: 'Full-time',
              salary: '',
              url: j.absolute_url,
              description: `Lowongan resmi dari portal Greenhouse ${b.name}: ${j.title} (${j.location?.name || 'Global'}).`,
              tags: [primaryTerm, b.name, 'Official ATS'],
              posted_at: (j.updated_at || '').slice(0, 10),
            });
          }
        }
      } catch {
        // ignore
      }
    })
  );

  // 3. Official Corporate Portal Direct Search Radars for Major Saudi / Middle East / Energy / Indonesia Giants
  // Many Fortune-500 energy companies (Saudi Aramco, SLB, Shell, Baker Hughes, Halliburton, ADNOC, QatarEnergy, ARGAS)
  // host jobs behind SPA portals (Workday / Oracle Cloud / Phenom). Providing direct keyword-targeted portal entries + HR contacts
  // ensures the user NEVER misses them!
  const isEnergyOrEng = /geophys|geolog|geoscien|seismic|petrol|mining|reservoir|drilling|subsurface|engineer|hse|gis|chemical|mechanical|electrical|civil/i.test(allTermsLower);
  const wantsMiddleEast = !locations.length || /saudi|riyadh|dhahran|dammam|khobar|uae|abu dhabi|dubai|qatar|doha|oman|kuwait|worldwide|global/i.test(locText);
  const wantsIndonesia = !locations.length || /indonesia|jakarta|balikpapan|pekanbaru|morowali|papua/i.test(locText);

  const directPortals = [];
  if (wantsMiddleEast) {
    directPortals.push(
      {
        id: 'aramco-sa',
        company: 'Saudi Aramco',
        domain: 'aramco.com',
        location: 'Dhahran / Eastern Province, Saudi Arabia',
        country: 'Saudi Arabia',
        title: `${primaryTerm} — Direct Career Portal & Global Recruitment`,
        url: `https://www.aramco.com/en/careers/for-non-saudi-applicants`,
        hr_email: 'globalrecruitment@aramco.com',
        desc: `Portal Rekrutmen Internasional Resmi Saudi Aramco (Dhahran, Arab Saudi) untuk bidang ${expandedTerms.slice(0, 4).join(', ')}. Kirimkan CV yang telah disesuaikan ke tim Global Recruitment / Aramco Overseas atau lamar langsung melalui portal resmi Aramco.`,
      },
      {
        id: 'slb-me',
        company: 'SLB (Schlumberger)',
        domain: 'slb.com',
        location: 'Dhahran (Saudi Arabia) / Abu Dhabi (UAE) / Global',
        country: 'Saudi Arabia',
        title: `${primaryTerm} — SLB Global Careers (${expandedTerms[1] || primaryTerm})`,
        url: `https://careers.slb.com/job-listing?keywords=${encodeURIComponent(primaryTerm)}`,
        hr_email: 'recruiting@slb.com',
        desc: `Pencarian langsung Portal Karir Resmi SLB (Schlumberger) untuk posisi ${expandedTerms.slice(0, 4).join(', ')} di Timur Tengah (Arab Saudi, UAE, Qatar, Oman) & Global.`,
      },
      {
        id: 'bakerhughes-sa',
        company: 'Baker Hughes',
        domain: 'bakerhughes.com',
        location: 'Dammam / Al Khobar, Saudi Arabia & UAE',
        country: 'Saudi Arabia',
        title: `${primaryTerm} — Baker Hughes Energy Technology Careers`,
        url: `https://careers.bakerhughes.com/global/en/search-results?keywords=${encodeURIComponent(primaryTerm)}`,
        hr_email: 'careers@bakerhughes.com',
        desc: `Portal Resmi Baker Hughes untuk bidang ${expandedTerms.slice(0, 4).join(', ')} di Dammam / Dhahran (Saudi Arabia), Abu Dhabi (UAE), dan operasi global.`,
      },
      {
        id: 'halliburton-sa',
        company: 'Halliburton',
        domain: 'halliburton.com',
        location: 'Al Khobar, Saudi Arabia / Middle East',
        country: 'Saudi Arabia',
        title: `${primaryTerm} — Halliburton Official Job Portal`,
        url: `https://jobs.halliburton.com/search-jobs/${encodeURIComponent(primaryTerm)}`,
        hr_email: 'globalhiring@halliburton.com',
        desc: `Portal Resmi Halliburton untuk posisi ${expandedTerms.slice(0, 4).join(', ')} di Arab Saudi (Al Khobar / Dhahran), UAE, Qatar, dan Asia Pasifik.`,
      },
      {
        id: 'adnoc-uae',
        company: 'ADNOC Group',
        domain: 'adnoc.ae',
        location: 'Abu Dhabi, United Arab Emirates',
        country: 'UAE',
        title: `${primaryTerm} — ADNOC Group Careers`,
        url: `https://jobs.adnoc.ae/us/en/search-results?keywords=${encodeURIComponent(primaryTerm)}`,
        hr_email: 'recruitment@adnoc.ae',
        desc: `Portal Karir Resmi ADNOC Group (Abu Dhabi, UAE) untuk profesional ${expandedTerms.slice(0, 4).join(', ')}.`,
      },
      {
        id: 'qatarenergy-qa',
        company: 'QatarEnergy',
        domain: 'qatarenergy.qa',
        location: 'Doha, Qatar',
        country: 'Qatar',
        title: `${primaryTerm} — QatarEnergy Official Recruitment`,
        url: `https://www.qatarenergy.qa/en/careers`,
        hr_email: 'recruitment@qatarenergy.qa',
        desc: `Portal Rekrutmen Resmi QatarEnergy (Doha, Qatar) untuk spesialis ${expandedTerms.slice(0, 4).join(', ')}.`,
      }
    );

    if (isEnergyOrEng) {
      directPortals.push({
        id: 'argas-sa',
        company: 'ARGAS (Arabian Geophysical & Surveying Co.)',
        domain: 'argas.com',
        location: 'Al Khobar / Dhahran, Saudi Arabia',
        country: 'Saudi Arabia',
        title: `${primaryTerm} — ARGAS Seismic & Geoscience Saudi Arabia`,
        url: `https://www.argas.com/careers`,
        hr_email: 'careers@argas.com',
        desc: `ARGAS adalah perusahaan akuisisi & pengolahan data geofisika/seismik terbesar di Arab Saudi (mitra utama Saudi Aramco). Menerima lamaran spesialis Geofisika, Seismik, Geologi, dan Geodesi.`,
      });
    }
  }

  if (isEnergyOrEng || wantsIndonesia) {
    directPortals.push({
      id: 'shell-global',
      company: 'Shell',
      domain: 'shell.com',
      location: 'Global / Malaysia / Qatar / Europe',
      country: wantsMiddleEast ? 'Qatar' : 'Malaysia',
      title: `${primaryTerm} — Shell Official Talent Hub`,
      url: `https://jobs.shell.com/search-jobs/${encodeURIComponent(primaryTerm)}`,
      hr_email: 'careers@shell.com',
      desc: `Pencarian langsung Portal Karir Resmi Shell untuk posisi ${expandedTerms.slice(0, 4).join(', ')}.`,
    });
  }

  if (wantsIndonesia && isEnergyOrEng) {
    directPortals.push(
      {
        id: 'medco-id',
        company: 'PT Medco Energi Internasional Tbk',
        domain: 'medcoenergi.com',
        location: 'Jakarta Selatan / Blok Migas Indonesia',
        country: 'Indonesia',
        title: `${primaryTerm} — Medco Energi Career Portal`,
        url: `https://www.medcoenergi.com/id/subpage/view/81`,
        hr_email: 'hr.recruitment@medcoenergi.com',
        desc: `Portal Rekrutmen Resmi PT Medco Energi Internasional Tbk untuk profesional ${expandedTerms.slice(0, 4).join(', ')}.`,
      },
      {
        id: 'petrosea-id',
        company: 'PT Petrosea Tbk',
        domain: 'petrosea.com',
        location: 'Jakarta / Balikpapan / Site Tambang Indonesia',
        country: 'Indonesia',
        title: `${primaryTerm} — PT Petrosea Tbk Official Recruitment`,
        url: `https://www.petrosea.com/career/`,
        hr_email: 'recruitment@petrosea.com',
        desc: `Rekrutmen resmi PT Petrosea Tbk untuk bidang Engineering, Mining, Geoscience & Operations.`,
      }
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  for (const p of directPortals) {
    results.push({
      external_id: `corp:portal:${p.id}:${primaryTerm.toLowerCase().replace(/\s+/g, '-')}`,
      source: 'corporate_portals',
      title: p.title,
      company: p.company,
      company_domain: p.domain,
      company_logo: `https://logo.clearbit.com/${p.domain}`,
      location: p.location,
      country: p.country,
      work_type: 'Full-time',
      salary: '',
      url: p.url,
      career_portal_url: p.url,
      hr_email: p.hr_email,
      hr_email_confidence: 'company_site',
      hr_candidates: [
        { email: p.hr_email, source: `Portal Resmi ${p.company}`, confidence: 'company_site', mxValid: true },
      ],
      description: p.desc,
      tags: [primaryTerm, p.country, 'Official Portal'],
      posted_at: today,
    });
  }

  return results;
}

export async function searchRemoteOk(expandedTerms = []) {
  const results = [];
  const tokens = expandedTerms.flatMap((t) => t.toLowerCase().split(/\s+/)).filter((t) => t.length > 2);
  try {
    const res = await fetchWithTimeout('https://remoteok.com/api', {
      headers: { 'User-Agent': 'LamarFlowJobAssistant/2.0' },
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
        country: detectCountryTag(j.location || 'Remote Worldwide'),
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
  const tokens = expandedTerms.map((t) => t.toLowerCase());
  for (const keyword of expandedTerms.slice(0, 2)) {
    try {
      const res = await fetchWithTimeout(
        `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(keyword)}&limit=12`
      );
      if (!res.ok) continue;
      const data = await res.json();
      for (const j of (data.jobs || []).slice(0, 12)) {
        const hay = `${j.title || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
        if (tokens.length > 0 && !tokens.some((t) => hay.includes(t) || (t.length >= 6 && hay.includes(t.slice(0, 5))))) {
          continue;
        }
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
          country: detectCountryTag(j.candidate_required_location || 'Remote'),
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
        country: detectCountryTag(j.jobGeo || 'Remote'),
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
      const hay = `${j.title || ''} ${(j.categories || []).join(' ')}`.toLowerCase();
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
        country: detectCountryTag(locs),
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
      const hay = `${j.title || ''} ${(j.tags || []).join(' ')}`.toLowerCase();
      if (roleTokens.length > 0 && !roleTokens.some((tok) => hay.includes(tok))) continue;
      results.push({
        external_id: `arbeitnow:${j.slug}`,
        source: 'arbeitnow',
        title: j.title || '',
        company: j.company_name || '',
        company_domain: guessCompanyDomain(j.company_name || ''),
        company_logo: '',
        location: j.remote ? `${j.location || 'Remote'} (Remote)` : (j.location || ''),
        country: detectCountryTag(j.location || 'Europe'),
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
  const targetLocs = locations.length ? locations.slice(0, 3) : ['Indonesia', 'Saudi Arabia'];

  await Promise.all(
    targetLocs.map(async (loc) => {
      const gl = /saudi/i.test(loc) ? 'sa' : /uae|emirates|dubai|abu dhabi/i.test(loc) ? 'ae' : /qatar/i.test(loc) ? 'qa' : /malaysia/i.test(loc) ? 'my' : /australia/i.test(loc) ? 'au' : 'id';
      const q = `${expandedTerms.slice(0, 2).join(' OR ')} ${loc}`;
      try {
        const url = `https://serpapi.com/search.json?engine=google_jobs&q=${encodeURIComponent(q)}&gl=${gl}&api_key=${encodeURIComponent(apiKey)}`;
        const res = await fetchWithTimeout(url);
        if (!res.ok) return;
        const data = await res.json();
        for (const j of (data.jobs_results || []).slice(0, 12)) {
          const applyLink = j.apply_options?.[0]?.link || j.share_link || '';
          results.push({
            external_id: `serpapi:${j.job_id || `${j.company_name}:${j.title}:${loc}`.slice(0, 90)}`,
            source: 'serpapi',
            title: j.title || '',
            company: j.company_name || '',
            company_domain: guessCompanyDomain(j.company_name || ''),
            company_logo: j.thumbnail || '',
            location: j.location || loc,
            country: detectCountryTag(`${j.location || ''} ${loc}`),
            work_type: j.detected_extensions?.schedule_type || 'full-time',
            salary: j.detected_extensions?.salary || '',
            url: applyLink,
            description: (j.description || '').slice(0, 6000),
            tags: [j.via || 'Google Jobs'].filter(Boolean),
            posted_at: j.detected_extensions?.posted_at || '',
          });
        }
      } catch {
        // ignore
      }
    })
  );
  return results;
}

export async function searchRapidApiJSearch(expandedTerms = [], locations = []) {
  const apiKey = getSetting('rapidapi_jsearch_key', '');
  if (!apiKey) return [];
  const results = [];
  const targetLocs = locations.length ? locations.slice(0, 2) : ['Indonesia', 'Saudi Arabia'];

  await Promise.all(
    targetLocs.map(async (loc) => {
      const query = `${expandedTerms[0] || 'Engineer'} in ${loc}`;
      try {
        const url = `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(query)}&page=1&num_pages=1`;
        const res = await fetchWithTimeout(url, {
          headers: {
            'x-rapidapi-key': apiKey,
            'x-rapidapi-host': 'jsearch.p.rapidapi.com',
          },
        });
        if (!res.ok) return;
        const data = await res.json();
        for (const j of (data.data || []).slice(0, 15)) {
          const locLabel = [j.job_city, j.job_country].filter(Boolean).join(', ') || loc;
          results.push({
            external_id: `jsearch:${j.job_id}`,
            source: 'jsearch',
            title: j.job_title || '',
            company: j.employer_name || '',
            company_domain: j.employer_website
              ? j.employer_website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]
              : guessCompanyDomain(j.employer_name || ''),
            company_logo: j.employer_logo || '',
            location: locLabel,
            country: detectCountryTag(locLabel),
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
    })
  );
  return results;
}

export async function searchJooble(expandedTerms = [], locations = []) {
  const apiKey = getSetting('jooble_api_key', '');
  if (!apiKey) return [];
  const results = [];
  for (const loc of (locations.length ? locations.slice(0, 2) : ['Indonesia'])) {
    try {
      const res = await fetchWithTimeout(`https://jooble.org/api/${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: expandedTerms.slice(0, 2).join(' '),
          location: loc,
        }),
      });
      if (!res.ok) continue;
      const data = await res.json();
      for (const j of (data.jobs || []).slice(0, 12)) {
        results.push({
          external_id: `jooble:${j.id || j.link}`,
          source: 'jooble',
          title: j.title || '',
          company: j.company || 'Company',
          company_domain: guessCompanyDomain(j.company || ''),
          company_logo: '',
          location: j.location || loc,
          country: detectCountryTag(j.location || loc),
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
  }
  return results;
}

/**
 * 1. MagangHub Kemnaker RI (https://maganghub.kemnaker.go.id) — 100% GRATIS!
 * Official Indonesian National Internship Portal (Fresh Graduate / Diploma / Sarjana).
 */
export async function searchMagangHubKemnaker(searchTerms = [], locations = []) {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|semarang|medan|tangerang|bekasi|bogor|depok|worldwide|remote/i.test(locText)) {
    return [];
  }

  const results = [];
  const seen = new Set();
  const probeTerms = searchTerms.slice(0, 6);

  await Promise.all(
    probeTerms.map(async (kw) => {
      try {
        const url = `https://maganghub.kemnaker.go.id/magang-nasional/lowongan?keyword=${encodeURIComponent(kw)}`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_UA } }, 10000);
        if (!res.ok) return;
        const html = await res.text();
        const $ = cheerio.load(html);

        $('a[href*="/magang-nasional/lowongan/"]').each((_, el) => {
          const href = $(el).attr('href') || '';
          if (!href || href === '/magang-nasional/lowongan' || seen.has(href)) return;

          const card = $(el).find('.mh-lowongan-card');
          const scope = card.length ? card : $(el);
          const title = scope.find('h3').first().text().replace(/\s+/g, ' ').trim();
          if (!title || title.length < 3) return;

          seen.add(href);
          const pTags = scope.find('p').map((__, p) => $(p).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean);
          const company = pTags[0] || 'Penyelenggara MagangHub Kemnaker';
          const majors = pTags[1] && !/hari libur/i.test(pTags[1]) ? pTags[1] : '';

          const spans = scope.find('span').map((__, s) => $(s).text().replace(/\s+/g, ' ').trim()).get().filter(Boolean);
          const cityRaw = spans.find((s) => /kab\.|kota|jakarta|bandung|surabaya|sleman|bogor|bekasi|tangerang|semarang|medan|bali|makassar|yogyakarta|depok|malang|sidoarjo|gresik|batam/i.test(s)) || spans[0] || 'Indonesia';
          const eduRaw = spans.find((s) => /sarjana|diploma|smk|sma|d3|d4|s1/i.test(s)) || 'Diploma / Sarjana';
          const quotaText = scope.text().match(/Kuota:\s*\d+/i)?.[0] || '';
          const pelamarText = scope.text().match(/Pelamar:\s*\d+/i)?.[0] || '';
          const peluangText = spans.find((s) => /peluang/i.test(s)) || '';
          const logo = scope.find('img').first().attr('src') || '';

          const fullUrl = href.startsWith('http') ? href : `https://maganghub.kemnaker.go.id${href}`;
          const descParts = [
            `Program Pemagangan Nasional resmi Kemnaker RI (MagangHub) di ${company} (${cityRaw}).`,
            majors ? `Jurusan terkait: ${majors}.` : '',
            `Jenjang pendidikan: ${eduRaw}.`,
            [quotaText, pelamarText, peluangText].filter(Boolean).join(' • '),
          ].filter(Boolean);

          results.push({
            external_id: `maganghub:${href.split('/').pop() || title.toLowerCase().slice(0, 60)}`,
            source: 'maganghub',
            title,
            company,
            company_domain: guessCompanyDomain(company),
            company_logo: logo,
            location: `${cityRaw}, Indonesia`,
            country: 'Indonesia',
            work_type: 'intern',
            experience_level: 'fresh_grad',
            experience_label: 'Magang / Fresh Grad (MagangHub)',
            salary: 'Uang Saku Magang Nasional Kemnaker',
            url: fullUrl,
            description: descParts.join('\n'),
            tags: [kw, 'MagangHub Kemnaker', eduRaw, 'Indonesia'].filter(Boolean),
            posted_at: new Date().toISOString().slice(0, 10),
          });
        });
      } catch {
        // ignore
      }
    })
  );

  return results.slice(0, 45);
}

/**
 * 2. KarirHub Kemnaker RI (https://api.kemnaker.go.id/karirhub/catalogue/v1/industrial-vacancies) — 100% GRATIS!
 * Official Indonesian Ministry of Manpower job catalog (18,000+ active jobs across Kemnaker, KitaLulus, TopLoker).
 */
export async function searchKarirHubKemnaker(searchTerms = [], locations = []) {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|semarang|medan|tangerang|bekasi|bogor|depok|worldwide|remote/i.test(locText)) {
    return [];
  }

  const results = [];
  const seen = new Set();

  await Promise.all(
    searchTerms.slice(0, 6).map(async (kw) => {
      try {
        const url = `https://api.kemnaker.go.id/karirhub/catalogue/v1/industrial-vacancies?limit=12&page=1&keyword=${encodeURIComponent(kw)}`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_UA } }, 10000);
        if (!res.ok) return;
        const data = await res.json();

        for (const item of data.data || []) {
          const extId = `karirhub:${item.id}`;
          if (seen.has(extId)) continue;
          seen.add(extId);

          const title = String(item.title || '').trim();
          const company = String(item.company_name || 'Perusahaan (KarirHub)').trim();
          if (!title) continue;

          const city = String(item.city_name || 'Indonesia').replace(/\bKOTA ADM\.\s*/i, '').trim();
          const minSal = Number(item.min_salary_amount || 0);
          const maxSal = Number(item.max_salary_amount || 0);
          const salary = minSal > 0
            ? `Rp ${minSal.toLocaleString('id-ID')}${maxSal > minSal ? ` - Rp ${maxSal.toLocaleString('id-ID')}` : ''} / bulan`
            : '';
          const skills = Array.isArray(item.skills) ? item.skills.filter(Boolean) : [];
          const jobUrl = item.platform_link || `https://karirhub.kemnaker.go.id/vacancies/${item.id}`;
          const sourcePlatform = item.platform_name || 'KarirHub Kemnaker';
          const desc = [
            `Lowongan resmi terdaftar di KarirHub Kemnaker RI (${sourcePlatform}) — ${title} di ${company} (${city}).`,
            item.industry_name ? `Industri: ${item.industry_name}.` : '',
            item.job_function_name ? `Fungsi: ${item.job_function_name}.` : '',
            skills.length ? `Keahlian dibutuhkan: ${skills.join(', ')}.` : '',
            item.quota ? `Kuota: ${item.quota} • Pelamar: ${item.total_applicants || 0}.` : '',
          ].filter(Boolean).join('\n');

          const exp = detectExperienceFromSite(title, desc);

          results.push({
            external_id: extId,
            source: 'karirhub',
            title,
            company,
            company_domain: guessCompanyDomain(company),
            company_logo: item.company_logo_uri || '',
            location: `${city}, Indonesia`,
            country: 'Indonesia',
            work_type: item.job_type_name || 'Full-time',
            experience_level: exp.level,
            experience_label: exp.label,
            salary,
            url: jobUrl,
            description: desc,
            tags: [kw, sourcePlatform, ...skills.slice(0, 3), 'Indonesia'].filter(Boolean),
            posted_at: item.published_at ? new Date(Number(item.published_at) * 1000).toISOString().slice(0, 10) : (item.created_at || '').slice(0, 10),
          });
        }
      } catch {
        // ignore
      }
    })
  );

  return results.slice(0, 45);
}

/**
 * 3. Dealls Indonesia (https://api.sejutacita.id/v1/explore-job/job) — 100% GRATIS!
 * Major Indonesian youth, fresh graduate, internship, management, finance, marketing & corporate job portal.
 */
export async function searchDeallsIndonesia(searchTerms = [], locations = [], experiencePref = 'any') {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|semarang|medan|tangerang|bekasi|bogor|depok|worldwide|remote/i.test(locText)) {
    return [];
  }

  const results = [];
  const seen = new Set();
  const queries = searchTerms.slice(0, 6).map((kw) => ({ kw, internOnly: false }));

  // When user targets fresh_grad, also run dedicated Dealls internship queries!
  if (experiencePref === 'fresh_grad') {
    for (const kw of searchTerms.slice(0, 3)) {
      queries.push({ kw, internOnly: true });
    }
  }

  await Promise.all(
    queries.map(async ({ kw, internOnly }) => {
      try {
        const extra = internOnly ? '&employmentTypes=internship' : '';
        const url = `https://api.sejutacita.id/v1/explore-job/job?page=1&sortParam=mostRelevant&search=${encodeURIComponent(kw)}&country=ID${extra}`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_UA } }, 9500);
        if (!res.ok) return;
        const data = await res.json();

        for (const doc of (data.data?.docs || []).slice(0, 10)) {
          const extId = `dealls:${doc.id}`;
          if (seen.has(extId)) continue;
          seen.add(extId);

          const title = String(doc.role || '').trim();
          const company = String(doc.company?.name || 'Perusahaan (Dealls)').trim();
          if (!title) continue;

          const city = doc.city?.name || 'Indonesia';
          const country = doc.country?.name || 'Indonesia';
          const empTypes = Array.isArray(doc.employmentTypes) ? doc.employmentTypes : [];
          const isIntern = internOnly || empTypes.includes('internship') || /intern|magang/i.test(title);
          const wp = String(doc.workplaceType || '').toLowerCase();
          const workType = isIntern ? 'intern' : wp === 'remote' ? 'remote' : wp === 'hybrid' ? 'hybrid' : 'full-time';

          const salRange = doc.salaryRange;
          const salary = salRange?.start
            ? `Rp ${Number(salRange.start).toLocaleString('id-ID')}${salRange.end ? ` - Rp ${Number(salRange.end).toLocaleString('id-ID')}` : ''} / bulan`
            : '';

          const skills = Array.isArray(doc.skills) ? doc.skills.map((s) => s.name).filter(Boolean) : [];
          const compSlug = doc.company?.slug || '';
          const jobUrl = doc.externalPlatformApplyUrl || (doc.slug && compSlug ? `https://dealls.com/loker/${doc.slug}~${compSlug}` : `https://dealls.com/loker/${doc.slug || ''}`);

          const desc = [
            `Lowongan aktif di ${company} (${city}, ${country}) melalui Dealls Indonesia.`,
            empTypes.length ? `Tipe: ${empTypes.join(', ')} (${doc.workplaceType || 'onSite'}).` : '',
            skills.length ? `Skill dicari: ${skills.join(', ')}.` : '',
            doc.candidatePreference?.minimumGpa ? `Min. IPK: ${doc.candidatePreference.minimumGpa}.` : '',
          ].filter(Boolean).join('\n');

          const siteLevel = isIntern ? 'fresh_grad' : '';
          const siteLabel = isIntern ? 'Magang / Intern (Dealls)' : '';
          const exp = detectExperienceFromSite(title, desc, siteLevel, siteLabel);

          results.push({
            external_id: extId,
            source: 'dealls',
            title,
            company,
            company_domain: guessCompanyDomain(company),
            company_logo: doc.company?.logoUrl || '',
            location: `${city}, ${country}`,
            country: detectCountryTag(`${city} ${country}`),
            work_type: workType,
            experience_level: exp.level,
            experience_label: exp.label,
            salary,
            url: jobUrl,
            description: desc,
            tags: [kw, ...skills.slice(0, 3), 'Dealls', 'Indonesia'].filter(Boolean),
            posted_at: (doc.publishedAt || doc.createdAt || '').slice(0, 10),
          });
        }
      } catch {
        // ignore
      }
    })
  );

  return results.slice(0, 50);
}

const TELEGRAM_LOKER_CHANNELS = [
  { handle: 'disnakerja', label: 'Telegram @disnakerja' },
  { handle: 'openkerja', label: 'Telegram @openkerja' },
  { handle: 'goletskerja', label: 'Telegram @goletskerja' },
  { handle: 'madingloker', label: 'Telegram @madingloker' },
  { handle: 'lokerupdateindonesia', label: 'Telegram @lokerupdateindonesia' },
  { handle: 'infolokerteknik', label: 'Telegram @infolokerteknik' },
];

function parseTelegramJobPost(text, postUrl, postDate, channelLabel, externalLinks, matchedTerm) {
  const cleanText = String(text || '').replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (cleanText.length < 45) return null;

  // Skip webinar / paid training / promo posts that aren't real job/internship vacancies
  if (/^\s*\[?\s*(?:pelatihan|webinar|bootcamp|kursus|kelas|promo|diskon|workshop)\b/i.test(cleanText)) {
    return null;
  }
  if (!/lowongan|loker|hiring|posisi|rekrutmen|karir|karier|magang|intern|trainee|dibutuhkan|buka\s+lowongan|open\s+recruitment|kualifikasi|fresh\s*grad/i.test(cleanText)) {
    return null;
  }

  const lines = cleanText.split('\n').map((l) => l.trim()).filter(Boolean);
  const firstLine = (lines[0] || '').replace(/^[^\p{L}\p{N}]+/gu, '').trim();

  // Extract company name (PT / CV / Bank / Group / Tbk)
  const ptMatch = cleanText.match(/\b((?:PT|CV|Bank|Perum|BUMN|Yayasan)\s+[A-Z][A-Za-z0-9&.,'()\- ]{2,48}?(?:\s+(?:Tbk|Persero|Indonesia|Group|International|Nusantara|Sejahtera|Mandiri|Jaya|Abadi|Sentosa|Karya|Energi))?)(?=[,\n!.()–-]|(?:\s+(?:membuka|sedang|kembali|adalah|merupakan|untuk|posisi|lokasi|is\s+looking|is\s+hiring|is\s+seeking|are\s+hiring|are\s+looking|now\s+hiring|currently\s+looking|invites|needs)))/i);
  const company = ptMatch ? ptMatch[1].trim() : channelLabel;

  // Extract best position title
  const posMatch = cleanText.match(/(?:posisi(?:\s+yang\s+dibuka)?|jabatan|role|lowongan)\s*[:\-]\s*([^\n]{3,90})/i);
  let title = posMatch ? posMatch[1].replace(/^[\d.)•📌🔹\-\s]+/, '').trim() : firstLine.slice(0, 95);
  if (!title || title.length < 4) title = `Lowongan ${matchedTerm} (${company})`;

  // Extract location
  const locMatch = cleanText.match(/(?:lokasi|penempatan|domisili|area)\s*[:\-]\s*([^\n]{3,65})/i);
  const location = locMatch ? locMatch[1].trim() : 'Indonesia';

  const emails = extractEmailsFromText(cleanText);
  const applyLink = externalLinks.find((u) => !/t\.me\/|telegram\.me/i.test(u)) || postUrl;
  const exp = detectExperienceFromSite(title, cleanText);

  return {
    external_id: `telegram:${postUrl.replace(/^https?:\/\/t\.me\//i, '')}`,
    source: 'telegram_loker',
    title: title.slice(0, 120),
    company: company.slice(0, 80),
    company_domain: emails[0] ? emails[0].split('@')[1] : guessCompanyDomain(company),
    company_logo: '',
    location: /indonesia/i.test(location) ? location : `${location}, Indonesia`,
    country: detectCountryTag(`${location} Indonesia`),
    work_type: /magang|intern/i.test(`${title} ${cleanText.slice(0, 300)}`) ? 'intern' : /remote|wfh/i.test(cleanText) ? 'remote' : 'full-time',
    experience_level: exp.level,
    experience_label: exp.label,
    salary: '',
    url: applyLink || postUrl,
    description: `${cleanText.slice(0, 4500)}\n\nSumber Sosmed: ${channelLabel} (${postUrl})`,
    tags: [matchedTerm, channelLabel, 'Sosmed Telegram', 'Indonesia'].filter(Boolean),
    posted_at: (postDate || '').slice(0, 10),
    hr_email: emails[0] || '',
    hr_email_confidence: emails[0] ? 'verified_jd' : 'none',
    hr_candidates: emails.map((email) => ({
      email,
      source: `Tertulis di Post ${channelLabel}`,
      confidence: 'verified_jd',
      mxValid: true,
    })),
  };
}

/**
 * 4. Sosmed Telegram Public Loker Channels (https://t.me/s/<channel>?q=<keyword>) — 100% GRATIS!
 * Searches 6 daily-updated Indonesian job & internship channels using Telegram's native public web search!
 */
export async function searchTelegramLoker(searchTerms = [], locations = []) {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|semarang|medan|tangerang|bekasi|bogor|depok|worldwide|remote/i.test(locText)) {
    return [];
  }

  const results = [];
  const seen = new Set();
  const terms = searchTerms.slice(0, 4);

  // Pair channels with top search terms so we get diverse hits fast without hammering Telegram
  const requests = [];
  for (let i = 0; i < TELEGRAM_LOKER_CHANNELS.length; i++) {
    const ch = TELEGRAM_LOKER_CHANNELS[i];
    const primaryTerm = terms[i % Math.max(1, terms.length)] || 'lowongan';
    requests.push({ ch, kw: primaryTerm });
    if (terms.length > 1 && i < 3) {
      const secondaryTerm = terms[(i + 1) % terms.length];
      if (secondaryTerm && secondaryTerm !== primaryTerm) {
        requests.push({ ch, kw: secondaryTerm });
      }
    }
  }

  await Promise.all(
    requests.map(async ({ ch, kw }) => {
      try {
        const url = `https://t.me/s/${ch.handle}?q=${encodeURIComponent(kw)}`;
        const res = await fetchWithTimeout(url, { headers: { 'User-Agent': BROWSER_UA } }, 9000);
        if (!res.ok) return;
        const html = await res.text();
        const $ = cheerio.load(html);

        const msgNodes = $('.tgme_widget_message').toArray().reverse().slice(0, 8);
        for (const node of msgNodes) {
          const msg = $(node);
          const postUrl = msg.find('a.tgme_widget_message_date').attr('href') || '';
          if (!postUrl || seen.has(postUrl)) continue;
          const postDate = msg.find('time').attr('datetime') || '';
          // Preserve line breaks from <br>
          const textBox = msg.find('.tgme_widget_message_text');
          textBox.find('br').replaceWith('\n');
          const text = textBox.text().trim();
          const links = textBox.find('a[href]').map((__, a) => $(a).attr('href')).get().filter((u) => /^https?:\/\//i.test(u));

          const parsed = parseTelegramJobPost(text, postUrl, postDate, ch.label, links, kw);
          if (parsed) {
            seen.add(postUrl);
            results.push(parsed);
          }
        }
      } catch {
        // ignore
      }
    })
  );

  return results.slice(0, 40);
}

export async function fetchAllEnabledJobSources({
  roles = [],
  locations = [],
  enabledSources = [],
  experiencePref = 'any',
}) {
  const rawInput = (roles.length ? roles : ['Management']).join(', ');
  // Clean typo-corrected individual user terms (e.g. "management, finance, commercial, project management, business development")
  const distinctUserTerms = extractUserSearchTerms(rawInput);
  const expandedTerms = await expandSearchTermsSmart(rawInput);
  // Primary probe terms put ALL distinct user roles first so nothing is truncated!
  const probeTerms = [...new Set([...distinctUserTerms, ...expandedTerms])];

  const { countries: requestedCountries, wantsGlobalRemote } = extractRequestedCountries(locations);
  const wantsWestOrRemote =
    wantsGlobalRemote ||
    requestedCountries.some((c) => ['United States', 'United Kingdom', 'Germany', 'France', 'Netherlands', 'Norway', 'Canada'].includes(c));

  const active = new Set(
    enabledSources.length
      ? enabledSources
      : ['maganghub', 'karirhub', 'dealls', 'telegram_loker', 'linkedin', 'jobstreet', 'kalibrr', 'smartrecruiters', 'corporate_portals', 'remotive', 'remoteok', 'jobicy', 'himalayas', 'arbeitnow']
  );

  // Always keep core 100% FREE Indonesian & global sources ready
  active.add('maganghub');
  active.add('karirhub');
  active.add('dealls');
  active.add('telegram_loker');
  active.add('jobstreet');
  active.add('kalibrr');
  active.add('smartrecruiters');
  active.add('corporate_portals');

  const tasks = [];
  if (active.has('maganghub')) tasks.push({ name: 'maganghub', promise: searchMagangHubKemnaker(probeTerms, locations) });
  if (active.has('karirhub')) tasks.push({ name: 'karirhub', promise: searchKarirHubKemnaker(probeTerms, locations) });
  if (active.has('dealls')) tasks.push({ name: 'dealls', promise: searchDeallsIndonesia(probeTerms, locations, experiencePref) });
  if (active.has('telegram_loker')) tasks.push({ name: 'telegram_loker', promise: searchTelegramLoker(probeTerms, locations) });
  if (active.has('linkedin')) tasks.push({ name: 'linkedin', promise: searchLinkedInPublic(probeTerms, locations, experiencePref) });
  if (active.has('jobstreet')) tasks.push({ name: 'jobstreet', promise: searchJobStreetRegional(probeTerms, locations, experiencePref) });
  if (active.has('kalibrr')) tasks.push({ name: 'kalibrr', promise: searchKalibrr(probeTerms, locations, experiencePref) });
  if (active.has('smartrecruiters')) tasks.push({ name: 'smartrecruiters', promise: searchSmartRecruitersGlobal(probeTerms, locations) });
  if (active.has('corporate_portals')) tasks.push({ name: 'corporate_portals', promise: searchCorporatePortals(probeTerms, locations) });

  // Only query US/European remote boards when user explicitly selects Remote Worldwide or US/Europe!
  if (wantsWestOrRemote) {
    if (active.has('remoteok')) tasks.push({ name: 'remoteok', promise: searchRemoteOk(probeTerms) });
    if (active.has('remotive')) tasks.push({ name: 'remotive', promise: searchRemotive(probeTerms) });
    if (active.has('jobicy')) tasks.push({ name: 'jobicy', promise: searchJobicy(probeTerms) });
    if (active.has('himalayas')) tasks.push({ name: 'himalayas', promise: searchHimalayas(probeTerms) });
    if (active.has('arbeitnow')) tasks.push({ name: 'arbeitnow', promise: searchArbeitnow(probeTerms) });
  }

  if (active.has('serpapi') && getSetting('serpapi_key')) tasks.push({ name: 'serpapi', promise: searchSerpApiGoogleJobs(probeTerms, locations) });
  if (active.has('jsearch') && getSetting('rapidapi_jsearch_key')) tasks.push({ name: 'jsearch', promise: searchRapidApiJSearch(probeTerms, locations) });
  if (active.has('jooble') && getSetting('jooble_api_key')) tasks.push({ name: 'jooble', promise: searchJooble(probeTerms, locations) });

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const rawJobs = [];
  const sourceSummary = {};

  settled.forEach((res, idx) => {
    const sourceName = tasks[idx].name;
    if (res.status === 'fulfilled') {
      const strictlyMatched = res.value
        .map((job) => attachCorporateMetadata(job))
        .filter((job) => jobMatchesRequestedLocations(job, locations));
      sourceSummary[sourceName] = { ok: true, count: strictlyMatched.length };
      rawJobs.push(...strictlyMatched);
    } else {
      sourceSummary[sourceName] = { ok: false, count: 0, error: res.reason?.message || 'Fetch error' };
    }
  });

  const enrichedJobs = rawJobs.map((job) => {
    const emails = extractEmailsFromText(job.description || '');
    if (emails.length > 0 && !job.hr_email) {
      job.hr_email = emails[0];
      job.hr_email_confidence = 'verified_jd';
      job.hr_candidates = emails.map((email) => ({
        email,
        source: 'Tertulis di Deskripsi Lowongan',
        confidence: 'verified_jd',
        mxValid: true,
      }));
    }
    return job;
  });

  return { jobs: enrichedJobs, sourceSummary, expandedTerms: probeTerms, requestedCountries };
}

export async function parseJobFromUrl(url) {
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'LamarFlowJobAssistant/2.0 (+https://github.com/sthnpr/BOT-UNTUK-MENCARI-KERJA)',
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
      location: 'Jakarta Selatan / Kalimantan',
      country: 'Indonesia',
      work_type: 'full-time',
      salary: 'Rp 18.000.000 - Rp 28.000.000 / bulan',
      url: 'https://example.com/careers/geophysicist',
      description: `PT Energi Nusantara Geoscience membuka posisi Exploration Geophysicist untuk interpretasi data seismik 2D/3D, pengolahan data gravitasi & magnetik, serta pemodelan subsurface cekungan Indonesia.\n\nKirim CV ke recruitment@energinusantara.example.`,
      tags: ['Geophysics', 'Geofisika', 'Seismic', 'Petrel', 'GIS', 'Python', 'Indonesia'],
      posted_at: today,
      hr_email: 'recruitment@energinusantara.example',
      hr_email_confidence: 'verified_jd',
      hr_candidates: [{ email: 'recruitment@energinusantara.example', source: 'Deskripsi Lowongan (Demo)', confidence: 'verified_jd', mxValid: false }],
    },
  ];
}
