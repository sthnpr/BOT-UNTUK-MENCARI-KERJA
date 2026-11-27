import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';
import { extractEmailsFromText, extractKeywords, KNOWN_SKILLS } from '../utils/text.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

export async function extractTextFromCvFile(filePath, originalName = '') {
  const ext = path.extname(originalName || filePath).toLowerCase();
  const buffer = fs.readFileSync(filePath);

  if (ext === '.pdf') {
    const parsed = await pdfParse(buffer);
    return (parsed.text || '').replace(/\r\n/g, '\n').trim();
  }

  if (ext === '.docx') {
    const parsed = await mammoth.extractRawText({ buffer });
    return (parsed.value || '').replace(/\r\n/g, '\n').trim();
  }

  return buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
}

function parseEntryBlocks(lines = []) {
  const entries = [];
  let current = null;
  const dateRegex = /\b(?:(?:Jan|Feb|Mar|Apr|May|Mei|Jun|Jul|Aug|Agu|Sep|Oct|Okt|Nov|Dec|Des)[a-z]*\.?\s+)?(?:19|20)\d{2}\s*(?:[-–—]|to|s\/d|sampai)\s*(?:(?:(?:Jan|Feb|Mar|Apr|May|Mei|Jun|Jul|Aug|Agu|Sep|Oct|Okt|Nov|Dec|Des)[a-z]*\.?\s+)?(?:19|20)\d{2}|Present|Sekarang|Current|Now)\b|\b(?:19|20)\d{2}\b/i;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const isBullet = /^[-•*▪‣◦·]\s+/.test(line) || /^\d+\.\s+/.test(line);

    if (
      !isBullet &&
      line.length <= 125 &&
      (dateRegex.test(line) || /\s(?:\||—|–|at|di)\s/i.test(line))
    ) {
      if (current && (current.role || current.highlights.length)) {
        entries.push(current);
      }
      const periodMatch = line.match(dateRegex);
      const period = periodMatch ? periodMatch[0].trim() : '';
      const withoutPeriod = period ? line.replace(period, '').replace(/\(\s*\)/g, '').trim() : line;
      const parts = withoutPeriod
        .split(/\s*(?:\||—|–)\s*|\s+(?:at|di)\s+/i)
        .map((p) => p.replace(/^[-,:\s]+|[-,:\s]+$/g, '').trim())
        .filter(Boolean);

      current = {
        role: parts[0] || withoutPeriod || line,
        company: parts[1] || '',
        period,
        location: parts[2] || '',
        highlights: [],
      };
    } else if (current) {
      const cleaned = line.replace(/^[-•*▪‣◦·]\s*/, '').trim();
      // If company was on the second non-bullet line right after role
      if (!isBullet && !current.company && current.highlights.length === 0 && cleaned.length <= 85) {
        current.company = cleaned;
      } else if (cleaned.length > 3) {
        current.highlights.push(cleaned);
      }
    } else {
      current = {
        role: line.replace(/^[-•*▪‣◦·]\s*/, '').slice(0, 110),
        company: '',
        period: '',
        location: '',
        highlights: [],
      };
    }
  }
  if (current && (current.role || current.highlights.length)) {
    entries.push(current);
  }
  return entries;
}

