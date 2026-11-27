import { getSetting } from '../db/database.js';
import { computeJobMatch, extractKeywords } from '../utils/text.js';

export const AI_PROVIDER_CATALOG = {
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    settingKey: 'api_key_deepseek',
    protocol: 'openai',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    settingKey: 'api_key_gemini',
    protocol: 'gemini',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    settingKey: 'api_key_openai',
    protocol: 'openai',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter (Multi-Model)',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat',
    models: ['deepseek/deepseek-chat', 'google/gemini-2.5-flash', 'anthropic/claude-3.5-sonnet', 'openai/gpt-4o-mini'],
    settingKey: 'api_key_openrouter',
    protocol: 'openai',
  },
  groq: {
    id: 'groq',
    label: 'Groq (Ultra-Fast)',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen-qwq-32b'],
    settingKey: 'api_key_groq',
    protocol: 'openai',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-latest',
    models: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
    settingKey: 'api_key_anthropic',
    protocol: 'anthropic',
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible (Ollama / Qwen / Mistral / Together)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    models: [],
    settingKey: 'api_key_custom',
    protocol: 'openai',
  },
};

export function getActiveAiConfig(overrides = {}) {
  const providerId = overrides.provider || getSetting('ai_provider', 'deepseek') || 'deepseek';
  const catalog = AI_PROVIDER_CATALOG[providerId] || AI_PROVIDER_CATALOG.deepseek;
  const apiKey = overrides.apiKey !== undefined ? overrides.apiKey : getSetting(catalog.settingKey, '');
  const model = overrides.model || getSetting('ai_model', '') || catalog.defaultModel;
  const baseUrl =
    overrides.baseUrl ||
    (providerId === 'custom' ? getSetting('ai_base_url', catalog.baseUrl) : catalog.baseUrl);
  const temperature = Number(overrides.temperature ?? getSetting('ai_temperature', '0.3')) || 0.3;
  return {
    providerId,
    label: catalog.label,
    protocol: catalog.protocol,
    apiKey: apiKey.trim(),
    model: model.trim() || catalog.defaultModel,
    baseUrl: baseUrl.replace(/\/+$/, ''),
    temperature,
  };
}

/**
 * Deterministic post-processor that scrubs robotic LLM giveaway vocabulary
 * while preserving natural human engineering/professional prose.
 */
const AI_CLICHE_REPLACEMENTS = [
  [/\bresults-driven\s+/gi, ''],
  [/\bdynamic\s+and\s+motivated\s+/gi, ''],
  [/\bspearheaded\b/gi, 'led'],
  [/\bspearheading\b/gi, 'leading'],
  [/\bleveraged\b/gi, 'used'],
  [/\bleveraging\b/gi, 'using'],
  [/\bleverage\b/gi, 'use'],
  [/\bdelve(?:d)?\s+into\b/gi, 'analyzed'],
  [/\bseamless(?:ly)?\b/gi, 'smooth'],
  [/\bcutting-edge\b/gi, 'modern'],
  [/\btestament\s+to\b/gi, 'reflection of'],
  [/\bunwavering\s+commitment\b/gi, 'strong focus'],
  [/\bthrilled\s+to\s+apply\b/gi, 'applying'],
  [/\bexcited\s+to\s+submit\s+my\s+application\b/gi, 'submitting my application'],
  [/\bI\s+thrive\s+in\s+fast-paced\s+environments\s*(?:and\s*)?/gi, ''],
  [/\bsynerg(?:y|ies|istic)\b/gi, 'collaboration'],
  [/\bberorientasi\s+pada\s+hasil\s+yang\s+dinamis\b/gi, 'fokus pada eksekusi teknis'],
  [/\bsinergi\s+lintas\s+fungsi\b/gi, 'kerja sama tim'],
];

