import { useState, useEffect, useCallback } from 'react';
import { Menu, RefreshCw, Play, X } from 'lucide-react';
import { api } from './api/client.js';
import Sidebar from './components/Sidebar.jsx';
import OverviewView from './components/OverviewView.jsx';
import ProfileCvView from './components/ProfileCvView.jsx';
import JobsView from './components/JobsView.jsx';
import ApplicationsView from './components/ApplicationsView.jsx';
import AutomationView from './components/AutomationView.jsx';
import SettingsView from './components/SettingsView.jsx';

const VIEW_HEADERS = {
  overview: {
    title: 'Pusat Kendali Pencari Kerja',
    subtitle: 'Pantau kuota mingguan, antrian CV hasil poles AI, dan status bot 24/7 secara real-time.',
  },
  profile: {
    title: 'Master CV & Target Pekerjaan',
    subtitle: 'Unggah CV Anda sekali — tentukan bidang kerja dan lokasi di Indonesia atau remote.',
  },
  jobs: {
    title: 'Eksplorasi Lowongan & Pencari Email HR',
    subtitle: 'Gabungan lowongan LinkedIn Publik, job boards remote, Google Jobs Indonesia, dan import manual/CSV.',
  },
  applications: {
    title: 'Studio Poles CV AI & Kirim Lamaran',
    subtitle: 'Tinjau CV ATS khusus perusahaan tujuan, edit email HR, unduh PDF, atau kirim langsung 1 klik.',
  },
  automation: {
    title: 'Jadwal Bot 24/7 & Auto-Apply',
    subtitle: 'Atur pencarian non-stop 24 jam, 1x per minggu, atau konsisten 4x per minggu secara otomatis.',
  },
  settings: {
    title: 'Integrasi AI (BYOK), Email SMTP & Notifikasi',
    subtitle: 'Sambungkan API DeepSeek, Gemini, OpenAI, Groq, atau Claude beserta SMTP email Anda.',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [smtpReady, setSmtpReady] = useState(false);
  const [runtime, setRuntime] = useState(null);
  const [logs, setLogs] = useState([]);
  const [selectedAppId, setSelectedAppId] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4800);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [prof, sett, jobRes, appRes, autoRes, logRes] = await Promise.all([
        api.getProfile(),
        api.getSettings(),
        api.getJobs(),
        api.getApplications(),
        api.getAutomationStatus(),
        api.getLogs(80),
      ]);
      setProfile(prof);
      setSettings(sett);
      setJobs(jobRes.jobs || []);
      setApplications(appRes.applications || []);
      setSmtpReady(Boolean(appRes.smtpReady));
      setRuntime(autoRes);
      setLogs(logRes.logs || []);
    } catch (err) {
      notify(`Gagal memuat data dari server: ${err.message}`, 'error');
    }
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadAll();
    })();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  // Live SSE subscription for real-time bot status & logs
  useEffect(() => {
    const es = new EventSource('/api/automation/stream');

    es.addEventListener('activity', (evt) => {
      try {
        const entry = JSON.parse(evt.data);
        setLogs((prev) => [entry, ...prev].slice(0, 100));
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener('status', (evt) => {
      try {
        const nextStatus = JSON.parse(evt.data);
        setRuntime((prev) => ({ ...(prev || {}), ...nextStatus }));
      } catch {
        // ignore
      }
    });

    es.addEventListener('refresh', () => {
      loadAll();
    });

    return () => es.close();
  }, [loadAll]);

  const handleToggleBot = async (enabled) => {
    try {
      await api.toggleAutomation(enabled);
      await loadAll();
      notify(enabled ? 'Bot pencari kerja aktif sesuai jadwal.' : 'Bot pencari kerja dijeda.', enabled ? 'success' : 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleRunCycle = async (skipSearch = false) => {
    setBusyAction('cycle');
    try {
      const res = await api.runAutomationNow(skipSearch);
      await loadAll();
      const s = res.summary || {};
      notify(
        `Siklus selesai: ${s.discoveredNew || 0} loker baru, ${s.tailoredCount || 0} CV dipoles AI, ${s.sentCount || 0} otomatis terkirim.`,
        'success'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleSeedDemo = async () => {
    setBusyAction('demo');
    try {
      await api.seedDemoJobs();
      await loadAll();
      notify('Contoh lowongan pasar kerja Indonesia berhasil dimuat! Buka tab Cari Lowongan untuk mulai poles CV.', 'success');
      setActiveTab('jobs');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyAction('');
    }
  };

  const handleOpenApplication = (appId) => {
    setSelectedAppId(appId);
    setActiveTab('applications');
  };

  const handleClearLogs = async () => {
    await api.clearLogs();
    setLogs([]);
  };

  const headerInfo = VIEW_HEADERS[activeTab] || VIEW_HEADERS.overview;
  const counts = {
    jobs: jobs.length,
    ready: applications.filter((a) => a.status === 'ready_to_send').length,
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        counts={counts}
        runtime={runtime}
        onToggleBot={handleToggleBot}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 40 }}
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <div className="main-area">
        <header className="topbar">
          <div className="topbar__left">
            <button
              type="button"
              className="btn btn--secondary btn--sm mobile-menu-btn"
              aria-label="Buka Menu"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu size={16} />
            </button>
            <div>
              <h1 style={{ fontSize: '1.22rem' }}>{headerInfo.title}</h1>
              <div className="topbar__subtitle">{headerInfo.subtitle}</div>
            </div>
          </div>

          <div className="topbar__actions">
            {runtime?.isRunning && (
              <span className="badge badge--warning">
                <RefreshCw size={12} className="spin" /> {runtime.currentStage}
              </span>
            )}
            <button
              id="topbar-run-bot-btn"
              type="button"
              className="btn btn--primary btn--sm"
              disabled={busyAction === 'cycle' || runtime?.isRunning}
              onClick={() => handleRunCycle(false)}
            >
              {busyAction === 'cycle' || runtime?.isRunning ? (
                <RefreshCw size={13} className="spin" />
              ) : (
                <Play size={13} />
              )}
              Scan & Poles AI
            </button>
          </div>
        </header>

        <main className="workspace">
          {activeTab === 'overview' && (
            <OverviewView
              profile={profile}
              settings={settings}
              runtime={runtime}
              applications={applications}
              logs={logs}
              busyAction={busyAction}
              onNavigate={setActiveTab}
              onRunCycle={handleRunCycle}
              onSeedDemo={handleSeedDemo}
              onOpenApplication={handleOpenApplication}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileCvView
              key={profile?.updated_at || 'profile'}
              profile={profile}
              onProfileUpdated={(p) => {
                setProfile(p);
                loadAll();
              }}
              notify={notify}
            />
          )}

          {activeTab === 'jobs' && (
            <JobsView
              jobs={jobs}
              profile={profile}
              onReloadAll={loadAll}
              onOpenApplication={handleOpenApplication}
              notify={notify}
            />
          )}

          {activeTab === 'applications' && (
            <ApplicationsView
              applications={applications}
              smtpReady={smtpReady}
              selectedAppId={selectedAppId}
              onSelectAppId={setSelectedAppId}
              onReloadAll={loadAll}
              onNavigate={setActiveTab}
              notify={notify}
            />
          )}

          {activeTab === 'automation' && (
            <AutomationView
              key={`${runtime?.config?.updated_at || ''}-${runtime?.config?.enabled ? 1 : 0}`}
              runtime={runtime}
              logs={logs}
              onRefreshRuntime={loadAll}
              onRunCycle={handleRunCycle}
              onClearLogs={handleClearLogs}
              notify={notify}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              key={JSON.stringify(settings?.secrets || {}) + (settings?.values?.ai_provider || '')}
              settings={settings}
              onSettingsUpdated={(s) => {
                setSettings(s);
                loadAll();
              }}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast stack */}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.type}`}>
            <span style={{ flex: 1 }}>{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}
              aria-label="Tutup notifikasi"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
