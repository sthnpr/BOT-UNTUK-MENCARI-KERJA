import { useState } from 'react';
import { Play, Pause, Save, RefreshCw, Trash2, ShieldCheck, Clock, Plus, X } from 'lucide-react';
import { api } from '../api/client.js';

const DAY_OPTIONS = [
  { val: 1, label: 'Sen' },
  { val: 2, label: 'Sel' },
  { val: 3, label: 'Rab' },
  { val: 4, label: 'Kam' },
  { val: 5, label: 'Jum' },
  { val: 6, label: 'Sab' },
  { val: 0, label: 'Min' },
];

const SOURCE_OPTIONS = [
  { id: 'maganghub', label: 'MagangHub Kemnaker RI (Program Magang Nasional Resmi — GRATIS)' },
  { id: 'karirhub', label: 'KarirHub Kemnaker RI (Katalog Lowongan Nasional, KitaLulus, TopLoker — GRATIS)' },
  { id: 'dealls', label: 'Dealls Indonesia (Fresh Grad, Magang, Startup & Korporat — GRATIS)' },
  { id: 'telegram_loker', label: 'Sosmed Channel Telegram Loker (@disnakerja, @openkerja, @goletskerja, @madingloker, @infolokerteknik — GRATIS)' },
  { id: 'linkedin', label: 'LinkedIn Multi-Negara + Filter Level Pengalaman Asli (Arab Saudi, UAE, Qatar, Indonesia, Malaysia, Australia, Global — GRATIS)' },
  { id: 'jobstreet', label: 'JobStreet & SEEK Regional (Indonesia, Malaysia, Singapore, Australia — GRATIS)' },
  { id: 'kalibrr', label: 'Kalibrr Corporate Portal + Filter Fresh Grad (Indonesia & SEA — GRATIS)' },
  { id: 'corporate_portals', label: 'Portal Resmi Korporat (Saudi Aramco, SLB, Shell, Halliburton, Baker Hughes, ADNOC, QatarEnergy, TotalEnergies, Medco, Petrosea)' },
  { id: 'smartrecruiters', label: 'SmartRecruiters Global ATS (AECOM, Bosch, MNCs)' },
  { id: 'remoteok', label: 'RemoteOK (Global Remote)' },
  { id: 'remotive', label: 'Remotive (Global Remote)' },
  { id: 'serpapi', label: 'Google Jobs Multi-Country via SerpAPI (opsional — API key)' },
  { id: 'jsearch', label: 'RapidAPI JSearch Global (opsional — API key)' },
  { id: 'jooble', label: 'Jooble Global API (opsional — API key)' },
];

