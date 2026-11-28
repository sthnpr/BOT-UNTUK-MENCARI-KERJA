import cron from 'node-cron';
import {
  db,
  getProfile,
  getAutomationConfig,
  updateAutomationConfig,
  logActivity,
  formatJobRow,
  getWeeklyAndDailyApplicationCounts,
} from '../db/database.js';
import { broadcastEvent } from '../utils/sse.js';
import { getCurrentUserId, runWithUserContext } from '../utils/userContext.js';
import { computeJobMatch } from '../utils/text.js';
import { fetchAllEnabledJobSources } from './jobSources.js';
import { discoverHrEmailsForJob } from './hrEmailFinder.js';
import { tailorApplicationWithAi } from './aiService.js';
import { buildTailoredCvMarkdown, generateAtsPdfCv } from './cvPdfGenerator.js';
import { isSmtpConfigured, sendApplicationEmail } from './mailer.js';
import { sendNotification } from './notifier.js';

// Per-user scheduler state map: Map<userId, { cronTask, intervalHandle, isRunning, stage }>
const stateByUser = new Map();

function getUserState(userId = getCurrentUserId()) {
  let st = stateByUser.get(userId);
  if (!st) {
    st = { cronTask: null, intervalHandle: null, isRunning: false, stage: 'Idle' };
    stateByUser.set(userId, st);
  }
  return st;
}

export function buildCronExpressionForConfig(cfg) {
  if (cfg.schedule_type === 'weekly_once') {
    const day = Math.max(0, Math.min(6, Number(cfg.weekly_day ?? 1)));
    const hour = Math.max(0, Math.min(23, Number(cfg.weekly_hour ?? 9)));
    return `0 ${hour} * * ${day}`;
  }
  if (cfg.schedule_type === 'weekly_quota') {
    const days = Array.isArray(cfg.weekly_days) && cfg.weekly_days.length
      ? cfg.weekly_days.map((d) => Math.max(0, Math.min(6, Number(d)))).sort((a, b) => a - b)
      : [1, 2, 4, 5];
    const hour = Math.max(0, Math.min(23, Number(cfg.weekly_hour ?? 9)));
    return `0 ${hour} * * ${[...new Set(days)].join(',')}`;
  }
  if (cfg.schedule_type === 'custom_cron') {
    return cron.validate(cfg.custom_cron) ? cfg.custom_cron : '0 9 * * 1,2,4,5';
  }
  return null;
}

export function describeScheduleHuman(cfg) {
  const dayNames = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const hh = String(cfg.weekly_hour ?? 9).padStart(2, '0');
  if (cfg.schedule_type === 'continuous_24_7') {
    const mins = Number(cfg.interval_minutes) || 60;
    const label = mins >= 60 ? `${mins / 60} jam` : `${mins} menit`;
    return `24/7 Non-Stop — scan setiap ${label} (batas ${cfg.weekly_quota} lamaran/minggu)`;
  }
  if (cfg.schedule_type === 'weekly_once') {
    return `1x per Minggu — setiap ${dayNames[cfg.weekly_day ?? 1]} pukul ${hh}:00 WIB`;
  }
  if (cfg.schedule_type === 'weekly_quota') {
    const days = (cfg.weekly_days || [1, 2, 4, 5]).map((d) => dayNames[d]).join(', ');
    return `Target ${cfg.weekly_quota}x / Minggu — otomatis setiap ${days} pukul ${hh}:00 WIB`;
  }
  return `Custom Cron (${cfg.custom_cron}) WIB`;
}

