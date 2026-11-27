import express from 'express';
import cron from 'node-cron';
import {
  db,
  updateAutomationConfig,
  safeJsonParse,
  logActivity,
} from '../db/database.js';
import { addSseClient } from '../utils/sse.js';
import {
  getSchedulerRuntimeStatus,
  syncSchedulerFromConfig,
  runAutomationCycle,
} from '../services/scheduler.js';

const router = express.Router();

router.get('/status', (_req, res) => {
  const runtime = getSchedulerRuntimeStatus();
  const stats = {
    totalJobs: db.prepare(`SELECT COUNT(*) AS c FROM jobs`).get().c,
    highMatchJobs: db.prepare(`SELECT COUNT(*) AS c FROM jobs WHERE match_score >= ?`).get(runtime.config.min_match_score).c,
    readyToSend: db.prepare(`SELECT COUNT(*) AS c FROM applications WHERE status = 'ready_to_send'`).get().c,
    sentTotal: db.prepare(`SELECT COUNT(*) AS c FROM applications WHERE status IN ('sent', 'interview', 'offer')`).get().c,
    interviews: db.prepare(`SELECT COUNT(*) AS c FROM applications WHERE status = 'interview'`).get().c,
    offers: db.prepare(`SELECT COUNT(*) AS c FROM applications WHERE status = 'offer'`).get().c,
  };
  res.json({ ...runtime, stats });
});

router.put('/config', (req, res) => {
  try {
    const body = req.body || {};
    if (body.schedule_type === 'custom_cron' && body.custom_cron && !cron.validate(body.custom_cron)) {
      return res.status(400).json({ error: `Ekspresi cron tidak valid: "${body.custom_cron}"` });
    }
    updateAutomationConfig(body);
    const runtime = syncSchedulerFromConfig();
    res.json({ ok: true, ...runtime });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/toggle', (req, res) => {
  const current = getSchedulerRuntimeStatus().config;
  const nextEnabled = req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !current.enabled;
  updateAutomationConfig({ enabled: nextEnabled });
  if (!nextEnabled) {
    logActivity('scheduler', 'Bot otomasi dijeda oleh pengguna.', 'warn');
  }
  const runtime = syncSchedulerFromConfig();
  res.json({ ok: true, ...runtime });
});

router.post('/run-now', async (req, res) => {
  try {
    const skipSearch = Boolean(req.body?.skipSearch);
    const summary = await runAutomationCycle({ trigger: 'manual_run_now', skipSearch });
    res.json({ ok: true, summary, runtime: getSchedulerRuntimeStatus() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/logs', (req, res) => {
  const limit = Math.min(200, Number(req.query.limit) || 60);
  const rows = db.prepare(`SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?`).all(limit);
  res.json({
    logs: rows.map((r) => ({ ...r, meta: safeJsonParse(r.meta_json, {}) })),
  });
});

router.delete('/logs', (_req, res) => {
  db.prepare(`DELETE FROM activity_logs`).run();
  res.json({ ok: true });
});

router.get('/stream', (req, res) => {
  addSseClient(res);
});

export default router;
