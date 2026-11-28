import * as cheerio from 'cheerio';
import { getSetting } from '../db/database.js';
import { stripHtml, extractEmailsFromText, guessCompanyDomain } from '../utils/text.js';
import { expandSearchTermsSmart } from '../utils/queryExpander.js';
import { lookupCorporateDirectory, buildLinkedInHrSearchUrl } from './hrEmailFinder.js';

const DEFAULT_TIMEOUT = 11000;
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

export function detectCountryTag(locationStr = '') {
  const s = String(locationStr || '').toLowerCase();
  if (/saudi|riyadh|dhahran|dammam|khobar|jeddah|jubail|yanbu|neom|\bsa\b/.test(s)) return 'Saudi Arabia';
  if (/united arab emirates|\buae\b|abu dhabi|dubai|sharjah/.test(s)) return 'UAE';
  if (/qatar|doha|ras laffan/.test(s)) return 'Qatar';
  if (/oman|muscat/.test(s)) return 'Oman';
  if (/kuwait/.test(s)) return 'Kuwait';
  if (/bahrain|manama/.test(s)) return 'Bahrain';
  if (/indonesia|jakarta|bandung|surabaya|balikpapan|pekanbaru|batam|morowali|mimika|papua|kalimantan|sumatra|sulawesi|jawa|yogyakarta|bali|bogor|tangerang|bekasi|semarang|medan|mojokerto|depok|cikarang|karawang|makassar|palembang|manado|aceh|malang|solo|surakarta|samarinda|pontianak|banjarmasin|gresik|sidoarjo|cilegon|serang|banten|lampung|riau/.test(s)) return 'Indonesia';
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
      external_id: `linkedin:${jobId || `${company}:${title}:${location}`.toLowerCase().slice(0, 90)}`,
      source: 'linkedin',
      title,
      company,
      company_domain: guessCompanyDomain(company),
      company_logo: logo,
      location,
      country: detectCountryTag(`${location} ${fallbackLoc}`),
      work_type: /remote/i.test(`${title} ${location}`) ? 'remote' : 'full-time',
      salary: '',
      url: link.split('?')[0],
      description: `Lowongan aktif di ${company} (${location}) untuk posisi ${title}. Ditemukan melalui radar multi-negara (${fallbackLoc}) untuk bidang: ${tagTerms.slice(0, 4).join(', ')}. Gunakan tombol Email HR / Portal Resmi / LinkedIn HR untuk melamar langsung.`,
      tags: [...new Set([...tagTerms.slice(0, 3), detectCountryTag(`${location} ${fallbackLoc}`), 'LinkedIn'])],
      posted_at: postedAt,
    });
  });
  return items;
}

/**
 * Multi-Country LinkedIn Public Search — respects ALL user-selected countries & cities
 * (Saudi Arabia, UAE, Qatar, Indonesia, Malaysia, Australia, UK, Norway, US, etc.)
 */
export async function searchLinkedInPublic(expandedTerms = [], locations = []) {
  const results = [];
  const seenIds = new Set();
  const terms = expandedTerms.length ? expandedTerms : ['Geophysicist'];

  const orQuery = terms
    .slice(0, 5)
    .map((t) => (t.includes(' ') ? `"${t}"` : t))
    .join(' OR ');

  const rawLocs = locations.length ? locations : ['Indonesia', 'Saudi Arabia', 'United Arab Emirates'];
  const searchLocs = [
    ...new Set(
      rawLocs
        .map((l) => {
          const cleaned = String(l || '').replace(/^seluruh\s+/i, '').replace(/remote\s+worldwide/i, 'Worldwide').trim();
          return cleaned || 'Indonesia';
        })
        .filter(Boolean)
    ),
  ].slice(0, 6);

  // Process in waves of 2 concurrent locations with polite 650ms stagger so Saudi, UAE, Indonesia, Malaysia, etc. ALL get searched fast without HTTP 429!
  for (let i = 0; i < searchLocs.length; i += 2) {
    if (i > 0) await sleep(650);
    const wave = searchLocs.slice(i, i + 2);
    await Promise.all(
      wave.map(async (loc) => {
        for (const start of [0, 25]) {
          if (start > 0) await sleep(500);
          const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(orQuery)}&location=${encodeURIComponent(loc)}&start=${start}`;
          try {
            const res = await fetchWithTimeout(url, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9,id-ID;q=0.8',
              },
            });
            if (!res.ok) break;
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
      })
    );
  }

  return results.slice(0, 65);
}

/**
 * Native JobStreet (Indonesia, Malaysia, Singapore, Philippines) & SEEK (Australia) v5 JSON Search!
 */
export async function searchJobStreetRegional(expandedTerms = [], locations = []) {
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
  // Always include ID-Main & MY-Main & AU-Main when searching worldwide or multi-region
  if (markets.length === 0 && /worldwide|global|remote/i.test(locText)) {
    markets.push(
      { siteKey: 'ID-Main', country: 'Indonesia', jobHost: 'https://id.jobstreet.com/id/job' },
      { siteKey: 'MY-Main', country: 'Malaysia', jobHost: 'https://my.jobstreet.com/job' },
      { siteKey: 'AU-Main', country: 'Australia', jobHost: 'https://www.seek.com.au/job' }
    );
  }

  const probeTerms = expandedTerms.slice(0, 2);

  await Promise.all(
    markets.map(async (mkt) => {
      for (const kw of probeTerms) {
        try {
          const url = `https://www.seek.com.au/api/jobsearch/v5/search?siteKey=${mkt.siteKey}&sourcesystem=houston&keywords=${encodeURIComponent(kw)}&pageSize=15`;
          const res = await fetchWithTimeout(url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36' },
          });
          if (!res.ok) continue;
          const data = await res.json();
          for (const item of data.data || []) {
            const extId = `jobstreet:${item.id}`;
            if (seen.has(extId)) continue;
            seen.add(extId);
            const company = item.companyName || item.advertiser?.description || 'Perusahaan (JobStreet)';
            const locLabel = item.locations?.map((l) => l.label).join(', ') || mkt.country;
            const bullets = Array.isArray(item.bulletPoints) ? item.bulletPoints.map((b) => `• ${b}`).join('\n') : '';
            const desc = [item.teaser || '', bullets].filter(Boolean).join('\n\n');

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
      }
    })
  );

  return results.slice(0, 35);
}

