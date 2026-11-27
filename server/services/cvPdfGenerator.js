import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { GENERATED_CVS_DIR } from '../db/database.js';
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
    lines.push(`## ${isId ? 'KEAHLIAN UTAMA' : 'CORE SKILLS'}`);
    lines.push(cv.skills.join(' • '));
    lines.push('');
  }

  if (Array.isArray(cv.experience) && cv.experience.length) {
    lines.push(`## ${isId ? 'PENGALAMAN KERJA' : 'WORK EXPERIENCE'}`);
    for (const exp of cv.experience) {
      const header = [exp.role, exp.company].filter(Boolean).join(' — ');
      lines.push(`### ${header || 'Experience'}`);
      const meta = [exp.period, exp.location].filter(Boolean).join(' | ');
      if (meta) lines.push(`*${meta}*`);
      for (const h of exp.highlights || []) {
        lines.push(`- ${h}`);
      }
      lines.push('');
    }
  }

  if (Array.isArray(cv.education) && cv.education.length) {
    lines.push(`## ${isId ? 'PENDIDIKAN' : 'EDUCATION'}`);
    for (const edu of cv.education) {
      const title = [edu.degree, edu.school].filter(Boolean).join(' — ');
      lines.push(`- **${title}**${edu.period ? ` (${edu.period})` : ''}${edu.details ? ` — ${edu.details}` : ''}`);
    }
    lines.push('');
  }

  if (Array.isArray(cv.certifications) && cv.certifications.length) {
    lines.push(`## ${isId ? 'SERTIFIKASI' : 'CERTIFICATIONS'}`);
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
  const outputPath = path.join(GENERATED_CVS_DIR, filename);

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 44, bottom: 44, left: 48, right: 48 },
      info: {
        Title: `CV - ${cv.full_name || 'Candidate'} (${job.title || 'Application'})`,
        Author: cv.full_name || 'Candidate',
        Subject: `ATS-Optimized Resume for ${job.title || ''} at ${job.company || ''}`,
      },
    });

    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);

    const INK = '#0F172A';
    const MUTED = '#475569';
    const ACCENT = '#0F766E';
    const RULE = '#CBD5E1';
    const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    const addSectionTitle = (title) => {
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.moveDown(0.55);
      doc.font('Helvetica-Bold').fontSize(10).fillColor(ACCENT).text(title.toUpperCase(), { characterSpacing: 0.8 });
      const y = doc.y + 2;
      doc.moveTo(doc.page.margins.left, y).lineTo(doc.page.margins.left + pageWidth, y).strokeColor(RULE).lineWidth(0.75).stroke();
      doc.moveDown(0.45);
    };

    // Header
    doc.font('Helvetica-Bold').fontSize(19).fillColor(INK).text(cv.full_name || 'Candidate Name');
    if (cv.headline) {
      doc.moveDown(0.12);
      doc.font('Helvetica').fontSize(10.5).fillColor(ACCENT).text(cv.headline);
    }

    const contactParts = [cv.location, cv.email, cv.phone, cv.linkedin_url, cv.github_url, cv.portfolio_url].filter(Boolean);
    if (contactParts.length) {
      doc.moveDown(0.25);
      doc.font('Helvetica').fontSize(8.8).fillColor(MUTED).text(contactParts.join('  |  '), { lineGap: 2 });
    }

    // Summary
    if (cv.summary) {
      addSectionTitle(isId ? 'Ringkasan Profesional' : 'Professional Summary');
      doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(cv.summary, { lineGap: 2.5, align: 'left' });
    }

    // Core Skills
    if (Array.isArray(cv.skills) && cv.skills.length) {
      addSectionTitle(isId ? 'Keahlian Utama' : 'Core Skills');
      doc.font('Helvetica').fontSize(9.3).fillColor(INK).text(cv.skills.join('  •  '), { lineGap: 3 });
    }

    // Experience
    if (Array.isArray(cv.experience) && cv.experience.length) {
      addSectionTitle(isId ? 'Pengalaman Kerja' : 'Work Experience');
      for (const exp of cv.experience) {
        if (doc.y > doc.page.height - 100) doc.addPage();
        const roleLine = [exp.role, exp.company].filter(Boolean).join(' — ');
        doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(roleLine || 'Experience');

        const meta = [exp.period, exp.location].filter(Boolean).join('  |  ');
        if (meta) {
          doc.font('Helvetica-Oblique').fontSize(8.8).fillColor(MUTED).text(meta);
        }
        doc.moveDown(0.2);

        for (const bullet of exp.highlights || []) {
          if (doc.y > doc.page.height - 65) doc.addPage();
          doc.font('Helvetica').fontSize(9.2).fillColor(INK).text(`•  ${bullet}`, {
            indent: 8,
            lineGap: 2,
          });
        }
        doc.moveDown(0.45);
      }
    }

    // Education
    if (Array.isArray(cv.education) && cv.education.length) {
      addSectionTitle(isId ? 'Pendidikan' : 'Education');
      for (const edu of cv.education) {
        const line = [edu.degree, edu.school].filter(Boolean).join(' — ');
        doc.font('Helvetica-Bold').fontSize(9.6).fillColor(INK).text(line || 'Education');
        const sub = [edu.period, edu.details].filter(Boolean).join('  |  ');
        if (sub) {
          doc.font('Helvetica').fontSize(8.8).fillColor(MUTED).text(sub);
        }
        doc.moveDown(0.3);
      }
    }

    // Certifications
    if (Array.isArray(cv.certifications) && cv.certifications.length) {
      addSectionTitle(isId ? 'Sertifikasi' : 'Certifications');
      for (const cert of cv.certifications) {
        doc.font('Helvetica').fontSize(9.2).fillColor(INK).text(`•  ${cert}`, { indent: 8, lineGap: 2 });
      }
    }

    // Languages
    if (Array.isArray(cv.languages) && cv.languages.length) {
      addSectionTitle(isId ? 'Bahasa' : 'Languages');
      doc.font('Helvetica').fontSize(9.2).fillColor(INK).text(cv.languages.join('  •  '));
    }

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  return outputPath;
}