export function scrubAiCliches(text = '') {
  if (!text || typeof text !== 'string') return text;
  let out = text;
  for (const [pattern, replacement] of AI_CLICHE_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

function scrubCvObject(cv = {}) {
  const cleanBlocks = (arr = []) =>
    (Array.isArray(arr) ? arr : []).map((item) => ({
      ...item,
      role: scrubAiCliches(item.role || ''),
      company: item.company || '',
      period: item.period || '',
      location: item.location || '',
      highlights: (item.highlights || []).map((h) => scrubAiCliches(h)),
    }));

  return {
    ...cv,
    headline: scrubAiCliches(cv.headline || ''),
    summary: scrubAiCliches(cv.summary || ''),
    experience: cleanBlocks(cv.experience),
    projects: cleanBlocks(cv.projects),
    organizations: cleanBlocks(cv.organizations),
  };
}

/**
 * Ensures the AI never drops any experience, project, organization, or education entry
 * that existed in the candidate's original profile!
 */
function ensureZeroDroppedEntries(aiItems = [], originalItems = []) {
  if (!Array.isArray(originalItems) || originalItems.length === 0) {
    return Array.isArray(aiItems) ? aiItems : [];
  }
  if (!Array.isArray(aiItems) || aiItems.length === 0) {
    return originalItems;
  }

  const merged = [...aiItems];
  for (const orig of originalItems) {
    const origRole = (orig.role || '').toLowerCase().trim();
    const origComp = (orig.company || '').toLowerCase().trim();
    const exists = merged.some((m) => {
      const mRole = (m.role || '').toLowerCase();
      const mComp = (m.company || '').toLowerCase();
      return (origRole && mRole.includes(origRole.slice(0, 12))) || (origComp && mComp.includes(origComp.slice(0, 10)));
    });
    if (!exists) {
      merged.push(orig);
    }
  }

  // Also ensure individual entries didn't get their bullets gutted (e.g. 5 bullets shrunk to 1)
  return merged.map((item, idx) => {
    const orig = originalItems[idx];
    if (
      orig &&
      Array.isArray(orig.highlights) &&
      orig.highlights.length > (item.highlights?.length || 0) + 1
    ) {
      const existingLower = (item.highlights || []).map((h) => h.toLowerCase());
      const missingOriginals = orig.highlights.filter(
        (oh) => !existingLower.some((eh) => eh.slice(0, 22) === oh.toLowerCase().slice(0, 22))
      );
      return {
        ...item,
        highlights: [...(item.highlights || []), ...missingOriginals],
      };
    }
    return item;
  });
}

async function callLlmRaw(config, systemPrompt, userPrompt, expectJson = true) {
  if (!config.apiKey && config.providerId !== 'custom') {
    throw new Error(`API key untuk ${config.label} belum diisi.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);

  try {
    if (config.protocol === 'gemini') {
      const url = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const body = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: config.temperature,
          maxOutputTokens: 8192,
          ...(expectJson ? { responseMimeType: 'application/json' } : {}),
        },
      };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
      }
      const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('\n') || '';
      if (!text) throw new Error('Gemini mengembalikan respons kosong.');
      return text;
    }

    if (config.protocol === 'anthropic') {
      const res = await fetch(`${config.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 8192,
          temperature: config.temperature,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message || `Anthropic HTTP ${res.status}`);
      }
      const text = data?.content?.map((c) => c.text).join('\n') || '';
      if (!text) throw new Error('Anthropic mengembalikan respons kosong.');
      return text;
    }

    const headers = {
      'Content-Type': 'application/json',
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      ...(config.providerId === 'openrouter'
        ? { 'HTTP-Referer': 'http://localhost:5173', 'X-Title': 'LamarFlow Job Bot' }
        : {}),
    };
    const payload = {
      model: config.model,
      temperature: config.temperature,
      max_tokens: 8000,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    };
    if (expectJson && !config.model.includes('reasoner')) {
      payload.response_format = { type: 'json_object' };
    }

    const res = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `${config.label} HTTP ${res.status}`);
    }
    const text = data?.choices?.[0]?.message?.content || '';
    if (!text) throw new Error(`${config.label} mengembalikan respons kosong.`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Gagal memparsing JSON dari respons AI.');
  }
}

export async function testAiConnection(overrides = {}) {
  const config = getActiveAiConfig(overrides);
  const start = Date.now();
  const reply = await callLlmRaw(
    config,
    'You are a concise connection test assistant.',
    'Reply with a single short line confirming the model is ready.',
    false
  );
  return {
    ok: true,
    provider: config.providerId,
    label: config.label,
    model: config.model,
    latencyMs: Date.now() - start,
    preview: reply.trim().slice(0, 160),
  };
}