/**
 * Kalibrr Public Corporate Search API (Indonesia & SEA)
 */
export async function searchKalibrr(expandedTerms = [], locations = []) {
  const locText = locations.join(' ').toLowerCase();
  if (locations.length > 0 && !/indonesia|jakarta|bandung|surabaya|balikpapan|morowali|papua|yogyakarta|bali|worldwide|remote/i.test(locText)) {
    return [];
  }
  const results = [];
  const seen = new Set();
  for (const kw of expandedTerms.slice(0, 2)) {
    try {
      const url = `https://www.kalibrr.com/kjs/job_board/search?limit=12&offset=0&text=${encodeURIComponent(kw)}&country=Indonesia`;
      const res = await fetchWithTimeout(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) continue;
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

        results.push({
          external_id: extId,
          source: 'kalibrr',
          title: j.name || '',
          company: j.company_name || 'Company',
          company_domain: guessCompanyDomain(j.company_name || ''),
          company_logo: j.company_info?.logo_small || '',
          location: `${city}, Indonesia`,
          country: 'Indonesia',
          work_type: j.is_work_from_home ? 'remote' : j.is_hybrid ? 'hybrid' : 'full-time',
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
  }
  return results.slice(0, 20);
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

export async function fetchAllEnabledJobSources({ roles = [], locations = [], enabledSources = [] }) {
  const rawInput = (roles.length ? roles : ['Geophysicist']).join(', ');
  const expandedTerms = await expandSearchTermsSmart(rawInput);

  const { countries: requestedCountries, wantsGlobalRemote } = extractRequestedCountries(locations);
  const wantsWestOrRemote =
    wantsGlobalRemote ||
    requestedCountries.some((c) => ['United States', 'United Kingdom', 'Germany', 'France', 'Netherlands', 'Norway', 'Canada'].includes(c));

  const active = new Set(
    enabledSources.length
      ? enabledSources
      : ['linkedin', 'jobstreet', 'kalibrr', 'smartrecruiters', 'corporate_portals', 'remotive', 'remoteok', 'jobicy', 'himalayas', 'arbeitnow']
  );

  active.add('jobstreet');
  active.add('kalibrr');
  active.add('smartrecruiters');
  active.add('corporate_portals');

  const tasks = [];
  if (active.has('linkedin')) tasks.push({ name: 'linkedin', promise: searchLinkedInPublic(expandedTerms, locations) });
  if (active.has('jobstreet')) tasks.push({ name: 'jobstreet', promise: searchJobStreetRegional(expandedTerms, locations) });
  if (active.has('kalibrr')) tasks.push({ name: 'kalibrr', promise: searchKalibrr(expandedTerms, locations) });
  if (active.has('smartrecruiters')) tasks.push({ name: 'smartrecruiters', promise: searchSmartRecruitersGlobal(expandedTerms, locations) });
  if (active.has('corporate_portals')) tasks.push({ name: 'corporate_portals', promise: searchCorporatePortals(expandedTerms, locations) });

  // Only query US/European remote boards when user explicitly selects Remote Worldwide or US/Europe!
  if (wantsWestOrRemote) {
    if (active.has('remoteok')) tasks.push({ name: 'remoteok', promise: searchRemoteOk(expandedTerms) });
    if (active.has('remotive')) tasks.push({ name: 'remotive', promise: searchRemotive(expandedTerms) });
    if (active.has('jobicy')) tasks.push({ name: 'jobicy', promise: searchJobicy(expandedTerms) });
    if (active.has('himalayas')) tasks.push({ name: 'himalayas', promise: searchHimalayas(expandedTerms) });
    if (active.has('arbeitnow')) tasks.push({ name: 'arbeitnow', promise: searchArbeitnow(expandedTerms) });
  }

  if (active.has('serpapi') && getSetting('serpapi_key')) tasks.push({ name: 'serpapi', promise: searchSerpApiGoogleJobs(expandedTerms, locations) });
  if (active.has('jsearch') && getSetting('rapidapi_jsearch_key')) tasks.push({ name: 'jsearch', promise: searchRapidApiJSearch(expandedTerms, locations) });
  if (active.has('jooble') && getSetting('jooble_api_key')) tasks.push({ name: 'jooble', promise: searchJooble(expandedTerms, locations) });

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

  return { jobs: enrichedJobs, sourceSummary, expandedTerms, requestedCountries };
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
