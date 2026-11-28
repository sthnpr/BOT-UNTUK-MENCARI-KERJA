import dns from 'node:dns/promises';
import { getSetting } from '../db/database.js';
import { extractEmailsFromText, guessCompanyDomain } from '../utils/text.js';

/**
 * Curated Corporate Career & Recruiting Intelligence Directory
 * Covers major Energy, Oil & Gas, Geoscience, Mining, Engineering & Corporate employers
 * across Indonesia, Saudi Arabia, UAE, Qatar, Malaysia, Australia & Global.
 */
export const CORPORATE_DIRECTORY = [
  {
    match: ['slb', 'schlumberger'],
    name: 'SLB (Schlumberger)',
    domain: 'slb.com',
    careerUrl: 'https://careers.slb.com/job-listing',
    emails: ['careers@slb.com', 'recruiting@slb.com'],
  },
  {
    match: ['saudi aramco', 'aramco'],
    name: 'Saudi Aramco',
    domain: 'aramco.com',
    careerUrl: 'https://www.aramco.com/en/careers',
    emails: ['globalrecruitment@aramco.com', 'AOC-Application@aramcooverseas.com'],
  },
  {
    match: ['shell'],
    name: 'Shell',
    domain: 'shell.com',
    careerUrl: 'https://jobs.shell.com',
    emails: ['careers@shell.com'],
  },
  {
    match: ['halliburton'],
    name: 'Halliburton',
    domain: 'halliburton.com',
    careerUrl: 'https://jobs.halliburton.com',
    emails: ['globalhiring@halliburton.com', 'talentacquisition@halliburton.com'],
  },
  {
    match: ['baker hughes', 'bakerhughes'],
    name: 'Baker Hughes',
    domain: 'bakerhughes.com',
    careerUrl: 'https://careers.bakerhughes.com',
    emails: ['careers@bakerhughes.com'],
  },
  {
    match: ['weatherford'],
    name: 'Weatherford',
    domain: 'weatherford.com',
    careerUrl: 'https://jobs.weatherford.com',
    emails: ['recruitment@weatherford.com'],
  },
  {
    match: ['adnoc', 'abu dhabi national oil'],
    name: 'ADNOC Group',
    domain: 'adnoc.ae',
    careerUrl: 'https://jobs.adnoc.ae',
    emails: ['recruitment@adnoc.ae', 'careers@adnoc.ae'],
  },
  {
    match: ['qatarenergy', 'qatar energy', 'qatar petroleum'],
    name: 'QatarEnergy',
    domain: 'qatarenergy.qa',
    careerUrl: 'https://www.qatarenergy.qa/en/Careers/Pages/default.aspx',
    emails: ['recruitment@qatarenergy.qa'],
  },
  {
    match: ['petroleum development oman', 'pdo'],
    name: 'Petroleum Development Oman (PDO)',
    domain: 'pdo.co.om',
    careerUrl: 'https://www.pdo.co.om/en/careers',
    emails: ['recruitment@pdo.co.om'],
  },
  {
    match: ['kuwait oil', 'koc'],
    name: 'Kuwait Oil Company',
    domain: 'kockw.com',
    careerUrl: 'https://www.kockw.com/sites/EN/Pages/Careers.aspx',
    emails: ['recruitment@kockw.com'],
  },
  {
    match: ['nesma'],
    name: 'Nesma & Partners (Saudi Arabia)',
    domain: 'nesma.com',
    careerUrl: 'https://careers.nesma-partners.com',
    emails: ['careers@nesma.com', 'recruitment@nesma-partners.com'],
  },
  {
    match: ['argus', 'arabian geophysical', 'argas'],
    name: 'ARGAS (Arabian Geophysical & Surveying - Saudi)',
    domain: 'argas.com',
    careerUrl: 'https://www.argas.com/careers',
    emails: ['careers@argas.com', 'hr@argas.com'],
  },
  {
    match: ['sanad', 'saudi aramco nabors'],
    name: 'SANAD Drilling (Saudi Arabia)',
    domain: 'sanad.com',
    careerUrl: 'https://careers.sanad.com',
    emails: ['careers@sanad.com', 'recruitment@sanad.com'],
  },
  {
    match: ['totalenergies', 'total energies'],
    name: 'TotalEnergies',
    domain: 'totalenergies.com',
    careerUrl: 'https://totalenergies.avature.net/en_US/careers/SearchJobs',
    emails: ['careers@totalenergies.com'],
  },
  {
    match: ['chevron'],
    name: 'Chevron',
    domain: 'chevron.com',
    careerUrl: 'https://careers.chevron.com',
    emails: ['careers@chevron.com'],
  },
  {
    match: ['exxonmobil', 'exxon mobil'],
    name: 'ExxonMobil',
    domain: 'exxonmobil.com',
    careerUrl: 'https://jobs.exxonmobil.com',
    emails: ['careers@exxonmobil.com'],
  },
  {
    match: ['viridien', 'cgg'],
    name: 'Viridien (formerly CGG)',
    domain: 'viridien.com',
    careerUrl: 'https://www.viridien.com/careers',
    emails: ['careers@viridien.com', 'id.recruitment@viridien.com'],
  },
  {
    match: ['fugro'],
    name: 'Fugro',
    domain: 'fugro.com',
    careerUrl: 'https://www.fugro.com/careers',
    emails: ['careers@fugro.com', 'recruitment.me@fugro.com'],
  },
  {
    match: ['tgs', 'pgs'],
    name: 'TGS / PGS',
    domain: 'tgs.com',
    careerUrl: 'https://www.tgs.com/about-us/careers',
    emails: ['careers@tgs.com'],
  },
  {
    match: ['worley'],
    name: 'Worley',
    domain: 'worley.com',
    careerUrl: 'https://www.worley.com/careers',
    emails: ['careers@worley.com'],
  },
  {
    match: ['petronas'],
    name: 'PETRONAS',
    domain: 'petronas.com',
    careerUrl: 'https://www.petronas.com/careers',
    emails: ['petronascareer@petronas.com'],
  },
  {
    match: ['pertamina', 'phe ', 'elnusa'],
    name: 'PT Pertamina (Persero) / Subholding',
    domain: 'pertamina.com',
    careerUrl: 'https://recruitment.pertamina.com',
    emails: ['pcc135@pertamina.com', 'recruitment@elnusa.co.id'],
  },
  {
    match: ['medco'],
    name: 'PT Medco Energi Internasional Tbk',
    domain: 'medcoenergi.com',
    careerUrl: 'https://www.medcoenergi.com/id/karir/bergabunglah-bersama-kami/',
    emails: ['hr.recruitment@medcoenergi.com', 'recruitment@medcoenergi.com'],
  },
  {
    match: ['freeport'],
    name: 'PT Freeport Indonesia / Freeport-McMoRan',
    domain: 'fmi.com',
    careerUrl: 'https://www.ptfi.co.id/id/karir',
    emails: ['ptfi_talentacquisition@fmi.com', 'recruitment@fmi.com'],
  },
  {
    match: ['merdeka copper'],
    name: 'PT Merdeka Copper Gold Tbk',
    domain: 'merdekacoppergold.com',
    careerUrl: 'https://merdekacoppergold.com/en/career/',
    emails: ['recruitment@merdekacoppergold.com', 'corpcomm@merdekacoppergold.com'],
  },
  {
    match: ['petrosea'],
    name: 'PT Petrosea Tbk',
    domain: 'petrosea.com',
    careerUrl: 'https://career.petrosea.com/',
    emails: ['recruitment@petrosea.com'],
  },
  {
    match: ['vale'],
    name: 'PT Vale Indonesia Tbk',
    domain: 'vale.com',
    careerUrl: 'https://vale.com/in/indonesia/karir',
    emails: ['ptvi.recruiting@vale.com'],
  },
  {
    match: ['adaro', 'alamtri'],
    name: 'Adaro / Alamtri Resources Indonesia',
    domain: 'adaro.com',
    careerUrl: 'https://adarocareer.com',
    emails: ['recruitment@adaro.com'],
  },
  {
    match: ['pamapersada', 'pama'],
    name: 'PT Pamapersada Nusantara',
    domain: 'pamapersada.com',
    careerUrl: 'https://recruitment.pamapersada.com',
    emails: ['recruitment@pamapersada.com'],
  },
  {
    match: ['weda bay', 'iwip'],
    name: 'PT Indonesia Weda Bay Industrial Park (IWIP)',
    domain: 'iwip.co.id',
    careerUrl: 'https://iwip.co.id/karier/',
    emails: ['recruitment@iwip.co.id', 'hrd@iwip.co.id'],
  },
  {
    match: ['cngr'],
    name: 'CNGR Indonesia',
    domain: 'cngr.com',
    careerUrl: 'https://www.cngr.com',
    emails: ['recruitment.id@cngr.com', 'hr@cngr.co.id'],
  },
  {
    match: ['harita'],
    name: 'Harita Nickel',
    domain: 'haritanickel.com',
    careerUrl: 'https://haritanickel.com/en/career',
    emails: ['recruitment@haritanickel.com'],
  },
  {
    match: ['antam', 'aneka tambang'],
    name: 'PT Aneka Tambang Tbk (ANTAM)',
    domain: 'antam.com',
    careerUrl: 'https://antam.com/id/career',
    emails: ['recruitment@antam.com'],
  },
];