export function parseCvTextHeuristically(rawText = '') {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) {
    return {
      full_name: '',
      email: '',
      phone: '',
      linkedin_url: '',
      github_url: '',
      portfolio_url: '',
      headline: '',
      summary: '',
      skills: [],
      experience: [],
      projects: [],
      organizations: [],
      education: [],
      certifications: [],
    };
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const emails = extractEmailsFromText(text);
  const email = emails[0] || '';

  const phoneMatch = text.match(/(?:\+62|62|08|\+\d{1,3})[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{2,5}/);
  const phone = phoneMatch ? phoneMatch[0].trim() : '';

  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);
  const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i);
  const portfolioMatch = text.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github|gmail|yahoo)\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s,)]*)?/i);

  let fullName = '';
  for (const line of lines.slice(0, 6)) {
    if (
      line.length >= 3 &&
      line.length <= 65 &&
      !line.includes('@') &&
      !/https?:\/\//i.test(line) &&
      !/^(curriculum vitae|resume|cv|profile|profil)$/i.test(line)
    ) {
      fullName = line.replace(/^#+\s*/, '').trim();
      break;
    }
  }

  let headline = '';
  const nameIdx = lines.findIndex((l) => fullName && l.includes(fullName));
  if (nameIdx >= 0 && lines[nameIdx + 1]) {
    const candidate = lines[nameIdx + 1];
    if (
      candidate.length >= 4 &&
      candidate.length <= 100 &&
      !candidate.includes('@') &&
      !/^\+?\d/.test(candidate)
    ) {
      headline = candidate;
    }
  }

  const lower = text.toLowerCase();
  const skills = [];
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      skills.push(skill.length <= 3 ? skill.toUpperCase() : skill.replace(/\b\w/g, (c) => c.toUpperCase()));
    }
  }

  // Comprehensive section splitter preserving EVERY section of a real CV
  const sectionMatchers = [
    { key: 'summary', regex: /^(professional\s+summary|executive\s+summary|summary|about\s*me|about|profile|profil|ringkasan(?:\s+profesional)?|tentang\s+saya|career\s+objective|objective)\s*:?$/i },
    { key: 'experience', regex: /^(work\s+experience|professional\s+experience|employment\s+history|experience|internship(?:s)?|pengalaman\s+kerja|pengalaman\s+profesional|pengalaman|riwayat\s+pekerjaan|magang)\s*:?$/i },
    { key: 'projects', regex: /^(projects?(?:\s*(?:&|and|\/)\s*(?:research|fieldwork|publications?))?|academic\s+projects?|research(?:\s+experience|\s*(?:&|and)\s*projects?)?|fieldwork|field\s+experience|publications?|proyek(?:\s*(?:&|dan)\s*(?:riset|penelitian))?|penelitian|riset|tugas\s+akhir|publikasi|karya\s+ilmiah)\s*:?$/i },
    { key: 'organizations', regex: /^(organizational\s+experience|organizations?|leadership(?:\s+&\s+activities|\s+experience)?|volunteer(?:ing)?|extracurricular|organisasi|pengalaman\s+organisasi|kepemimpinan|kepanitiaan)\s*:?$/i },
    { key: 'education', regex: /^(education(?:al\s+background)?|academic\s+background|pendidikan|riwayat\s+pendidikan)\s*:?$/i },
    { key: 'skills', regex: /^(technical\s+skills?|core\s+skills?|skills?(?:\s+&\s+tools|\s+&\s+software)?|software(?:\s+skills)?|competencies|keahlian|kemampuan|keterampilan|tools)\s*:?$/i },
    { key: 'certifications', regex: /^(certifications?(?:\s+&\s+licenses|\s+&\s+training)?|licenses?|courses?|trainings?|awards?(?:\s+&\s+honors)?|achievements?|sertifikasi|pelatihan|penghargaan|prestasi)\s*:?$/i },
    { key: 'languages', regex: /^(languages?|bahasa)\s*:?$/i },
  ];

  const sections = { intro: [] };
  let activeSection = 'intro';

  for (const line of lines) {
    const cleanHeading = line.replace(/^#+\s*/, '').replace(/[*_]/g, '').trim();
    const matched = sectionMatchers.find((m) => m.regex.test(cleanHeading));
    if (matched) {
      activeSection = matched.key;
      sections[activeSection] = sections[activeSection] || [];
      continue;
    }
    sections[activeSection] = sections[activeSection] || [];
    sections[activeSection].push(line);
  }

  // Also harvest explicit skills from the skills section so domain tools (e.g. Petrel, Hampson-Russell, Oasis Montaj, Kingdom, Surpac) are never missed!
  if (sections.skills?.length) {
    const rawSkillItems = sections.skills
      .join(', ')
      .split(/[,•|;/]+/)
      .map((s) => s.replace(/^[-*:]+\s*/, '').replace(/^[A-Za-z\s]+:\s*/, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 42);
    for (const item of rawSkillItems) {
      if (!skills.some((x) => x.toLowerCase() === item.toLowerCase())) {
        skills.push(item);
      }
    }
  }

  const finalSkills = skills.length > 0 ? [...new Set(skills)].slice(0, 45) : extractKeywords(text, 24);

  const summary =
    (sections.summary || []).join(' ').trim() ||
    (sections.intro || [])
      .slice(Math.max(1, nameIdx + 1))
      .filter((l) => !l.includes('@') && !/https?:\/\//i.test(l) && l.length > 35)
      .join(' ')
      .trim();

  const experience = parseEntryBlocks(sections.experience || []);
  const projects = parseEntryBlocks(sections.projects || []);
  const organizations = parseEntryBlocks(sections.organizations || []);

  // Parse Education preserving GPA, Thesis, Honors
  const eduLines = sections.education || [];
  const education = [];
  let currEdu = null;
  const yearRegex = /\b(19|20)\d{2}(?:\s*[-–—]\s*(?:(19|20)\d{2}|Present|Sekarang))?/i;

  for (const line of eduLines) {
    const isBullet = /^[-•*▪‣]/.test(line);
    const isDetailLine = isBullet || /\b(gpa|ipk|thesis|skripsi|tugas akhir|cum\s*laude|honors|coursework)\b/i.test(line);
    if (!isDetailLine && (!currEdu || yearRegex.test(line) || /\b(universit|institut|school|college|bachelor|master|sarjana|s1|s2|s3|d3|d4|teknik|faculty)\b/i.test(line))) {
      if (currEdu && !currEdu.school && !yearRegex.test(currEdu.period)) {
        currEdu.school = line;
        const ym = line.match(yearRegex);
        if (ym) currEdu.period = ym[0];
      } else {
        if (currEdu) education.push(currEdu);
        const ym = line.match(yearRegex);
        const parts = line.split(/\s*[|—–]\s*/);
        currEdu = {
          degree: parts[0] || line,
          school: parts[1] || '',
          period: ym ? ym[0] : (parts[2] || ''),
          details: '',
        };
      }
    } else if (currEdu) {
      const cleanDetail = line.replace(/^[-•*▪‣]\s*/, '').trim();
      currEdu.details = [currEdu.details, cleanDetail].filter(Boolean).join(' • ');
    }
  }
  if (currEdu) education.push(currEdu);

  const certifications = (sections.certifications || [])
    .map((l) => l.replace(/^[-•*▪‣]\s*/, '').trim())
    .filter((l) => l.length > 3);

  const languages = (sections.languages || [])
    .join(', ')
    .split(/[,•|;]+/)
    .map((l) => l.replace(/^[-*]\s*/, '').trim())
    .filter((l) => l.length > 2);

  return {
    full_name: fullName,
    email,
    phone,
    linkedin_url: linkedinMatch ? (linkedinMatch[0].startsWith('http') ? linkedinMatch[0] : `https://${linkedinMatch[0]}`) : '',
    github_url: githubMatch ? (githubMatch[0].startsWith('http') ? githubMatch[0] : `https://${githubMatch[0]}`) : '',
    portfolio_url: portfolioMatch ? portfolioMatch[0] : '',
    headline,
    summary,
    skills: finalSkills,
    experience,
    projects,
    organizations,
    education,
    certifications,
    ...(languages.length ? { languages } : {}),
  };
}
