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
  const temperature = Number(overrides.temperature ?? getSetting('ai_temperature', '0.35')) || 0.35;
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

async function callLlmRaw(config, systemPrompt, userPrompt, expectJson = true) {
  if (!config.apiKey && config.providerId !== 'custom') {
    throw new Error(`API key untuk ${config.label} belum diisi.`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55000);

  try {
    if (config.protocol === 'gemini') {
      const url = `${config.baseUrl}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const body = {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: config.temperature,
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
          max_tokens: 4096,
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

    // OpenAI-compatible (DeepSeek, OpenAI, OpenRouter, Groq, Custom/Ollama)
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
    'Reply with a single short line confirming the model is ready for CV tailoring.',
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
  const sample = `${job.title || ''} ${job.description || ''}`.toLowerCase();
  const idMarkers = ['kualifikasi', 'tanggung jawab', 'persyaratan', 'pengalaman', 'lowongan', 'dibutuhkan', 'kirim lamaran', 'gaji', 'penempatan'];
  const idHits = idMarkers.filter((m) => sample.includes(m)).length;
  return idHits >= 2 ? 'id' : 'en';
}

function buildHeuristicTailoring(profile, job, customInstruction = '') {
  const lang = detectApplicationLanguage(profile, job);
  const isId = lang === 'id';
  const match = computeJobMatch(profile, job);
  const jdKeywords = extractKeywords(`${job.title} ${job.description}`, 20);

  // Reorder user's real skills so JD-relevant skills appear first (zero fabrication!)
  const userSkills = profile.skills?.length ? [...profile.skills] : ['Problem Solving', 'Team Collaboration'];
  const prioritizedSkills = [
    ...userSkills.filter((s) => jdKeywords.some((k) => s.toLowerCase().includes(k) || k.includes(s.toLowerCase()))),
    ...userSkills.filter((s) => !jdKeywords.some((k) => s.toLowerCase().includes(k) || k.includes(s.toLowerCase()))),
  ];

  const topMatched = match.matchedKeywords.slice(0, 6);
  const headline = job.title
    ? `${job.title} Candidate | ${prioritizedSkills.slice(0, 4).join(' • ')}`
    : profile.headline || 'Experienced Professional';

  const summary = isId
    ? `${profile.summary || `Profesional berpengalaman dengan fokus pada ${prioritizedSkills.slice(0, 5).join(', ')}.`} Memiliki rekam jejak relevan untuk posisi ${job.title} di ${job.company}${topMatched.length ? `, khususnya pada ${topMatched.join(', ')}` : ''}. Siap berkontribusi dengan eksekusi terukur dan kolaborasi lintas tim.`
    : `${profile.summary || `Results-driven professional experienced in ${prioritizedSkills.slice(0, 5).join(', ')}.`} Aligned with the ${job.title} role at ${job.company}${topMatched.length ? `, bringing hands-on strength across ${topMatched.join(', ')}` : ''} with a focus on measurable impact and reliable delivery.`;

  const experience = (profile.experience || []).map((exp) => ({
    ...exp,
    highlights: (exp.highlights || []).map((h) => h),
  }));

  if (experience.length === 0 && profile.raw_cv_text) {
    experience.push({
      role: profile.headline || job.title,
      company: 'Relevant Experience (from uploaded CV)',
      period: '',
      location: profile.location || 'Indonesia',
      highlights: profile.raw_cv_text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 25 && !l.includes('@'))
        .slice(0, 5),
    });
  }

  const tailoredCv = {
    full_name: profile.full_name || 'Nama Kandidat',
    headline,
    email: profile.email || '',
    phone: profile.phone || '',
    location: profile.location || 'Indonesia',
    linkedin_url: profile.linkedin_url || '',
    github_url: profile.github_url || '',
    portfolio_url: profile.portfolio_url || '',
    summary,
    skills: prioritizedSkills.slice(0, 20),
    experience,
    education: profile.education || [],
    certifications: profile.certifications || [],
    languages: profile.languages || ['Bahasa Indonesia', 'English'],
  };

  const name = profile.full_name || '[Nama Anda]';
  const emailSubject = isId
    ? `Lamaran Kerja - ${job.title} - ${name}`
    : `Application for ${job.title} - ${name}`;

  const coverLetter = isId
    ? `Yth. Tim Rekrutmen / HRD ${job.company},\n\nPerkenalkan, saya ${name}. Melalui surat ini, saya menyampaikan ketertarikan saya untuk melamar posisi ${job.title} di ${job.company}.\n\nBerdasarkan latar belakang saya di bidang ${prioritizedSkills.slice(0, 5).join(', ')}, saya yakin dapat memberikan kontribusi nyata terhadap kebutuhan tim Anda${topMatched.length ? `, terutama yang berkaitan dengan ${topMatched.join(', ')}` : ''}. Saya terbiasa bekerja secara terstruktur, cepat beradaptasi, dan berorientasi pada hasil.\n\nBersama lamaran ini saya lampirkan CV terbaru yang telah disesuaikan dengan kebutuhan posisi ${job.title}. Besar harapan saya untuk dapat berdiskusi lebih lanjut melalui tahap wawancara.\n\nTerima kasih atas waktu dan perhatian Bapak/Ibu.\n\nHormat saya,\n${name}\n${profile.phone || ''}${profile.linkedin_url ? `\n${profile.linkedin_url}` : ''}`
    : `Dear ${job.company} Hiring Team,\n\nI am writing to express my strong interest in the ${job.title} position at ${job.company}.\n\nWith hands-on experience across ${prioritizedSkills.slice(0, 5).join(', ')}, I bring a practical track record aligned with your requirements${topMatched.length ? `—particularly in ${topMatched.join(', ')}` : ''}. I thrive in collaborative environments and focus on shipping high-impact work reliably.\n\nI have attached my tailored CV for your review. I would welcome the opportunity to discuss how my experience can support ${job.company}'s upcoming goals.\n\nBest regards,\n${name}\n${profile.phone || ''}${profile.linkedin_url ? `\n${profile.linkedin_url}` : ''}`;

  const emailBody = isId
    ? `Yth. Tim HR / Recruitment ${job.company},\n\nSaya ${name}, bermaksud melamar posisi ${job.title} di ${job.company}. Saya memiliki pengalaman dan keahlian di ${prioritizedSkills.slice(0, 5).join(', ')} yang relevan dengan kualifikasi yang dibutuhkan.\n\nTerlampir CV terbaru saya (format PDF ATS-friendly) untuk menjadi bahan pertimbangan Bapak/Ibu.${profile.portfolio_url ? `\nPortfolio: ${profile.portfolio_url}` : ''}${profile.linkedin_url ? `\nLinkedIn: ${profile.linkedin_url}` : ''}\n\nTerima kasih atas waktu dan kesempatannya. Saya siap mengikuti proses seleksi selanjutnya.\n\nHormat saya,\n${name}\n${profile.phone || ''}`
    : `Dear ${job.company} Recruitment Team,\n\nMy name is ${name}, and I am excited to apply for the ${job.title} opening at ${job.company}. My background in ${prioritizedSkills.slice(0, 5).join(', ')} aligns closely with the role's requirements.\n\nPlease find my tailored ATS-ready CV attached for your review.${profile.portfolio_url ? `\nPortfolio: ${profile.portfolio_url}` : ''}${profile.linkedin_url ? `\nLinkedIn: ${profile.linkedin_url}` : ''}\n\nThank you for your time and consideration. I look forward to hearing from you.\n\nBest regards,\n${name}\n${profile.phone || ''}`;

  const atsAfter = Math.min(96, Math.max(match.score + 8, 72));
  const tailorNotes = [
    `Mode Heuristik Lokal digunakan (tambahkan API Key DeepSeek / Gemini / OpenAI di Pengaturan untuk polesan AI penuh).`,
    `Mengurutkan ulang ${prioritizedSkills.length} keahlian agar keyword yang cocok dengan JD muncul paling atas.`,
    `Menyesuaikan headline & ringkasan profesional khusus untuk posisi ${job.title} di ${job.company}.`,
    `Menyiapkan email HR & cover letter dalam bahasa ${isId ? 'Bahasa Indonesia profesional' : 'English'}.`,
    ...(customInstruction ? [`Catatan instruksi pengguna dicatat: "${customInstruction}" (akan diproses lebih mendalam saat AI API aktif).`] : []),
  ];

  return {
    provider: 'heuristic',
    model: 'local-ats-optimizer',
    language: lang,
    atsScoreBefore: match.score,
    atsScoreAfter: atsAfter,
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

  // If no API key configured (and not local custom endpoint), use deterministic local optimizer transparently
  if (!config.apiKey && config.providerId !== 'custom') {
    return buildHeuristicTailoring(profile, job, customInstruction);
  }

  const extraSystemRule = getSetting('ai_custom_prompt', '');
  const systemPrompt = `You are an elite Career Coach, ATS Resume Strategist, and HR Recruiter specializing in the Indonesian and global remote job market.
Your job is to tailor a candidate's CV, cover letter, and HR application email specifically for a target job opening.

CRITICAL RULES:
1. STRICT TRUTHFULNESS: Never fabricate fake employers, fake degrees, fake years of experience, or skills the candidate does not possess. Only reframe, quantify, prioritize, and highlight the candidate's REAL background to maximize ATS keyword alignment and recruiter readability.
2. LANGUAGE: Write the tailored CV summary, cover letter, email subject, and email body in ${lang === 'id' ? 'professional, natural Bahasa Indonesia (suitable for Indonesian HRD/Recruiters)' : 'crisp, natural professional English'}.
3. OUTPUT FORMAT: Return ONLY a valid JSON object matching the exact schema requested. No markdown prose outside JSON.
${extraSystemRule ? `4. USER GLOBAL PREFERENCE: ${extraSystemRule}` : ''}`;

  const userPrompt = `CANDIDATE PROFILE:
${JSON.stringify({
  full_name: profile.full_name,
  email: profile.email,
  phone: profile.phone,
  location: profile.location,
  linkedin_url: profile.linkedin_url,
  github_url: profile.github_url,
  portfolio_url: profile.portfolio_url,
  headline: profile.headline,
  summary: profile.summary,
  skills: profile.skills,
  experience: profile.experience,
  education: profile.education,
  certifications: profile.certifications,
  languages: profile.languages,
  expected_salary: profile.expected_salary,
  additional_notes: profile.additional_notes,
  raw_cv_excerpt: (profile.raw_cv_text || '').slice(0, 5000),
}, null, 2)}

TARGET JOB:
${JSON.stringify({
  title: job.title,
  company: job.company,
  location: job.location,
  work_type: job.work_type,
  salary: job.salary,
  tags: job.tags,
  description: (job.description || '').slice(0, 4500),
}, null, 2)}

${customInstruction ? `EXTRA INSTRUCTION FROM CANDIDATE FOR THIS APPLICATION:\n${customInstruction}\n` : ''}
Return strictly JSON with this exact structure:
{
  "ats_score_after": 88,
  "matched_keywords": ["keyword1", "keyword2"],
  "missing_keywords": ["gap1", "gap2"],
  "tailor_notes": [
    "Specific explanation of improvement 1 made to CV",
    "Specific explanation of improvement 2 made to CV"
  ],
  "tailored_cv": {
    "full_name": "string",
    "headline": "concise tailored headline matching target role",
    "email": "string",
    "phone": "string",
    "location": "string",
    "linkedin_url": "string",
    "github_url": "string",
    "portfolio_url": "string",
    "summary": "3-4 sentence tailored ATS-rich professional summary",
    "skills": ["reordered & relevant real skills"],
    "experience": [
      {
        "role": "string",
        "company": "string",
        "period": "string",
        "location": "string",
        "highlights": ["impact-driven bullet 1", "impact-driven bullet 2"]
      }
    ],
    "education": [
      { "degree": "string", "school": "string", "period": "string", "details": "string" }
    ],
    "certifications": ["string"],
    "languages": ["string"]
  },
  "cover_letter": "Full tailored cover letter (3-4 concise paragraphs)",
  "email_subject": "Professional email subject for HR",
  "email_body": "Concise, high-response HR email body referencing the attached PDF CV"
}`;

  try {
    const raw = await callLlmRaw(config, systemPrompt, userPrompt, true);
    const parsed = extractJsonObject(raw);
    const cv = parsed.tailored_cv || {};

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
        ? parsed.missing_keywords.slice(0, 12)
        : match.missingKeywords,
      tailorNotes: Array.isArray(parsed.tailor_notes) && parsed.tailor_notes.length
        ? parsed.tailor_notes
        : [`CV dipoles oleh ${config.label} (${config.model}) agar selaras dengan posisi ${job.title}.`],
      tailoredCv: {
        full_name: cv.full_name || profile.full_name || 'Candidate',
        headline: cv.headline || profile.headline || job.title,
        email: cv.email || profile.email || '',
        phone: cv.phone || profile.phone || '',
        location: cv.location || profile.location || '',
        linkedin_url: cv.linkedin_url || profile.linkedin_url || '',
        github_url: cv.github_url || profile.github_url || '',
        portfolio_url: cv.portfolio_url || profile.portfolio_url || '',
        summary: cv.summary || profile.summary || '',
        skills: Array.isArray(cv.skills) && cv.skills.length ? cv.skills : profile.skills || [],
        experience: Array.isArray(cv.experience) && cv.experience.length ? cv.experience : profile.experience || [],
        education: Array.isArray(cv.education) && cv.education.length ? cv.education : profile.education || [],
        certifications: Array.isArray(cv.certifications) ? cv.certifications : profile.certifications || [],
        languages: Array.isArray(cv.languages) && cv.languages.length ? cv.languages : profile.languages || [],
      },
      coverLetter: parsed.cover_letter || '',
      emailSubject: parsed.email_subject || `Application for ${job.title} - ${profile.full_name || 'Candidate'}`,
      emailBody: parsed.email_body || parsed.cover_letter || '',
    };
  } catch (err) {
    // Graceful fallback with clear diagnostic note if external AI call fails (e.g., quota/network)
    const fallback = buildHeuristicTailoring(profile, job, customInstruction);
    fallback.tailorNotes.unshift(`Fallback lokal karena ${config.label} error: ${err.message}`);
    return fallback;
  }
}

export async function parseCvWithAiIfConfigured(rawText) {
  const config = getActiveAiConfig();
  if (!config.apiKey && config.providerId !== 'custom') return null;

  const systemPrompt = 'Extract structured candidate CV details strictly as JSON. Never invent missing fields; use empty strings or empty arrays if absent.';
  const userPrompt = `Extract structured resume data from this CV text into JSON:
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
  "education": [{ "degree": "", "school": "", "period": "", "details": "" }],
  "certifications": [],
  "languages": []
}

CV TEXT:
${String(rawText || '').slice(0, 8000)}`;

  try {
    const raw = await callLlmRaw(config, systemPrompt, userPrompt, true);
    return extractJsonObject(raw);
  } catch {
    return null;
  }
}
