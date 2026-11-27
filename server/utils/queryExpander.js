import { getActiveAiConfig } from '../services/aiService.js';

/**
 * Curated bilingual (Indonesian <-> English) domain expansion map covering
 * non-tech & tech fields common in Indonesia so searching e.g. "Geofisika"
 * automatically discovers Geophysicist, Geophysics, Geoscience, Seismic, Geologist, etc.
 */
const DOMAIN_SYNONYMS = [
  {
    triggers: ['geofisika', 'geophysic', 'geophysicist', 'seismik', 'seismic', 'subsurface', 'petrofisika', 'petrophysic'],
    terms: ['Geophysicist', 'Geophysics', 'Geofisika', 'Geoscience', 'Seismic', 'Geologist'],
  },
  {
    triggers: ['geologi', 'geologist', 'geology', 'geoscience', 'eksplorasi', 'exploration'],
    terms: ['Geologist', 'Geoscience', 'Geologi', 'Exploration Geologist', 'Mining Geology', 'Geophysicist'],
  },
  {
    triggers: ['pertambangan', 'tambang', 'mining', 'mine plan', 'geoteknik', 'geotechnical'],
    terms: ['Mining Engineer', 'Mine Plan', 'Mining', 'Geotechnical Engineer', 'Pertambangan'],
  },
  {
    triggers: ['perminyakan', 'migas', 'petroleum', 'reservoir', 'drilling', 'oil and gas', 'oil & gas'],
    terms: ['Petroleum Engineer', 'Reservoir Engineer', 'Drilling Engineer', 'Oil and Gas', 'Subsurface'],
  },
  {
    triggers: ['geodesi', 'gis', 'geospasial', 'geospatial', 'pemetaan', 'surveyor', 'remote sensing'],
    terms: ['GIS Specialist', 'Geospatial', 'Geodetic Engineer', 'Surveyor', 'Remote Sensing'],
  },
  {
    triggers: ['teknik sipil', 'sipil', 'civil', 'struktur', 'structural', 'konstruksi', 'quantity surveyor'],
    terms: ['Civil Engineer', 'Structural Engineer', 'Site Engineer', 'Quantity Surveyor', 'Construction'],
  },
  {
    triggers: ['teknik mesin', 'mesin', 'mechanical', 'maintenance', 'reliability', 'hvac', 'piping'],
    terms: ['Mechanical Engineer', 'Maintenance Engineer', 'Reliability Engineer', 'Piping Engineer'],
  },
  {
    triggers: ['teknik elektro', 'elektro', 'electrical', 'instrumentasi', 'instrumentation', 'plc', 'scada'],
    terms: ['Electrical Engineer', 'Instrumentation Engineer', 'Automation Engineer', 'PLC'],
  },
  {
    triggers: ['teknik kimia', 'kimia', 'chemical', 'process engineer', 'laboratorium', 'lab analyst'],
    terms: ['Chemical Engineer', 'Process Engineer', 'Lab Analyst', 'Quality Control'],
  },
  {
    triggers: ['metalurgi', 'metallurg', 'smelter', 'mineral processing'],
    terms: ['Metallurgist', 'Metallurgical Engineer', 'Process Engineer', 'Mineral Processing'],
  },
  {
    triggers: ['teknik industri', 'industrial engineer', 'ppic', 'produksi', 'manufacturing'],
    terms: ['Industrial Engineer', 'PPIC', 'Production Engineer', 'Manufacturing', 'Supply Chain'],
  },
  {
    triggers: ['lingkungan', 'environmental', 'k3', 'hse', 'qhse', 'esg', 'sustainability'],
    terms: ['Environmental Engineer', 'HSE', 'QHSE', 'ESG', 'Sustainability'],
  },
  {
    triggers: ['kelautan', 'oseanografi', 'oceanograph', 'marine', 'perikanan'],
    terms: ['Oceanographer', 'Marine Engineer', 'Marine Scientist', 'Environmental Specialist'],
  },
  {
    triggers: ['akuntansi', 'akuntan', 'accounting', 'accountant', 'pajak', 'tax', 'audit', 'keuangan', 'finance'],
    terms: ['Accountant', 'Accounting', 'Finance', 'Tax Specialist', 'Financial Analyst', 'Auditor'],
  },
  {
    triggers: ['hukum', 'legal', 'notaris', 'compliance', 'corporate counsel'],
    terms: ['Legal Counsel', 'Corporate Legal', 'Legal Officer', 'Compliance'],
  },
  {
    triggers: ['hrd', 'sdm', 'human resource', 'rekrutmen', 'recruitment', 'talent acquisition', 'payroll'],
    terms: ['Human Resources', 'HR Generalist', 'Talent Acquisition', 'Recruiter', 'HRBP'],
  },
  {
    triggers: ['pemasaran', 'marketing', 'digital marketing', 'seo', 'social media', 'brand', 'iklan'],
    terms: ['Digital Marketing', 'Marketing Specialist', 'Performance Marketing', 'Brand Manager', 'Growth'],
  },
  {
    triggers: ['logistik', 'logistics', 'supply chain', 'procurement', 'purchasing', 'gudang', 'warehouse', 'ekspor'],
    terms: ['Supply Chain', 'Logistics', 'Procurement', 'Purchasing', 'Warehouse'],
  },
  {
    triggers: ['farmasi', 'apoteker', 'pharmacist', 'kesehatan', 'medis', 'clinical', 'dokter', 'perawat'],
    terms: ['Pharmacist', 'Regulatory Affairs', 'Medical', 'Clinical Research', 'Healthcare'],
  },
  {
    triggers: ['arsitek', 'arsitektur', 'architect', 'interior', 'bim'],
    terms: ['Architect', 'Architectural Designer', 'BIM Engineer', 'Interior Designer'],
  },
  {
    triggers: ['aktuaria', 'aktuaris', 'actuar', 'asuransi', 'underwriting', 'risk'],
    terms: ['Actuary', 'Actuarial Analyst', 'Risk Analyst', 'Underwriter'],
  },
  {
    triggers: ['data analyst', 'analis data', 'business intelligence', 'bi analyst'],
    terms: ['Data Analyst', 'Business Intelligence', 'BI Analyst', 'Analytics'],
  },
  {
    triggers: ['data scientist', 'machine learning', 'ai engineer', 'kecerdasan buatan'],
    terms: ['Data Scientist', 'Machine Learning Engineer', 'AI Engineer'],
  },
  {
    triggers: ['backend', 'back-end', 'back end'],
    terms: ['Backend Engineer', 'Backend Developer', 'Software Engineer'],
  },
  {
    triggers: ['frontend', 'front-end', 'front end'],
    terms: ['Frontend Engineer', 'Frontend Developer', 'React Developer'],
  },
  {
    triggers: ['fullstack', 'full-stack', 'full stack'],
    terms: ['Fullstack Engineer', 'Full Stack Developer', 'Software Engineer'],
  },
  {
    triggers: ['ui/ux', 'ui ux', 'product designer', 'desainer', 'desain grafis', 'graphic design'],
    terms: ['UI/UX Designer', 'Product Designer', 'Graphic Designer'],
  },
  {
    triggers: ['sales', 'penjualan', 'business development', 'account executive', 'b2b'],
    terms: ['Business Development', 'Account Executive', 'Sales Manager', 'B2B Sales'],
  },
];