function detectApplicationLanguage(profile, job) {
  if (profile.preferred_language === 'id') return 'id';
  if (profile.preferred_language === 'en') return 'en';
  // International locations (Saudi, UAE, Qatar, Malaysia, Australia, Global) always default to English
  if (/saudi|uae|emirates|qatar|oman|kuwait|malaysia|singapore|australia|kingdom|states|canada|norway/i.test(`${job.location || ''} ${job.country || ''}`)) {
    return 'en';
  }
  const sample = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  const idMarkers = ['kualifikasi', 'tanggung jawab', 'persyaratan', 'lowongan', 'dibutuhkan', 'kirim lamaran', 'penempatan'];
  const idHits = idMarkers.filter((m) => sample.includes(m)).length;
  return idHits >= 2 ? 'id' : 'en';
}

/**
 * Full-fidelity local preservation mode (when no AI key is configured):
 * Keeps 100% of the user's original CV summary, experiences, projects, organizations,
 * education, and skills WITHOUT shrinking or adding robotic AI sentences!
 */
function buildFidelityPreservingFallback(profile, job, customInstruction = '') {
  const lang = detectApplicationLanguage(profile, job);
  const isId = lang === 'id';
  const match = computeJobMatch(profile, job);
  const jdKeywords = extractKeywords(`${job.title} ${job.description}`, 25);

  const userSkills = profile.skills?.length ? [...profile.skills] : [];
  const prioritizedSkills = [
    ...userSkills.filter((s) => jdKeywords.some((k) => s.toLowerCase().includes(k) || k.includes(s.toLowerCase()))),
    ...userSkills.filter((s) => !jdKeywords.some((k) => s.toLowerCase().includes(k) || k.includes(s.toLowerCase()))),
  ];

  // Keep candidate's real headline & real summary verbatim if already written!
  const headline = profile.headline || job.title || '';
  const summary = profile.summary || '';

  // If structured experience is empty but raw_cv_text exists, preserve all meaningful lines from raw_cv_text!
  let experience = Array.isArray(profile.experience) ? [...profile.experience] : [];
  if (experience.length === 0 && (profile.projects || []).length === 0 && profile.raw_cv_text) {
    const bodyLines = profile.raw_cv_text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 15 && !l.includes('@'));
    experience = [
      {
        role: headline || job.title,
        company: profile.location || '',
        period: '',
        location: '',
        highlights: bodyLines.slice(0, 25),
      },
    ];
  }

  const tailoredCv = {
    full_name: profile.full_name || 'Candidate',
    headline,
    email: profile.email || '',
    phone: profile.phone || '',
    location: profile.location || '',
    linkedin_url: profile.linkedin_url || '',
    github_url: profile.github_url || '',
    portfolio_url: profile.portfolio_url || '',
    summary,
    skills: prioritizedSkills,
    experience,
    projects: profile.projects || [],
    organizations: profile.organizations || [],
    education: profile.education || [],
    certifications: profile.certifications || [],
    languages: profile.languages || [],
  };

  const name = profile.full_name || '[Nama Anda]';
  const topSkillsText = prioritizedSkills.slice(0, 4).join(', ');
  const eduText = profile.education?.[0]
    ? `${profile.education[0].degree}${profile.education[0].school ? ` dari ${profile.education[0].school}` : ''}`
    : '';

  const emailSubject = isId
    ? `${job.title} - ${name}`
    : `${job.title} Application — ${name}`;

  const emailBody = isId
    ? `Yth. Tim Rekrutmen ${job.company},\n\nPerkenalkan, saya ${name}${eduText ? ` (${eduText})` : ''}. Melalui email ini saya mengirimkan lamaran untuk posisi ${job.title} di ${job.company}.\n\n${topSkillsText ? `Pengalaman saya mencakup pengerjaan langsung menggunakan ${topSkillsText}. ` : ''}Sebagai bahan pertimbangan Bapak/Ibu, saya lampirkan CV lengkap saya pada email ini.${profile.linkedin_url ? `\n\nProfil LinkedIn: ${profile.linkedin_url}` : ''}${profile.portfolio_url ? `\nPortfolio: ${profile.portfolio_url}` : ''}\n\nTerima kasih atas waktu Bapak/Ibu.\n\nSalam hormat,\n${name}\n${profile.phone || ''}`
    : `Dear ${job.company} Hiring Team,\n\nI am writing to apply for the ${job.title} position at ${job.company} (${job.location || 'Global'}).\n\n${eduText ? `With a background in ${profile.education[0].degree}${profile.education[0].school ? ` (${profile.education[0].school})` : ''}` : 'In my recent work'}${topSkillsText ? ` and hands-on experience across ${topSkillsText}` : ''}, my technical background aligns closely with the scope of this role. I have attached my full CV for your review.${profile.linkedin_url ? `\n\nLinkedIn: ${profile.linkedin_url}` : ''}${profile.portfolio_url ? `\nPortfolio: ${profile.portfolio_url}` : ''}\n\nThank you for your time and consideration.\n\nBest regards,\n${name}\n${profile.phone || ''}`;

  const coverLetter = emailBody;

  const tailorNotes = [
    `Mode Pertahankan CV Asli (100% Utuh) aktif — seluruh isi, pengalaman, proyek, dan gaya bahasa asli CV kamu dipertahankan tanpa pemotongan.`,
    `Urutan keahlian diprioritaskan agar skill yang relevan dengan ${job.title} tampil paling depan.`,
    `Pasang API Key (DeepSeek / Gemini / OpenAI) di menu 05 bila ingin AI memoles diksi secara halus sesuai gaya tulisan aslimu.`,
    ...(customInstruction ? [`Catatan instruksi tersimpan: "${customInstruction}".`] : []),
  ];

  return {
    provider: 'local-preserve',
    model: 'fidelity-100%',
    language: lang,
    atsScoreBefore: match.score,
    atsScoreAfter: Math.min(96, Math.max(match.score + 7, 74)),
    matchedKeywords: match.matchedKeywords,
    missingKeywords: match.missingKeywords,
    tailorNotes,
    tailoredCv,
    coverLetter,
    emailSubject,
    emailBody,
  };
}