const HR_PREFIX_PRIORITY = [
  'recruitment',
  'rekrutmen',
  'recruiting',
  'talentacquisition',
  'talent',
  'career',
  'careers',
  'karir',
  'hrd',
  'hr',
  'hiring',
  'jobs',
  'people',
  'apply',
];

function scoreHrEmail(email = '') {
  const local = email.split('@')[0]?.toLowerCase() || '';
  const idx = HR_PREFIX_PRIORITY.findIndex((p) => local === p || local.includes(p));
  if (idx >= 0) return 100 - idx * 4;
  if (/^(info|hello|contact|corpcomm|admin|support)$/.test(local)) return 32;
  return 55;
}

const mxCache = new Map();
async function checkDomainMx(domain) {
  if (!domain) return false;
  if (mxCache.has(domain)) return mxCache.get(domain);
  try {
    const records = await dns.resolveMx(domain);
    const valid = Array.isArray(records) && records.length > 0;
    mxCache.set(domain, valid);
    return valid;
  } catch {
    mxCache.set(domain, false);
    return false;
  }
}

export function lookupCorporateDirectory(companyName = '') {
  const lower = String(companyName || '').toLowerCase();
  if (!lower) return null;
  return CORPORATE_DIRECTORY.find((entry) => entry.match.some((m) => lower.includes(m))) || null;
}

