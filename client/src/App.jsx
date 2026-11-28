import { Component, useState, useEffect, useCallback } from 'react';
import { Menu, RefreshCw, Sun, Moon, X, UserPlus } from 'lucide-react';
import { api } from './api/client.js';
import AuthScreen from './components/AuthScreen.jsx';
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

class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Terjadi kesalahan tampilan.' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="auth-page">
          <div className="auth-card" style={{ textAlign: 'center' }}>
            <h2>Tampilan sedang memulihkan diri</h2>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{this.state.message}</p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => window.location.reload()}
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function LamarFlowApp() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('lamarflow_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });

  const [authChecked, setAuthChecked] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [upgradeForm, setUpgradeForm] = useState({ display_name: '', email: '', password: '' });
  const [upgrading, setUpgrading] = useState(false);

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

  // Check active session on startup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await api.getMe();
        if (!cancelled) {
          setCurrentUser(me.authenticated ? me.user : null);
        }
      } catch {
        if (!cancelled) setCurrentUser(null);
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadAll = useCallback(async () => {
    if (!currentUser) return;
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
      if (err.status === 401) {
        setCurrentUser(null);
      } else {
        notify(`Gagal memuat data: ${err.message}`, 'error');
      }
    }
  }, [currentUser, notify]);

  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    (async () => {
      if (!cancelled) await loadAll();
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser, loadAll]);

  // Scoped SSE stream — connects ONLY when logged in and never loops wildly on mobile disconnect
  useEffect(() => {
    if (!currentUser) return;
    let es = null;
    try {
      es = new EventSource(api.getStreamUrl());
      es.addEventListener('activity', (evt) => {
        try {
          const entry = JSON.parse(evt.data);
          setLogs((prev) => [entry, ...prev].slice(0, 80));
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
    } catch {
      // EventSource not available or blocked; app remains 100% functional via REST
    }
    return () => {
      if (es) es.close();
    };
  }, [currentUser, loadAll]);

  const handleAuthenticated = (user) => {
    setProfile(null);
    setSettings(null);
    setJobs([]);
    setApplications([]);
    setRuntime(null);
    setLogs([]);
    setSelectedAppId(null);
    setActiveTab('overview');
    setCurrentUser(user);
    notify(
      user.is_guest
        ? `Masuk sebagai ${user.display_name}. Ruang kerja pribadi siap dipakai!`
        : `Selamat datang kembali, ${user.display_name}!`,
      'success'
    );
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setProfile(null);
    setSettings(null);
    setJobs([]);
    setApplications([]);
    setRuntime(null);
    setLogs([]);
    setMobileMenuOpen(false);
    notify('Berhasil keluar dari akun.', 'info');
  };

  const handleUpgradeSubmit = async (e) => {
    e.preventDefault();
    setUpgrading(true);
    try {
      const res = await api.upgradeGuest(upgradeForm);
      setCurrentUser(res.user);
      setShowUpgradeModal(false);
      setUpgradeForm({ display_name: '', email: '', password: '' });
      notify('Akun Guest berhasil di-upgrade permanen! Semua CV & lowonganmu tersimpan aman.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setUpgrading(false);
    }
  };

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
        `Siklus selesai: ${s.discoveredNew || 0} loker baru, ${s.tailoredCount || 0} CV disiapkan, ${s.sentCount || 0} terkirim.`,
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

  if (!authChecked) {
    return (
      <div className="auth-page">
        <div style={{ color: 'var(--ink-secondary)', fontSize: 13.5 }}>Memuat LamarFlow...</div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const counts = {
    jobs: jobs.length,
    ready: applications.filter((a) => a.status === 'ready_to_send').length,
  };

  return (
    <div className="app-shell">
      <Sidebar
        user={currentUser}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        counts={counts}
        runtime={runtime}
        onToggleBot={handleToggleBot}
        onOpenUpgrade={() => {
          setUpgradeForm({ display_name: currentUser.display_name || '', email: '', password: '' });
          setShowUpgradeModal(true);
        }}
        onLogout={handleLogout}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {mobileMenuOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 40 }}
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
            {currentUser.is_guest && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => {
                  setUpgradeForm({ display_name: currentUser.display_name || '', email: '', password: '' });
                  setShowUpgradeModal(true);
                }}
              >
                <UserPlus size={13} /> Simpan Akun
              </button>
            )}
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
          <div key={`${currentUser.id}-${activeTab}`} className="view-stage">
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

      {/* Upgrade Guest Account Modal */}
      {showUpgradeModal && (
        <div className="modal-backdrop" onClick={() => setShowUpgradeModal(false)}>
          <div className="modal-panel" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>Simpan Akun Guest Jadi Permanen</h2>
                <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  Semua CV, hasil pencarian, dan pengaturan kamu saat ini akan tetap utuh dan bisa login dari HP/laptop mana pun.
                </p>
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowUpgradeModal(false)}>
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleUpgradeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label className="field__label">Nama Lengkap</label>
                <input
                  className="input"
                  required
                  value={upgradeForm.display_name}
                  onChange={(e) => setUpgradeForm({ ...upgradeForm, display_name: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="field__label">Email</label>
                <input
                  className="input"
                  type="email"
                  required
                  placeholder="nama@email.com"
                  value={upgradeForm.email}
                  onChange={(e) => setUpgradeForm({ ...upgradeForm, email: e.target.value })}
                />
              </div>
              <div className="field">
                <label className="field__label">Password</label>
                <input
                  className="input"
                  type="password"
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter"
                  value={upgradeForm.password}
                  onChange={(e) => setUpgradeForm({ ...upgradeForm, password: e.target.value })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn--secondary" onClick={() => setShowUpgradeModal(false)}>
                  Nanti Saja
                </button>
                <button type="submit" className="btn btn--primary" disabled={upgrading}>
                  {upgrading ? 'Menyimpan...' : 'Simpan Permanen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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

export default function App() {
  return (
    <AppErrorBoundary>
      <LamarFlowApp />
    </AppErrorBoundary>
  );
}
