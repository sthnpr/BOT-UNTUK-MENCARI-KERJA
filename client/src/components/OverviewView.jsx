import {
  CheckCircle2,
  Circle,
  Play,
  RefreshCw,
  ArrowRight,
  Sparkles,
  Mail,
  FileText,
} from 'lucide-react';

export default function OverviewView({
  profile,
  settings,
  runtime,
  applications,
  logs,
  busyAction,
  onNavigate,
  onRunCycle,
  onSeedDemo,
  onOpenApplication,
}) {
  const stats = runtime?.stats || {};
  const quota = runtime?.quota || { sentThisWeek: 0, weeklyQuota: 4, sentToday: 0, dailyLimit: 3 };
  const quotaPct = Math.min(100, Math.round((quota.sentThisWeek / Math.max(1, quota.weeklyQuota)) * 100));

  const hasCv = Boolean(profile?.raw_cv_text?.trim() || (profile?.skills?.length > 0 && profile?.full_name));
  const activeProvider = settings?.values?.ai_provider || 'deepseek';
  const activeKeyName = `api_key_${activeProvider}`;
  const hasAiKey = Boolean(settings?.secrets?.[activeKeyName]?.configured || activeProvider === 'custom');
  const hasSmtp = Boolean(runtime?.smtpReady);

  const readyApps = (applications || []).filter((a) => a.status === 'ready_to_send').slice(0, 5);

  return (
    <>
      {/* Setup readiness steps */}
      <section aria-label="Langkah Persiapan">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
          <div>
            <h2>Alur Kerja Cepat</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Lengkapi tiga fondasi berikut agar bot dapat mencari lowongan, memoles CV dengan AI, dan mengirim lamaran ke HR.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              id="overview-seed-demo"
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={busyAction}
              onClick={onSeedDemo}
            >
              Muat Contoh Loker Indonesia
            </button>
            <button
              id="overview-run-cycle"
              type="button"
              className="btn btn--primary btn--sm"
              disabled={busyAction || runtime?.isRunning}
              onClick={() => onRunCycle(false)}
            >
              {busyAction === 'cycle' || runtime?.isRunning ? (
                <RefreshCw size={14} className="spin" />
              ) : (
                <Play size={14} />
              )}
              Jalankan 1 Siklus Bot Sekarang
            </button>
          </div>
        </div>

        <div className="checklist">
          <button type="button" className="checklist__item" onClick={() => onNavigate('profile')}>
            <div className="checklist__step">
              <span>1. CV & Target Kerja</span>
              {hasCv ? <CheckCircle2 size={16} color="var(--status-success)" /> : <Circle size={16} />}
            </div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              {hasCv ? (profile.full_name || 'CV sudah terunggah') : 'Unggah CV PDF / DOCX Anda'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {profile?.target_roles?.length
                ? `Target: ${profile.target_roles.slice(0, 2).join(', ')} • ${(profile.target_locations || []).slice(0, 2).join(', ')}`
                : 'Tentukan bidang kerja & kota target Indonesia / Remote.'}
            </div>
          </button>

          <button type="button" className="checklist__item" onClick={() => onNavigate('settings')}>
            <div className="checklist__step">
              <span>2. API AI & SMTP Email</span>
              {hasAiKey ? <CheckCircle2 size={16} color="var(--status-success)" /> : <Circle size={16} />}
            </div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              {hasAiKey ? `AI Aktif: ${activeProvider.toUpperCase()}` : 'Masukkan API Key DeepSeek / Gemini'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {hasSmtp
                ? 'SMTP aktif — siap kirim langsung & auto-apply.'
                : 'Belum pakai SMTP? Tetap bisa poles CV & kirim via Gmail / unduh PDF.'}
            </div>
          </button>

          <button type="button" className="checklist__item" onClick={() => onNavigate('automation')}>
            <div className="checklist__step">
              <span>3. Jadwal Bot & Mode Kirim</span>
              {runtime?.config?.enabled ? (
                <CheckCircle2 size={16} color="var(--status-success)" />
              ) : (
                <Circle size={16} />
              )}
            </div>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>
              {runtime?.config?.mode === 'auto_apply' ? 'Mode Auto-Apply ke HR' : 'Mode Review (Tinggal Kirim)'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {runtime?.scheduleHuman || 'Atur 24/7 non-stop, 1x/minggu, atau 4x/minggu.'}
            </div>
          </button>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="stats-strip" aria-label="Ringkasan Statistik">
        <div className="stat-tile">
          <span className="stat-tile__label">Lowongan Ditemukan</span>
          <span className="stat-tile__value">{stats.totalJobs ?? 0}</span>
          <span className="stat-tile__meta">{stats.highMatchJobs ?? 0} cocok ≥ {runtime?.config?.min_match_score ?? 65}%</span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Siap Kirim (CV AI)</span>
          <span className="stat-tile__value" style={{ color: 'var(--accent-primary)' }}>
            {stats.readyToSend ?? 0}
          </span>
          <span className="stat-tile__meta">Draft CV PDF & email HR tersedia</span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Lamaran Terkirim</span>
          <span className="stat-tile__value">{stats.sentTotal ?? 0}</span>
          <span className="stat-tile__meta">
            {stats.interviews ?? 0} interview • {stats.offers ?? 0} offering
          </span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Kuota Mingguan</span>
          <span className="stat-tile__value mono" style={{ fontSize: '1.45rem' }}>
            {quota.sentThisWeek} / {quota.weeklyQuota}
          </span>
          <div className="progress" style={{ marginTop: 4 }}>
            <div className="progress__fill" style={{ width: `${quotaPct}%` }} />
          </div>
          <span className="stat-tile__meta">Hari ini: {quota.sentToday}/{quota.dailyLimit} lamaran</span>
        </div>
      </section>

      {/* Two column: Ready to send queue + Live Bot Feed */}
      <section className="two-col">
        <div className="surface-card surface-card--padded">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2>Antrian Siap Kirim</h2>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                CV sudah dipoles sesuai lowongan — tinggal tinjau lalu klik Kirim.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onNavigate('applications')}
            >
              Lihat semua <ArrowRight size={14} />
            </button>
          </div>

          {readyApps.length === 0 ? (
            <div className="empty-state" style={{ padding: '28px 14px' }}>
              <Sparkles size={22} color="var(--ink-muted)" />
              <h3>Belum ada draft lamaran siap kirim</h3>
              <p>
                Cari lowongan di tab <strong>Cari Lowongan</strong> atau klik <strong>Jalankan 1 Siklus Bot</strong> agar AI memoles CV untuk lowongan terbaik.
              </p>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => onNavigate('jobs')}>
                Buka Pencarian Lowongan
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {readyApps.map((app) => (
                <div
                  key={app.id}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '12px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 650, fontSize: 13.5 }}>{app.job_title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                      {app.job_company} • {app.job_location}
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      <span className="badge badge--success mono">
                        ATS {app.ats_score_before}% → {app.ats_score_after}%
                      </span>
                      {app.hr_email ? (
                        <span className="badge badge--accent">
                          <Mail size={11} /> {app.hr_email}
                        </span>
                      ) : (
                        <span className="badge badge--neutral">
                          <FileText size={11} /> Portal / Email manual
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => onOpenApplication(app.id)}
                  >
                    Tinjau & Kirim
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card surface-card--padded">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <h2>Aktivitas Bot Real-Time</h2>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                Log langsung dari backend scheduler, pencari HR, AI, dan SMTP.
              </p>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onNavigate('automation')}
            >
              Atur Jadwal <ArrowRight size={14} />
            </button>
          </div>

          <div className="console-box" style={{ maxHeight: 310 }}>
            {(logs || []).length === 0 ? (
              <div style={{ color: '#8a97a6' }}>Menunggu aktivitas bot...</div>
            ) : (
              logs.slice(0, 14).map((log) => (
                <div key={log.id} className="console-line">
                  <span className="console-time">
                    {(log.created_at || '').slice(11, 19) || 'now'}
                  </span>
                  <span className="console-stage">[{log.stage}]</span>
                  <span className={`console-msg--${log.level}`}>{log.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </>
  );
}
