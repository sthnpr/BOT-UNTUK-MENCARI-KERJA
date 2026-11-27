import { useState } from 'react';
import { Globe2, Plus, X, Sparkles } from 'lucide-react';

const REGION_CATALOG = {
  middle_east: {
    label: 'Saudi & Timur Tengah',
    items: [
      'Saudi Arabia',
      'Dhahran, Saudi Arabia',
      'Riyadh, Saudi Arabia',
      'Dammam, Saudi Arabia',
      'Al Khobar, Saudi Arabia',
      'Jeddah, Saudi Arabia',
      'United Arab Emirates',
      'Abu Dhabi, UAE',
      'Dubai, UAE',
      'Qatar',
      'Oman',
      'Kuwait',
    ],
  },
  indonesia: {
    label: 'Indonesia (Kota & Site)',
    items: [
      'Indonesia',
      'Jakarta',
      'Bandung',
      'Surabaya',
      'Balikpapan',
      'Pekanbaru',
      'Batam',
      'Morowali',
      'Mimika',
      'Yogyakarta',
      'Bali',
      'Medan',
    ],
  },
  apac: {
    label: 'Asia Pasifik & Australia',
    items: [
      'Malaysia',
      'Kuala Lumpur, Malaysia',
      'Miri, Malaysia',
      'Singapore',
      'Brunei',
      'Australia',
      'Perth, Australia',
      'Brisbane, Australia',
      'Japan',
    ],
  },
  west: {
    label: 'Eropa, Amerika & Remote',
    items: [
      'Remote Worldwide',
      'United Kingdom',
      'Aberdeen, UK',
      'Norway',
      'Netherlands',
      'United States',
      'Houston, Texas',
      'Canada',
      'Calgary, Canada',
    ],
  },
};

const MAP_HUBS = [
  { id: 'Canada', label: 'CA', x: 102, y: 58 },
  { id: 'United States', label: 'USA', x: 116, y: 86 },
  { id: 'United Kingdom', label: 'UK', x: 242, y: 60 },
  { id: 'Norway', label: 'NO', x: 258, y: 44 },
  { id: 'Saudi Arabia', label: 'SAUDI', x: 310, y: 106 },
  { id: 'Qatar', label: 'QA', x: 322, y: 101 },
  { id: 'United Arab Emirates', label: 'UAE', x: 333, y: 110 },
  { id: 'Malaysia', label: 'MY', x: 396, y: 131 },
  { id: 'Indonesia', label: 'IDN', x: 414, y: 147 },
  { id: 'Japan', label: 'JPN', x: 448, y: 84 },
  { id: 'Australia', label: 'AUS', x: 436, y: 184 },
];

const QUICK_BUNDLES = [
  {
    label: 'Energy & Geoscience (Saudi + UAE + Qatar + ID + MY + AU)',
    locs: ['Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Indonesia', 'Malaysia', 'Australia'],
  },
  {
    label: 'Fokus Arab Saudi & Gulf',
    locs: ['Saudi Arabia', 'Dhahran, Saudi Arabia', 'Riyadh, Saudi Arabia', 'United Arab Emirates', 'Qatar', 'Oman'],
  },
  {
    label: 'Fokus Indonesia Lengkap',
    locs: ['Indonesia', 'Jakarta', 'Bandung', 'Balikpapan', 'Surabaya'],
  },
  {
    label: 'Global & Remote',
    locs: ['Indonesia', 'Singapore', 'Australia', 'United Kingdom', 'United States', 'Remote Worldwide'],
  },
];

