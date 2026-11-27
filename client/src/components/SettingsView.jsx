import { useState } from 'react';
import {
  Save,
  CheckCircle2,
  Cpu,
  Mail,
  Globe,
  Bell,
  Zap,
  Shield,
} from 'lucide-react';
import { api } from '../api/client.js';

const SMTP_PRESETS = [
  { id: 'gmail', label: 'Gmail (App Password)', host: 'smtp.gmail.com', port: '465', secure: 'true' },
  { id: 'outlook', label: 'Outlook / Office365', host: 'smtp.office365.com', port: '587', secure: 'false' },
  { id: 'zoho', label: 'Zoho Mail', host: 'smtp.zoho.com', port: '465', secure: 'true' },
];

export default function SettingsView({ settings, onSettingsUpdated, notify }) {
  const [values, setValues] = useState(settings?.values || {});
  const secrets = settings?.secrets || {};
  const providers = settings?.providers || {};

  const [saving, setSaving] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);

  const activeProviderId = values.ai_provider || 'deepseek';
  const activeProvider = providers[activeProviderId] || {
    id: activeProviderId,
    label: activeProviderId,
    models: [],
    defaultModel: '',
    settingKey: `api_key_${activeProviderId}`,
  };

  const activeKeySetting = activeProvider.settingKey || `api_key_${activeProviderId}`;
  const activeKeyMeta = secrets[activeKeySetting] || { configured: false, masked: '' };

  const setVal = (key, val) => setValues((prev) => ({ ...prev, [key]: val }));

  const handleSelectProvider = (providerId) => {
    const info = providers[providerId];
    setValues((prev) => ({
      ...prev,
      ai_provider: providerId,
      ai_model: info?.defaultModel || prev.ai_model || '',
      ai_base_url: providerId === 'custom' ? (prev.ai_base_url || info?.baseUrl || '') : info?.baseUrl || '',
    }));
    setAiTestResult(null);
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const updated = await api.saveSettings(values);
      onSettingsUpdated(updated);
      notify('Semua pengaturan API AI, SMTP, dan integrasi tersimpan aman (terenkripsi AES-256).', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    setAiTestResult(null);
    try {
      const res = await api.testAi({
        provider: activeProviderId,
        model: values.ai_model || activeProvider.defaultModel,
        baseUrl: activeProviderId === 'custom' ? values.ai_base_url : undefined,
        ...(values[activeKeySetting]?.trim() ? { apiKey: values[activeKeySetting].trim() } : {}),
      });
      setAiTestResult(res);
      notify(`Koneksi ${res.label} (${res.model}) berhasil dalam ${res.latencyMs}ms!`, 'success');
    } catch (err) {
      setAiTestResult({ ok: false, error: err.message });
      notify(`Tes AI gagal: ${err.message}`, 'error');
    } finally {
      setTestingAi(false);
    }
  };

  const handleTestSmtp = async (sendTestEmail = false) => {
    setTestingSmtp(true);
    try {
      const res = await api.testSmtp({
        smtp_host: values.smtp_host,
        smtp_port: values.smtp_port,
        smtp_secure: values.smtp_secure,
        smtp_user: values.smtp_user,
        smtp_from_name: values.smtp_from_name,
        ...(values.smtp_pass?.trim() ? { smtp_pass: values.smtp_pass.trim() } : {}),
        sendTestEmail,
      });
      notify(
        res.testSentTo
          ? `SMTP aktif & email tes terkirim ke ${res.testSentTo}!`
          : `Verifikasi login SMTP (${res.host}) berhasil!`,
        'success'
      );
    } catch (err) {
      notify(`SMTP gagal: ${err.message}`, 'error');
    } finally {
      setTestingSmtp(false);
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    try {
      await api.saveSettings(values);
      await api.testNotification();
      notify('Notifikasi tes berhasil dikirim ke Telegram / Discord!', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Security Banner */}
      <div
        className="surface-card"
        style={{
          padding: '13px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <Shield size={17} color="var(--accent-primary)" />
          <span>
            Semua API Key & App Password SMTP disimpan <strong>terenkripsi AES-256-GCM</strong> di database lokal server Anda (tidak dikirim ke pihak ketiga selain endpoint provider yang Anda pilih).
          </span>
        </div>
        <button id="save-settings-top" type="submit" className="btn btn--primary" disabled={saving}>
          <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}
        </button>
      </div>

      {/* SECTION 1: BYOK AI Provider Hub */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Cpu size={17} /> 1. Mesin AI Pemoles CV & Cover Letter (BYOK)
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
              Pasang API Key DeepSeek, Google Gemini, OpenAI, Groq, OpenRouter, Claude, atau endpoint lokal (Ollama). Tanpa API Key, aplikasi tetap berjalan dengan mode heuristik lokal.
            </p>
          </div>
          <button
            id="test-ai-connection-btn"
            type="button"
            className="btn btn--secondary"
            disabled={testingAi}
            onClick={handleTestAi}
          >
            <Zap size={14} /> {testingAi ? 'Menguji Koneksi...' : 'Tes Koneksi AI'}
          </button>
        </div>

        {/* Provider cards */}
        <div className="chip-list">
          {Object.values(providers).map((p) => {
            const configured = secrets[p.settingKey]?.configured;
            const active = activeProviderId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                className={`chip ${active ? 'chip--active' : ''}`}
                style={{ padding: '7px 13px', fontSize: 13 }}
                onClick={() => handleSelectProvider(p.id)}
              >
                {p.label}
                {configured && <CheckCircle2 size={13} color="var(--status-success)" />}
              </button>
            );
          })}
        </div>

        <div className="form-grid">
          <div className="field">
            <label className="field__label" htmlFor="ai-api-key-input">
              <span>API Key — {activeProvider.label}</span>
              {activeKeyMeta.configured && (
                <span className="badge badge--success mono" style={{ fontSize: 10.5 }}>
                  Tersimpan: {activeKeyMeta.masked}
                </span>
              )}
            </label>
            <input
              id="ai-api-key-input"
              className="input input--mono"
              type="password"
              autoComplete="off"
              placeholder={
                activeKeyMeta.configured
                  ? 'Biarkan kosong untuk tetap memakai key tersimpan, atau tempel key baru'
                  : `Tempel API Key ${activeProvider.label} Anda di sini...`
              }
              value={values[activeKeySetting] || ''}
              onChange={(e) => setVal(activeKeySetting, e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="ai-model-input">
              Model Name
              <span className="field__hint">Pilih rekomendasi atau ketik bebas</span>
            </label>
            <input
              id="ai-model-input"
              className="input input--mono"
              list="ai-model-datalist"
              placeholder={activeProvider.defaultModel || 'deepseek-chat'}
              value={values.ai_model || ''}
              onChange={(e) => setVal('ai_model', e.target.value)}
            />
            <datalist id="ai-model-datalist">
              {(activeProvider.models || []).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>

          {activeProviderId === 'custom' && (
            <div className="field form-grid--full">
              <label className="field__label" htmlFor="ai-base-url">
                Custom OpenAI-Compatible Base URL
              </label>
              <input
                id="ai-base-url"
                className="input input--mono"
                placeholder="http://localhost:11434/v1 atau https://api.together.xyz/v1"
                value={values.ai_base_url || ''}
                onChange={(e) => setVal('ai_base_url', e.target.value)}
              />
            </div>
          )}

          <div className="field form-grid--full">
            <label className="field__label" htmlFor="ai-custom-prompt">
              Instruksi Gaya Penulisan AI Global (Opsional)
            </label>
            <textarea
              id="ai-custom-prompt"
              className="textarea"
              rows={2}
              placeholder="Contoh: Gunakan gaya bahasa formal namun percaya diri. Selalu tonjolkan pencapaian metrik/angka di setiap poin pengalaman."
              value={values.ai_custom_prompt || ''}
              onChange={(e) => setVal('ai_custom_prompt', e.target.value)}
            />
          </div>
        </div>

        {aiTestResult && (
          <div
            className={`badge ${aiTestResult.ok ? 'badge--success' : 'badge--danger'}`}
            style={{ padding: '10px 14px', borderRadius: 'var(--radius-md)', whiteSpace: 'normal' }}
          >
            {aiTestResult.ok
              ? `✓ Terhubung ke ${aiTestResult.label} (${aiTestResult.model}) dalam ${aiTestResult.latencyMs}ms — "${aiTestResult.preview}"`
              : `✕ Gagal terhubung: ${aiTestResult.error}`}
          </div>
        )}
      </div>

      {/* SECTION 2: Email SMTP Delivery */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Mail size={17} /> 2. Pengiriman Email Lamaran ke HR (SMTP / Gmail)
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
              Diperlukan untuk tombol <strong>Kirim Lamaran 1-Klik</strong> dan <strong>Mode Auto-Apply Otomatis</strong> dengan lampiran PDF CV. Untuk Gmail, aktifkan 2FA lalu buat <em>App Password</em> di Google Account.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={testingSmtp}
              onClick={() => handleTestSmtp(false)}
            >
              Verifikasi Login SMTP
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={testingSmtp}
              onClick={() => handleTestSmtp(true)}
            >
              Kirim Email Tes ke Diri Sendiri
            </button>
          </div>
        </div>

        <div className="chip-list">
          {SMTP_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              onClick={() =>
                setValues((prev) => ({
                  ...prev,
                  smtp_host: p.host,
                  smtp_port: p.port,
                  smtp_secure: p.secure,
                }))
              }
            >
              Preset: {p.label}
            </button>
          ))}
        </div>

        <div className="form-grid">
          <div className="field">
            <label className="field__label">SMTP Host</label>
            <input
              className="input input--mono"
              placeholder="smtp.gmail.com"
              value={values.smtp_host || ''}
              onChange={(e) => setVal('smtp_host', e.target.value)}
            />
          </div>
          <div className="form-grid" style={{ gap: 10 }}>
            <div className="field">
              <label className="field__label">Port</label>
              <input
                className="input input--mono"
                placeholder="465"
                value={values.smtp_port || ''}
                onChange={(e) => setVal('smtp_port', e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label">SSL/TLS</label>
              <select
                className="select"
                value={String(values.smtp_secure || 'true')}
                onChange={(e) => setVal('smtp_secure', e.target.value)}
              >
                <option value="true">SSL (Port 465)</option>
                <option value="false">STARTTLS (Port 587)</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label className="field__label">Email Pengirim (SMTP User)</label>
            <input
              className="input"
              type="email"
              placeholder="nama.anda@gmail.com"
              value={values.smtp_user || ''}
              onChange={(e) => setVal('smtp_user', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">
              <span>App Password / SMTP Password</span>
              {secrets.smtp_pass?.configured && (
                <span className="badge badge--success mono" style={{ fontSize: 10.5 }}>
                  Tersimpan: {secrets.smtp_pass.masked}
                </span>
              )}
            </label>
            <input
              className="input input--mono"
              type="password"
              autoComplete="off"
              placeholder={secrets.smtp_pass?.configured ? 'Biarkan kosong jika tidak berubah' : '16-digit Gmail App Password'}
              value={values.smtp_pass || ''}
              onChange={(e) => setVal('smtp_pass', e.target.value)}
            />
          </div>
          <div className="field form-grid--full">
            <label className="field__label">Nama Tampilan Pengirim (From Name)</label>
            <input
              className="input"
              placeholder="Contoh: Raka Pratama Wijaya"
              value={values.smtp_from_name || ''}
              onChange={(e) => setVal('smtp_from_name', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* SECTION 3 & 4: Job API Boosters + Notifications */}
      <div className="two-col two-col--equal">
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Globe size={17} /> 3. Booster Sumber Lowongan & HR Finder (Opsional)
            </h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
              Tanpa key ini, LinkedIn Publik, Remotive, Jobicy, Himalayas, Arbeitnow & DNS MX HR Finder sudah aktif gratis. Tambahkan key berikut untuk menjangkau Glints, JobStreet, Kalibrr & Dealls via Google Jobs!
            </p>
          </div>

          <div className="field">
            <label className="field__label">
              <span>SerpAPI Key (Google Jobs Indonesia: JobStreet, Glints, Kalibrr, LinkedIn)</span>
              {secrets.serpapi_key?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.serpapi_key?.masked || 'Opsional — serpapi.com'}
              value={values.serpapi_key || ''}
              onChange={(e) => setVal('serpapi_key', e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label">
              <span>RapidAPI JSearch Key</span>
              {secrets.rapidapi_jsearch_key?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.rapidapi_jsearch_key?.masked || 'Opsional — rapidapi.com'}
              value={values.rapidapi_jsearch_key || ''}
              onChange={(e) => setVal('rapidapi_jsearch_key', e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label">
              <span>Hunter.io API Key (Pencari Email HR Perusahaan Terverifikasi)</span>
              {secrets.hunter_api_key?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.hunter_api_key?.masked || 'Opsional — hunter.io (25 pencarian gratis/bulan)'}
              value={values.hunter_api_key || ''}
              onChange={(e) => setVal('hunter_api_key', e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label">
              <span>Jooble API Key</span>
              {secrets.jooble_api_key?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.jooble_api_key?.masked || 'Opsional — jooble.org/api/about'}
              value={values.jooble_api_key || ''}
              onChange={(e) => setVal('jooble_api_key', e.target.value)}
            />
          </div>
        </div>

        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bell size={17} /> 4. Notifikasi Real-Time (Telegram / Discord)
              </h2>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                Terima laporan ke HP setiap kali bot 24/7 menemukan lowongan cocok atau otomatis mengirim lamaran ke HR.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={testingNotif}
              onClick={handleTestNotification}
            >
              Tes Notif
            </button>
          </div>

          <div className="field">
            <label className="field__label">
              <span>Telegram Bot Token (dari @BotFather)</span>
              {secrets.telegram_bot_token?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.telegram_bot_token?.masked || '123456:ABC-DEF...'}
              value={values.telegram_bot_token || ''}
              onChange={(e) => setVal('telegram_bot_token', e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label">Telegram Chat ID</label>
            <input
              className="input input--mono"
              placeholder="misal: 987654321"
              value={values.telegram_chat_id || ''}
              onChange={(e) => setVal('telegram_chat_id', e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label">
              <span>Discord Webhook URL</span>
              {secrets.discord_webhook_url?.configured && <span className="badge badge--success">Aktif</span>}
            </label>
            <input
              className="input input--mono"
              type="password"
              placeholder={secrets.discord_webhook_url?.masked || 'https://discord.com/api/webhooks/...'}
              value={values.discord_webhook_url || ''}
              onChange={(e) => setVal('discord_webhook_url', e.target.value)}
            />
          </div>

          <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end', paddingTop: 10 }}>
            <button id="save-settings-bottom" type="submit" className="btn btn--primary" disabled={saving}>
              <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Semua Pengaturan'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