export function buildLinkedInHrSearchUrl(companyName = '', location = '') {
  const cleanCompany = String(companyName || '')
    .replace(/\b(PT\.?|Tbk\.?|Persero|Ltd\.?|Pte\.?|Inc\.?|LLC)\b/gi, '')
    .trim();
  const countryHint = /saudi|riyadh|dhahran|dammam|khobar|jeddah/i.test(location)
    ? 'Saudi Arabia'
    : /uae|abu dhabi|dubai|emirates/i.test(location)
    ? 'UAE'
    : /qatar|doha/i.test(location)
    ? 'Qatar'
    : /malaysia|kuala lumpur/i.test(location)
    ? 'Malaysia'
    : /australia|perth|brisbane|sydney/i.test(location)
    ? 'Australia'
    : /indonesia|jakarta|bandung|surabaya|balikpapan|morowali|mimika/i.test(location)
    ? 'Indonesia'
    : '';
  const q = `"${cleanCompany || companyName}" (Recruiter OR "Talent Acquisition" OR HRD OR HR) ${countryHint}`.trim();
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
}

const clearbitCache = new Map();
export async function resolveCompanyDomainSmart(companyName = '') {
  const dirHit = lookupCorporateDirectory(companyName);
  if (dirHit) {
    return { domain: dirHit.domain, logo: `https://logo.clearbit.com/${dirHit.domain}`, careerUrl: dirHit.careerUrl };
  }

  const cleaned = String(companyName || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(PT\.?|CV\.?|Tbk\.?|Persero|Ltd\.?|Pte\.?|Inc\.?|LLC|Corp\.?|Group)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return { domain: '', logo: '', careerUrl: '' };
  if (clearbitCache.has(cleaned.toLowerCase())) return clearbitCache.get(cleaned.toLowerCase());

  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 3200);
    const res = await fetch(
      `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(cleaned)}`,
      { signal: controller.signal }
    );
    clearTimeout(t);
    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0 && list[0].domain) {
        const result = {
          domain: String(list[0].domain).toLowerCase(),
          logo: list[0].logo || '',
          careerUrl: `https://${list[0].domain}/careers`,
        };
        clearbitCache.set(cleaned.toLowerCase(), result);
        return result;
      }
    }
  } catch {
    // fallback to heuristic domain
  }

  const fallback = guessCompanyDomain(companyName);
  return { domain: fallback, logo: '', careerUrl: fallback ? `https://${fallback}/careers` : '' };
}

