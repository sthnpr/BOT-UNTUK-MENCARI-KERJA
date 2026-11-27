import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  db,
  getProfile,
  formatApplicationRow,
  logActivity,
} from '../db/database.js';
import { createOrRefreshTailoredApplication } from '../services/scheduler.js';
import { buildTailoredCvMarkdown, generateAtsPdfCv } from '../services/cvPdfGenerator.js';
import { sendApplicationEmail, isSmtpConfigured } from '../services/mailer.js';
import { sendNotification } from '../services/notifier.js';
import { buildLinkedInHrSearchUrl } from '../services/hrEmailFinder.js';
import { slugifyFilename } from '../utils/text.js';

const router = express.Router();

function getEnrichedApplicationById(id) {
  const row = db.prepare(`
    SELECT a.*,
      j.title AS job_title, j.company AS job_company, j.location AS job_location,
      j.country AS job_country, j.source AS job_source, j.url AS job_url,
      j.career_portal_url AS job_career_portal_url, j.linkedin_hr_url AS job_linkedin_hr_url,
      j.salary AS job_salary, j.description AS job_description, j.work_type AS job_work_type,
      j.company_domain AS job_company_domain, j.hr_email_confidence, j.hr_candidates_json
    FROM applications a
    JOIN jobs j ON j.id = a.job_id
    WHERE a.id = ?
  `).get(id);
  if (!row) return null;
  let hrCandidates = [];
  try { hrCandidates = JSON.parse(row.hr_candidates_json || '[]'); } catch { hrCandidates = []; }
  const profile = getProfile();
  return {
    ...formatApplicationRow(row),
    job_linkedin_hr_url: row.job_linkedin_hr_url || buildLinkedInHrSearchUrl(row.job_company, row.job_location),
    has_original_pdf: profile.has_original_pdf,
    original_cv_filename: profile.cv_filename || '',
    hr_candidates: hrCandidates,
  };
}

router.get('/', (req, res) => {
  const { status = 'all' } = req.query;
  const where = status && status !== 'all' ? `WHERE a.status = ?` : '';
  const params = status && status !== 'all' ? [status] : [];
  const rows = db.prepare(`
    SELECT a.*,
      j.title AS job_title, j.company AS job_company, j.location AS job_location,
      j.country AS job_country, j.source AS job_source, j.url AS job_url,
      j.career_portal_url AS job_career_portal_url, j.linkedin_hr_url AS job_linkedin_hr_url,
      j.salary AS job_salary, j.description AS job_description, j.work_type AS job_work_type,
      j.company_domain AS job_company_domain, j.hr_email_confidence, j.hr_candidates_json
    FROM applications a
    JOIN jobs j ON j.id = a.job_id
    ${where}
    ORDER BY a.updated_at DESC
  `).all(...params);

  const profile = getProfile();
  res.json({
    smtpReady: isSmtpConfigured(),
    hasOriginalPdf: profile.has_original_pdf,
    originalCvFilename: profile.cv_filename || '',
    applications: rows.map((row) => {
      let hrCandidates = [];
      try { hrCandidates = JSON.parse(row.hr_candidates_json || '[]'); } catch { hrCandidates = []; }
      return {
        ...formatApplicationRow(row),
        job_linkedin_hr_url: row.job_linkedin_hr_url || buildLinkedInHrSearchUrl(row.job_company, row.job_location),
        has_original_pdf: profile.has_original_pdf,
        original_cv_filename: profile.cv_filename || '',
        hr_candidates: hrCandidates,
      };
    }),
  });
});

router.get('/:id', (req, res) => {
  const app = getEnrichedApplicationById(Number(req.params.id));
  if (!app) return res.status(404).json({ error: 'Lamaran tidak ditemukan.' });
  res.json(app);
});

