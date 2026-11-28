import * as cheerio from 'cheerio';
import { expandSearchTerms } from './queryExpander.js';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'will', 'your', 'our', 'are', 'you',
  'about', 'into', 'work', 'working', 'team', 'role', 'position', 'job', 'experience', 'years',
  'strong', 'good', 'ability', 'skills', 'using', 'based', 'build', 'building', 'help', 'make',
  'yang', 'dan', 'untuk', 'dengan', 'dari', 'pada', 'atau', 'dalam', 'akan', 'kami', 'anda',
  'adalah', 'sebagai', 'dapat', 'memiliki', 'pengalaman', 'minimal', 'tahun', 'kerja', 'pekerjaan',
  'posisi', 'tim', 'perusahaan', 'baik', 'mampu', 'bisa', 'serta', 'secara', 'harus', 'lebih',
  'tidak', 'juga', 'sudah', 'telah', 'karena', 'oleh', 'saat', 'lain', 'semua', 'melakukan',
  'terkait', 'sesuai', 'dibutuhkan', 'kualifikasi', 'persyaratan', 'tanggung', 'jawab', 'deskripsi',
]);

export const KNOWN_SKILLS = [
  'javascript', 'typescript', 'python', 'java', 'golang', 'go', 'php', 'ruby', 'rust', 'c++', 'c#', 'kotlin', 'swift', 'dart', 'matlab', 'r',
  'react', 'react.js', 'next.js', 'nextjs', 'vue', 'vue.js', 'nuxt', 'angular', 'svelte', 'flutter', 'react native',
  'node.js', 'nodejs', 'express', 'nestjs', 'fastify', 'laravel', 'django', 'flask', 'fastapi', 'spring boot', 'gin', 'fiber',
  'postgresql', 'postgres', 'mysql', 'mariadb', 'mongodb', 'redis', 'sqlite', 'elasticsearch', 'dynamodb', 'firebase', 'supabase',
  'docker', 'kubernetes', 'k8s', 'aws', 'gcp', 'azure', 'terraform', 'ci/cd', 'jenkins', 'github actions', 'linux', 'nginx',
  'graphql', 'rest api', 'restful', 'grpc', 'microservices', 'kafka', 'rabbitmq', 'websockets',
  'html', 'css', 'sass', 'tailwind', 'figma', 'ui/ux', 'wireframing', 'prototyping', 'design system',
  'sql', 'excel', 'tableau', 'power bi', 'looker', 'bigquery', 'airflow', 'dbt', 'spark', 'pandas', 'numpy', 'scikit-learn',
  'tensorflow', 'pytorch', 'llm', 'langchain', 'rag', 'nlp', 'computer vision', 'machine learning', 'deep learning', 'data analysis',
  'geophysics', 'geofisika', 'geophysicist', 'seismic', 'geology', 'geologist', 'geoscience', 'petrophysics', 'subsurface', 'reservoir',
  'petrel', 'kingdom', 'arcgis', 'qgis', 'gis', 'remote sensing', 'gravity', 'magnetics', 'resistivity', 'geoelectrical', 'inversion',
  'exploration', 'mining', 'mine plan', 'surpac', 'micromine', 'leapfrog', 'geotechnical', 'drilling', 'petroleum', 'oil and gas', 'geothermal',
  'autocad', 'civil 3d', 'revit', 'etabs', 'sap2000', 'solidworks', 'ansys', 'hysys', 'aspen', 'plc', 'scada', 'hse', 'qhse', 'iso 9001', 'iso 14001',
  'seo', 'sem', 'google ads', 'meta ads', 'google analytics', 'copywriting', 'content marketing', 'social media', 'crm', 'hubspot',
  'agile', 'scrum', 'jira', 'product management', 'roadmap', 'okr', 'kpi', 'stakeholder management', 'business analysis',
  'accounting', 'sap', 'accurate', 'tax', 'brevet', 'audit', 'financial modeling', 'budgeting', 'recruitment', 'hris', 'payroll',
  'qa', 'selenium', 'cypress', 'playwright', 'postman', 'jest', 'vitest', 'unit testing', 'automation testing', 'git', 'github',
  'sales', 'b2b', 'b2c', 'account management', 'negotiation', 'lead generation', 'customer success', 'operations', 'supply chain', 'logistics',
];

