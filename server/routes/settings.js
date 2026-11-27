import express from 'express';
import { getPublicSettings, setSetting, SECRET_SETTING_KEYS, logActivity } from '../db/database.js';
import { AI_PROVIDER_CATALOG, testAiConnection } from '../services/aiService.js';
import { testSmtpConnection } from '../services/mailer.js';
import { sendNotification } from '../services/notifier.js';

const router = express.Router();

router.get('/', (_req, res) => {
  res.json({
    ...getPublicSettings(),
    providers: AI_PROVIDER_CATALOG,
  });
});

router.put('/', (req, res) => {
  try {
    const payload = req.body || {};
    for (const [key, value] of Object.entries(payload)) {
      // Do not overwrite an existing encrypted secret with an empty string unless explicitly cleared
      if (SECRET_SETTING_KEYS.has(key)) {
        if (value === '__CLEAR__') {
          setSetting(key, '');
        } else if (typeof value === 'string' && value.trim().length > 0) {
          setSetting(key, value.trim());
        }
      } else if (value !== undefined) {
        setSetting(key, value);
      }
    }
    logActivity('system', 'Pengaturan integrasi AI / SMTP / API berhasil disimpan.', 'success');
    res.json({
      ...getPublicSettings(),
      providers: AI_PROVIDER_CATALOG,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/test-ai', async (req, res) => {
  try {
    const { provider, apiKey, model, baseUrl } = req.body || {};
    const result = await testAiConnection({
      ...(provider ? { provider } : {}),
      ...(apiKey ? { apiKey } : {}),
      ...(model ? { model } : {}),
      ...(baseUrl ? { baseUrl } : {}),
    });
    logActivity('system', `Tes koneksi AI berhasil: ${result.label} (${result.model}) dalam ${result.latencyMs}ms.`, 'success');
    res.json(result);
  } catch (err) {
    logActivity('system', `Tes koneksi AI gagal: ${err.message}`, 'error');
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.post('/test-smtp', async (req, res) => {
  try {
    const result = await testSmtpConnection(req.body || {});
    logActivity('mailer', `Tes koneksi SMTP berhasil (${result.testSentTo ? `email tes dikirim ke ${result.testSentTo}` : result.host}).`, 'success');
    res.json(result);
  } catch (err) {
    logActivity('mailer', `Tes koneksi SMTP gagal: ${err.message}`, 'error');
    res.status(400).json({ ok: false, error: err.message });
  }
});

router.post('/test-notification', async (_req, res) => {
  try {
    const result = await sendNotification(
      'LamarFlow Notifikasi Aktif',
      'Tes notifikasi berhasil! Anda akan menerima laporan otomatis saat bot menemukan lowongan cocok atau mengirim lamaran.'
    );
    if (!result.telegram && !result.discord) {
      return res.status(400).json({ ok: false, error: 'Telegram / Discord belum dikonfigurasi atau webhook gagal merespons.' });
    }
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

export default router;