router.post('/tailor/:jobId', async (req, res) => {
  try {
    const jobId = Number(req.params.jobId);
    const customInstruction = String(req.body?.instruction || '').trim();
    const row = await createOrRefreshTailoredApplication(jobId, customInstruction);
    const enriched = getEnrichedApplicationById(row.id);
    logActivity(
      'ai_tailor',
      `CV & surat lamaran disiapkan untuk ${enriched.job_title} @ ${enriched.job_company} (ATS ${enriched.ats_score_before}% → ${enriched.ats_score_after}%).`,
      'success'
    );
    res.json({ ok: true, application: enriched });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = getEnrichedApplicationById(id);
    if (!existing) return res.status(404).json({ error: 'Lamaran tidak ditemukan.' });

    const {
      hr_email,
      email_subject,
      email_body,
      cover_letter,
      tailored_cv,
      use_original_pdf,
      status,
    } = req.body || {};

    let nextPdfPath = existing.tailored_pdf_path;
    let nextMarkdown = existing.tailored_cv_markdown;
    let nextTailoredCvJson = existing.tailored_cv_json;

    if (tailored_cv && typeof tailored_cv === 'object') {
      nextTailoredCvJson = JSON.stringify(tailored_cv);
      nextMarkdown = buildTailoredCvMarkdown(tailored_cv);
      nextPdfPath = await generateAtsPdfCv(tailored_cv, {
        title: existing.job_title,
        company: existing.job_company,
      });
    }

    const nextUseOrig = use_original_pdf !== undefined ? (use_original_pdf ? 1 : 0) : (existing.use_original_pdf ? 1 : 0);
    const sentAtClause = status === 'sent' && !existing.sent_at ? `, sent_at = datetime('now')` : '';

    db.prepare(`
      UPDATE applications SET
        hr_email = COALESCE(?, hr_email),
        email_subject = COALESCE(?, email_subject),
        email_body = COALESCE(?, email_body),
        cover_letter = COALESCE(?, cover_letter),
        tailored_cv_json = ?,
        tailored_cv_markdown = ?,
        tailored_pdf_path = ?,
        use_original_pdf = ?,
        status = COALESCE(?, status),
        updated_at = datetime('now')
        ${sentAtClause}
      WHERE id = ?
    `).run(
      hr_email ?? null,
      email_subject ?? null,
      email_body ?? null,
      cover_letter ?? null,
      nextTailoredCvJson,
      nextMarkdown,
      nextPdfPath,
      nextUseOrig,
      status ?? null,
      id
    );

    if (hr_email) {
      db.prepare(`UPDATE jobs SET hr_email = ?, hr_email_confidence = 'manual' WHERE id = ?`).run(hr_email, existing.job_id);
    }
    if (status && ['sent', 'interview', 'offer'].includes(status)) {
      db.prepare(`UPDATE jobs SET status = 'applied' WHERE id = ?`).run(existing.job_id);
    }

    res.json({ ok: true, application: getEnrichedApplicationById(id) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/:id/send', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const app = getEnrichedApplicationById(id);
    if (!app) return res.status(404).json({ error: 'Lamaran tidak ditemukan.' });

    const profile = getProfile();
    const to = String(req.body?.hr_email || app.hr_email || '').trim();
    const subject = String(req.body?.email_subject || app.email_subject || '').trim();
    const body = String(req.body?.email_body || app.email_body || '').trim();
    const dryRun = Boolean(req.body?.dry_run);
    const useOrigPdf = req.body?.use_original_pdf !== undefined
      ? Boolean(req.body.use_original_pdf)
      : Boolean(app.use_original_pdf);

    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ error: 'Masukkan alamat email HR yang valid sebelum mengirim.' });
    }

    let pdfPath = app.tailored_pdf_path;
    if (useOrigPdf && profile.has_original_pdf) {
      pdfPath = profile.cv_file_path;
    } else if (!pdfPath || !fs.existsSync(pdfPath)) {
      pdfPath = await generateAtsPdfCv(app.tailored_cv, {
        title: app.job_title,
        company: app.job_company,
      });
      db.prepare(`UPDATE applications SET tailored_pdf_path = ? WHERE id = ?`).run(pdfPath, id);
    }

    if (dryRun || to.endsWith('.example')) {
      db.prepare(`
        UPDATE applications SET
          hr_email = ?, email_subject = ?, email_body = ?, use_original_pdf = ?,
          status = 'sent', send_method = 'dry_run',
          smtp_message_id = ?, error_message = '',
          sent_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(to, subject, body, useOrigPdf ? 1 : 0, `dry-run-${Date.now()}`, id);
      db.prepare(`UPDATE jobs SET status = 'applied' WHERE id = ?`).run(app.job_id);
      logActivity(
        'mailer',
        `[SIMULASI] Lamaran untuk ${app.job_title} @ ${app.job_company} ke ${to} berhasil disimulasikan.`,
        'success'
      );
      return res.json({
        ok: true,
        simulated: true,
        application: getEnrichedApplicationById(id),
      });
    }

    const sendRes = await sendApplicationEmail({
      to,
      subject,
      body,
      pdfPath,
      jobTitle: app.job_title,
      company: app.job_company,
    });

    db.prepare(`
      UPDATE applications SET
        hr_email = ?, email_subject = ?, email_body = ?, use_original_pdf = ?,
        status = 'sent', send_method = 'smtp_manual',
        smtp_message_id = ?, error_message = '',
        sent_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(to, subject, body, useOrigPdf ? 1 : 0, sendRes.messageId, id);
    db.prepare(`UPDATE jobs SET status = 'applied', hr_email = ? WHERE id = ?`).run(to, app.job_id);

    logActivity(
      'mailer',
      `Lamaran terkirim ke ${to} (${app.job_title} @ ${app.job_company}) dengan lampiran ${useOrigPdf ? 'PDF CV Asli' : sendRes.attachedCv || 'CV PDF'}.`,
      'success'
    );
    await sendNotification(
      'Lamaran Terkirim via LamarFlow',
      `Posisi: ${app.job_title}\nPerusahaan: ${app.job_company}\nHR: ${to}`
    );

    res.json({
      ok: true,
      simulated: false,
      sendResult: sendRes,
      application: getEnrichedApplicationById(id),
    });
  } catch (err) {
    db.prepare(`UPDATE applications SET error_message = ?, updated_at = datetime('now') WHERE id = ?`).run(
      err.message,
      Number(req.params.id)
    );
    logActivity('mailer', `Gagal mengirim lamaran #${req.params.id}: ${err.message}`, 'error');
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.get('/:id/pdf', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const app = getEnrichedApplicationById(id);
    if (!app) return res.status(404).json({ error: 'Lamaran tidak ditemukan.' });

    const profile = getProfile();
    const wantOriginal = req.query.original === '1' || (app.use_original_pdf && req.query.tailored !== '1');

    let pdfPath = app.tailored_pdf_path;
    if (wantOriginal && profile.has_original_pdf) {
      pdfPath = profile.cv_file_path;
    } else if (!pdfPath || !fs.existsSync(pdfPath)) {
      pdfPath = await generateAtsPdfCv(app.tailored_cv, {
        title: app.job_title,
        company: app.job_company,
      });
      db.prepare(`UPDATE applications SET tailored_pdf_path = ? WHERE id = ?`).run(pdfPath, id);
    }

    const downloadName = `CV_${slugifyFilename(app.tailored_cv?.full_name || profile.full_name || 'Candidate')}_${slugifyFilename(app.job_company || 'Company')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${req.query.inline ? 'inline' : 'attachment'}; filename="${downloadName}"`);
    fs.createReadStream(path.resolve(pdfPath)).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  db.prepare(`DELETE FROM applications WHERE id = ?`).run(Number(req.params.id));
  res.json({ ok: true });
});

export default router;
