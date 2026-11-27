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
} from 'lucide-react';
import { api } from '../api/client.js';

const CONFIDENCE_LABELS = {
  verified_jd: { label: 'JD', cls: 'badge--success' },
  hunter_api: { label: 'Hunter', cls: 'badge--success' },
  company_site: { label: 'Web', cls: 'badge--accent' },
  manual: { label: 'Manual', cls: 'badge--info' },
  mx_alias: { label: 'MX', cls: 'badge--warning' },
  none: { label: '-', cls: 'badge--neutral' },
};

export default function JobsView({
  jobs: initialJobs,
  profile,
  onReloadAll,
  onOpenApplication,
  notify,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLocation, setSearchLocation] = useState(
    (profile?.target_locations || [])[0] || 'Indonesia'
  );
  const [sourceFilter, setSourceFilter] = useState('all');
  const [minScore, setMinScore] = useState(0);

  const [displayJobs, setDisplayJobs] = useState(initialJobs || []);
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

  // Fetch smart-filtered jobs from backend whenever filter/query changes
  const fetchFilteredJobs = useCallback(async (q, src, score) => {
    try {
      const res = await api.getJobs({ q, source: src, minScore: score });
      setDisplayJobs(res.jobs || []);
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
      fetchFilteredJobs(searchQuery, sourceFilter, minScore);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, sourceFilter, minScore, initialJobs, fetchFilteredJobs]);

  // REAL LIVE INTERNET SEARCH using what the user actually typed!
  const handleLiveSearch = async (e) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const q = searchQuery.trim();
      const loc = searchLocation.trim() || 'Indonesia';
      const res = await api.searchJobs({
        ...(q ? { query: q } : {}),
        ...(loc ? { location: loc } : {}),
      });
      setLastSummary(res.sourceSummary);
      setExpandedTerms(res.expandedTerms || []);
      await onReloadAll();
      await fetchFilteredJobs(q, sourceFilter, minScore);
      notify(
        res.fetched > 0
          ? `Ketemu ${res.fetched} lowongan (${res.added} baru) untuk "${q || (profile?.target_roles || []).join(', ')}".`
          : `Belum ada hasil live baru untuk "${q || 'target profil'}". Coba kata kunci lebih umum atau tambah SerpAPI di langkah 05.`,
        res.fetched > 0 ? 'success' : 'info'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleSaveQueryAsTarget = async () => {
    const q = searchQuery.trim();
    if (!q || !profile) return;
    try {
      const nextRoles = [q, ...(profile.target_roles || []).filter((r) => r.toLowerCase() !== q.toLowerCase())];
      const loc = searchLocation.trim();
      const nextLocs = loc
        ? [loc, ...(profile.target_locations || []).filter((l) => l.toLowerCase() !== loc.toLowerCase())]
        : profile.target_locations;
      await api.saveProfile({ ...profile, target_roles: nextRoles, target_locations: nextLocs });
      await onReloadAll();
      notify(`"${q}" (${loc || 'Indonesia'}) ditambahkan ke target Bot 24/7 kamu.`, 'success');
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
      await fetchFilteredJobs(searchQuery, sourceFilter, minScore);
      notify(
        res.hrInfo.hr_email
          ? `Email HR ${job.company}: ${res.hrInfo.hr_email}`
          : `Belum ketemu email otomatis untuk ${job.company}. Bisa input manual di langkah 03.`,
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
      notify(`CV selesai dipoles untuk ${job.title} (ATS ${res.application.ats_score_after}%).`, 'success');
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
      notify('Detail lowongan berhasil ditarik dari URL.', 'success');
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ONE Unified Live Search Bar */}
      <section className="search-hero" aria-label="Pencarian Lowongan Live">
        <form className="search-hero__form" onSubmit={handleLiveSearch}>
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              id="jobs-live-query-input"
              className="input"
              placeholder="Ketik bidang kerja apa saja (contoh: Geofisika, Geologi, Data Analyst, Teknik Sipil, Backend)..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="search-input-wrap">
            <MapPin size={15} />
            <input
              id="jobs-live-location-input"
              className="input"
              placeholder="Lokasi (Indonesia, Jakarta, Kalimantan, Remote)"
              value={searchLocation}
              onChange={(e) => setSearchLocation(e.target.value)}
            />
          </div>

          <button
            id="jobs-live-search-btn"
            type="submit"
            className="btn btn--primary"
            style={{ height: 40, padding: '0 20px' }}
            disabled={searching}
          >
            <RefreshCw size={15} className={searching ? 'spin' : ''} />
            {searching ? 'Mencari...' : 'Cari Lowongan'}
          </button>
        </form>

        {/* Smart bilingual expansion preview + save-to-bot button */}
        {expandedTerms.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-secondary)' }}>
              <span>Ekspansi pintar ID↔EN:</span>
              {expandedTerms.slice(0, 6).map((t) => (
                <span key={t} className="badge badge--accent">{t}</span>
              ))}
            </div>
            {searchQuery.trim() && (
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleSaveQueryAsTarget}
              >
                <BookmarkPlus size={13} /> Simpan "{searchQuery.trim()}" ke Target Bot
              </button>
            )}
          </div>
        )}

        {/* Compact Filter Row */}
        <div className="filter-bar">
          <div className="filter-bar__group">
            <select
              id="jobs-source-select"
              className="select"
              style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12.5 }}
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="all">Semua Sumber ({displayJobs.length})</option>
              <option value="linkedin">LinkedIn</option>
              <option value="remoteok">RemoteOK</option>
              <option value="remotive">Remotive</option>
              <option value="jobicy">Jobicy</option>
              <option value="himalayas">Himalayas</option>
              <option value="arbeitnow">Arbeitnow</option>
              <option value="serpapi">Google Jobs (SerpAPI)</option>
              <option value="manual">Manual / CSV</option>
            </select>

            <select
              id="jobs-score-select"
              className="select"
              style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12.5 }}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
            >
              <option value={0}>Semua Skor</option>
              <option value={50}>Match ≥ 50%</option>
              <option value={65}>Match ≥ 65%</option>
              <option value={80}>Match ≥ 80%</option>
            </select>

            {lastSummary && (
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {Object.entries(lastSummary)
                  .filter(([, info]) => info.count > 0)
                  .map(([src, info]) => (
                    <span key={src} className="badge badge--success mono" style={{ fontSize: 11 }}>
                      {src}: {info.count}
                    </span>
                  ))}
              </div>
            )}
          </div>

          <button
            id="jobs-add-manual-btn"
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={14} /> Import URL / CSV
          </button>
        </div>
      </section>

      {/* Clean Results List */}
      {displayJobs.length === 0 ? (
        <div className="surface-card empty-state">
          <Search size={24} color="var(--ink-muted)" />
          <h3>
            {searchQuery.trim()
              ? `Belum ada hasil tersimpan untuk "${searchQuery.trim()}"`
              : 'Belum ada lowongan'}
          </h3>
          <p>
            Tekan tombol <strong>Cari Lowongan</strong> di atas untuk langsung memindai LinkedIn Indonesia & job boards secara live dengan kata kunci tersebut.
          </p>
        </div>
      ) : (
        <div className="job-list">
          {displayJobs.map((job) => {
            const scoreCls =
              job.match_score >= 75 ? 'score-pill--high' : job.match_score >= 55 ? 'score-pill--mid' : 'score-pill--low';
            const conf = CONFIDENCE_LABELS[job.hr_email_confidence || 'none'] || CONFIDENCE_LABELS.none;
            const isTailoring = busyJobId === job.id && busyAction === 'tailor';
            const isFindingHr = busyJobId === job.id && busyAction === 'hr';

            return (
              <article key={job.id} className="job-row">
                <div style={{ minWidth: 0 }}>
                  <div className="job-row__title-line">
                    <span className={`score-pill ${scoreCls}`}>{job.match_score}%</span>
                    <span className="job-row__title">{job.title}</span>
                    <span className="badge badge--neutral" style={{ textTransform: 'uppercase', fontSize: 10 }}>
                      {job.source}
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
                      <MapPin size={13} /> {job.location || 'Indonesia'}
                    </span>
                    {job.salary && <span>{job.salary}</span>}
                    {job.posted_at && <span className="mono" style={{ fontSize: 11 }}>{job.posted_at}</span>}
                    {job.hr_email && (
                      <span className={`badge ${conf.cls}`} style={{ padding: '1px 8px' }}>
                        <Mail size={11} /> {job.hr_email}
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
                  >
                    <Mail size={13} className={isFindingHr ? 'spin' : ''} />
                    {isFindingHr ? 'Mencari...' : 'Email HR'}
                  </button>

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
                      {isTailoring ? 'Memoles...' : 'Poles CV AI'}
                    </button>
                  )}

                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--ghost btn--sm"
                      title="Buka lowongan asli"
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
                      placeholder="https://perusahaan.co.id/careers/geophysicist"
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
                      placeholder="contoh: PT Pertamina Hulu Energi"
                      value={manualJob.company}
                      onChange={(e) => setManualJob({ ...manualJob, company: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Lokasi</label>
                    <input
                      className="input"
                      value={manualJob.location}
                      onChange={(e) => setManualJob({ ...manualJob, location: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Email HR (Opsional)</label>
                    <input
                      className="input"
                      type="email"
                      placeholder="recruitment@perusahaan.co.id"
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
                    placeholder={`title,company,location,hr_email,url,description\nGeophysicist,PT Energi Nusantara,Jakarta,hr@energi.co.id,,Seismic & Subsurface`}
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
