import { Home, Play, Pause } from 'lucide-react';

const WORKFLOW_STEPS = [
  { id: 'profile', step: '01', label: 'CV & Bidang Kerja' },
  { id: 'jobs', step: '02', label: 'Cari Lowongan', countKey: 'jobs' },
  { id: 'applications', step: '03', label: 'Poles CV & Kirim', countKey: 'ready' },
  { id: 'automation', step: '04', label: 'Jadwal Bot 24/7' },
  { id: 'settings', step: '05', label: 'API AI & Email' },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  counts,
  runtime,
  onToggleBot,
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