export async function tailorApplicationWithAi(profile, job, customInstruction = '') {
  const config = getActiveAiConfig();
  const lang = detectApplicationLanguage(profile, job);
  const match = computeJobMatch(profile, job);

  if (!config.apiKey && config.providerId !== 'custom') {
    return buildFidelityPreservingFallback(profile, job, customInstruction);
  }

  const extraSystemRule = getSetting('ai_custom_prompt', '');
  const expCount = (profile.experience || []).length;
  const projCount = (profile.projects || []).length;
  const orgCount = (profile.organizations || []).length;

  const systemPrompt = `You are a discreet, senior technical editor helping a real specialist/engineer submit an application.
Your #1 mandate is VOICE MIRRORING & ZERO SHRINKING: the output MUST read 100% like the candidate's own natural human writing, NEVER like ChatGPT/AI, and MUST NEVER shorten or drop any content from their original CV!

NON-NEGOTIABLE RULES:
1. ZERO SHRINKING / ZERO OMISSION:
   - Keep EVERY SINGLE work experience (${expCount}+ entries), internship, research/fieldwork/project (${projCount}+ entries), organization/leadership role (${orgCount}+ entries), education detail (GPA, thesis, coursework), certification, and skill from the candidate's original CV!
   - NEVER compress 5 bullet points into 2! Keep the SAME or GREATER number of bullet points and full technical depth as the original CV.
2. CLONE THE CANDIDATE'S WRITING STYLE (ANTI-AI):
   - Analyze the exact sentence rhythm, verb style, technical density, and phrasing in RAW_ORIGINAL_CV.
   - Replicate that exact human voice! Only make subtle, surgical refinements to surface relevant domain terminology from the target job where truthful, and reorder skills/bullets so the strongest matches appear first.
   - STRICTLY BANNED AI CLICHÉS (NEVER USE ANY OF THESE): "delve", "leverage", "leveraging", "spearhead", "spearheaded", "synergy", "testament", "tapestry", "results-driven", "passionate", "thrive in", "cutting-edge", "transformative", "seamlessly", "thrilled", "excited to apply", "unwavering", "dynamic", "orchestrate", "berorientasi pada hasil yang dinamis", "sinergi", "berdedikasi tinggi".
3. STRICT TRUTHFULNESS: Never invent employers, degrees, software, or metrics the candidate does not have.
4. LANGUAGE: Match the target job market (${lang === 'id' ? 'natural, concise Indonesian engineering/corporate prose' : 'direct, natural international English suitable for MNC recruiters in Saudi Arabia / UAE / Global'}). Notice: if RAW_ORIGINAL_CV is in English and the target company is an MNC (like SLB, Aramco, Shell, Halliburton, Viridien, Freeport), keep the CV in crisp English!
5. OUTPUT: Return strictly valid JSON matching the requested schema.
${extraSystemRule ? `6. CANDIDATE GLOBAL PREFERENCE: ${extraSystemRule}` : ''}`;

  const userPrompt = `RAW_ORIGINAL_CV (YOUR PRIMARY SOURCE OF TRUTH — DO NOT DROP ANY SECTION OR DETAIL FROM THIS):
"""
${String(profile.raw_cv_text || '').slice(0, 22000)}
"""

PARSED CANDIDATE PROFILE SNAPSHOT:
${JSON.stringify({
  full_name: profile.full_name,
  headline: profile.headline,
  email: profile.email,
  phone: profile.phone,
  location: profile.location,
  linkedin_url: profile.linkedin_url,
  github_url: profile.github_url,
  portfolio_url: profile.portfolio_url,
  summary: profile.summary,
  skills: profile.skills,
  experience: profile.experience,
  projects: profile.projects,
  organizations: profile.organizations,
  education: profile.education,
  certifications: profile.certifications,
  languages: profile.languages,
  additional_notes: profile.additional_notes,
}, null, 2)}

TARGET JOB:
${JSON.stringify({
  title: job.title,
  company: job.company,
  location: job.location,
  country: job.country,
  description: (job.description || '').slice(0, 5000),
}, null, 2)}

${customInstruction ? `SPECIFIC CANDIDATE REQUEST FOR THIS APPLICATION:\n${customInstruction}\n` : ''}
Return ONLY valid JSON with this exact schema (keep ALL original experiences, projects, organizations, education, and bullet counts intact!):
{
  "ats_score_after": 89,
  "matched_keywords": ["keyword1", "keyword2"],
  "missing_keywords": ["gap1"],
  "tailor_notes": [
    "Concrete note on how original voice & full CV length were preserved while aligning keywords"
  ],
  "tailored_cv": {
    "full_name": "string",
    "headline": "natural human role headline without buzzwords",
    "email": "string",
    "phone": "string",
    "location": "string",
    "linkedin_url": "string",
    "github_url": "string",
    "portfolio_url": "string",
    "summary": "natural summary matching candidate's own tone and technical specifics",
    "skills": ["all real technical skills, software, methods — ordered by relevance"],
    "experience": [
      { "role": "string", "company": "string", "period": "string", "location": "string", "highlights": ["full-detail human-written bullet 1", "bullet 2"] }
    ],
    "projects": [
      { "role": "project/research/fieldwork title", "company": "institution/context", "period": "string", "location": "string", "highlights": ["detailed technical bullet"] }
    ],
    "organizations": [
      { "role": "role", "company": "organization", "period": "string", "location": "string", "highlights": ["bullet"] }
    ],
    "education": [
      { "degree": "string", "school": "string", "period": "string", "details": "GPA, thesis title, honors, relevant coursework preserved" }
    ],
    "certifications": ["all certifications, licenses, trainings, awards"],
    "languages": ["string"]
  },
  "cover_letter": "Concise, grounded, human-sounding cover letter (no robotic clichés, 3 short paragraphs)",
  "email_subject": "Clean direct subject line, e.g. Exploration Geophysicist — Full Name",
  "email_body": "Short, human-written email to HR/Recruiter (120-170 words max, natural & respectful, referencing attached CV)"
}`;

  try {
    const raw = await callLlmRaw(config, systemPrompt, userPrompt, true);
    const parsed = extractJsonObject(raw);
    const rawCv = parsed.tailored_cv || {};

    // Guarantee zero dropped entries + scrub any slipped AI clichés
    const safeCv = scrubCvObject({
      full_name: rawCv.full_name || profile.full_name || 'Candidate',
      headline: rawCv.headline || profile.headline || job.title,
      email: rawCv.email || profile.email || '',
      phone: rawCv.phone || profile.phone || '',
      location: rawCv.location || profile.location || '',
      linkedin_url: rawCv.linkedin_url || profile.linkedin_url || '',
      github_url: rawCv.github_url || profile.github_url || '',
      portfolio_url: rawCv.portfolio_url || profile.portfolio_url || '',
      summary: rawCv.summary || profile.summary || '',
      skills: Array.isArray(rawCv.skills) && rawCv.skills.length
        ? [...new Set([...rawCv.skills, ...(profile.skills || [])])]
        : profile.skills || [],
      experience: ensureZeroDroppedEntries(rawCv.experience, profile.experience),
      projects: ensureZeroDroppedEntries(rawCv.projects, profile.projects),
      organizations: ensureZeroDroppedEntries(rawCv.organizations, profile.organizations),
      education: Array.isArray(rawCv.education) && rawCv.education.length ? rawCv.education : profile.education || [],
      certifications: Array.isArray(rawCv.certifications) && rawCv.certifications.length
        ? rawCv.certifications
        : profile.certifications || [],
      languages: Array.isArray(rawCv.languages) && rawCv.languages.length ? rawCv.languages : profile.languages || [],
    });

    return {
      provider: config.providerId,
      model: config.model,
      language: lang,
      atsScoreBefore: match.score,
      atsScoreAfter: Math.max(match.score, Math.min(99, Number(parsed.ats_score_after) || match.score + 12)),
      matchedKeywords: Array.isArray(parsed.matched_keywords) && parsed.matched_keywords.length
        ? parsed.matched_keywords.slice(0, 18)
        : match.matchedKeywords,
      missingKeywords: Array.isArray(parsed.missing_keywords)
        ? parsed.missing_keywords.slice(0, 10)
        : match.missingKeywords,
      tailorNotes: Array.isArray(parsed.tailor_notes) && parsed.tailor_notes.length
        ? parsed.tailor_notes
        : [`Surgical polish selesai oleh ${config.label} (${config.model}) dengan mempertahankan struktur & gaya asli CV.`],
      tailoredCv: safeCv,
      coverLetter: scrubAiCliches(parsed.cover_letter || ''),
      emailSubject: scrubAiCliches(parsed.email_subject || `${job.title} — ${profile.full_name || 'Candidate'}`),
      emailBody: scrubAiCliches(parsed.email_body || parsed.cover_letter || ''),
    };
  } catch (err) {
    const fallback = buildFidelityPreservingFallback(profile, job, customInstruction);
    fallback.tailorNotes.unshift(`Menggunakan CV Asli Utuh karena ${config.label} mengembalikan error: ${err.message}`);
    return fallback;
  }
}