/**
 * Synchronously expand a raw Indonesian or English query into smart bilingual search terms.
 */
export function expandSearchTerms(rawQuery = '') {
  const input = String(rawQuery || '').trim();
  if (!input) return [];

  const lower = input.toLowerCase();
  const seenLower = new Set();
  const result = [];
  const push = (t) => {
    const clean = String(t || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    result.push(clean);
  };

  push(input);

  const parts = input.split(/[,;/]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) push(part);

  for (const group of DOMAIN_SYNONYMS) {
    if (group.triggers.some((t) => lower.includes(t) || (t.includes(lower) && lower.length >= 4))) {
      for (const term of group.terms) {
        push(term);
      }
    }
  }

  if (/fisika$/i.test(lower)) {
    const stem = lower.replace(/fisika$/i, '');
    push(`${stem}physics`);
    push(`${stem}physicist`);
  }
  if (/logi$/i.test(lower)) {
    const stem = lower.replace(/logi$/i, '');
    push(`${stem}logy`);
    push(`${stem}logist`);
  }

  return result.slice(0, 8);
}

/**
 * Optional AI-assisted expansion when an AI provider key is configured AND the query
 * isn't already covered by our built-in bilingual map.
 */
export async function expandSearchTermsSmart(rawQuery = '') {
  const baseTerms = expandSearchTerms(rawQuery);
  if (!rawQuery.trim() || baseTerms.length >= 4) return baseTerms;

  const cfg = getActiveAiConfig();
  if (!cfg.apiKey) return baseTerms;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let replyText = '';

    const prompt = `Give 4 concise English and Indonesian job title search keywords equivalent to "${rawQuery}" for searching LinkedIn jobs in Indonesia. Return ONLY a JSON array of strings, nothing else.`;

    if (cfg.protocol === 'gemini') {
      const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        }),
        signal: controller.signal,
      });
      const d = await res.json();
      replyText = d?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (cfg.protocol === 'openai') {
      const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cfg.apiKey}`,
        },
        body: JSON.stringify({
          model: cfg.model,
          temperature: 0.2,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: controller.signal,
      });
      const d = await res.json();
      replyText = d?.choices?.[0]?.message?.content || '';
    }
    clearTimeout(timer);

    const match = replyText.match(/\[[\s\S]*\]/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      if (Array.isArray(parsed)) {
        const seen = new Set(baseTerms.map((x) => x.toLowerCase()));
        const merged = [...baseTerms];
        for (const item of parsed) {
          const clean = String(item || '').trim();
          if (clean && !seen.has(clean.toLowerCase())) {
            seen.add(clean.toLowerCase());
            merged.push(clean);
          }
        }
        return merged.slice(0, 7);
      }
    }
  } catch {
    // fallback gracefully to baseTerms
  }
  return baseTerms;
}

/**
 * Checks whether a job matches a search query using bilingual synonym expansion
 * focused on title, company, location, tags, and HR email for crisp relevance.
 */
export function matchesSmartQuery(job, query = '') {
  const q = String(query || '').trim();
  if (!q) return true;
  const primaryHay = `${job.title || ''} ${job.company || ''} ${job.location || ''} ${(job.tags || []).join(' ')} ${job.hr_email || ''}`.toLowerCase();
  const expanded = expandSearchTerms(q).map((t) => t.toLowerCase());
  return expanded.some((term) => {
    if (primaryHay.includes(term)) return true;
    const stem = term.length >= 7 ? term.slice(0, Math.max(5, term.length - 3)) : term;
    return stem.length >= 5 && primaryHay.includes(stem);
  });
}
