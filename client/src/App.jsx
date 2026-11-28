import { useState, useEffect, useCallback } from 'react';
import { Menu, RefreshCw, Sun, Moon, X } from 'lucide-react';
import { api } from './api/client.js';
import Sidebar from './components/Sidebar.jsx';
import OverviewView from './components/OverviewView.jsx';
import ProfileCvView from './components/ProfileCvView.jsx';
import JobsView from './components/JobsView.jsx';
import ApplicationsView from './components/ApplicationsView.jsx';
import AutomationView from './components/AutomationView.jsx';
import SettingsView from './components/SettingsView.jsx';

const VIEW_TITLES = {
  overview: 'Beranda',
  profile: '01 · CV & Bidang Kerja',
  jobs: '02 · Cari Lowongan & Email HR',
  applications: '03 · Poles CV AI & Kirim Lamaran',
  automation: '04 · Jadwal Bot 24/7 & Auto-Apply',
  settings: '05 · API AI & Email SMTP',
};

export default function App() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('lamarflow_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });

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
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('lamarflow_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const notify = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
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
      notify(`Gagal memuat data: ${err.message}`, 'error');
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

  useEffect(() => {
    const es = new EventSource('/api/automation/stream');

    es.addEventListener('activity', (evt) => {
      try {
        const entry = JSON.parse(evt.data);
        setLogs((prev) => [entry, ...prev].slice(0, 100));
      } catch {
        // ignore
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
      notify(enabled ? 'Bot aktif sesuai jadwal.' : 'Bot dijeda.', enabled ? 'success' : 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleRunCycle = async (skipSearch = false) => {
    try {
      const res = await api.runAutomationNow(skipSearch);
      await loadAll();
      const s = res.summary || {};
      notify(
        `Siklus selesai: ${s.discoveredNew || 0} loker baru, ${s.tailoredCount || 0} CV dipoles AI, ${s.sentCount || 0} terkirim.`,
        'success'
      );
    } catch (err) {
      notify(err.message, 'error');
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
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 40 }}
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
            <h1>{VIEW_TITLES[activeTab] || 'LamarFlow'}</h1>
          </div>

          <div className="topbar__actions">
            {runtime?.isRunning && (
              <span className="badge badge--warning">
                <RefreshCw size={12} className="spin" /> {runtime.currentStage}
              </span>
            )}
            <button
              id="theme-toggle-btn"
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </div>
        </header>

        <main className="workspace">
          <div key={activeTab} className="view-stage">
            {activeTab === 'overview' && (
              <OverviewView
                profile={profile}
                settings={settings}
                runtime={runtime}
                applications={applications}
                logs={logs}
                onNavigate={setActiveTab}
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
                onNavigate={setActiveTab}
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
          </div>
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
              aria-label="Tutup"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