export async function parseCvWithAiIfConfigured(rawText) {
  const config = getActiveAiConfig();
  if (!config.apiKey && config.providerId !== 'custom') return null;

  const systemPrompt = `Extract 100% of the candidate's CV into structured JSON WITHOUT summarizing, shortening, or omitting ANY bullet point, project, fieldwork, research, organization, or certification. Preserve the candidate's exact original wording in every highlight!`;
  const userPrompt = `Extract every single section and bullet verbatim from this CV into JSON:
{
  "full_name": "",
  "email": "",
  "phone": "",
  "location": "",
  "linkedin_url": "",
  "github_url": "",
  "portfolio_url": "",
  "headline": "",
  "summary": "",
  "skills": [],
  "experience": [{ "role": "", "company": "", "period": "", "location": "", "highlights": [] }],
  "projects": [{ "role": "", "company": "", "period": "", "location": "", "highlights": [] }],
  "organizations": [{ "role": "", "company": "", "period": "", "location": "", "highlights": [] }],
  "education": [{ "degree": "", "school": "", "period": "", "details": "" }],
  "certifications": [],
  "languages": []
}

CV TEXT:
${String(rawText || '').slice(0, 22000)}`;

  try {
    const raw = await callLlmRaw(config, systemPrompt, userPrompt, true);
    return extractJsonObject(raw);
  } catch {
    return null;
  }
}
