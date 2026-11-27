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

export function computeJobMatch(profile, job) {
  const reasons = [];
  const rawTargetRoles = (profile.target_roles || []).map((r) => r.trim()).filter(Boolean);
  const expandedRoles = [...new Set(rawTargetRoles.flatMap((r) => expandSearchTerms(r)))].map((r) => r.toLowerCase());
  const targetLocations = (profile.target_locations || []).map((l) => l.toLowerCase().trim()).filter(Boolean);
  const profileSkills = (profile.skills || []).map((s) => s.toLowerCase().trim()).filter(Boolean);
  const rawCvLower = (profile.raw_cv_text || '').toLowerCase();

  const titleLower = (job.title || '').toLowerCase();
  const locLower = (job.location || '').toLowerCase();
  const descText = `${job.title || ''} ${job.description || ''} ${(job.tags || []).join(' ')}`;
  const jobKeywords = extractKeywords(descText, 24);

  // 1. Role title alignment with bilingual synonym expansion (0 - 40 pts)
  let roleScore = 12;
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
    roleScore = Math.round(bestRoleHit * 40);
    if (bestRoleHit >= 0.7) {
      reasons.push(`Cocok dengan bidang "${matchedRoleLabel}"`);
    } else if (bestRoleHit >= 0.35) {
      reasons.push(`Relevan dengan "${matchedRoleLabel}"`);
    }
  }

  // 2. Skill & CV keyword overlap (0 - 40 pts)
  const matchedKeywords = [];
  const missingKeywords = [];
  for (const kw of jobKeywords) {
    const inSkills = profileSkills.some((s) => s === kw || s.includes(kw) || kw.includes(s));
    const inCv = rawCvLower.includes(kw);
    if (inSkills || inCv) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  let skillScore = 15;
  if (jobKeywords.length > 0) {
    const ratio = Math.min(1, matchedKeywords.length / Math.max(4, Math.min(12, jobKeywords.length)));
    skillScore = Math.round(ratio * 40);
    if (matchedKeywords.length > 0) {
      reasons.push(`${matchedKeywords.length} keyword/skill cocok (${matchedKeywords.slice(0, 4).join(', ')})`);
    }
  }

  // 3. Location / Remote alignment (0 - 20 pts)
  let locationScore = 10;
  if (targetLocations.length > 0) {
    const isRemoteJob = /remote|anywhere|worldwide|wfh|work from home|apac|asia|indonesia/i.test(locLower + ' ' + (job.work_type || ''));
    const wantsRemote = targetLocations.some((l) => /remote|anywhere|wfh/i.test(l));
    const exactLocMatch = targetLocations.find((l) => {
      const cleanLoc = l.replace(/remote\s*/i, '').trim();
      return cleanLoc && locLower.includes(cleanLoc);
    });

    if (exactLocMatch) {
      locationScore = 20;
      reasons.push(`Lokasi cocok (${job.location})`);
    } else if (locLower.includes('indonesia')) {
      locationScore = 18;
      reasons.push(`Berlokasi di Indonesia (${job.location})`);
    } else if (isRemoteJob && wantsRemote) {
      locationScore = 18;
      reasons.push(`Mendukung Remote / APAC (${job.location || 'Remote'})`);
    } else if (isRemoteJob) {
      locationScore = 13;
      reasons.push(`Tersedia opsi Remote`);
    } else {
      locationScore = 4;
    }
  }

  const score = Math.max(10, Math.min(99, roleScore + skillScore + locationScore));
  return {
    score,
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
