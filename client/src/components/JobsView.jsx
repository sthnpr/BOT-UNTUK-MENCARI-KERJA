import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  Sparkles,
  Mail,
  ExternalLink,
  MapPin,
  Building2,
  Plus,
  X,
  Trash2,
  CheckCircle2,
  Link2,
  BookmarkPlus,
  Globe2,
  ChevronDown,
  ChevronUp,
  Users,
} from 'lucide-react';
import { api } from '../api/client.js';
import LocationPicker from './LocationPicker.jsx';

const CONFIDENCE_LABELS = {
  verified_jd: { label: 'JD Verified', cls: 'badge--success' },
  hunter_api: { label: 'Hunter', cls: 'badge--success' },
  company_site: { label: 'Official HR', cls: 'badge--accent' },
  manual: { label: 'Manual', cls: 'badge--info' },
  mx_alias: { label: 'MX Active', cls: 'badge--warning' },
  none: { label: '-', cls: 'badge--neutral' },
};

const SOURCE_LABELS = {
  linkedin: 'LinkedIn',
  jobstreet: 'JobStreet / SEEK',
  kalibrr: 'Kalibrr',
  smartrecruiters: 'SmartRecruiters',
  corporate_portals: 'Official Portal',
  remoteok: 'RemoteOK',
  remotive: 'Remotive',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  serpapi: 'Google Jobs',
  jsearch: 'JSearch',
  manual: 'Manual',
};