export function stripHtml(input = '') {
  if (!input) return '';
  try {
    const $ = cheerio.load(String(input));
    $('script, style, noscript').remove();
    return $.root()
      .text()
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } catch {
    return String(input).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

export function extractKeywords(text = '', limit = 30) {
  const clean = stripHtml(text).toLowerCase();
  if (!clean) return [];

  const found = new Set();

  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(clean)) {
      found.add(skill);
    }
  }

  const counts = new Map();
  const tokens = clean.match(/[a-z][a-z0-9.+#/-]{2,24}/g) || [];
  for (const token of tokens) {
    const t = token.replace(/^[./-]+|[./-]+$/g, '');
    if (t.length < 3 || STOP_WORDS.has(t) || /^\d+$/.test(t)) continue;
    counts.set(t, (counts.get(t) || 0) + 1);
  }

  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word);

  for (const word of ranked) {
    if (found.size >= limit) break;
    found.add(word);
  }

  return [...found].slice(0, limit);
}

export function extractEmailsFromText(text = '') {
  if (!text) return [];
  const matches = String(text).match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  const blockedDomains = ['example.com', 'sentry.io', 'wixpress.com', 'schema.org', 'w3.org', 'linkedin.com'];
  const unique = new Set();
  for (const raw of matches) {
    const email = raw.toLowerCase().replace(/[.,;:]+$/, '');
    const domain = email.split('@')[1] || '';
    if (!domain || blockedDomains.some((b) => domain.endsWith(b))) continue;
    if (/\.(png|jpg|jpeg|svg|gif|webp|css|js)$/i.test(email)) continue;
    unique.add(email);
  }
  return [...unique];
}

/**
 * Detects experience requirement strictly from what the source site actually states:
 * 1) Explicit metadata from the source site API (e.g. MagangHub, Kalibrr work_experience, LinkedIn f_E, Dealls)
 * 2) Explicit years-of-experience text written in the job description / qualifications (Indonesian & English)
 * 3) Explicit seniority keywords in the job title
 * 4) If none is stated by the site, returns level='unspecified' instead of falsely guessing 'mid' (3-5 thn).
 */
export function detectExperienceFromSite(title = '', description = '', siteLevel = '', siteLabel = '') {
  const t = String(title || '').toLowerCase();
  const d = String(description || '').toLowerCase().slice(0, 3500);

  // 1. Explicit internship / fresh grad / MT in title always takes top priority
  if (/\b(intern|internship|magang|student|werkstudent|trainee|management trainee|\bmt\b|\bodp\b|\bmdp\b|\bgdp\b|fresh\s*grad(?:uate)?|early\s*career|entry[\s-]level|lulusan\s*baru)\b/i.test(t)) {
    return {
      level: 'fresh_grad',
      label: siteLabel || (/intern|magang/i.test(t) ? 'Magang / Intern (dari situs)' : 'Fresh Grad / MT (dari situs)'),
    };
  }

  // 2. Parse EXPLICIT years-of-experience requirement from description/qualifications (site text!)
  // Check Indonesian & English patterns like "minimal 1 tahun", "min. 2-3 years", "0-1 tahun", "fresh graduate welcome"
  const rangeMatch = d.match(/(?:min(?:imal|imum)?\.?|at\s+least|pengalaman(?:\s+kerja)?|experience(?:\s+of)?|berpengalaman)[^.\n]{0,35}?(\d{1,2})\s*(?:[-–]|s\/d|to|hingga|sampai)\s*(\d{1,2})\s*(?:years?|yrs?|tahun|thn)\b/i)
    || d.match(/\b(\d{1,2})\s*(?:[-–]|s\/d|to)\s*(\d{1,2})\s*(?:years?|yrs?|tahun|thn)\s*(?:of\s+)?(?:experience|pengalaman|kerja)?\b/i);

  if (rangeMatch) {
    const minY = parseInt(rangeMatch[1], 10);
    const maxY = parseInt(rangeMatch[2], 10);
    if (Number.isFinite(minY) && Number.isFinite(maxY) && minY <= maxY && maxY <= 20) {
      if (minY === 0 && maxY <= 2) {
        return { level: 'fresh_grad', label: `${minY}–${maxY} thn (dari situs)` };
      }
      if (minY <= 2) {
        return { level: 'junior', label: `${minY}–${maxY} thn (dari situs)` };
      }
      if (minY <= 4) {
        return { level: 'mid', label: `${minY}–${maxY} thn (dari situs)` };
      }
      return { level: 'senior', label: `${minY}–${maxY} thn (dari situs)` };
    }
  }

  const singleYearMatch = d.match(/(?:min(?:imal|imum)?\.?|at\s+least|pengalaman(?:\s+kerja)?|experience(?:\s+of)?|berpengalaman)\s*(?:kerja\s*)?(?:min(?:imal)?\.?\s*)?(\d{1,2})\+?\s*(?:years?|yrs?|tahun|thn)\b/i)
    || d.match(/\b(\d{1,2})\+\s*(?:years?|yrs?|tahun|thn)\b/i);

  if (singleYearMatch) {
    const yrs = parseInt(singleYearMatch[1], 10);
    if (Number.isFinite(yrs) && yrs <= 20) {
      if (yrs === 0) return { level: 'fresh_grad', label: '0 thn / Fresh Grad (dari situs)' };
      if (yrs <= 2) return { level: 'junior', label: `Min. ${yrs} thn (dari situs)` };
      if (yrs <= 4) return { level: 'mid', label: `Min. ${yrs} thn (dari situs)` };
      return { level: 'senior', label: `Min. ${yrs}+ thn (dari situs)` };
    }
  }

  if (/\b(fresh\s*grad(?:uate)?|lulusan\s*baru|tanpa\s*pengalaman|belum\s*berpengalaman|no\s*(?:prior\s*)?experience|terbuka\s*(?:untuk|bagi)\s*(?:mahasiswa|fresh\s*grad|lulusan\s*baru)|entry[\s-]level)\b/i.test(d)) {
    return { level: 'fresh_grad', label: 'Fresh Grad / 0–1 thn (dari situs)' };
  }

  // 3. Explicit seniority keyword in job title (e.g. Director, Manager, Senior, Lead)
  // MUST override generic site filter tags (recruiters on LinkedIn sometimes leave Entry Level selected on Director/Manager posts!)
  if (/\b(director|vp|vice president|head of|chief|cfo|cmo|coo|ceo|gm|general manager|superintendent|avp|svp)\b/i.test(t)) {
    return { level: 'manager', label: 'Director / Head (dari judul)' };
  }
  if (/\bmanager\b/i.test(t) && !/\b(assistant\s+manager|asst\.?\s*manager|trainee)\b/i.test(t)) {
    return { level: 'manager', label: 'Manager (dari judul)' };
  }
  if (/\b(senior|sr\.?|lead|principal|expert|advisor|supervisor|spv|assistant\s+manager)\b/i.test(t)) {
    return { level: 'senior', label: 'Senior / Lead (dari judul)' };
  }

  // 4. Explicit site API metadata (e.g., MagangHub, LinkedIn f_E filter, Kalibrr work_experience, Dealls)
  if (siteLevel && siteLevel !== 'unspecified') {
    return {
      level: siteLevel,
      label: siteLabel || siteLevel,
    };
  }

  if (/\b(junior|jr\.?|entry|associate)\b/i.test(t)) {
    return { level: 'junior', label: 'Junior / Associate (dari judul)' };
  }

  // 5. Honest fallback: do NOT invent "Mid-Level (3-5 thn)" when the site didn't state experience!
  return {
    level: 'unspecified',
    label: siteLabel || 'Cek di Situs (tidak dicantumkan)',
  };
}

export function detectExperienceLevel(title = '', description = '', siteLevel = '', siteLabel = '') {
  return detectExperienceFromSite(title, description, siteLevel, siteLabel).level;
}

export function parseMonthlySalaryIdr(salaryStr = '') {
  const raw = String(salaryStr || '').trim();
  if (!raw) return 0;
  const lower = raw.toLowerCase();

  // Extract numbers like 10.000.000 or 10,000,000 or 75000 or 12jt
  const isUsd = /usd|\$/i.test(lower);
  const isMyr = /myr|rm\s*\d/i.test(lower);
  const isSgd = /sgd|s\$/i.test(lower);
  const isAud = /aud|a\$/i.test(lower);
  const isSar = /sar|riyal/i.test(lower);
  const isYearly = /\/\s*yr|per\s*year|annual|yearly|\/\s*year/i.test(lower);

  const jtMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:jt|juta|m\b)/i);
  if (jtMatch && !isUsd && !isAud && !isSgd) {
    const val = parseFloat(jtMatch[1].replace(',', '.'));
    return Number.isFinite(val) ? Math.round(val * 1_000_000) : 0;
  }

  const numMatches = raw.match(/\d[\d.,]{1,14}/g) || [];
  const nums = numMatches
    .map((m) => {
      // Indonesian thousands separator: 10.000.000 -> 10000000
      if (/^\d{1,3}(\.\d{3})+$/.test(m)) return Number(m.replace(/\./g, ''));
      if (/^\d{1,3}(,\d{3})+$/.test(m)) return Number(m.replace(/,/g, ''));
      return Number(m.replace(/,/g, ''));
    })
    .filter((n) => Number.isFinite(n) && n > 0);

  if (nums.length === 0) return 0;
  // Take highest number in range (or single value) as representative upper monthly value
  let amount = nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : nums[0];

  if (isUsd) {
    if (isYearly || amount > 15000) amount = amount / 12;
    return Math.round(amount * 16000);
  }
  if (isMyr) {
    if (isYearly || amount > 30000) amount = amount / 12;
    return Math.round(amount * 3600);
  }
  if (isSgd) {
    if (isYearly || amount > 30000) amount = amount / 12;
    return Math.round(amount * 12000);
  }
  if (isAud) {
    if (isYearly || amount > 30000) amount = amount / 12;
    return Math.round(amount * 10500);
  }
  if (isSar) {
    if (isYearly || amount > 60000) amount = amount / 12;
    return Math.round(amount * 4250);
  }

  // IDR default
  if (amount > 0 && amount < 500) {
    // e.g. "10 - 15" juta shorthand
    amount = amount * 1_000_000;
  }
  if (isYearly && amount > 50_000_000) {
    amount = amount / 12;
  }
  return Math.round(amount);
}