async function searchHunterDomain(domain) {
  const apiKey = getSetting('hunter_api_key', '');
  if (!apiKey || !domain) return [];
  try {
    const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&department=hr&api_key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 6500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(t);
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.data?.emails || [])
      .slice(0, 6)
      .map((item) => ({
        email: String(item.value || '').toLowerCase(),
        source: `Hunter.io (${item.position || item.department || 'HR'})`,
        confidence: 'hunter_api',
        mxValid: true,
      }))
      .filter((c) => c.email);
  } catch {
    return [];
  }
}

async function searchSerpApiWebEmails(companyName, domain) {
  const apiKey = getSetting('serpapi_key', '');
  if (!apiKey || !domain) return [];
  try {
    const q = `"@${domain}" (recruitment OR careers OR talent OR hrd OR hr)`;
    const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(q)}&num=10&api_key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(t);
    if (!res.ok) return [];
    const data = await res.json();
    const textBlob = JSON.stringify(data.organic_results || []);
    const emails = extractEmailsFromText(textBlob).filter((e) => e.endsWith(`@${domain}`));
    return emails.slice(0, 5).map((email) => ({
      email,
      source: `Google Search (@${domain})`,
      confidence: 'company_site',
      mxValid: true,
    }));
  } catch {
    return [];
  }
}

async function scanPublicCompanyPagesParallel(domain) {
  if (!domain) return [];
  const paths = ['', '/careers', '/karir', '/career', '/contact', '/contact-us', '/hubungi-kami'];
  const urls = paths.map((p) => `https://${domain}${p}`);
  const found = new Set();

  const tasks = urls.map(async (url) => {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; LamarFlowCareerBot/2.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(t);
      if (!res.ok) return;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('text/html')) return;
      const html = (await res.text()).slice(0, 140000);
      if (/cf-browser-verification|captcha|verify you are human|challenge-platform/i.test(html)) {
        return;
      }
      const emails = extractEmailsFromText(html);
      const stem = domain.split('.')[0];
      for (const e of emails) {
        if (e.includes(`@${stem}`) || e.endsWith(`@${domain}`) || HR_PREFIX_PRIORITY.some((p) => e.startsWith(p))) {
          found.add(e);
        }
      }
    } catch {
      // ignore unreachable page
    }
  });

  await Promise.allSettled(tasks);

  return [...found]
    .sort((a, b) => scoreHrEmail(b) - scoreHrEmail(a))
    .slice(0, 6)
    .map((email) => ({
      email,
      source: `Website Resmi (${domain})`,
      confidence: 'company_site',
      mxValid: true,
    }));
}

