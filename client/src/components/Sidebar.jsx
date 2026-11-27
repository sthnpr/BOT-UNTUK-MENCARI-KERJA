import {
  LayoutDashboard,
  FileUser,
  BriefcaseBusiness,
  Send,
  Clock,
  Sliders,
  Play,
  Pause,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'profile', label: 'CV & Target Kerja', icon: FileUser },
  { id: 'jobs', label: 'Cari Lowongan', icon: BriefcaseBusiness, countKey: 'jobs' },
  { id: 'applications', label: 'Siap Kirim & Lamaran', icon: Send, countKey: 'ready' },
  { id: 'automation', label: 'Bot 24/7 & Jadwal', icon: Clock },
  { id: 'settings', label: 'API AI & Email SMTP', icon: Sliders },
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
          <div className="brand__sub">AI Job Hunter Indonesia</div>
        </div>
      </div>

      <nav className="nav-list">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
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
              <Icon size={17} strokeWidth={1.85} />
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
            {isBusy ? 'Sedang Memindai' : botEnabled ? 'Bot Aktif' : 'Bot Nonaktif'}
          </span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            {runtime?.quota?.sentThisWeek ?? 0}/{runtime?.quota?.weeklyQuota ?? 4} mg
          </span>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
          {isBusy
            ? runtime.currentStage
            : runtime?.scheduleHuman || 'Atur jadwal 24/7 atau 4x per minggu'}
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