export default function JobsView({
  jobs: initialJobs,
  profile,
  onReloadAll,
  onOpenApplication,
  notify,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocations, setSelectedLocations] = useState(() =>
    profile?.target_locations?.length
      ? profile.target_locations
      : ['Indonesia', 'Saudi Arabia', 'United Arab Emirates', 'Malaysia']
  );
  const [mapOpen, setMapOpen] = useState(true);

  const [countryFilter, setCountryFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [minScore, setMinScore] = useState(0);

  const [displayJobs, setDisplayJobs] = useState(initialJobs || []);
  const [countryCounts, setCountryCounts] = useState({});
  const [expandedTerms, setExpandedTerms] = useState([]);
  const [lastSummary, setLastSummary] = useState(null);
  const [searching, setSearching] = useState(false);

  const [busyJobId, setBusyJobId] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [addTab, setAddTab] = useState('manual');
  const [urlInput, setUrlInput] = useState('');
  const [parsingUrl, setParsingUrl] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [manualJob, setManualJob] = useState({
    title: '',
    company: '',
    location: 'Jakarta, Indonesia',
    work_type: 'full-time',
    salary: '',
    url: '',
    hr_email: '',
    description: '',
  });

  const fetchFilteredJobs = useCallback(async (q, src, country, score) => {
    try {
      const res = await api.getJobs({ q, source: src, country, minScore: score });
      setDisplayJobs(res.jobs || []);
      setCountryCounts(res.countryCounts || {});
      if (q.trim()) {
        setExpandedTerms(res.expandedTerms || []);
      } else {
        setExpandedTerms([]);
      }
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFilteredJobs(searchQuery, sourceFilter, countryFilter, minScore);
    }, 160);
    return () => clearTimeout(timer);
  }, [searchQuery, sourceFilter, countryFilter, minScore, initialJobs, fetchFilteredJobs]);

  const handleLiveSearch = async (e) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const q = searchQuery.trim();
      const res = await api.searchJobs({
        ...(q ? { query: q } : {}),
        locations: selectedLocations,
      });
      setLastSummary(res.sourceSummary);
      setExpandedTerms(res.expandedTerms || []);
      setCountryFilter('all');
      await onReloadAll();
      await fetchFilteredJobs(q, sourceFilter, 'all', minScore);
      notify(
        res.fetched > 0
          ? `Radar selesai: ${res.fetched} lowongan ditemukan (${res.added} baru, ${res.hrFound || 0} email HR baru) di ${selectedLocations.length} wilayah!`
          : `Belum ada lowongan baru untuk "${q || 'target profil'}" di wilayah terpilih.`,
        res.fetched > 0 ? 'success' : 'info'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveQueryAsTarget = async () => {
    if (!profile) return;
    const q = searchQuery.trim();
    try {
      const nextRoles = q
        ? [q, ...(profile.target_roles || []).filter((r) => r.toLowerCase() !== q.toLowerCase())]
        : profile.target_roles;
      await api.saveProfile({
        ...profile,
        target_roles: nextRoles,
        target_locations: selectedLocations,
      });
      await onReloadAll();
      notify(`Target "${q || nextRoles.join(', ')}" & ${selectedLocations.length} lokasi disimpan ke Bot 24/7.`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleFindHr = async (job) => {
    setBusyJobId(job.id);
    setBusyAction('hr');
    try {
      const res = await api.findHrEmail(job.id);
      await onReloadAll();
      await fetchFilteredJobs(searchQuery, sourceFilter, countryFilter, minScore);
      notify(
        res.hrInfo.hr_email
          ? `Email HR ${job.company}: ${res.hrInfo.hr_email} (${res.hrInfo.hr_candidates.length} kandidat)`
          : `Portal karir & LinkedIn HR ${job.company} telah disiapkan.`,
        res.hrInfo.hr_email ? 'success' : 'info'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyJobId(null);
      setBusyAction('');
    }
  };

  const handleTailor = async (job) => {
    setBusyJobId(job.id);
    setBusyAction('tailor');
    try {
      const res = await api.tailorJob(job.id);
      await onReloadAll();
      notify(`CV & Email HR siap untuk ${job.title} @ ${job.company}!`, 'success');
      onOpenApplication(res.application.id);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusyJobId(null);
      setBusyAction('');
    }
  };

  const handleDeleteJob = async (jobId) => {
    try {
      await api.deleteJob(jobId);
      setDisplayJobs((prev) => prev.filter((j) => j.id !== jobId));
      await onReloadAll();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleParseUrl = async () => {
    if (!urlInput.trim()) return;
    setParsingUrl(true);
    try {
      const res = await api.parseJobUrl(urlInput.trim());
      setManualJob((prev) => ({
        ...prev,
        title: res.job.title || prev.title,
        company: res.job.company || prev.company,
        url: res.job.url || urlInput.trim(),
        description: res.job.description || prev.description,
        hr_email: res.job.hr_email || prev.hr_email,
      }));
      notify('Detail lowongan ditarik dari URL.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setParsingUrl(false);
    }
  };

  const handleCreateManual = async (e) => {
    e.preventDefault();
    try {
      await api.createManualJob(manualJob);
      setShowAddModal(false);
      setManualJob({
        title: '',
        company: '',
        location: 'Jakarta, Indonesia',
        work_type: 'full-time',
        salary: '',
        url: '',
        hr_email: '',
        description: '',
      });
      setUrlInput('');
      await onReloadAll();
      notify('Lowongan manual ditambahkan.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const handleImportCsv = async (e) => {
    e.preventDefault();
    try {
      const res = await api.importJobsCsv(csvText);
      setShowAddModal(false);
      setCsvText('');
      await onReloadAll();
      notify(`Import CSV selesai: ${res.added} lowongan baru.`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const totalAcrossCountries = Object.values(countryCounts).reduce((a, b) => a + b, 0);
  const sortedCountries = Object.entries(countryCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
      {/* Futuristic Global Radar Command Bar */}
      <section className={`search-hero ${searching ? 'search-hero--scanning' : ''}`} aria-label="Global Job Radar">
        <form className="search-hero__form" onSubmit={handleLiveSearch}>
          <div className="search-input-wrap">
            <Search size={17} />
            <input
              id="jobs-live-query-input"
              className="input"
              placeholder="Ketik bidang kerja (contoh: Geofisika, Geophysicist, Petroleum, Geologist, Mechanical, Backend)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <button
            id="toggle-geo-map-btn"
            type="button"
            className="btn btn--secondary"
            style={{ height: 42 }}
            onClick={() => setMapOpen((prev) => !prev)}
          >
            <Globe2 size={15} color="var(--accent-primary)" />
            <span>{selectedLocations.length} Negara/Kota</span>
            {mapOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          <button
            id="jobs-live-search-btn"
            type="submit"
            className="btn btn--primary"
            style={{ height: 42, padding: '0 22px' }}
            disabled={searching}
          >
            <RefreshCw size={15} className={searching ? 'spin' : ''} />
            {searching ? 'Scanning Global Radar...' : 'Scan Global & Portal Resmi'}
          </button>
        </form>

        {/* Interactive World Map & Multi-Country/City Selector */}
        {mapOpen && (
          <LocationPicker
            selected={selectedLocations}
            onChange={setSelectedLocations}
          />
        )}

        {/* Smart bilingual expansion + save to 24/7 bot */}
        {(expandedTerms.length > 0 || selectedLocations.length > 0) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-secondary)' }}>
              {expandedTerms.length > 0 && (
                <>
                  <span>Query Pintar:</span>
                  {expandedTerms.slice(0, 6).map((t) => (
                    <span key={t} className="badge badge--accent">{t}</span>
                  ))}
                </>
              )}
              {lastSummary &&
                Object.entries(lastSummary)
                  .filter(([, info]) => info.count > 0)
                  .map(([src, info]) => (
                    <span key={src} className="badge badge--success mono" style={{ fontSize: 11 }}>
                      {SOURCE_LABELS[src] || src}: {info.count}
                    </span>
                  ))}
            </div>

            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={handleSaveQueryAsTarget}
            >
              <BookmarkPlus size={13} /> Simpan Bidang & Negara ke Bot 24/7
            </button>
          </div>
        )}

        {/* Country Instant Filter Pills + Source/Score Filters */}
        <div className="filter-bar" style={{ paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
          <div className="country-strip">
            <button
              type="button"
              className={`chip ${countryFilter === 'all' ? 'chip--active' : ''}`}
              onClick={() => setCountryFilter('all')}
            >
              Semua Negara ({totalAcrossCountries})
            </button>
            {sortedCountries.map(([countryName, cnt]) => (
              <button
                key={countryName}
                type="button"
                className={`chip ${countryFilter === countryName ? 'chip--active' : ''}`}
                onClick={() => setCountryFilter(countryName)}
              >
                {countryName} ({cnt})
              </button>
            ))}
          </div>

          <div className="filter-bar__group">
            <select
              id="jobs-source-select"
              className="select"
              style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12 }}
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="all">Semua Portal</option>
              <option value="corporate_portals">Portal Resmi (Aramco / SLB / Shell / Total)</option>
              <option value="linkedin">LinkedIn Multi-Negara</option>
              <option value="jobstreet">JobStreet / SEEK (ID/MY/SG/AU)</option>
              <option value="kalibrr">Kalibrr Corporate</option>
              <option value="smartrecruiters">SmartRecruiters Global ATS</option>
              <option value="remoteok">RemoteOK</option>
              <option value="remotive">Remotive</option>
              <option value="serpapi">Google Jobs (SerpAPI)</option>
              <option value="manual">Manual / CSV</option>
            </select>

            <select
              id="jobs-score-select"
              className="select"
              style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12 }}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
            >
              <option value={0}>Semua Skor</option>
              <option value={50}>Match ≥ 50%</option>
              <option value={65}>Match ≥ 65%</option>
              <option value={80}>Match ≥ 80%</option>
            </select>

            <button
              id="jobs-add-manual-btn"
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={13} /> Import URL / CSV
            </button>
          </div>
        </div>
      </section>

      {/* Results List */}
      {displayJobs.length === 0 ? (
        <div className="surface-card empty-state">
          <Globe2 size={28} color="var(--accent-primary)" />
          <h3>
            {searchQuery.trim()
              ? `Klik "Scan Global & Portal Resmi" untuk mencari "${searchQuery.trim()}"`
              : 'Siap Memindai Lowongan Global & Nasional'}
          </h3>
          <p>
            Pilih negara di peta (misal Arab Saudi, UAE, Qatar, Indonesia, Malaysia, Australia) lalu klik tombol <strong>Scan Global & Portal Resmi</strong> untuk menarik lowongan dari LinkedIn Multi-Negara, JobStreet, Kalibrr, SmartRecruiters, dan Portal Resmi (SLB, Aramco, Shell, Halliburton, Baker Hughes, TotalEnergies).
          </p>
          <button type="button" className="btn btn--primary" onClick={handleLiveSearch} disabled={searching}>
            <RefreshCw size={14} className={searching ? 'spin' : ''} /> Scan Sekarang
          </button>
        </div>
      ) : (
        <div className="job-list">
          {displayJobs.map((job, idx) => {
            const scoreCls =
              job.match_score >= 75 ? 'score-pill--high' : job.match_score >= 55 ? 'score-pill--mid' : 'score-pill--low';
            const conf = CONFIDENCE_LABELS[job.hr_email_confidence || 'none'] || CONFIDENCE_LABELS.none;
            const isTailoring = busyJobId === job.id && busyAction === 'tailor';
            const isFindingHr = busyJobId === job.id && busyAction === 'hr';

            return (
              <article
                key={job.id}
                className="job-row cascade-item"
                style={{ '--stagger': Math.min(idx, 12) }}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="job-row__title-line">
                    <span className={`score-pill ${scoreCls}`}>{job.match_score}%</span>
                    <span className="job-row__title">{job.title}</span>
                    {job.country && (
                      <span className="badge badge--info" style={{ fontSize: 10.5 }}>
                        {job.country}
                      </span>
                    )}
                    <span className="badge badge--neutral" style={{ fontSize: 10.5 }}>
                      {SOURCE_LABELS[job.source] || job.source}
                    </span>
                    {job.application_status === 'sent' && (
                      <span className="badge badge--success">
                        <CheckCircle2 size={11} /> Terkirim
                      </span>
                    )}
                    {job.application_status === 'ready_to_send' && (
                      <span className="badge badge--accent">Siap Kirim</span>
                    )}
                  </div>

                  <div className="job-row__meta">
                    <span>
                      <Building2 size={13} /> <strong>{job.company}</strong>
                    </span>
                    <span>
                      <MapPin size={13} /> {job.location || job.country || 'Global'}
                    </span>
                    {job.salary && <span style={{ color: 'var(--status-success)' }}>{job.salary}</span>}
                    {job.posted_at && <span className="mono" style={{ fontSize: 11 }}>{job.posted_at}</span>}
                    {job.hr_email && (
                      <span className={`badge ${conf.cls}`}>
                        <Mail size={11} /> {job.hr_email} ({conf.label})
                      </span>
                    )}
                  </div>
                </div>

                <div className="job-row__actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={busyJobId === job.id}
                    onClick={() => handleFindHr(job)}
                    title="Cari email HR resmi & domain perusahaan"
                  >
                    <Mail size={13} className={isFindingHr ? 'spin' : ''} />
                    {isFindingHr ? 'Scanning...' : job.hr_email ? 'Refresh HR' : 'Cari Email HR'}
                  </button>

                  {job.linkedin_hr_url && (
                    <a
                      href={job.linkedin_hr_url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--subtle btn--sm"
                      title={`Cari HR / Talent Acquisition ${job.company} di LinkedIn`}
                    >
                      <Users size={13} /> HR LinkedIn
                    </a>
                  )}

                  {job.application_id ? (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => onOpenApplication(job.application_id)}
                    >
                      Buka & Kirim
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busyJobId === job.id}
                      onClick={() => handleTailor(job)}
                    >
                      <Sparkles size={13} className={isTailoring ? 'spin' : ''} />
                      {isTailoring ? 'Menyiapkan...' : 'Siapkan Lamaran'}
                    </button>
                  )}

                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--ghost btn--sm"
                      title="Buka portal lowongan asli"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}

                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => handleDeleteJob(job.id)}
                    title="Hapus"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Import Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Import Lowongan (URL / Paste / CSV)</h2>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowAddModal(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="segmented" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`segmented__btn ${addTab === 'manual' ? 'segmented__btn--active' : ''}`}
                onClick={() => setAddTab('manual')}
              >
                URL / Paste Teks
              </button>
              <button
                type="button"
                className={`segmented__btn ${addTab === 'csv' ? 'segmented__btn--active' : ''}`}
                onClick={() => setAddTab('csv')}
              >
                Batch CSV
              </button>
            </div>

            {addTab === 'manual' ? (
              <form onSubmit={handleCreateManual} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="field">
                  <label className="field__label" htmlFor="parse-job-url">Tarik dari URL Publik (Opsional)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="parse-job-url"
                      className="input"
                      placeholder="https://careers.slb.com/..."
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                    />
                    <button type="button" className="btn btn--secondary" disabled={parsingUrl} onClick={handleParseUrl}>
                      <Link2 size={14} /> {parsingUrl ? '...' : 'Ambil'}
                    </button>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label className="field__label">Posisi *</label>
                    <input
                      className="input"
                      required
                      placeholder="contoh: Exploration Geophysicist"
                      value={manualJob.title}
                      onChange={(e) => setManualJob({ ...manualJob, title: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Perusahaan *</label>
                    <input
                      className="input"
                      required
                      placeholder="contoh: Saudi Aramco / SLB / Pertamina"
                      value={manualJob.company}
                      onChange={(e) => setManualJob({ ...manualJob, company: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Lokasi / Negara</label>
                    <input
                      className="input"
                      placeholder="Dhahran, Saudi Arabia / Jakarta"
                      value={manualJob.location}
                      onChange={(e) => setManualJob({ ...manualJob, location: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Email HR (Opsional)</label>
                    <input
                      className="input"
                      type="email"
                      placeholder="recruitment@company.com"
                      value={manualJob.hr_email}
                      onChange={(e) => setManualJob({ ...manualJob, hr_email: e.target.value })}
                    />
                  </div>
                </div>

                <div className="field">
                  <label className="field__label">Deskripsi Lowongan</label>
                  <textarea
                    className="textarea"
                    rows={4}
                    placeholder="Tempel kualifikasi & deskripsi pekerjaan..."
                    value={manualJob.description}
                    onChange={(e) => setManualJob({ ...manualJob, description: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn--secondary" onClick={() => setShowAddModal(false)}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn--primary">Simpan</button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleImportCsv} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="field">
                  <label className="field__label">Format: Posisi, Perusahaan, Lokasi, Email HR, URL, Deskripsi</label>
                  <textarea
                    className="textarea input--mono"
                    rows={6}
                    placeholder={`title,company,location,hr_email,url,description\nGeophysicist,ARGAS,Dhahran Saudi Arabia,careers@argas.com,,Seismic Acquisition`}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn--secondary" onClick={() => setShowAddModal(false)}>Batal</button>
                  <button type="submit" className="btn btn--primary">Import CSV</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
