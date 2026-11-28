import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { getUserGeneratedCvsDir } from '../db/database.js';
import { slugifyFilename } from '../utils/text.js';

export function buildTailoredCvMarkdown(cv = {}, lang = 'en') {
  const isId = lang === 'id';
  const lines = [];
  lines.push(`# ${cv.full_name || 'Candidate Name'}`);
  if (cv.headline) lines.push(`**${cv.headline}**`);

  const contacts = [cv.location, cv.email, cv.phone, cv.linkedin_url, cv.github_url, cv.portfolio_url].filter(Boolean);
  if (contacts.length) lines.push(contacts.join(' | '));
  lines.push('');

  if (cv.summary) {
    lines.push(`## ${isId ? 'RINGKASAN PROFESIONAL' : 'PROFESSIONAL SUMMARY'}`);
    lines.push(cv.summary);
    lines.push('');
  }

  if (Array.isArray(cv.skills) && cv.skills.length) {
    lines.push(`## ${isId ? 'KEAHLIAN TEKNIS & SOFTWARE' : 'TECHNICAL SKILLS & SOFTWARE'}`);
    lines.push(cv.skills.join(' • '));
    lines.push('');
  }

  const renderBlocks = (heading, list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    lines.push(`## ${heading}`);
    for (const item of list) {
      const header = [item.role, item.company].filter(Boolean).join(' — ');
      lines.push(`### ${header || 'Experience'}`);
      const meta = [item.period, item.location].filter(Boolean).join(' | ');
      if (meta) lines.push(`*${meta}*`);
      for (const h of item.highlights || []) {
        lines.push(`- ${h}`);
      }
      lines.push('');
    }
  };

  renderBlocks(isId ? 'PENGALAMAN KERJA' : 'PROFESSIONAL EXPERIENCE', cv.experience);
  renderBlocks(isId ? 'PROYEK, RISET & PENGALAMAN LAPANGAN' : 'PROJECTS, RESEARCH & FIELDWORK', cv.projects);
  renderBlocks(isId ? 'PENGALAMAN ORGANISASI & KEPEMIMPINAN' : 'LEADERSHIP & ORGANIZATIONS', cv.organizations);

  if (Array.isArray(cv.education) && cv.education.length) {
    lines.push(`## ${isId ? 'PENDIDIKAN' : 'EDUCATION'}`);
    for (const edu of cv.education) {
      const title = [edu.degree, edu.school].filter(Boolean).join(' — ');
      lines.push(`- **${title}**${edu.period ? ` (${edu.period})` : ''}${edu.details ? `\n  ${edu.details}` : ''}`);
    }
    lines.push('');
  }

  if (Array.isArray(cv.certifications) && cv.certifications.length) {
    lines.push(`## ${isId ? 'SERTIFIKASI, PELATIHAN & PENGHARGAAN' : 'CERTIFICATIONS, TRAINING & AWARDS'}`);
    for (const c of cv.certifications) lines.push(`- ${c}`);
    lines.push('');
  }

  if (Array.isArray(cv.languages) && cv.languages.length) {
    lines.push(`## ${isId ? 'BAHASA' : 'LANGUAGES'}`);
    lines.push(cv.languages.join(' • '));
  }

  return lines.join('\n').trim();
}

