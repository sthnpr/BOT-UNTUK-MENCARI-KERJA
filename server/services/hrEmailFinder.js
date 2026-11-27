import dns from 'node:dns/promises';
import { getSetting } from '../db/database.js';
import { extractEmailsFromText, guessCompanyDomain } from '../utils/text.js';

const HR_PREFIX_PRIORITY = [
  'recruitment',
  'rekrutmen',
  'career',
  'careers',
  'karir',
  'talent',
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
  if (/^(info|hello|contact|admin|support)$/.test(local)) return 30;
  return 55;
}

async function checkDomainMx(domain) {
  if (!domain) return false;
  try {
    const records = await dns.resolveMx(domain);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}

async function searchHunterDomain(domain) {
  const apiKey = getSetting('hunter_api_key', '');
  if (!apiKey || !domain) return [];
  try {
    const url = `https://api.hunter.io/v2/domain-search?domain=${encodeURIComponent(domain)}&department=hr&api_key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(t);
    if (!res.ok) return [];
    const data = await res.json();
    const emails = data?.data?.emails || [];
    return emails.slice(0, 6).map((item) => ({
      email: String(item.value || '').toLowerCase(),
      source: `Hunter.io (${item.position || item.department || 'HR'})`,
      confidence: 'hunter_api',
      mxValid: true,
    })).filter((c) => c.email);
  } catch {
    return [];
  }
}

async function scanPublicCompanyPages(domain) {
  if (!domain) return [];
  const urls = [
    `https://${domain}/careers`,
    `https://${domain}/karir`,
    `https://${domain}/contact`,
    `https://${domain}`,
  ];
  const found = new Set();

  for (const url of urls) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'LamarFlowJobAssistant/1.0 (+https://github.com/sthnpr/BOT-UNTUK-MENCARI-KERJA)',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(t);

      // Respect access controls / anti-bot gates strictly — never retry or bypass challenges
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/html')) continue;

      const html = (await res.text()).slice(0, 120000);
      if (/cf-browser-verification|captcha|verify you are human|challenge-platform/i.test(html)) {
        continue;
      }

      const emails = extractEmailsFromText(html);
      for (const e of emails) {
        if (e.endsWith(`@${domain}`) || HR_PREFIX_PRIORITY.some((p) => e.startsWith(p))) {
          found.add(e);
        }
      }
      if (found.size >= 3) break;
    } catch {
      // ignore unreachable subpaths cleanly
    }
  }

  return [...found]
    .sort((a, b) => scoreHrEmail(b) - scoreHrEmail(a))
    .slice(0, 5)
    .map((email) => ({
      email,
      source: `Website publik ${domain}`,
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

  // Tier 1: Direct extraction from job description (very common in Indonesian job postings!)
  const jdEmails = extractEmailsFromText(`${job.description || ''} ${job.url || ''}`);
  for (const email of jdEmails.sort((a, b) => scoreHrEmail(b) - scoreHrEmail(a))) {
    pushCandidate({
      email,
      source: 'Langsung dari Deskripsi Lowongan',
      confidence: 'verified_jd',
      mxValid: true,
    });
  }

  // Determine company domain candidates (.co.id, .id, .com)
  let primaryDomain = (job.company_domain || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const domainVariants = [];
  if (primaryDomain) {
    domainVariants.push(primaryDomain);
  } else {
    const guessed = guessCompanyDomain(job.company);
    if (guessed) {
      const stem = guessed.replace(/\.com$/, '');
      domainVariants.push(`${stem}.com`, `${stem}.co.id`, `${stem}.id`);
    }
  }

  // Find first domain with valid DNS MX records
  let verifiedDomain = '';
  for (const d of domainVariants) {
    if (await checkDomainMx(d)) {
      verifiedDomain = d;
      break;
    }
  }

  // Tier 2: Hunter.io API (if configured)
  if (verifiedDomain) {
    const hunterHits = await searchHunterDomain(verifiedDomain);
    for (const h of hunterHits) pushCandidate(h);
  }

  // Tier 3: Clean public website contact/careers check (only if no JD/Hunter hit yet)
  if (candidates.length === 0 && verifiedDomain) {
    const siteHits = await scanPublicCompanyPages(verifiedDomain);
    for (const s of siteHits) pushCandidate(s);
  }

  // Tier 4: DNS MX-verified standard Indonesian & global HR aliases (transparently labeled as suggestion)
  if (verifiedDomain) {
    const standardAliases = verifiedDomain.endsWith('.id')
      ? [`recruitment@${verifiedDomain}`, `hrd@${verifiedDomain}`, `hr@${verifiedDomain}`, `careers@${verifiedDomain}`, `talent@${verifiedDomain}`]
      : [`careers@${verifiedDomain}`, `recruitment@${verifiedDomain}`, `talent@${verifiedDomain}`, `hr@${verifiedDomain}`];
    for (const alias of standardAliases) {
      pushCandidate({
        email: alias,
        source: `DNS MX Valid (${verifiedDomain}) — Alias HR standar`,
        confidence: 'mx_alias',
        mxValid: true,
      });
    }
  }

  const best = candidates[0] || null;
  return {
    company_domain: verifiedDomain || primaryDomain || '',
    hr_email: best ? best.email : '',
    hr_email_confidence: best ? best.confidence : 'none',
    hr_candidates: candidates.slice(0, 8),
  };
}