export default function AutomationView({ runtime, logs, onRefreshRuntime, onRunCycle, onClearLogs, notify }) {
  const [cfg, setCfg] = useState(runtime?.config || null);
  const [blacklistInput, setBlacklistInput] = useState('');
  const [saving, setSaving] = useState(false);

  if (!cfg) return null;

  const setField = (k, v) => setCfg((prev) => ({ ...prev, [k]: v }));

  const toggleDay = (d) => {
    const curr = cfg.weekly_days || [];
    if (curr.includes(d)) {
      if (curr.length === 1) return; // keep at least 1 day
      setField('weekly_days', curr.filter((x) => x !== d));
    } else {
      setField('weekly_days', [...curr, d].sort((a, b) => a - b));
    }
  };

  const toggleSource = (srcId) => {
    const curr = cfg.sources || [];
    if (curr.includes(srcId)) {
      if (curr.length === 1) return;
      setField('sources', curr.filter((s) => s !== srcId));
    } else {
      setField('sources', [...curr, srcId]);
    }
  };

  const addBlacklist = () => {
    const v = blacklistInput.trim();
    if (!v) return;
    const curr = cfg.company_blacklist || [];
    if (!curr.includes(v)) setField('company_blacklist', [...curr, v]);
    setBlacklistInput('');
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await api.saveAutomationConfig(cfg);
      await onRefreshRuntime();
      notify('Jadwal bot & aturan otomasi berhasil disimpan dan disinkronkan.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async () => {
    try {
      await api.toggleAutomation(!cfg.enabled);
      await onRefreshRuntime();
      notify(!cfg.enabled ? 'Bot otomasi diaktifkan!' : 'Bot otomasi dijeda.', !cfg.enabled ? 'success' : 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Live Status Banner */}
      <div
        className="surface-card surface-card--padded"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <span
              className={`status-dot ${runtime?.isRunning ? 'status-dot--busy' : cfg.enabled ? 'status-dot--active' : ''}`}
            />
            <h2>
              {runtime?.isRunning
                ? runtime.currentStage
                : cfg.enabled
                ? 'Mesin Pencari Kerja Otomatis Aktif'
                : 'Mesin Otomasi Sedang Dijeda'}
            </h2>
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 4 }}>
            {runtime?.scheduleHuman}
            {cfg.next_run_at && cfg.enabled
              ? ` • Jadwal berikutnya: ${new Date(cfg.next_run_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`
              : ''}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            id="auto-run-now-btn"
            type="button"
            className="btn btn--secondary"
            disabled={runtime?.isRunning}
            onClick={() => onRunCycle(false)}
          >
            <RefreshCw size={14} className={runtime?.isRunning ? 'spin' : ''} /> Jalankan 1 Siklus Sekarang
          </button>
          <button
            id="auto-toggle-btn"
            type="button"
            className={`btn ${cfg.enabled ? 'btn--danger' : 'btn--primary'}`}
            onClick={handleToggleEnabled}
          >
            {cfg.enabled ? <Pause size={14} /> : <Play size={14} />}
            {cfg.enabled ? 'Jeda Bot' : 'Aktifkan Bot Sekarang'}
          </button>
        </div>
      </div>

      <div className="two-col">
        {/* Left: Mode & Cadence Schedule Builder */}
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <h2>1. Mode Pengiriman Lamaran</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Pilih apakah bot menyiapkan draft siap kirim atau langsung mengirim email ke HR perusahaan secara otomatis.
            </p>
          </div>

          <div className="mode-grid">
            <button
              type="button"
              className={`mode-option ${cfg.mode === 'review' ? 'mode-option--active' : ''}`}
              onClick={() => setField('mode', 'review')}
            >
              <div style={{ fontWeight: 650 }}>Mode Review (Tinggal Kirim)</div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Bot mencari lowongan, mencari email HR, lalu AI memoles CV & menyiapkan email. Kamu cukup tinjau & klik 1 tombol Kirim.
              </div>
            </button>

            <button
              type="button"
              className={`mode-option ${cfg.mode === 'auto_apply' ? 'mode-option--active' : ''}`}
              onClick={() => setField('mode', 'auto_apply')}
            >
              <div style={{ fontWeight: 650 }}>Mode Full Auto-Apply (Otomatis)</div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Bot otomatis memoles CV PDF & langsung mengirim email lamaran ke HR sesuai kuota mingguan dan filter skor keamanan.
              </div>
            </button>
          </div>

          <div className="divider" style={{ margin: '4px 0' }} />

          <div>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Clock size={16} /> 2. Pola Jadwal (24/7 Non-Stop / Mingguan / 4x per Minggu)
            </h2>
          </div>

          <div className="mode-grid">
            {[
              {
                id: 'continuous_24_7',
                title: '24 Jam Non-Stop',
                desc: 'Memindai lowongan terus-menerus tiap interval menit/jam sepanjang hari.',
              },
              {
                id: 'weekly_quota',
                title: 'Target N-Kali per Minggu (misal 4x/mg)',
                desc: 'Mengirim lamaran secara konsisten 4x/minggu di jam kerja HR Indonesia terus-menerus.',
              },
              {
                id: 'weekly_once',
                title: 'Increment 1x per Minggu',
                desc: 'Scan & proses batch lowongan setiap 1 minggu sekali di hari pilihanmu.',
              },
              {
                id: 'custom_cron',
                title: 'Custom Cron (WIB)',
                desc: 'Jadwal presisi penuh untuk pengguna teknis (format cron standar).',
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`mode-option ${cfg.schedule_type === opt.id ? 'mode-option--active' : ''}`}
                onClick={() => setField('schedule_type', opt.id)}
              >
                <div style={{ fontWeight: 650, fontSize: 13 }}>{opt.title}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{opt.desc}</div>
              </button>
            ))}
          </div>

          {/* Conditional Schedule Parameters */}
          {cfg.schedule_type === 'continuous_24_7' && (
            <div className="form-grid">
              <div className="field">
                <label className="field__label" htmlFor="interval-select">Interval Pemindaian 24/7</label>
                <select
                  id="interval-select"
                  className="select"
                  value={cfg.interval_minutes}
                  onChange={(e) => setField('interval_minutes', Number(e.target.value))}
                >
                  <option value={15}>Setiap 15 menit</option>
                  <option value={30}>Setiap 30 menit</option>
                  <option value={60}>Setiap 1 jam (Direkomendasikan)</option>
                  <option value={180}>Setiap 3 jam</option>
                  <option value={360}>Setiap 6 jam</option>
                </select>
              </div>
              <div className="field">
                <label className="field__label" htmlFor="quota-247">Kuota Maksimal Lamaran / Minggu</label>
                <input
                  id="quota-247"
                  className="input"
                  type="number"
                  min={1}
                  max={100}
                  value={cfg.weekly_quota}
                  onChange={(e) => setField('weekly_quota', Number(e.target.value))}
                />
              </div>
            </div>
          )}

          {cfg.schedule_type === 'weekly_quota' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="field">
                  <label className="field__label" htmlFor="weekly-quota-input">
                    Target Lamaran per Minggu
                  </label>
                  <input
                    id="weekly-quota-input"
                    className="input"
                    type="number"
                    min={1}
                    max={50}
                    value={cfg.weekly_quota}
                    onChange={(e) => setField('weekly_quota', Number(e.target.value))}
                  />
                  <span className="field__hint">Default 4x dalam 1 minggu, berjalan terus-menerus</span>
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="weekly-hour-input">Jam Eksekusi (WIB)</label>
                  <select
                    id="weekly-hour-input"
                    className="select"
                    value={cfg.weekly_hour}
                    onChange={(e) => setField('weekly_hour', Number(e.target.value))}
                  >
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00 WIB {h === 9 ? '(Jam Prime HR)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label className="field__label">Hari Aktif Pengiriman per Minggu</label>
                <div className="day-picker">
                  {DAY_OPTIONS.map((d) => (
                    <button
                      key={d.val}
                      type="button"
                      className={`day-pill ${(cfg.weekly_days || []).includes(d.val) ? 'day-pill--active' : ''}`}
                      onClick={() => toggleDay(d.val)}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {cfg.schedule_type === 'weekly_once' && (
            <div className="form-grid">
              <div className="field">
                <label className="field__label">Hari Eksekusi Mingguan</label>
                <select
                  className="select"
                  value={cfg.weekly_day}
                  onChange={(e) => setField('weekly_day', Number(e.target.value))}
                >
                  {DAY_OPTIONS.map((d) => (
                    <option key={d.val} value={d.val}>{d.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field__label">Jam Eksekusi (WIB)</label>
                <select
                  className="select"
                  value={cfg.weekly_hour}
                  onChange={(e) => setField('weekly_hour', Number(e.target.value))}
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{String(h).padStart(2, '0')}:00 WIB</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {cfg.schedule_type === 'custom_cron' && (
            <div className="field">
              <label className="field__label" htmlFor="custom-cron-input">
                Ekspresi Cron (Zona Waktu Asia/Jakarta / WIB)
              </label>
              <input
                id="custom-cron-input"
                className="input input--mono"
                value={cfg.custom_cron}
                onChange={(e) => setField('custom_cron', e.target.value)}
                placeholder="0 9 * * 1,2,4,5"
              />
              <span className="field__hint">Contoh: 0 9 * * 1,2,4,5 = jam 09:00 WIB setiap Senin, Selasa, Kamis, Jumat</span>
            </div>
          )}
        </div>

        {/* Right: Sources & Safety Guardrails */}
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <ShieldCheck size={17} /> 3. Filter Keamanan & Sumber Lowongan
          </h2>

          <div className="form-grid">
            <div className="field">
              <label className="field__label">
                <span>Minimal Skor Match ATS</span>
                <span className="mono">{cfg.min_match_score}%</span>
              </label>
              <input
                type="range"
                min={30}
                max={95}
                value={cfg.min_match_score}
                onChange={(e) => setField('min_match_score', Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="daily-limit-input">Batas Maksimal / Hari</label>
              <input
                id="daily-limit-input"
                className="input"
                type="number"
                min={1}
                max={30}
                value={cfg.daily_limit}
                onChange={(e) => setField('daily_limit', Number(e.target.value))}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="cooldown-days">Cooldown Perusahaan Sama (Hari)</label>
              <input
                id="cooldown-days"
                className="input"
                type="number"
                min={0}
                max={180}
                value={cfg.company_cooldown_days}
                onChange={(e) => setField('company_cooldown_days', Number(e.target.value))}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label className="switch" onClick={() => setField('auto_find_hr_email', !cfg.auto_find_hr_email)}>
              <span className={`switch__track ${cfg.auto_find_hr_email ? 'switch__track--on' : ''}`}>
                <span className="switch__thumb" />
              </span>
              <span style={{ fontSize: 13 }}>Otomatis cari & verifikasi DNS MX email HR perusahaan</span>
            </label>

            <label className="switch" onClick={() => setField('allow_mx_alias_fallback', !cfg.allow_mx_alias_fallback)}>
              <span className={`switch__track ${cfg.allow_mx_alias_fallback ? 'switch__track--on' : ''}`}>
                <span className="switch__thumb" />
              </span>
              <span style={{ fontSize: 13 }}>
                Izinkan Auto-Apply ke alias HR terverifikasi MX (seperti recruitment@ / careers@) jika email tidak tertulis di JD
              </span>
            </label>

            <label className="switch" onClick={() => setField('dry_run', !cfg.dry_run)}>
              <span className={`switch__track ${cfg.dry_run ? 'switch__track--on' : ''}`}>
                <span className="switch__thumb" />
              </span>
              <span style={{ fontSize: 13 }}>
                Mode Simulasi (Dry-Run) — tes seluruh alur AI & jadwal tanpa mengirim email sungguhan
              </span>
            </label>
          </div>

          <div className="field">
            <label className="field__label">Blacklist Perusahaan (contoh: kantor tempat kerja sekarang)</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                placeholder="Nama perusahaan yang dihindari"
                value={blacklistInput}
                onChange={(e) => setBlacklistInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addBlacklist();
                  }
                }}
              />
              <button type="button" className="btn btn--secondary" onClick={addBlacklist}>
                <Plus size={14} />
              </button>
            </div>
            <div className="chip-list">
              {(cfg.company_blacklist || []).map((c) => (
                <span key={c} className="chip">
                  {c}
                  <button
                    type="button"
                    className="chip__remove"
                    onClick={() => setField('company_blacklist', cfg.company_blacklist.filter((x) => x !== c))}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="field__label">Sumber Pencarian Aktif</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SOURCE_OPTIONS.map((src) => {
                const checked = (cfg.sources || []).includes(src.id);
                return (
                  <label key={src.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSource(src.id)}
                    />
                    <span>{src.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button id="save-automation-btn" type="submit" className="btn btn--primary" disabled={saving}>
              <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Pengaturan Bot'}
            </button>
          </div>
        </div>
      </div>

      {/* Live Backend Console */}
      <div className="surface-card surface-card--padded">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h2>Log Mesin Pencari Kerja (Real-Time Stream)</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Semua proses pencarian LinkedIn/Job Boards, HR email lookup, poles CV AI, dan pengiriman SMTP tercatat di sini.
            </p>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClearLogs}>
            <Trash2 size={14} /> Bersihkan Log
          </button>
        </div>

        <div className="console-box">
          {(logs || []).length === 0 ? (
            <div style={{ color: '#7d8a9a' }}>Belum ada log aktivitas.</div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="console-line">
                <span className="console-time">{(log.created_at || '').slice(11, 19) || 'now'}</span>
                <span className="console-stage">[{log.stage}]</span>
                <span className={`console-msg--${log.level}`}>{log.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </form>
  );
}
