import { CheckCircle2, ArrowRight, Mail, Sparkles } from 'lucide-react';

export default function OverviewView({
  profile,
  settings,
  runtime,
  applications,
  logs,
  onNavigate,
  onOpenApplication,
}) {
  const stats = runtime?.stats || {};
  const quota = runtime?.quota || { sentThisWeek: 0, weeklyQuota: 4, sentToday: 0, dailyLimit: 3 };
  const quotaPct = Math.min(100, Math.round((quota.sentThisWeek / Math.max(1, quota.weeklyQuota)) * 100));

  const hasCv = Boolean(profile?.raw_cv_text?.trim() || (profile?.skills?.length > 0 && profile?.full_name));
  const hasJobs = (stats.totalJobs || 0) > 0;
  const hasApps = (applications || []).length > 0;
  const activeProvider = settings?.values?.ai_provider || 'deepseek';
  const hasAiKey = Boolean(settings?.secrets?.[`api_key_${activeProvider}`]?.configured || activeProvider === 'custom');

  const readyApps = (applications || []).filter((a) => a.status === 'ready_to_send').slice(0, 5);

  const steps = [
    {
      num: '01',
      tab: 'profile',
      done: hasCv,
      title: 'Isi CV & Bidang',
      desc: hasCv
        ? `${profile.full_name || 'CV siap'} • ${(profile.target_roles || []).slice(0, 2).join(', ')}`
        : 'Upload PDF/DOCX & pilih bidang kerja kamu.',
    },
    {
      num: '02',
      tab: 'jobs',
      done: hasJobs,
      title: 'Cari Lowongan',
      desc: hasJobs
        ? `${stats.totalJobs} lowongan tersimpan & siap dipilih.`
        : 'Cari bidang apapun (misal Geofisika, IT, Teknik).',
    },
    {
      num: '03',
      tab: 'applications',
      done: hasApps,
      title: 'Poles CV & Kirim',
      desc: hasApps
        ? `${stats.readyToSend || 0} siap kirim • ${stats.sentTotal || 0} terkirim.`
        : 'AI poles CV PDF + siapkan email ke HR.',
    },
    {
      num: '04',
      tab: hasAiKey ? 'automation' : 'settings',
      done: Boolean(runtime?.config?.enabled),
      title: 'Bot 24/7 & API AI',
      desc: hasAiKey
        ? `AI ${activeProvider.toUpperCase()} aktif • ${runtime?.config?.enabled ? 'Jadwal aktif' : 'Jadwal dijeda'}`
        : 'Pasang API DeepSeek/Gemini & aktifkan jadwal.',
    },
  ];

  const currentStepIdx = steps.findIndex((s) => !s.done);

  return (
    <>
      {/* Clean 4-step sequential guide */}
      <section aria-label="Alur Kerja">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2>Urutan Pemakaian</h2>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => onNavigate(steps[currentStepIdx >= 0 ? currentStepIdx : 1].tab)}
          >
            Lanjut Langkah {steps[currentStepIdx >= 0 ? currentStepIdx : 1].num} <ArrowRight size={14} />
          </button>
        </div>

        <div className="stepper-track">
          {steps.map((s, idx) => (
            <button
              key={s.num}
              type="button"
              className={`step-card ${idx === currentStepIdx ? 'step-card--current' : ''}`}
              onClick={() => onNavigate(s.tab)}
            >
              <div className="step-card__head">
                <span className="step-card__num">STEP {s.num}</span>
                {s.done && <CheckCircle2 size={16} color="var(--status-success)" />}
              </div>
              <div className="step-card__title">{s.title}</div>
              <div className="step-card__desc">{s.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Compact Metrics */}
      <section className="stats-strip" aria-label="Ringkasan">
        <div className="stat-tile">
          <span className="stat-tile__label">Lowongan</span>
          <span className="stat-tile__value">{stats.totalJobs ?? 0}</span>
          <span className="stat-tile__meta">{stats.highMatchJobs ?? 0} skor cocok tinggi</span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Siap Kirim</span>
          <span className="stat-tile__value" style={{ color: 'var(--accent-primary-ink)' }}>
            {stats.readyToSend ?? 0}
          </span>
          <span className="stat-tile__meta">Draft CV PDF & email HR</span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Terkirim</span>
          <span className="stat-tile__value">{stats.sentTotal ?? 0}</span>
          <span className="stat-tile__meta">{stats.interviews ?? 0} interview</span>
        </div>

        <div className="stat-tile">
          <span className="stat-tile__label">Kuota Mingguan</span>
          <span className="stat-tile__value mono" style={{ fontSize: '1.4rem' }}>
            {quota.sentThisWeek}/{quota.weeklyQuota}
          </span>
          <div className="progress" style={{ marginTop: 4 }}>
            <div className="progress__fill" style={{ width: `${quotaPct}%` }} />
          </div>
        </div>
      </section>

      {/* Ready queue + recent log */}
      <section className="two-col">
        <div className="surface-card surface-card--padded">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2>Antrian Siap Kirim</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('applications')}>
              Buka Studio <ArrowRight size={14} />
            </button>
          </div>

          {readyApps.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <Sparkles size={20} color="var(--ink-muted)" />
              <h3>Belum ada draft CV</h3>
              <p>Pilih lowongan di langkah 02 lalu klik Poles CV AI.</p>
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => onNavigate('jobs')}>
                Ke 02. Cari Lowongan
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {readyApps.map((app) => (
                <div
                  key={app.id}
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '11px 13px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{app.job_title}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {app.job_company} • ATS {app.ats_score_after}%
                    </div>
                    {app.hr_email && (
                      <div style={{ fontSize: 11.5, color: 'var(--accent-primary-ink)', marginTop: 3, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <Mail size={11} /> {app.hr_email}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => onOpenApplication(app.id)}
                  >
                    Kirim
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-card surface-card--padded">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2>Log Bot Terbaru</h2>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => onNavigate('automation')}>
              Atur Jadwal <ArrowRight size={14} />
            </button>
          </div>

          <div className="console-box" style={{ maxHeight: 270 }}>
            {(logs || []).length === 0 ? (
              <div style={{ color: '#6b7a8c' }}>Belum ada aktivitas.</div>
            ) : (
              logs.slice(0, 10).map((log) => (
                <div key={log.id} className="console-line">
                  <span className="console-time">{(log.created_at || '').slice(11, 19) || 'now'}</span>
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