function estimateNextRunIso(cfg) {
  if (!cfg.enabled) return null;
  const now = new Date();
  if (cfg.schedule_type === 'continuous_24_7') {
    const mins = Math.max(5, Number(cfg.interval_minutes) || 60);
    return new Date(now.getTime() + mins * 60 * 1000).toISOString();
  }
  const targetDays = cfg.schedule_type === 'weekly_once'
    ? [Number(cfg.weekly_day ?? 1)]
    : (Array.isArray(cfg.weekly_days) && cfg.weekly_days.length ? cfg.weekly_days : [1, 2, 4, 5]);
  const targetHourWib = Number(cfg.weekly_hour ?? 9);

  for (let offset = 0; offset <= 7; offset++) {
    const probe = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const wibMs = probe.getTime() + 7 * 60 * 60 * 1000;
    const wibDate = new Date(wibMs);
    if (targetDays.includes(wibDate.getUTCDay())) {
      const candidateWib = Date.UTC(
        wibDate.getUTCFullYear(),
        wibDate.getUTCMonth(),
        wibDate.getUTCDate(),
        targetHourWib - 7,
        0,
        0
      );
      if (candidateWib > now.getTime()) {
        return new Date(candidateWib).toISOString();
      }
    }
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
}

export function getSchedulerRuntimeStatus() {
  const st = getUserState();
  const config = getAutomationConfig();
  const counts = getWeeklyAndDailyApplicationCounts();
  return {
    config,
    isRunning: st.isRunning,
    currentStage: st.stage,
    scheduleHuman: describeScheduleHuman(config),
    cronExpression: buildCronExpressionForConfig(config),
    smtpReady: isSmtpConfigured(),
    quota: {
      sentThisWeek: counts.sentThisWeek,
      weeklyQuota: config.weekly_quota,
      remainingThisWeek: Math.max(0, config.weekly_quota - counts.sentThisWeek),
      sentToday: counts.sentToday,
      dailyLimit: config.daily_limit,
      remainingToday: Math.max(0, config.daily_limit - counts.sentToday),
    },
  };
}

function broadcastRuntime() {
  broadcastEvent('status', getSchedulerRuntimeStatus());
}

export function stopSchedulerTasks(userId = getCurrentUserId()) {
  const st = getUserState(userId);
  if (st.cronTask) {
    st.cronTask.stop();
    st.cronTask = null;
  }
  if (st.intervalHandle) {
    clearInterval(st.intervalHandle);
    st.intervalHandle = null;
  }
}

export function syncSchedulerFromConfig() {
  const userId = getCurrentUserId();
  stopSchedulerTasks(userId);
  const st = getUserState(userId);
  const cfg = getAutomationConfig();

  if (!cfg.enabled) {
    updateAutomationConfig({ next_run_at: null });
    broadcastRuntime();
    return getSchedulerRuntimeStatus();
  }

  const nextRun = estimateNextRunIso(cfg);
  updateAutomationConfig({ next_run_at: nextRun });

  if (cfg.schedule_type === 'continuous_24_7') {
    const mins = Math.max(5, Number(cfg.interval_minutes) || 60);
    st.intervalHandle = setInterval(() => {
      runWithUserContext(userId, () =>
        runAutomationCycle({ trigger: 'scheduled_24_7' }).catch((err) => {
          logActivity('scheduler', `Error siklus 24/7: ${err.message}`, 'error');
        })
      );
    }, mins * 60 * 1000);
    logActivity('scheduler', `Bot 24/7 aktif — berjalan setiap ${mins} menit.`, 'success');
  } else {
    const expr = buildCronExpressionForConfig(cfg);
    st.cronTask = cron.schedule(
      expr,
      () => {
        runWithUserContext(userId, () =>
          runAutomationCycle({ trigger: `scheduled_${cfg.schedule_type}` }).catch((err) => {
            logActivity('scheduler', `Error siklus terjadwal: ${err.message}`, 'error');
          })
        );
      },
      { timezone: 'Asia/Jakarta' }
    );
    logActivity('scheduler', `Jadwal bot aktif: ${describeScheduleHuman(cfg)} [cron: ${expr}]`, 'success');
  }

  broadcastRuntime();
  return getSchedulerRuntimeStatus();
}

export function upsertDiscoveredJobs(rawJobs = [], profile) {
  let added = 0;
  let updated = 0;

  const insertStmt = db.prepare(`
    INSERT INTO jobs (
      external_id, source, title, company, company_domain, company_logo,
      location, country, work_type, salary, experience_level, experience_label, salary_monthly_idr,
      url, career_portal_url, linkedin_hr_url,
      description, tags_json, posted_at,
      match_score, match_reasons_json, hr_email, hr_email_confidence, hr_candidates_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(external_id) DO UPDATE SET
      country = COALESCE(NULLIF(excluded.country, ''), jobs.country),
      experience_level = excluded.experience_level,
      experience_label = excluded.experience_label,
      salary_monthly_idr = CASE WHEN excluded.salary_monthly_idr > 0 THEN excluded.salary_monthly_idr ELSE jobs.salary_monthly_idr END,
      career_portal_url = COALESCE(NULLIF(excluded.career_portal_url, ''), jobs.career_portal_url),
      linkedin_hr_url = COALESCE(NULLIF(excluded.linkedin_hr_url, ''), jobs.linkedin_hr_url),
      hr_email = COALESCE(NULLIF(jobs.hr_email, ''), excluded.hr_email),
      hr_email_confidence = CASE WHEN jobs.hr_email = '' AND excluded.hr_email != '' THEN excluded.hr_email_confidence ELSE jobs.hr_email_confidence END,
      match_score = excluded.match_score,
      match_reasons_json = excluded.match_reasons_json,
      updated_at = datetime('now')
  `);

  const existsStmt = db.prepare(`SELECT id FROM jobs WHERE external_id = ?`);

  for (const job of rawJobs) {
    if (!job.title || !job.company) continue;
    const match = computeJobMatch(profile, job);
    const existed = existsStmt.get(job.external_id);
    insertStmt.run(
      job.external_id,
      job.source,
      job.title,
      job.company,
      job.company_domain || '',
      job.company_logo || '',
      job.location || '',
      job.country || '',
      job.work_type || '',
      job.salary || '',
      match.experience_level || 'unspecified',
      match.experience_label || '',
      match.salary_monthly_idr || 0,
      job.url || '',
      job.career_portal_url || '',
      job.linkedin_hr_url || '',
      job.description || '',
      JSON.stringify(job.tags || []),
      job.posted_at || '',
      match.score,
      JSON.stringify(match.reasons || []),
      job.hr_email || '',
      job.hr_email_confidence || 'none',
      JSON.stringify(job.hr_candidates || [])
    );
    if (existed) updated++;
    else added++;
  }

  return { added, updated };
}

export async function createOrRefreshTailoredApplication(jobId, customInstruction = '') {
  const profile = getProfile();
  const jobRow = db.prepare(`SELECT * FROM jobs WHERE id = ?`).get(jobId);
  if (!jobRow) throw new Error('Lowongan tidak ditemukan.');
  const job = formatJobRow(jobRow);

  // Discover HR email & corporate portal metadata if not found yet
  let hrEmail = job.hr_email || '';
  if (!hrEmail) {
    const hrInfo = await discoverHrEmailsForJob(job);
    hrEmail = hrInfo.hr_email || '';
    db.prepare(`
      UPDATE jobs SET
        company_domain = COALESCE(NULLIF(?, ''), company_domain),
        company_logo = COALESCE(NULLIF(?, ''), company_logo),
        career_portal_url = COALESCE(NULLIF(?, ''), career_portal_url),
        linkedin_hr_url = COALESCE(NULLIF(?, ''), linkedin_hr_url),
        hr_email = ?, hr_email_confidence = ?, hr_candidates_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      hrInfo.company_domain,
      hrInfo.company_logo || '',
      hrInfo.career_portal_url || '',
      hrInfo.linkedin_hr_url || '',
      hrInfo.hr_email,
      hrInfo.hr_email_confidence,
      JSON.stringify(hrInfo.hr_candidates),
      job.id
    );
    job.hr_email = hrInfo.hr_email;
    job.hr_email_confidence = hrInfo.hr_email_confidence;
  }

  const aiResult = await tailorApplicationWithAi(profile, job, customInstruction);
  const markdown = buildTailoredCvMarkdown(aiResult.tailoredCv, aiResult.language);
  const pdfPath = await generateAtsPdfCv(aiResult.tailoredCv, job, aiResult.language);
  const preferOriginalPdf = profile.cv_tailor_mode === 'original_pdf' && profile.has_original_pdf ? 1 : 0;

  const existing = db.prepare(`SELECT id, status FROM applications WHERE job_id = ?`).get(job.id);
  const nextStatus = existing && ['sent', 'interview', 'offer'].includes(existing.status)
    ? existing.status
    : 'ready_to_send';

  db.prepare(`
    INSERT INTO applications (
      job_id, status, ai_provider_used, ai_model_used,
      ats_score_before, ats_score_after,
      matched_keywords_json, missing_keywords_json, tailor_notes_json,
      tailored_cv_json, tailored_cv_markdown, tailored_pdf_path, use_original_pdf,
      cover_letter, hr_email, email_subject, email_body, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(job_id) DO UPDATE SET
      status = excluded.status,
      ai_provider_used = excluded.ai_provider_used,
      ai_model_used = excluded.ai_model_used,
      ats_score_before = excluded.ats_score_before,
      ats_score_after = excluded.ats_score_after,
      matched_keywords_json = excluded.matched_keywords_json,
      missing_keywords_json = excluded.missing_keywords_json,
      tailor_notes_json = excluded.tailor_notes_json,
      tailored_cv_json = excluded.tailored_cv_json,
      tailored_cv_markdown = excluded.tailored_cv_markdown,
      tailored_pdf_path = excluded.tailored_pdf_path,
      cover_letter = excluded.cover_letter,
      hr_email = COALESCE(NULLIF(applications.hr_email, ''), excluded.hr_email),
      email_subject = excluded.email_subject,
      email_body = excluded.email_body,
      updated_at = datetime('now')
  `).run(
    job.id,
    nextStatus,
    aiResult.provider,
    aiResult.model,
    aiResult.atsScoreBefore,
    aiResult.atsScoreAfter,
    JSON.stringify(aiResult.matchedKeywords || []),
    JSON.stringify(aiResult.missingKeywords || []),
    JSON.stringify(aiResult.tailorNotes || []),
    JSON.stringify(aiResult.tailoredCv || {}),
    markdown,
    pdfPath,
    preferOriginalPdf,
    aiResult.coverLetter || '',
    hrEmail,
    aiResult.emailSubject || '',
    aiResult.emailBody || ''
  );

  if (job.status === 'discovered' || job.status === 'saved') {
    db.prepare(`UPDATE jobs SET status = 'tailored', updated_at = datetime('now') WHERE id = ?`).run(job.id);
  }

  return db.prepare(`SELECT * FROM applications WHERE job_id = ?`).get(job.id);
}

function isCompanyOnCooldown(companyName, cooldownDays) {
  if (!companyName || cooldownDays <= 0) return false;
  const row = db.prepare(`
    SELECT a.id FROM applications a
    JOIN jobs j ON j.id = a.job_id
    WHERE lower(j.company) = lower(?)
      AND a.status IN ('sent', 'interview', 'offer')
      AND a.sent_at IS NOT NULL
      AND datetime(a.sent_at) >= datetime('now', ?)
    LIMIT 1
  `).get(companyName, `-${cooldownDays} days`);
  return Boolean(row);
}

export async function runAutomationCycle({ trigger = 'manual', skipSearch = false } = {}) {
  const st = getUserState();
  if (st.isRunning) {
    return { skipped: true, reason: 'Siklus pencarian sedang berjalan.' };
  }

  st.isRunning = true;
  const cfg = getAutomationConfig();
  const profile = getProfile();
  const summary = {
    trigger,
    discoveredNew: 0,
    tailoredCount: 0,
    sentCount: 0,
    queuedForReview: 0,
    sourceSummary: {},
  };

  try {
    st.stage = 'Memulai siklus pencarian kerja...';
    broadcastRuntime();
    logActivity('scheduler', `Memulai siklus bot (${trigger}) — mode: ${cfg.mode === 'auto_apply' ? 'Auto-Apply' : 'Review & Tinggal Kirim'}.`, 'info');

    // Step 1: Search live job sources
    if (!skipSearch) {
      st.stage = 'Mencari lowongan dari MagangHub, KarirHub, Dealls, Telegram, LinkedIn & JobStreet...';
      broadcastRuntime();
      const { jobs, sourceSummary } = await fetchAllEnabledJobSources({
        roles: profile.target_roles,
        locations: profile.target_locations,
        enabledSources: cfg.sources,
        experiencePref: profile.search_criteria?.years_experience || profile.experience_level || 'any',
      });
      summary.sourceSummary = sourceSummary;
      const { added, updated } = upsertDiscoveredJobs(jobs, profile);
      summary.discoveredNew = added;
      logActivity(
        'search',
        `Scan selesai: ${jobs.length} lowongan diproses (${added} baru, ${updated} diperbarui).`,
        'success',
        { sourceSummary }
      );
    }

    // Step 2: Check weekly / daily quota
    const counts = getWeeklyAndDailyApplicationCounts();
    let remainingThisWeek = Math.max(0, cfg.weekly_quota - counts.sentThisWeek);
    let remainingToday = Math.max(0, cfg.daily_limit - counts.sentToday);

    const maxToProcess = Math.min(
      Math.max(1, remainingToday || 2),
      cfg.mode === 'auto_apply' ? Math.max(0, Math.min(remainingThisWeek, remainingToday)) : 3
    );

    if (cfg.mode === 'auto_apply' && remainingThisWeek <= 0) {
      logActivity(
        'scheduler',
        `Kuota mingguan tercapai (${counts.sentThisWeek}/${cfg.weekly_quota} lamaran terkirim minggu ini). Bot tetap memantau lowongan baru.`,
        'warn'
      );
    }

    // Step 3: Pick highest-match unapplied jobs
    const blacklist = (cfg.company_blacklist || []).map((c) => c.toLowerCase().trim()).filter(Boolean);
    const candidates = db.prepare(`
      SELECT j.* FROM jobs j
      LEFT JOIN applications a ON a.job_id = j.id
      WHERE a.id IS NULL
        AND j.status NOT IN ('ignored', 'applied')
        AND j.match_score >= ?
      ORDER BY j.match_score DESC, j.discovered_at DESC
      LIMIT 12
    `).all(cfg.min_match_score).map(formatJobRow);

    let processed = 0;
    const processCap = Math.max(1, Math.min(3, maxToProcess || 2));

    for (const job of candidates) {
      if (processed >= processCap) break;

      if (blacklist.some((b) => job.company.toLowerCase().includes(b))) {
        logActivity('scheduler', `Melewati ${job.company} (masuk daftar blacklist perusahaan).`, 'info');
        continue;
      }
      if (isCompanyOnCooldown(job.company, cfg.company_cooldown_days)) {
        logActivity('scheduler', `Melewati ${job.company} (masih dalam cooldown ${cfg.company_cooldown_days} hari).`, 'info');
        continue;
      }

      if (cfg.auto_find_hr_email && !job.hr_email) {
        st.stage = `Mencari email HR ${job.company}...`;
        broadcastRuntime();
        const hrInfo = await discoverHrEmailsForJob(job);
        db.prepare(`
          UPDATE jobs SET
            company_domain = COALESCE(NULLIF(?, ''), company_domain),
            hr_email = ?, hr_email_confidence = ?, hr_candidates_json = ?,
            updated_at = datetime('now')
          WHERE id = ?
        `).run(
          hrInfo.company_domain,
          hrInfo.hr_email,
          hrInfo.hr_email_confidence,
          JSON.stringify(hrInfo.hr_candidates),
          job.id
        );
        job.hr_email = hrInfo.hr_email;
        job.hr_email_confidence = hrInfo.hr_email_confidence;
        if (hrInfo.hr_email) {
          logActivity('hr_finder', `Email HR ${job.company}: ${hrInfo.hr_email} (${hrInfo.hr_email_confidence})`, 'info');
        }
      }

      st.stage = `Memoles CV dengan AI untuk ${job.title} @ ${job.company}...`;
      broadcastRuntime();
      const appRow = await createOrRefreshTailoredApplication(job.id);
      summary.tailoredCount++;
      processed++;
      logActivity(
        'ai_tailor',
        `CV & Cover Letter siap untuk ${job.title} @ ${job.company} (ATS ${appRow.ats_score_before}% → ${appRow.ats_score_after}%, model: ${appRow.ai_model_used}).`,
        'success'
      );

      const allowedConfidence = new Set(['verified_jd', 'hunter_api', 'company_site', 'manual']);
      if (cfg.allow_mx_alias_fallback) allowedConfidence.add('mx_alias');

      const canAutoSend =
        cfg.mode === 'auto_apply' &&
        remainingThisWeek > 0 &&
        remainingToday > 0 &&
        Boolean(appRow.hr_email) &&
        allowedConfidence.has(job.hr_email_confidence) &&
        !appRow.hr_email.endsWith('.example');

      if (canAutoSend) {
        if (cfg.dry_run) {
          logActivity(
            'mailer',
            `[DRY-RUN] Simulasi kirim lamaran ke ${appRow.hr_email} untuk ${job.title} @ ${job.company}.`,
            'warn'
          );
          summary.queuedForReview++;
        } else if (!isSmtpConfigured()) {
          logActivity(
            'mailer',
            `Auto-Apply tertunda untuk ${job.company}: SMTP belum dikonfigurasi.`,
            'warn'
          );
          summary.queuedForReview++;
        } else {
          try {
            st.stage = `Mengirim email lamaran ke ${appRow.hr_email}...`;
            broadcastRuntime();
            const attachPdfPath =
              appRow.use_original_pdf && profile.has_original_pdf
                ? profile.cv_file_path
                : appRow.tailored_pdf_path;
            const sendRes = await sendApplicationEmail({
              to: appRow.hr_email,
              subject: appRow.email_subject,
              body: appRow.email_body,
              pdfPath: attachPdfPath,
              jobTitle: job.title,
              company: job.company,
            });
            db.prepare(`
              UPDATE applications SET
                status = 'sent', send_method = 'smtp_auto', smtp_message_id = ?,
                error_message = '', sent_at = datetime('now'), updated_at = datetime('now')
              WHERE id = ?
            `).run(sendRes.messageId, appRow.id);
            db.prepare(`UPDATE jobs SET status = 'applied', updated_at = datetime('now') WHERE id = ?`).run(job.id);
            remainingThisWeek--;
            remainingToday--;
            summary.sentCount++;
            logActivity(
              'mailer',
              `Lamaran OTOMATIS terkirim ke ${appRow.hr_email} (${job.title} @ ${job.company}).`,
              'success'
            );
            await sendNotification(
              'LamarFlow Auto-Apply Terkirim',
              `Posisi: ${job.title}\nPerusahaan: ${job.company}\nHR Email: ${appRow.hr_email}\nATS Score: ${appRow.ats_score_after}%`
            );
          } catch (mailErr) {
            db.prepare(`
              UPDATE applications SET status = 'failed', error_message = ?, updated_at = datetime('now')
              WHERE id = ?
            `).run(mailErr.message, appRow.id);
            logActivity('mailer', `Gagal kirim otomatis ke ${appRow.hr_email}: ${mailErr.message}`, 'error');
          }
        }
      } else {
        summary.queuedForReview++;
      }
    }

    const latestCfg = getAutomationConfig();
    updateAutomationConfig({
      last_run_at: new Date().toISOString(),
      next_run_at: estimateNextRunIso(latestCfg),
    });

    if (summary.discoveredNew > 0 || summary.tailoredCount > 0) {
      await sendNotification(
        'LamarFlow Siklus Selesai',
        `Lowongan baru: ${summary.discoveredNew}\nCV dipoles AI: ${summary.tailoredCount}\nAuto-terkirim: ${summary.sentCount}\nMenunggu review: ${summary.queuedForReview}`
      );
    }

    return summary;
  } finally {
    st.isRunning = false;
    st.stage = 'Idle';
    broadcastRuntime();
    broadcastEvent('refresh', { summary });
  }
}