export default function LocationPicker({ selected = [], onChange }) {
  const [activeRegion, setActiveRegion] = useState('middle_east');
  const [customLoc, setCustomLoc] = useState('');

  const isSelected = (loc) =>
    selected.some((s) => s.toLowerCase() === loc.toLowerCase());

  const isHubActive = (hubId) =>
    selected.some((s) => s.toLowerCase().includes(hubId.toLowerCase()) || (hubId === 'United Arab Emirates' && /\buae\b/i.test(s)));

  const toggleLocation = (loc) => {
    if (isSelected(loc)) {
      const next = selected.filter((s) => s.toLowerCase() !== loc.toLowerCase());
      onChange(next.length ? next : ['Indonesia']);
    } else {
      onChange([...selected, loc]);
    }
  };

  const handleAddCustom = () => {
    const val = customLoc.trim();
    if (!val) return;
    if (!isSelected(val)) onChange([...selected, val]);
    setCustomLoc('');
  };

  const activeHubCoords = MAP_HUBS.filter((h) => isHubActive(h.id));

  return (
    <div className="geo-drawer">
      {/* Preset Bundles */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600 }}>
          <Globe2 size={15} color="var(--accent-primary)" />
          <span>Pilih Multi-Negara & Kota (Klik titik peta atau klik chip di kanan)</span>
        </div>
        <div className="chip-list">
          {QUICK_BUNDLES.map((b) => (
            <button
              key={b.label}
              type="button"
              className="chip"
              onClick={() => onChange(b.locs)}
              style={{ fontSize: 11.5 }}
            >
              <Sparkles size={11} /> {b.label}
            </button>
          ))}
        </div>
      </div>

      {/* Map + Region Chips */}
      <div className="geo-map-grid">
        <div className="world-radar-stage" aria-label="Peta Interaktif Hub Lowongan Dunia">
          <svg viewBox="0 0 520 225" className="world-radar-svg">
            <defs>
              <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#00e5c3" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#00e5c3" stopOpacity="0" />
              </radialGradient>
            </defs>

            {/* Subtle latitude/longitude reference */}
            <line x1="20" y1="115" x2="500" y2="115" stroke="rgba(148,163,184,0.08)" strokeDasharray="3 4" />
            <line x1="260" y1="15" x2="260" y2="210" stroke="rgba(148,163,184,0.08)" strokeDasharray="3 4" />

            {/* Stylized World Continents Silhouette */}
            <g fill="rgba(56, 189, 248, 0.11)" stroke="rgba(56, 189, 248, 0.26)" strokeWidth="0.8">
              {/* North America */}
              <path d="M52,38 L138,34 L162,65 L138,104 L98,112 L72,88 Z" />
              {/* South America */}
              <path d="M132,124 L168,132 L182,168 L158,208 L138,195 Z" />
              {/* Europe */}
              <path d="M232,38 L292,34 L304,68 L272,78 L236,72 Z" />
              {/* Africa */}
              <path d="M238,86 L296,86 L316,128 L294,186 L262,182 L242,126 Z" />
              {/* Middle East & Asia */}
              <path d="M298,74 L344,76 L448,52 L466,94 L428,128 L382,126 L346,118 L306,116 Z" />
              {/* Maritime SEA / Indonesia */}
              <path d="M386,134 L436,138 L442,156 L390,154 Z" />
              {/* Australia */}
              <path d="M406,166 L462,166 L468,198 L414,200 Z" />
            </g>

            {/* Active telemetry arcs connecting selected global hubs */}
            {activeHubCoords.length > 1 &&
              activeHubCoords.slice(0, -1).map((hub, idx) => {
                const next = activeHubCoords[idx + 1];
                const midX = (hub.x + next.x) / 2;
                const midY = Math.min(hub.y, next.y) - 22;
                return (
                  <path
                    key={`${hub.id}-${next.id}`}
                    d={`M ${hub.x} ${hub.y} Q ${midX} ${midY} ${next.x} ${next.y}`}
                    fill="none"
                    stroke="rgba(0, 229, 195, 0.42)"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                  />
                );
              })}

            {/* Interactive Hub Beacons */}
            {MAP_HUBS.map((hub) => {
              const active = isHubActive(hub.id);
              return (
                <g
                  key={hub.id}
                  className={`map-node ${active ? 'map-node--active' : ''}`}
                  onClick={() => toggleLocation(hub.id)}
                >
                  {active && (
                    <circle
                      cx={hub.x}
                      cy={hub.y}
                      r={8}
                      fill="rgba(0, 229, 195, 0.32)"
                      className="map-node__pulse"
                    />
                  )}
                  <circle
                    cx={hub.x}
                    cy={hub.y}
                    r={active ? 5 : 3.6}
                    fill={active ? '#00e5c3' : '#64748b'}
                    stroke={active ? '#ffffff' : '#0f172a'}
                    strokeWidth="1.2"
                  />
                  <text x={hub.x} y={hub.y - 8} textAnchor="middle" className="map-node__label">
                    {hub.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Region Tabs + Multi-Select Chips */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          <div className="segmented">
            {Object.entries(REGION_CATALOG).map(([key, reg]) => (
              <button
                key={key}
                type="button"
                className={`segmented__btn ${activeRegion === key ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveRegion(key)}
              >
                {reg.label}
              </button>
            ))}
          </div>

          <div className="chip-list">
            {(REGION_CATALOG[activeRegion]?.items || []).map((loc) => {
              const active = isSelected(loc);
              return (
                <button
                  key={loc}
                  type="button"
                  className={`chip ${active ? 'chip--active' : ''}`}
                  onClick={() => toggleLocation(loc)}
                >
                  {active ? '✓ ' : '+ '}
                  {loc}
                </button>
              );
            })}
          </div>

          {/* Custom city/country input */}
          <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
            <input
              className="input"
              style={{ height: 34, fontSize: 12.5 }}
              placeholder="Ketik kota / negara lain (contoh: Yanbu, Dhahran, Balikpapan, Stavanger)..."
              value={customLoc}
              onChange={(e) => setCustomLoc(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustom();
                }
              }}
            />
            <button type="button" className="btn btn--secondary btn--sm" style={{ height: 34 }} onClick={handleAddCustom}>
              <Plus size={14} /> Tambah
            </button>
          </div>
        </div>
      </div>

      {/* Currently Selected Multi-Locations Summary */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
        <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginRight: 4 }}>
          Lokasi Aktif ({selected.length}):
        </span>
        {selected.map((loc) => (
          <span key={loc} className="chip chip--active" style={{ padding: '3px 9px', fontSize: 11.5 }}>
            {loc}
            <button
              type="button"
              className="chip__remove"
              onClick={() => toggleLocation(loc)}
              aria-label={`Hapus ${loc}`}
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