export function computeJobMatch(profile, job) {
  const reasons = [];
  const criteria = profile.search_criteria || {};
  const useCriteriaMode = criteria.mode === 'criteria' || !(profile.raw_cv_text || '').trim();

  const rawTargetRoles = (profile.target_roles || []).map((r) => r.trim()).filter(Boolean);
  const expandedRoles = [...new Set(rawTargetRoles.flatMap((r) => expandSearchTerms(r)))].map((r) => r.toLowerCase());
  const targetLocations = (profile.target_locations || []).map((l) => l.toLowerCase().trim()).filter(Boolean);

  const quickSkills = String(criteria.skills_quick || '')
    .split(/[,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const profileSkills = [
    ...(profile.skills || []).map((s) => s.toLowerCase().trim()),
    ...quickSkills,
  ].filter(Boolean);

  const criteriaContextText = [
    criteria.experience_summary || '',
    criteria.major || '',
    criteria.university || '',
    criteria.skills_quick || '',
  ]
    .join(' ')
    .toLowerCase();

  const rawCvLower = useCriteriaMode
    ? `${criteriaContextText} ${(profile.raw_cv_text || '').toLowerCase()}`
    : (profile.raw_cv_text || '').toLowerCase();

  const titleLower = (job.title || '').toLowerCase();
  const locLower = `${job.location || ''} ${job.country || ''}`.toLowerCase();
  const descText = `${job.title || ''} ${job.description || ''} ${(job.tags || []).join(' ')}`;
  const jobKeywords = extractKeywords(descText, 24);
  const expDetected = detectExperienceFromSite(
    job.title,
    job.description,
    job.experience_level || '',
    job.experience_label || ''
  );
  const jobLevel = expDetected.level;
  const jobExpLabel = expDetected.label;
  const jobSalaryIdr = job.salary_monthly_idr || parseMonthlySalaryIdr(job.salary);

  // 1. Role title alignment with bilingual synonym expansion (0 - 38 pts)
  let roleScore = 14;
  if (expandedRoles.length > 0) {
    let bestRoleHit = 0;
    let matchedRoleLabel = '';
    for (const role of expandedRoles) {
      if (titleLower.includes(role)) {
        bestRoleHit = 1;
        matchedRoleLabel = role;
        break;
      }
      const roleTokens = role.split(/\s+/).filter((w) => w.length > 2);
      if (roleTokens.length > 0) {
        const hits = roleTokens.filter((w) => {
          const stem = w.length >= 7 ? w.slice(0, w.length - 2) : w;
          return titleLower.includes(w) || (stem.length >= 4 && titleLower.includes(stem));
        }).length;
        const ratio = hits / roleTokens.length;
        if (ratio > bestRoleHit) {
          bestRoleHit = ratio;
          matchedRoleLabel = role;
        }
      }
    }
    roleScore = Math.round(bestRoleHit * 38);
    if (bestRoleHit >= 0.7) {
      reasons.push(`Cocok bidang "${matchedRoleLabel}"`);
    } else if (bestRoleHit >= 0.35) {
      reasons.push(`Relevan dengan "${matchedRoleLabel}"`);
    }
  }

  // 2. Skill / Major / Experience / CV keyword overlap (0 - 30 pts)
  const matchedKeywords = [];
  const missingKeywords = [];
  for (const kw of jobKeywords) {
    const inSkills = profileSkills.some((s) => s === kw || s.includes(kw) || kw.includes(s));
    const inText = rawCvLower.includes(kw);
    if (inSkills || inText) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  let skillScore = 14;
  if (jobKeywords.length > 0 && (profileSkills.length > 0 || rawCvLower.trim().length > 10)) {
    const ratio = Math.min(1, matchedKeywords.length / Math.max(3, Math.min(10, jobKeywords.length)));
    skillScore = Math.round(ratio * 30);
    if (matchedKeywords.length > 0) {
      reasons.push(`${matchedKeywords.length} kecocokan (${matchedKeywords.slice(0, 3).join(', ')})`);
    }
  }

  // 3. Experience Level & Salary Expectation Alignment (0 - 16 pts)
  let levelScore = 10;
  const userExp = criteria.years_experience || profile.experience_level || '';
  if (userExp && userExp !== 'any') {
    const levelMap = {
      fresh_grad: ['fresh_grad', 'junior'],
      '1-2': ['junior', 'fresh_grad', 'mid'],
      '3-5': ['mid', 'junior', 'senior'],
      '5+': ['senior', 'manager', 'mid'],
      mid: ['mid', 'junior', 'senior'],
    };
    const idealLevels = levelMap[userExp] || ['mid'];
    if (jobLevel === 'unspecified') {
      levelScore = 11;
    } else if (idealLevels[0] === jobLevel) {
      levelScore = 16;
      reasons.push(`Pengalaman cocok: ${jobExpLabel}`);
    } else if (idealLevels.includes(jobLevel)) {
      levelScore = 12;
    } else {
      levelScore = 4;
    }
  }

  // Bonus / penalty for salary expectation if both job salary & user min salary exist
  const minSalJt = Number(criteria.salary_min_jt || 0);
  if (minSalJt > 0 && jobSalaryIdr > 0) {
    if (jobSalaryIdr >= minSalJt * 1_000_000) {
      levelScore = Math.min(18, levelScore + 3);
      reasons.push('Gaji memenuhi target');
    } else {
      levelScore = Math.max(2, levelScore - 4);
    }
  }

  // 4. Location alignment (0 - 16 pts)
  let locationScore = 8;
  if (targetLocations.length > 0) {
    const isRemoteJob = /remote|anywhere|worldwide|wfh|work from home/i.test(locLower + ' ' + (job.work_type || ''));
    const wantsRemote = targetLocations.some((l) => /remote|anywhere|worldwide|wfh/i.test(l));
    const exactLocMatch = targetLocations.find((l) => {
      const cleanLoc = l.replace(/remote\s*/i, '').trim();
      return cleanLoc && locLower.includes(cleanLoc);
    });

    if (exactLocMatch) {
      locationScore = 16;
      reasons.push(`Lokasi cocok (${job.location})`);
    } else if (isRemoteJob && wantsRemote) {
      locationScore = 14;
      reasons.push('Mendukung Remote');
    } else {
      locationScore = 2;
    }
  }

  const score = Math.max(12, Math.min(99, roleScore + skillScore + levelScore + locationScore));
  return {
    score,
    experience_level: jobLevel,
    experience_label: jobExpLabel,
    salary_monthly_idr: jobSalaryIdr,
    reasons,
    matchedKeywords: matchedKeywords.slice(0, 15),
    missingKeywords: missingKeywords.slice(0, 12),
  };
}

export function slugifyFilename(str = '') {
  return String(str)
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '_')
    .slice(0, 48) || 'Document';
}

export function guessCompanyDomain(companyName = '') {
  const cleaned = String(companyName)
    .toLowerCase()
    .replace(/\b(pt|cv|tbk|persero|indonesia|inc|llc|ltd|pte|corp|corporation|group|technologies|technology|tech|digital|solutions|global|asia|sea)\b/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim()
    .replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 2) return '';
  return `${cleaned}.com`;
}