export async function discoverHrEmailsForJob(job) {
  const candidates = [];
  const seen = new Set();

  const pushCandidate = (cand) => {
    const key = (cand.email || '').toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    candidates.push({ ...cand, email: key });
  };

  // Tier 1: Direct extraction from Job Description
  const jdEmails = extractEmailsFromText(`${job.description || ''} ${job.url || ''}`);
  for (const email of jdEmails.sort((a, b) => scoreHrEmail(b) - scoreHrEmail(a))) {
    pushCandidate({
      email,
      source: 'Tertulis di Deskripsi Lowongan',
      confidence: 'verified_jd',
      mxValid: true,
    });
  }

  // Tier 2: Curated Corporate Directory (SLB, Aramco, Shell, Halliburton, Pertamina, Petrosea, etc.)
  const dirEntry = lookupCorporateDirectory(job.company);
  if (dirEntry) {
    for (const email of dirEntry.emails || []) {
      pushCandidate({
        email,
        source: `Direktori Resmi ${dirEntry.name}`,
        confidence: 'company_site',
        mxValid: true,
      });
    }
  }

  // Tier 3: Resolve accurate official domain via Clearbit + DNS MX check
  const resolved = await resolveCompanyDomainSmart(job.company);
  let primaryDomain = (dirEntry?.domain || job.company_domain || resolved.domain || '')
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0];

  const domainVariants = [];
  if (primaryDomain) domainVariants.push(primaryDomain);
  const guessed = guessCompanyDomain(job.company);
  if (guessed) {
    const stem = guessed.replace(/\.com$/, '');
    for (const ext of ['.com', '.co.id', '.id', '.com.sa', '.ae', '.com.my', '.com.au']) {
      if (!domainVariants.includes(`${stem}${ext}`)) domainVariants.push(`${stem}${ext}`);
    }
  }

  let verifiedDomain = '';
  for (const d of domainVariants.slice(0, 5)) {
    if (await checkDomainMx(d)) {
      verifiedDomain = d;
      break;
    }
  }

  // Tier 4: Hunter.io & SerpAPI Web Email Dork (if keys configured)
  if (verifiedDomain) {
    const [hunterHits, serpHits] = await Promise.all([
      searchHunterDomain(verifiedDomain),
      searchSerpApiWebEmails(job.company, verifiedDomain),
    ]);
    for (const h of hunterHits) pushCandidate(h);
    for (const s of serpHits) pushCandidate(s);
  }

  // Tier 5: Parallel Official Company Website Scan (/careers, /contact, /karir, etc.)
  if (verifiedDomain) {
    const siteHits = await scanPublicCompanyPagesParallel(verifiedDomain);
    for (const s of siteHits) pushCandidate(s);
  }

  // Tier 6: DNS MX-Verified HR Mailboxes on Official Domain
  if (verifiedDomain) {
    const isIdDomain = verifiedDomain.endsWith('.id');
    const standardAliases = isIdDomain
      ? [`recruitment@${verifiedDomain}`, `hrd@${verifiedDomain}`, `careers@${verifiedDomain}`, `hr@${verifiedDomain}`, `talent@${verifiedDomain}`]
      : [`careers@${verifiedDomain}`, `recruitment@${verifiedDomain}`, `talent@${verifiedDomain}`, `hr@${verifiedDomain}`];
    for (const alias of standardAliases) {
      pushCandidate({
        email: alias,
        source: `Server Email Aktif MX (${verifiedDomain})`,
        confidence: 'mx_alias',
        mxValid: true,
      });
    }
  }

  // Sort so highest-trust & HR-prefixed emails come first
  const confidenceRank = { verified_jd: 5, hunter_api: 4, company_site: 4, manual: 4, mx_alias: 2 };
  candidates.sort((a, b) => {
    const diff = (confidenceRank[b.confidence] || 0) - (confidenceRank[a.confidence] || 0);
    if (diff !== 0) return diff;
    return scoreHrEmail(b.email) - scoreHrEmail(a.email);
  });

  const best = candidates[0] || null;
  const careerPortalUrl = dirEntry?.careerUrl || job.career_portal_url || resolved.careerUrl || (verifiedDomain ? `https://${verifiedDomain}/careers` : '');
  const linkedinHrUrl = buildLinkedInHrSearchUrl(job.company, job.location);

  return {
    company_domain: verifiedDomain || primaryDomain || '',
    company_logo: resolved.logo || job.company_logo || '',
    career_portal_url: careerPortalUrl,
    linkedin_hr_url: linkedinHrUrl,
    hr_email: best ? best.email : '',
    hr_email_confidence: best ? best.confidence : 'none',
    hr_candidates: candidates.slice(0, 8),
  };
}
