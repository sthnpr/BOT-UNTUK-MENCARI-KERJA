import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import mammoth from 'mammoth';
import { extractEmailsFromText, extractKeywords, KNOWN_SKILLS } from '../utils/text.js';

const require = createRequire(import.meta.url);
// Import internal parser directly to avoid pdf-parse v1.1.1's notorious index.js test-file side effect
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

  // .txt, .md, .rtf fallback
  return buffer.toString('utf8').replace(/\r\n/g, '\n').trim();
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
      education: [],
    };
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const emails = extractEmailsFromText(text);
  const email = emails[0] || '';

  // Indonesian & international phone numbers
  const phoneMatch = text.match(/(?:\+62|62|08|\+\d{1,3})[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{2,5}/);
  const phone = phoneMatch ? phoneMatch[0].trim() : '';

  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i);
  const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i);
  const portfolioMatch = text.match(/https?:\/\/(?!(?:www\.)?(?:linkedin|github|gmail|yahoo)\.com)[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s,)]*)?/i);

  // Full name is typically the first clean non-URL, non-email line
  let fullName = '';
  for (const line of lines.slice(0, 6)) {
    if (
      line.length >= 3 &&
      line.length <= 60 &&
      !line.includes('@') &&
      !/https?:\/\//i.test(line) &&
      !/^(curriculum vitae|resume|cv|profile|profil)$/i.test(line)
    ) {
      fullName = line.replace(/^#+\s*/, '').trim();
      break;
    }
  }

  // Headline often appears right below name
  let headline = '';
  const nameIdx = lines.findIndex((l) => l.includes(fullName));
  if (nameIdx >= 0 && lines[nameIdx + 1]) {
    const candidate = lines[nameIdx + 1];
    if (
      candidate.length >= 4 &&
      candidate.length <= 90 &&
      !candidate.includes('@') &&
      !/^\+?\d/.test(candidate)
    ) {
      headline = candidate;
    }
  }

  // Extract known skills present in CV
  const lower = text.toLowerCase();
  const skills = [];
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      skills.push(skill.length <= 3 ? skill.toUpperCase() : skill.replace(/\b\w/g, (c) => c.toUpperCase()));
    }
  }
  const finalSkills = skills.length > 0 ? [...new Set(skills)].slice(0, 28) : extractKeywords(text, 16);

  // Split sections by common headings (Indonesian & English)
  const sectionPattern = /^(summary|about|about me|profile|profil|ringkasan|tentang saya|experience|work experience|pengalaman|pengalaman kerja|education|pendidikan|skills|keahlian|kemampuan|projects|proyek|certifications|sertifikasi)\s*:?$/i;
  const sections = {};
  let activeSection = 'intro';
  sections[activeSection] = [];

  for (const line of lines) {
    const cleanHeading = line.replace(/^#+\s*/, '').trim();
    if (sectionPattern.test(cleanHeading)) {
      const key = cleanHeading.toLowerCase();
      if (/summary|about|profile|profil|ringkasan|tentang/.test(key)) activeSection = 'summary';
      else if (/experience|pengalaman/.test(key)) activeSection = 'experience';
      else if (/education|pendidikan/.test(key)) activeSection = 'education';
      else if (/skill|keahlian|kemampuan/.test(key)) activeSection = 'skills';
      else if (/certif|sertif/.test(key)) activeSection = 'certifications';
      else activeSection = 'other';
      sections[activeSection] = sections[activeSection] || [];
      continue;
    }
    sections[activeSection].push(line);
  }

  const summary = (sections.summary || []).join(' ').slice(0, 700) ||
    lines.slice(Math.max(1, nameIdx + 1), Math.max(5, nameIdx + 5))
      .filter((l) => !l.includes('@') && l.length > 25)
      .join(' ')
      .slice(0, 500);

  // Parse simple experience blocks
  const expLines = sections.experience || [];
  const experience = [];
  let currentExp = null;
  const dateRegex = /(20\d{2}|19\d{2}|present|sekarang|now|current)/i;

  for (const line of expLines) {
    const isBullet = /^[-•*▪‣]/.test(line);
    if (!isBullet && (dateRegex.test(line) || line.includes('|') || line.includes(' - ') || line.includes(' at ') || line.includes(' di '))) {
      if (currentExp) experience.push(currentExp);
      const parts = line.split(/\s*[|–—]\s*|\s+at\s+|\s+di\s+/i);
      currentExp = {
        role: (parts[0] || line).slice(0, 80),
        company: (parts[1] || '').slice(0, 80),
        period: (parts[2] || (line.match(/(?:Jan|Feb|Mar|Apr|May|Mei|Jun|Jul|Aug|Agu|Sep|Oct|Okt|Nov|Dec|Des)?\s*\d{4}\s*[-–]\s*(?:(?:Jan|Feb|Mar|Apr|May|Mei|Jun|Jul|Aug|Agu|Sep|Oct|Okt|Nov|Dec|Des)?\s*\d{4}|Present|Sekarang|Now)/i)?.[0] || '')),
        location: '',
        highlights: [],
      };
    } else if (currentExp) {
      const cleaned = line.replace(/^[-•*▪‣]\s*/, '').trim();
      if (cleaned.length > 6) currentExp.highlights.push(cleaned);
    } else if (line.length > 8) {
      currentExp = { role: line.slice(0, 80), company: '', period: '', location: '', highlights: [] };
    }
  }
  if (currentExp) experience.push(currentExp);

  // Parse simple education blocks
  const eduLines = sections.education || [];
  const education = [];
  for (let i = 0; i < eduLines.length; i++) {
    const line = eduLines[i];
    if (line.length > 4) {
      const yearMatch = line.match(/\b(19|20)\d{2}(?:\s*[-–]\s*(?:(19|20)\d{2}|Present|Sekarang))?/i);
      education.push({
        degree: line.slice(0, 100),
        school: eduLines[i + 1] && !dateRegex.test(eduLines[i + 1]) ? eduLines[++i].slice(0, 100) : '',
        period: yearMatch ? yearMatch[0] : '',
        details: '',
      });
      if (education.length >= 4) break;
    }
  }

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
    experience: experience.slice(0, 6),
    education: education.slice(0, 3),
  };
}
