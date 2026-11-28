import { Home, Play, Pause, LogOut, UserPlus, User } from 'lucide-react';

const WORKFLOW_STEPS = [
  { id: 'profile', step: '01', label: 'CV & Bidang Kerja' },
  { id: 'jobs', step: '02', label: 'Cari Lowongan', countKey: 'jobs' },
  { id: 'applications', step: '03', label: 'Poles CV & Kirim', countKey: 'ready' },
  { id: 'automation', step: '04', label: 'Jadwal Bot 24/7' },
  { id: 'settings', step: '05', label: 'API AI & Email' },
];

export default function Sidebar({
  user,
  activeTab,
  onSelectTab,
  counts,
  runtime,
  onToggleBot,
  onOpenUpgrade,
  onLogout,
  mobileOpen,
  onCloseMobile,
}) {
  const botEnabled = runtime?.config?.enabled;
  const isBusy = runtime?.isRunning;

  return (
    <aside className={`sidebar ${mobileOpen ? 'sidebar--open' : ''}`} aria-label="Navigasi Utama">
      <div className="brand">
        <div className="brand__mark" aria-hidden="true">LF</div>
        <div>
          <div className="brand__title">LamarFlow</div>
          <div className="brand__sub">AI Job Hunter</div>
        </div>
      </div>

      {/* Active User / Guest Account Card */}
      {user && (
        <div className="user-pill-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <User size={14} color="var(--accent-primary)" />
              <span
                style={{
                  fontWeight: 650,
                  fontSize: 12.5,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.display_name}
              </span>
            </div>
            <span className={`badge ${user.is_guest ? 'badge--warning' : 'badge--accent'}`} style={{ fontSize: 10 }}>
              {user.is_guest ? 'Guest' : 'Akun'}
            </span>
          </div>

          {!user.is_guest && user.email && (
            <div
              style={{
                fontSize: 11,
                color: 'var(--ink-muted)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {user.email}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6 }}>
            {user.is_guest && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                style={{ flex: 1, height: 27, fontSize: 11 }}
                onClick={() => {
                  onOpenUpgrade();
                  onCloseMobile();
                }}
              >
                <UserPlus size={12} /> Simpan Akun
              </button>
            )}
            <button
              id="sidebar-logout-btn"
              type="button"
              className="btn btn--ghost btn--sm"
              style={{ height: 27, fontSize: 11, ...(user.is_guest ? {} : { width: '100%' }) }}
              onClick={onLogout}
              title="Keluar / Ganti Akun"
            >
              <LogOut size={12} /> Keluar
            </button>
          </div>
        </div>
      )}

      <nav className="nav-list">
        <button
          id="nav-overview"
          type="button"
          className={`nav-item ${activeTab === 'overview' ? 'nav-item--active' : ''}`}
          onClick={() => {
            onSelectTab('overview');
            onCloseMobile();
          }}
        >
          <span className="nav-step-num">
            <Home size={13} />
          </span>
          <span>Beranda</span>
        </button>

        <div className="nav-section-label">Alur Kerja (Urut)</div>

        {WORKFLOW_STEPS.map((item) => {
          const badgeVal = item.countKey ? counts[item.countKey] : null;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              id={`nav-${item.id}`}
              type="button"
              className={`nav-item ${active ? 'nav-item--active' : ''}`}
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
            >
              <span className="nav-step-num">{item.step}</span>
              <span>{item.label}</span>
              {badgeVal > 0 && <span className="nav-item__count">{badgeVal}</span>}
            </button>
          );
        })}
      </nav>

      <div className="sidebar__bot-card">
        <div className="sidebar__bot-head">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <span
              className={`status-dot ${isBusy ? 'status-dot--busy' : botEnabled ? 'status-dot--active' : ''}`}
            />
            {isBusy ? 'Memindai...' : botEnabled ? 'Bot Aktif' : 'Bot Nonaktif'}
          </span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            {runtime?.quota?.sentThisWeek ?? 0}/{runtime?.quota?.weeklyQuota ?? 4} mg
          </span>
        </div>

        <button
          id="sidebar-bot-toggle"
          type="button"
          className={`btn btn--sm ${botEnabled ? 'btn--secondary' : 'btn--primary'}`}
          onClick={() => onToggleBot(!botEnabled)}
          style={{ width: '100%' }}
        >
          {botEnabled ? <Pause size={13} /> : <Play size={13} />}
          {botEnabled ? 'Jeda Bot' : 'Aktifkan Bot'}
        </button>
      </div>
    </aside>
  );
}