export async function generateAtsPdfCv(cv = {}, job = {}, lang = 'en') {
  const isId = lang === 'id';
  const filename = `CV_${slugifyFilename(cv.full_name || 'Candidate')}_${slugifyFilename(job.company || 'Company')}_${Date.now()}.pdf`;
  const outputPath = path.join(getUserGeneratedCvsDir(), filename);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 40, bottom: 40, left: 44, right: 44 },
      info: {
        Title: `CV - ${cv.full_name || 'Candidate'}`,
        Author: cv.full_name || 'Candidate',
        Subject: `${job.title || ''} - ${job.company || ''}`,
      },
    });

    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    const INK = '#0F172A';
    const MUTED = '#475569';
    const ACCENT = '#0F4C5C';
    const RULE = '#CBD5E1';
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    const addSectionTitle = (title) => {
      if (doc.y > doc.page.height - 95) doc.addPage();
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold').fontSize(9.8).fillColor(ACCENT).text(title.toUpperCase(), { characterSpacing: 0.7 });
      const y = doc.y + 2;
      doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.margins.left + pageWidth, y).strokeColor(RULE).lineWidth(0.75).stroke();
      doc.moveDown(0.4);
    };

    const renderEntrySection = (title, items) => {
      if (!Array.isArray(items) || items.length === 0) return;
      addSectionTitle(title);
      for (const exp of items) {
        if (doc.y > doc.page.height - 90) doc.addPage();
        const roleLine = [exp.role, exp.company].filter(Boolean).join(' — ');
        doc.font('Helvetica-Bold').fontSize(9.8).fillColor(INK).text(roleLine || 'Experience');

        const meta = [exp.period, exp.location].filter(Boolean).join('  |  ');
        if (meta) {
          doc.font('Helvetica-Oblique').fontSize(8.7).fillColor(MUTED).text(meta);
        }
        doc.moveDown(0.16);

        for (const bullet of exp.highlights || []) {
          if (doc.y > doc.page.height - 58) doc.addPage();
          doc.font('Helvetica').fontSize(9.1).fillColor(INK).text(`•  ${bullet}`, {
            indent: 8,
            lineGap: 1.8,
          });
        }
        doc.moveDown(0.4);
      }
    };

    // Header
    doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text(cv.full_name || 'Candidate Name');
    if (cv.headline) {
      doc.moveDown(0.1);
      doc.font('Helvetica-Bold').fontSize(10.2).fillColor(ACCENT).text(cv.headline);
    }

    const contactParts = [cv.location, cv.email, cv.phone, cv.linkedin_url, cv.github_url, cv.portfolio_url].filter(Boolean);
    if (contactParts.length) {
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(8.7).fillColor(MUTED).text(contactParts.join('  |  '), { lineGap: 1.8 });
    }

    // Summary
    if (cv.summary) {
      addSectionTitle(isId ? 'Profil Profesional' : 'Professional Profile');
      doc.font('Helvetica').fontSize(9.3).fillColor(INK).text(cv.summary, { lineGap: 2.2, align: 'justify' });
    }

    // Education (placed prominently if fresh/early-career or standard after experience)
    const totalExpCount = (cv.experience || []).length;
    const renderEducation = () => {
      if (!Array.isArray(cv.education) || cv.education.length === 0) return;
      addSectionTitle(isId ? 'Pendidikan' : 'Education');
      for (const edu of cv.education) {
        if (doc.y > doc.page.height - 75) doc.addPage();
        const line = [edu.degree, edu.school].filter(Boolean).join(' — ');
        doc.font('Helvetica-Bold').fontSize(9.6).fillColor(INK).text(line || 'Education');
        if (edu.period) {
          doc.font('Helvetica-Oblique').fontSize(8.7).fillColor(MUTED).text(edu.period);
        }
        if (edu.details) {
          doc.font('Helvetica').fontSize(9).fillColor(INK).text(edu.details, { lineGap: 1.6 });
        }
        doc.moveDown(0.3);
      }
    };

    if (totalExpCount <= 1) renderEducation();

    // Experience, Projects/Research/Fieldwork, Organizations
    renderEntrySection(isId ? 'Pengalaman Kerja & Magang' : 'Professional Experience', cv.experience);
    renderEntrySection(isId ? 'Proyek, Riset & Pengalaman Lapangan' : 'Projects, Research & Fieldwork', cv.projects);
    renderEntrySection(isId ? 'Organisasi & Kepemimpinan' : 'Leadership & Organizational Experience', cv.organizations);

    if (totalExpCount > 1) renderEducation();

    // Technical Skills & Software
    if (Array.isArray(cv.skills) && cv.skills.length) {
      addSectionTitle(isId ? 'Keahlian Teknis & Software' : 'Technical Skills & Software');
      doc.font('Helvetica').fontSize(9.1).fillColor(INK).text(cv.skills.join('  •  '), { lineGap: 2.4 });
    }

    // Certifications & Awards
    if (Array.isArray(cv.certifications) && cv.certifications.length) {
      addSectionTitle(isId ? 'Sertifikasi, Pelatihan & Penghargaan' : 'Certifications, Training & Honors');
      for (const cert of cv.certifications) {
        if (doc.y > doc.page.height - 55) doc.addPage();
        doc.font('Helvetica').fontSize(9.1).fillColor(INK).text(`•  ${cert}`, { indent: 8, lineGap: 1.8 });
      }
    }

    // Languages
    if (Array.isArray(cv.languages) && cv.languages.length) {
      addSectionTitle(isId ? 'Bahasa' : 'Languages');
      doc.font('Helvetica').fontSize(9.1).fillColor(INK).text(cv.languages.join('  •  '));
    }

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return outputPath;
}
