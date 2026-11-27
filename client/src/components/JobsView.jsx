import { useState } from 'react';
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
} from 'lucide-react';
import { api } from '../api/client.js';

const CONFIDENCE_LABELS = {
  verified_jd: { label: 'Email dari JD', cls: 'badge--success' },
  hunter_api: { label: 'Hunter.io', cls: 'badge--success' },
  company_site: { label: 'Web Perusahaan', cls: 'badge--accent' },
  manual: { label: 'Manual', cls: 'badge--info' },
  mx_alias: { label: 'MX Alias HR', cls: 'badge--warning' },
  none: { label: 'Belum ada email', cls: 'badge--neutral' },
};

export default function JobsView({
  jobs,
  profile,
  onReloadAll,
  onOpenApplication,
  notify,
}) {
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [minScore, setMinScore] = useState(0);
  const [searching, setSearching] = useState(false);
  const [lastSummary, setLastSummary] = useState(null);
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

  const filtered = (jobs || []).filter((j) => {
    if (sourceFilter !== 'all' && j.source !== sourceFilter) return false;
    if (j.match_score < minScore) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      const hay = `${j.title} ${j.company} ${j.location} ${(j.tags || []).join(' ')} ${j.hr_email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleLiveSearch = async () => {
    setSearching(true);
    try {
      const res = await api.searchJobs();
      setLastSummary(res.sourceSummary);
      await onReloadAll();
      notify(`Scan selesai: ${res.fetched} lowongan ditemukan (${res.added} baru).`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleSeedDemo = async () => {
    setSearching(true);
    try {
      const res = await api.seedDemoJobs();
      await onReloadAll();
      notify(`${res.count} contoh lowongan Indonesia siap dicoba.`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleFindHr = async (job) => {
    setBusyJobId(job.id);
    setBusyAction('hr');
    try {
      const res = await api.findHrEmail(job.id);
      await onReloadAll();
      if (res.hrInfo.hr_email) {
        notify(`Email HR ${job.company} ditemukan: ${res.hrInfo.hr_email}`, 'success');
      } else {
        notify(`Belum menemukan email HR otomatis untuk ${job.company}. Kamu bisa input manual di detail lamaran.`, 'info');
      }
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
      notify(
        `CV & Email HR selesai dipoles untuk ${job.title} @ ${job.company} (ATS ${res.application.ats_score_before}% → ${res.application.ats_score_after}%).`,
        'success'
      );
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
      notify('Detail lowongan berhasil ditarik dari URL. Periksa lalu simpan.', 'success');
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
      notify('Lowongan berhasil ditambahkan dan dinilai skor kecocokannya.', 'success');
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
      notify(`Import CSV berhasil: ${res.added} lowongan baru ditambahkan.`, 'success');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Action & Filter Header */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="filter-bar">
          <div>
            <h2>Pencarian Lowongan Multi-Sumber</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Target aktif: <strong>{(profile?.target_roles || []).join(', ') || 'Belum diatur'}</strong> •{' '}
              {(profile?.target_locations || []).join(', ') || 'Indonesia'}
            </p>
          </div>
          <div className="filter-bar__group">
            <button
              id="jobs-add-manual-btn"
              type="button"
              className="btn btn--secondary"
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={15} /> Import Lowongan / CSV
            </button>
            <button
              id="jobs-seed-demo-btn"
              type="button"
              className="btn btn--subtle"
              disabled={searching}
              onClick={handleSeedDemo}
            >
              Contoh Loker ID
            </button>
            <button
              id="jobs-live-search-btn"
              type="button"
              className="btn btn--primary"
              disabled={searching}
              onClick={handleLiveSearch}
            >
              <RefreshCw size={15} className={searching ? 'spin' : ''} />
              {searching ? 'Memindai Lowongan...' : 'Scan Lowongan Sekarang'}
            </button>
          </div>
        </div>

        {lastSummary && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 12 }}>
            {Object.entries(lastSummary).map(([src, info]) => (
              <span key={src} className={`badge ${info.ok && info.count > 0 ? 'badge--success' : 'badge--neutral'}`}>
                {src}: {info.count}
              </span>
            ))}
          </div>
        )}

        <div className="filter-bar">
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-muted)' }}
            />
            <input
              id="jobs-search-filter"
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="Filter posisi, perusahaan, kota, atau email HR..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="filter-bar__group">
            <select
              id="jobs-source-select"
              className="select"
              style={{ width: 'auto' }}
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
            >
              <option value="all">Semua Sumber ({jobs?.length || 0})</option>
              <option value="linkedin">LinkedIn Publik</option>
              <option value="remotive">Remotive</option>
              <option value="jobicy">Jobicy</option>
              <option value="himalayas">Himalayas</option>
              <option value="arbeitnow">Arbeitnow</option>
              <option value="serpapi">SerpAPI Google Jobs</option>
              <option value="jsearch">RapidAPI JSearch</option>
              <option value="manual">Input Manual / CSV</option>
              <option value="demo">Demo Indonesia</option>
            </select>

            <select
              id="jobs-score-select"
              className="select"
              style={{ width: 'auto' }}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
            >
              <option value={0}>Semua Skor Match</option>
              <option value={50}>Match ≥ 50%</option>
              <option value={65}>Match ≥ 65%</option>
              <option value={80}>Match ≥ 80%</option>
            </select>
          </div>
        </div>
      </div>

      {/* Job List */}
      {filtered.length === 0 ? (
        <div className="surface-card empty-state">
          <Search size={26} color="var(--ink-muted)" />
          <h3>Belum ada lowongan sesuai filter</h3>
          <p>
            Klik <strong>Scan Lowongan Sekarang</strong> untuk mengambil lowongan terbaru dari LinkedIn & job boards remote, atau import lowongan dari Glints/JobStreet/Kalibrr secara manual.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary" onClick={handleLiveSearch} disabled={searching}>
              Scan Lowongan Live
            </button>
            <button type="button" className="btn btn--secondary" onClick={handleSeedDemo} disabled={searching}>
              Muat Contoh Loker Indonesia
            </button>
          </div>
        </div>
      ) : (
        <div className="job-list">
          {filtered.map((job) => {
            const scoreCls =
              job.match_score >= 75 ? 'score-pill--high' : job.match_score >= 55 ? 'score-pill--mid' : 'score-pill--low';
            const conf = CONFIDENCE_LABELS[job.hr_email_confidence || 'none'] || CONFIDENCE_LABELS.none;
            const isTailoring = busyJobId === job.id && busyAction === 'tailor';
            const isFindingHr = busyJobId === job.id && busyAction === 'hr';

            return (
              <article key={job.id} className="job-row">
                <div style={{ minWidth: 0 }}>
                  <div className="job-row__title-line">
                    <span className={`score-pill ${scoreCls}`}>{job.match_score}% Match</span>
                    <span className="job-row__title">{job.title}</span>
                    <span className="badge badge--neutral" style={{ textTransform: 'uppercase', fontSize: 10.5 }}>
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
                      <MapPin size={13} /> {job.location || 'Indonesia / Remote'}
                    </span>
                    {job.salary && <span>{job.salary}</span>}
                    {job.posted_at && <span className="mono" style={{ fontSize: 11.5 }}>{job.posted_at}</span>}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, alignItems: 'center' }}>
                    {job.hr_email ? (
                      <span className={`badge ${conf.cls}`}>
                        <Mail size={11} /> {job.hr_email} ({conf.label})
                      </span>
                    ) : (
                      <span className="badge badge--neutral">Email HR belum dicari</span>
                    )}
                    {(job.match_reasons || []).slice(0, 2).map((reason, idx) => (
                      <span key={idx} style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                        • {reason}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="job-row__actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={busyJobId === job.id}
                    onClick={() => handleFindHr(job)}
                    title="Cari email HR & verifikasi DNS MX"
                  >
                    <Mail size={13} className={isFindingHr ? 'spin' : ''} />
                    {isFindingHr ? 'Mencari...' : 'Cari Email HR'}
                  </button>

                  {job.application_id ? (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      onClick={() => onOpenApplication(job.application_id)}
                    >
                      Buka Studio Kirim
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={busyJobId === job.id}
                      onClick={() => handleTailor(job)}
                    >
                      <Sparkles size={13} className={isTailoring ? 'spin' : ''} />
                      {isTailoring ? 'Memoles CV...' : 'Poles CV & Siapkan'}
                    </button>
                  )}

                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--ghost btn--sm"
                      title="Buka halaman lowongan asli"
                    >
                      <ExternalLink size={14} />
                    </a>
                  )}

                  <button
                    type="button"
                    className="btn btn--ghost btn--sm"
                    onClick={() => handleDeleteJob(job.id)}
                    title="Hapus lowongan"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Manual / URL / CSV Import Modal */}
      {showAddModal && (
        <div className="modal-backdrop" onClick={() => setShowAddModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h2>Tambah Lowongan dari Glints / JobStreet / LinkedIn / CSV</h2>
                <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  Tempel lowongan dari mana saja (termasuk grup loker WA/Telegram) agar AI langsung memoles CV dan menyiapkan email HR.
                </p>
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowAddModal(false)}>
                <X size={16} />
              </button>
            </div>

            <div className="segmented" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className={`segmented__btn ${addTab === 'manual' ? 'segmented__btn--active' : ''}`}
                onClick={() => setAddTab('manual')}
              >
                URL / Paste Deskripsi
              </button>
              <button
                type="button"
                className={`segmented__btn ${addTab === 'csv' ? 'segmented__btn--active' : ''}`}
                onClick={() => setAddTab('csv')}
              >
                Batch Import CSV (Daftar Email HR)
              </button>
            </div>

            {addTab === 'manual' ? (
              <form onSubmit={handleCreateManual} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="field">
                  <label className="field__label" htmlFor="parse-job-url">
                    Tarik Otomatis dari URL Publik (Opsional)
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      id="parse-job-url"
                      className="input"
                      placeholder="https://perusahaan.co.id/careers/backend-engineer"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn--secondary"
                      disabled={parsingUrl}
                      onClick={handleParseUrl}
                    >
                      <Link2 size={14} /> {parsingUrl ? 'Menarik...' : 'Ambil'}
                    </button>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="field">
                    <label className="field__label">Posisi / Judul Pekerjaan *</label>
                    <input
                      className="input"
                      required
                      placeholder="misal: Backend Engineer"
                      value={manualJob.title}
                      onChange={(e) => setManualJob({ ...manualJob, title: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Nama Perusahaan *</label>
                    <input
                      className="input"
                      required
                      placeholder="misal: PT Contoh Teknologi Indonesia"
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
                    <label className="field__label">Email HR (Opsional — otomatis diekstrak dari JD)</label>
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
                  <label className="field__label">Deskripsi Lowongan & Kualifikasi</label>
                  <textarea
                    className="textarea"
                    rows={5}
                    placeholder="Tempel kualifikasi & deskripsi pekerjaan dari JobStreet, Glints, LinkedIn, atau grup loker..."
                    value={manualJob.description}
                    onChange={(e) => setManualJob({ ...manualJob, description: e.target.value })}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn--secondary" onClick={() => setShowAddModal(false)}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn--primary">
                    Simpan Lowongan
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleImportCsv} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="field">
                  <label className="field__label">
                    Tempel CSV (Format: Posisi, Perusahaan, Lokasi, Email HR, URL, Deskripsi Singkat)
                  </label>
                  <textarea
                    className="textarea input--mono"
                    rows={7}
                    placeholder={`title,company,location,hr_email,url,description\nBackend Engineer,PT Maju Digital,Jakarta,hr@majudigital.co.id,https://majudigital.co.id,Node.js & PostgreSQL\nFullstack Developer,Karya Tech,Bandung,recruitment@karyatech.id,,React & Go`}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn--secondary" onClick={() => setShowAddModal(false)}>
                    Batal
                  </button>
                  <button type="submit" className="btn btn--primary">
                    Import Semua ke Daftar Lowongan
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
