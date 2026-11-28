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
  Globe2,
  SlidersHorizontal,
  Users,
  FileUser,
  ClipboardList,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Briefcase,
  FileText,
  Bookmark,
  FileSpreadsheet,
  Download,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '../api/client.js';
import LocationPicker from './LocationPicker.jsx';

function getHostLabel(url = '') {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Situs Asli';
  }
}

const LEVEL_LABELS = {
  fresh_grad: 'Fresh Grad / Magang / 0–1 thn',
  junior: 'Junior / 1–2 thn',
  mid: 'Mid-Level (3–5 thn)',
  senior: 'Senior (5+ thn)',
  manager: 'Manager / Lead',
  unspecified: 'Tidak Dicantumkan di Situs',
};

const WORK_TYPE_LABELS = {
  'full-time': 'Full-time / WFO',
  hybrid: 'Hybrid',
  remote: 'Remote / WFH',
  intern: 'Magang / Trainee',
  contract: 'Kontrak / Project',
};

const SOURCE_LABELS = {
  maganghub: 'MagangHub Kemnaker',
  karirhub: 'KarirHub Kemnaker',
  dealls: 'Dealls Indonesia',
  telegram_loker: 'Sosmed Telegram Loker',
  jobstreet: 'JobStreet / SEEK',
  linkedin: 'LinkedIn',
  kalibrr: 'Kalibrr',
  corporate_portals: 'Portal Resmi Korporat',
  smartrecruiters: 'SmartRecruiters ATS',
  remoteok: 'RemoteOK',
  remotive: 'Remotive',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  serpapi: 'Google Jobs',
  jsearch: 'JSearch',
  manual: 'Manual / CSV',
};

const CONFIDENCE_LABELS = {
  verified_jd: { label: 'JD Verified', cls: 'badge--success' },
  hunter_api: { label: 'Hunter', cls: 'badge--success' },
  company_site: { label: 'Official HR', cls: 'badge--accent' },
  manual: { label: 'Manual', cls: 'badge--info' },
  mx_alias: { label: 'MX Active', cls: 'badge--warning' },
  none: { label: '-', cls: 'badge--neutral' },
};

const DEFAULT_CRITERIA = {
  mode: 'criteria',
  years_experience: 'fresh_grad',
  experience_summary: '',
  education_level: 'S1',
  university: '',
  major: '',
  gpa: '',
  salary_min_jt: '',
  salary_max_jt: '',
  skills_quick: '',
};

export default function JobsView({
  jobs: initialJobs,
  profile,
  onReloadAll,
  onOpenApplication,
  onNavigate,
  notify,
}) {
  // Dual-Mode Search State (Sistem 1: Kriteria Cepat tanpa CV vs Sistem 2: Master CV)
  const [criteria, setCriteria] = useState(() => ({
    ...DEFAULT_CRITERIA,
    ...(profile?.search_criteria || {}),
  }));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocations, setSelectedLocations] = useState(() =>
    profile?.target_locations?.length ? profile.target_locations : ['Indonesia']
  );
  const [mapOpen, setMapOpen] = useState(false);
  const [replaceResults, setReplaceResults] = useState(true);

  // Shopee / Tokopedia Sidebar Filters
  const [filterCountries, setFilterCountries] = useState([]);
  const [filterCity, setFilterCity] = useState('');
  const [filterLevels, setFilterLevels] = useState([]);
  const [filterWorkTypes, setFilterWorkTypes] = useState([]);
  const [filterSources, setFilterSources] = useState([]);
  const [salaryMinInput, setSalaryMinInput] = useState('');
  const [salaryMaxInput, setSalaryMaxInput] = useState('');
  const [appliedMinSal, setAppliedMinSal] = useState(0);
  const [appliedMaxSal, setAppliedMaxSal] = useState(0);
  const [filterHasSalary, setFilterHasSalary] = useState(false);
  const [filterHasHrEmail, setFilterHasHrEmail] = useState(false);
  const [filterMinScore, setFilterMinScore] = useState(0);
  const [sortBy, setSortBy] = useState('match');

  // Results & Facets
  const [displayJobs, setDisplayJobs] = useState(initialJobs || []);
  const [totalUnfiltered, setTotalUnfiltered] = useState((initialJobs || []).length);
  const [facets, setFacets] = useState({
    countries: {},
    experienceLevels: {},
    workTypes: {},
    sources: {},
    withSalary: 0,
    withHrEmail: 0,
  });
  const [searching, setSearching] = useState(false);

  // Per-card actions, detail modal, wishlist & manual import modal
  const [viewTab, setViewTab] = useState('all'); // 'all' | 'wishlist'
  const [wishlistCount, setWishlistCount] = useState(
    () => (initialJobs || []).filter((j) => j.is_wishlisted).length
  );
  const [copyingSheets, setCopyingSheets] = useState(false);
  const [copiedSheets, setCopiedSheets] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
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

  const handleOpenDetail = async (job) => {
    setSelectedJob(job);
    setNoteDraft(job.wishlist_note || '');
    setLoadingDetail(true);
    try {
      const res = await api.getJobDetail(job.id);
      if (res?.job) {
        setSelectedJob(res.job);
        setNoteDraft(res.job.wishlist_note || '');
        if (res.liveFetched) {
          setDisplayJobs((prev) => prev.map((j) => (j.id === res.job.id ? { ...j, ...res.job } : j)));
        }
      }
    } catch {
      // keep initial job data visible
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleToggleWishlist = async (job, e) => {
    e?.stopPropagation?.();
    const nextState = !job.is_wishlisted;
    // Optimistic UI update
    setDisplayJobs((prev) => {
      const updated = prev.map((j) => (j.id === job.id ? { ...j, is_wishlisted: nextState } : j));
      return viewTab === 'wishlist' && !nextState ? updated.filter((j) => j.id !== job.id) : updated;
    });
    setWishlistCount((c) => Math.max(0, c + (nextState ? 1 : -1)));
    if (selectedJob?.id === job.id) {
      setSelectedJob((prev) => (prev ? { ...prev, is_wishlisted: nextState } : prev));
    }

    try {
      const res = await api.toggleWishlist(job.id, { is_wishlisted: nextState });
      if (typeof res.wishlistCount === 'number') setWishlistCount(res.wishlistCount);
      if (res.job && selectedJob?.id === job.id) {
        setSelectedJob((prev) => (prev ? { ...prev, ...res.job } : prev));
      }
      notify(
        nextState
          ? `"${job.title}" disimpan ke Wishlist / Joblist (aman saat cari baru & siap export ke Sheets).`
          : `"${job.title}" dihapus dari Wishlist.`,
        nextState ? 'success' : 'info'
      );
    } catch (err) {
      notify(err.message, 'error');
      fetchFilteredJobs();
    }
  };

  const handleSaveWishlistNote = async () => {
    if (!selectedJob) return;
    setSavingNote(true);
    try {
      const res = await api.toggleWishlist(selectedJob.id, {
        is_wishlisted: true,
        wishlist_note: noteDraft,
      });
      if (typeof res.wishlistCount === 'number') setWishlistCount(res.wishlistCount);
      if (res.job) {
        setSelectedJob((prev) => (prev ? { ...prev, ...res.job } : prev));
        setDisplayJobs((prev) => prev.map((j) => (j.id === res.job.id ? { ...j, ...res.job } : j)));
      }
      notify('Catatan disimpan & lowongan masuk Wishlist (ikut saat export ke Sheets).', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCopyToGoogleSheets = async (scope = 'wishlist') => {
    if (scope === 'wishlist' && wishlistCount === 0) {
      notify('Wishlist masih kosong. Klik tombol "Simpan" pada lowongan yang kamu incar dulu.', 'info');
      return;
    }
    setCopyingSheets(true);
    try {
      const tsv = await api.fetchExportTsv(scope);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(tsv);
      } else {
        const ta = document.createElement('textarea');
        ta.value = tsv;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedSheets(true);
      setTimeout(() => setCopiedSheets(false), 3000);
      notify(
        'Tabel siap Google Sheets tersalin! Buka Google Sheets (sheets.new) lalu tekan Ctrl+V di sel A1.',
        'success'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setCopyingSheets(false);
    }
  };

  const toggleInArray = (setter, val) => {
    setter((prev) => (prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]));
  };

  const fetchFilteredJobs = useCallback(async () => {
    try {
      const res = await api.getJobs({
        q: viewTab === 'wishlist' ? '' : searchQuery.trim(),
        wishlisted: viewTab === 'wishlist' ? '1' : undefined,
        countries: filterCountries.join(','),
        city: filterCity.trim(),
        experienceLevels: filterLevels.join(','),
        workTypes: filterWorkTypes.join(','),
        sources: filterSources.join(','),
        minSalaryJt: appliedMinSal || undefined,
        maxSalaryJt: appliedMaxSal || undefined,
        hasSalary: filterHasSalary ? '1' : undefined,
        hasHrEmail: filterHasHrEmail ? '1' : undefined,
        minScore: filterMinScore || undefined,
        sort: sortBy,
      });
      setDisplayJobs(res.jobs || []);
      setTotalUnfiltered(res.totalUnfiltered ?? (res.jobs || []).length);
      if (typeof res.wishlistCount === 'number') setWishlistCount(res.wishlistCount);
      if (res.facets) setFacets(res.facets);
    } catch {
      // ignore transient error
    }
  }, [
    viewTab,
    searchQuery,
    filterCountries,
    filterCity,
    filterLevels,
    filterWorkTypes,
    filterSources,
    appliedMinSal,
    appliedMaxSal,
    filterHasSalary,
    filterHasHrEmail,
    filterMinScore,
    sortBy,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchFilteredJobs();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchFilteredJobs, initialJobs]);

  const handleResetFilters = () => {
    setFilterCountries([]);
    setFilterCity('');
    setFilterLevels([]);
    setFilterWorkTypes([]);
    setFilterSources([]);
    setSalaryMinInput('');
    setSalaryMaxInput('');
    setAppliedMinSal(0);
    setAppliedMaxSal(0);
    setFilterHasSalary(false);
    setFilterHasHrEmail(false);
    setFilterMinScore(0);
    setSortBy('match');
  };

  const activeFilterCount =
    filterCountries.length +
    (filterCity.trim() ? 1 : 0) +
    filterLevels.length +
    filterWorkTypes.length +
    filterSources.length +
    (appliedMinSal > 0 || appliedMaxSal > 0 ? 1 : 0) +
    (filterHasSalary ? 1 : 0) +
    (filterHasHrEmail ? 1 : 0) +
    (filterMinScore > 0 ? 1 : 0);

  const handleLiveSearch = async (e) => {
    e?.preventDefault();
    setSearching(true);
    try {
      const q = searchQuery.trim();
      const res = await api.searchJobs({
        ...(q ? { query: q } : {}),
        locations: selectedLocations,
        criteria,
        replaceResults,
      });

      // Reset sidebar checkboxes when doing a fresh replaced search so the new results are immediately visible
      if (replaceResults) {
        setFilterCountries([]);
        setFilterSources([]);
      }
      // If user typed salary min/max in Sistem 1 criteria, sync them cleanly without hiding unlisted-salary jobs unless requested
      if (criteria.mode === 'criteria' && criteria.salary_min_jt) {
        setSalaryMinInput(String(criteria.salary_min_jt));
      }
      if (criteria.mode === 'criteria' && criteria.salary_max_jt) {
        setSalaryMaxInput(String(criteria.salary_max_jt));
      }

      await onReloadAll();
      await fetchFilteredJobs();
      const sourceBreakdown = Object.entries(res.sourceSummary || {})
        .filter(([, info]) => info?.count > 0)
        .map(([src, info]) => `${SOURCE_LABELS[src] || src}: ${info.count}`)
        .slice(0, 5)
        .join(' · ');
      notify(
        res.fetched > 0
          ? `Ketemu ${res.fetched} lowongan (${sourceBreakdown || (res.requestedCountries || selectedLocations).join(', ')}).`
          : `Belum ada lowongan baru untuk "${q || 'target profil'}" di [${selectedLocations.join(', ')}]. Coba kata kunci lebih umum.`,
        res.fetched > 0 ? 'success' : 'info'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleClearOldJobs = async () => {
    try {
      const res = await api.clearUnappliedJobs();
      handleResetFilters();
      await onReloadAll();
      await fetchFilteredJobs();
      notify(`${res.deleted || 0} hasil pencarian lama dibersihkan (lamaran aktif tetap aman).`, 'info');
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
      await fetchFilteredJobs();
      notify(
        res.hrInfo.hr_email
          ? `Email HR ${job.company}: ${res.hrInfo.hr_email}`
          : `Gunakan tombol HR LinkedIn untuk menghubungi rekruter ${job.company}.`,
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
      notify(`Lamaran & draft email siap untuk ${job.title} @ ${job.company}!`, 'success');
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

  const hasMasterCv = Boolean(profile?.raw_cv_text?.trim() || profile?.cv_filename);
  const countryFacetEntries = Object.entries(facets.countries || {}).sort((a, b) => b[1] - a[1]);
  const sourceFacetEntries = Object.entries(facets.sources || {}).sort((a, b) => b[1] - a[1]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* TOP PANEL: 2 SISTEM PENCARIAN BERBEDA */}
      <section className={`search-hero ${searching ? 'search-hero--scanning' : ''}`}>
        {/* Mode Selector: Sistem 1 (Kriteria Cepat Tanpa CV) vs Sistem 2 (Master CV) */}
        <div className="dual-mode-bar" role="tablist" aria-label="Pilih Sistem Pencarian">
          <button
            id="mode-criteria-btn"
            type="button"
            className={`dual-mode-tab ${criteria.mode === 'criteria' ? 'dual-mode-tab--active' : ''}`}
            onClick={() => setCriteria((prev) => ({ ...prev, mode: 'criteria' }))}
          >
            <div className="dual-mode-tab__icon">
              <ClipboardList size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>Sistem 1 · Cari Pakai Form Kriteria (Tanpa CV)</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                Isi pengalaman, kampus, jurusan, IPK & gaji — langsung cari kerja tanpa harus upload CV dulu
              </div>
            </div>
          </button>

          <button
            id="mode-cv-btn"
            type="button"
            className={`dual-mode-tab ${criteria.mode === 'cv' ? 'dual-mode-tab--active' : ''}`}
            onClick={() => setCriteria((prev) => ({ ...prev, mode: 'cv' }))}
          >
            <div className="dual-mode-tab__icon">
              <FileUser size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>Sistem 2 · Cocokkan dengan Master CV</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                {hasMasterCv
                  ? `CV Aktif: ${profile.full_name || profile.cv_filename} (${(profile.skills || []).length} skill)`
                  : 'Belum ada CV — klik untuk upload di langkah 01 atau pakai Sistem 1'}
              </div>
            </div>
          </button>
        </div>

        {/* Main Search Form */}
        <form onSubmit={handleLiveSearch} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="search-hero__form">
            <div className="search-input-wrap">
              <Search size={17} />
              <input
                id="jobs-live-query-input"
                className="input"
                placeholder="Posisi / bidang kerja (misal: Geofisika, Management, Data Analyst, Mining, Backend)..."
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
              <span>
                {selectedLocations.length <= 2
                  ? selectedLocations.join(', ')
                  : `${selectedLocations[0]} +${selectedLocations.length - 1} lokasi`}
              </span>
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
              {searching ? 'Mencari...' : 'Cari Lowongan'}
            </button>
          </div>

          {/* SISTEM 1 FORM FIELDS (Experience, University, Major, GPA, Salary Expectation) */}
          {criteria.mode === 'criteria' ? (
            <div className="criteria-grid">
              <div className="field">
                <label className="field__label" htmlFor="crit-exp-level">Lama Pengalaman</label>
                <select
                  id="crit-exp-level"
                  className="select"
                  value={criteria.years_experience}
                  onChange={(e) => setCriteria({ ...criteria, years_experience: e.target.value })}
                >
                  <option value="fresh_grad">Fresh Graduate / Magang / 0–1 thn</option>
                  <option value="1-2">Junior (1–2 tahun)</option>
                  <option value="3-5">Mid-Level (3–5 tahun)</option>
                  <option value="5+">Senior / Manager (5+ tahun)</option>
                  <option value="any">Semua Level Pengalaman</option>
                </select>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="crit-edu">Pendidikan & IPK</label>
                <div style={{ display: 'grid', gridTemplateColumns: '88px minmax(0, 1fr)', gap: 6 }}>
                  <select
                    id="crit-edu"
                    className="select"
                    value={criteria.education_level}
                    onChange={(e) => setCriteria({ ...criteria, education_level: e.target.value })}
                  >
                    <option value="SMA/SMK">SMA</option>
                    <option value="D3">D3</option>
                    <option value="S1">S1</option>
                    <option value="S2">S2</option>
                    <option value="S3">S3</option>
                  </select>
                  <input
                    id="crit-gpa"
                    className="input"
                    placeholder="IPK (misal 3.65)"
                    value={criteria.gpa}
                    onChange={(e) => setCriteria({ ...criteria, gpa: e.target.value })}
                  />
                </div>
              </div>

              <div className="field">
                <label className="field__label" htmlFor="crit-univ">Universitas / Kampus</label>
                <input
                  id="crit-univ"
                  className="input"
                  placeholder="misal: UI, ITB, UGM, ITS, UNDIP"
                  value={criteria.university}
                  onChange={(e) => setCriteria({ ...criteria, university: e.target.value })}
                />
              </div>

              <div className="field">
                <label className="field__label" htmlFor="crit-major">Jurusan / Bidang Studi</label>
                <input
                  id="crit-major"
                  className="input"
                  placeholder="misal: Teknik Geofisika, Manajemen"
                  value={criteria.major}
                  onChange={(e) => setCriteria({ ...criteria, major: e.target.value })}
                />
              </div>

              <div className="field criteria-grid--span2">
                <label className="field__label" htmlFor="crit-exp-summary">
                  Pengalaman / Keahlian Utama (dipakai untuk skor kecocokan)
                </label>
                <input
                  id="crit-exp-summary"
                  className="input"
                  placeholder="misal: Magang Pertamina, Seismic Processing, Project Management, Excel, Python"
                  value={criteria.experience_summary}
                  onChange={(e) => setCriteria({ ...criteria, experience_summary: e.target.value })}
                />
              </div>

              <div className="field criteria-grid--span2">
                <label className="field__label">Ekspektasi Gaji (Rp Juta / Bulan)</label>
                <div className="salary-range-row">
                  <input
                    className="input"
                    type="number"
                    min={0}
                    placeholder="Min (cth: 7)"
                    value={criteria.salary_min_jt}
                    onChange={(e) => setCriteria({ ...criteria, salary_min_jt: e.target.value })}
                  />
                  <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>s/d</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    placeholder="Max (cth: 15)"
                    value={criteria.salary_max_jt}
                    onChange={(e) => setCriteria({ ...criteria, salary_max_jt: e.target.value })}
                  />
                </div>
              </div>
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12.5,
              }}
            >
              <div>
                {hasMasterCv ? (
                  <span>
                    Mencocokkan otomatis dengan CV <strong>{profile.full_name || profile.cv_filename}</strong> • Skill utama:{' '}
                    <span style={{ color: 'var(--accent-primary-ink)' }}>
                      {(profile.skills || []).slice(0, 6).join(', ') || 'terdeteksi dari CV'}
                    </span>
                  </span>
                ) : (
                  <span style={{ color: 'var(--status-warning)' }}>
                    Kamu belum mengunggah Master CV. Upload dulu di menu 01, atau pakai Sistem 1 di sebelah kiri.
                  </span>
                )}
              </div>
              {onNavigate && (
                <button type="button" className="btn btn--secondary btn--sm" onClick={() => onNavigate('profile')}>
                  {hasMasterCv ? 'Edit Master CV' : 'Upload CV di Menu 01'}
                </button>
              )}
            </div>
          )}

          {/* Strict location option + optional map toggle */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <label className="filter-check" style={{ padding: 0 }}>
              <input
                type="checkbox"
                checked={replaceResults}
                onChange={(e) => setReplaceResults(e.target.checked)}
              />
              <span>
                Hanya tampilkan hasil pencarian baru ini (bersihkan negara/pencarian lama yang belum dilamar)
              </span>
            </label>
            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              Filter lokasi ketat aktif — hanya negara terpilih yang masuk hasil
            </span>
          </div>
        </form>

        {/* Collapsible Map & Multi-Country Picker */}
        {mapOpen && (
          <LocationPicker
            selected={selectedLocations}
            onChange={setSelectedLocations}
          />
        )}
      </section>

      {/* SHOPEE / TOKOPEDIA 2-COLUMN MARKETPLACE LAYOUT */}
      <div className="marketplace-layout">
        {/* LEFT STICKY FILTER SIDEBAR */}
        <aside className="filter-sidebar" aria-label="Filter Lowongan">
          <div className="filter-sidebar__head">
            <span className="filter-sidebar__title">
              <SlidersHorizontal size={14} color="var(--accent-primary)" />
              Filter
            </span>
            {activeFilterCount > 0 && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleResetFilters}>
                <RotateCcw size={12} /> Reset ({activeFilterCount})
              </button>
            )}
          </div>

          {/* 1. Negara & Kota */}
          <div className="filter-group">
            <div className="filter-group__label">Lokasi & Negara</div>
            <input
              className="input"
              style={{ height: 32, padding: '4px 10px', fontSize: 12 }}
              placeholder="Cari kota (misal: Jakarta, Bandung)"
              value={filterCity}
              onChange={(e) => setFilterCity(e.target.value)}
            />
            {countryFacetEntries.length === 0 ? (
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Belum ada data negara</span>
            ) : (
              countryFacetEntries.slice(0, 10).map(([countryName, cnt]) => (
                <label key={countryName} className="filter-check">
                  <input
                    type="checkbox"
                    checked={filterCountries.includes(countryName)}
                    onChange={() => toggleInArray(setFilterCountries, countryName)}
                  />
                  <span>{countryName}</span>
                  <span className="filter-check__count">{cnt}</span>
                </label>
              ))
            )}
          </div>

          {/* 2. Tingkat Pengalaman */}
          <div className="filter-group">
            <div className="filter-group__label">Tingkat Pengalaman</div>
            {Object.entries(LEVEL_LABELS).map(([key, label]) => (
              <label key={key} className="filter-check">
                <input
                  type="checkbox"
                  checked={filterLevels.includes(key)}
                  onChange={() => toggleInArray(setFilterLevels, key)}
                />
                <span>{label}</span>
                <span className="filter-check__count">{facets.experienceLevels?.[key] || 0}</span>
              </label>
            ))}
          </div>

          {/* 3. Tipe Kerja */}
          <div className="filter-group">
            <div className="filter-group__label">Tipe Kerja</div>
            {Object.entries(WORK_TYPE_LABELS).map(([key, label]) => (
              <label key={key} className="filter-check">
                <input
                  type="checkbox"
                  checked={filterWorkTypes.includes(key)}
                  onChange={() => toggleInArray(setFilterWorkTypes, key)}
                />
                <span>{label}</span>
                <span className="filter-check__count">{facets.workTypes?.[key] || 0}</span>
              </label>
            ))}
          </div>

          {/* 4. Batas Gaji (Shopee Price Range Style!) */}
          <div className="filter-group">
            <div className="filter-group__label">Batas Gaji (Rp Juta / Bln)</div>
            <div className="salary-range-row">
              <input
                className="input"
                type="number"
                min={0}
                placeholder="Min"
                value={salaryMinInput}
                onChange={(e) => setSalaryMinInput(e.target.value)}
              />
              <span style={{ color: 'var(--ink-muted)' }}>–</span>
              <input
                className="input"
                type="number"
                min={0}
                placeholder="Max"
                value={salaryMaxInput}
                onChange={(e) => setSalaryMaxInput(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              style={{ width: '100%' }}
              onClick={() => {
                setAppliedMinSal(Number(salaryMinInput) || 0);
                setAppliedMaxSal(Number(salaryMaxInput) || 0);
              }}
            >
              Terapkan Batas Gaji
            </button>
            <div className="chip-list">
              {[5, 10, 15, 25].map((jt) => (
                <button
                  key={jt}
                  type="button"
                  className={`chip ${appliedMinSal === jt ? 'chip--active' : ''}`}
                  style={{ padding: '2px 8px', fontSize: 11 }}
                  onClick={() => {
                    const next = appliedMinSal === jt ? 0 : jt;
                    setSalaryMinInput(next ? String(next) : '');
                    setAppliedMinSal(next);
                  }}
                >
                  ≥ {jt} jt
                </button>
              ))}
            </div>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={filterHasSalary}
                onChange={(e) => setFilterHasSalary(e.target.checked)}
              />
              <span>Hanya yang tampilkan gaji</span>
              <span className="filter-check__count">{facets.withSalary || 0}</span>
            </label>
          </div>

          {/* 5. Portal / Sumber */}
          <div className="filter-group">
            <div className="filter-group__label">Sumber Portal</div>
            {sourceFacetEntries.map(([src, cnt]) => (
              <label key={src} className="filter-check">
                <input
                  type="checkbox"
                  checked={filterSources.includes(src)}
                  onChange={() => toggleInArray(setFilterSources, src)}
                />
                <span>{SOURCE_LABELS[src] || src}</span>
                <span className="filter-check__count">{cnt}</span>
              </label>
            ))}
          </div>

          {/* 6. Kontak HR & Skor Kecocokan */}
          <div className="filter-group">
            <div className="filter-group__label">Kontak HR & Skor</div>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={filterHasHrEmail}
                onChange={(e) => setFilterHasHrEmail(e.target.checked)}
              />
              <span>Sudah ada Email HR</span>
              <span className="filter-check__count">{facets.withHrEmail || 0}</span>
            </label>

            <div className="chip-list" style={{ marginTop: 4 }}>
              {[
                [0, 'Semua'],
                [60, '≥ 60%'],
                [75, '≥ 75%'],
                [85, '≥ 85%'],
              ].map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`chip ${filterMinScore === val ? 'chip--active' : ''}`}
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => setFilterMinScore(val)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* RIGHT COLUMN: WISHLIST/JOBLIST BAR + SORT BAR + ACTIVE FILTERS + JOB CARDS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
          {/* Wishlist / Joblist + Export ke Google Sheets Bar */}
          <div
            className="surface-card"
            style={{
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              borderColor: viewTab === 'wishlist' ? 'var(--border-accent)' : 'var(--border-subtle)',
            }}
          >
            <div className="segmented">
              <button
                id="tab-all-jobs-btn"
                type="button"
                className={`segmented__btn ${viewTab === 'all' ? 'segmented__btn--active' : ''}`}
                style={{ padding: '5px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setViewTab('all')}
              >
                <Briefcase size={13} /> Semua Hasil
              </button>
              <button
                id="tab-wishlist-btn"
                type="button"
                className={`segmented__btn ${viewTab === 'wishlist' ? 'segmented__btn--active' : ''}`}
                style={{ padding: '5px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={() => setViewTab('wishlist')}
              >
                <Bookmark size={13} fill={wishlistCount > 0 ? 'currentColor' : 'none'} />
                Wishlist / Joblist
                <span
                  className={`badge ${wishlistCount > 0 ? 'badge--accent' : 'badge--neutral'}`}
                  style={{ fontSize: 10.5, padding: '1px 6px' }}
                >
                  {wishlistCount}
                </span>
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              <button
                id="export-copy-sheets-btn"
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={copyingSheets || (viewTab === 'wishlist' ? wishlistCount === 0 : displayJobs.length === 0)}
                onClick={() => handleCopyToGoogleSheets(viewTab === 'wishlist' ? 'wishlist' : wishlistCount > 0 ? 'wishlist' : 'all')}
                title="Salin tabel lengkap lalu tekan Ctrl+V langsung di Google Sheets"
              >
                {copiedSheets ? <Check size={13} color="var(--status-success)" /> : <Copy size={13} />}
                {copyingSheets
                  ? 'Menyiapkan...'
                  : copiedSheets
                  ? 'Tersalin! Paste di Sheets'
                  : viewTab === 'wishlist' || wishlistCount > 0
                  ? `Copy Wishlist ke Sheets (${wishlistCount})`
                  : 'Copy Semua ke Sheets'}
              </button>

              {(viewTab === 'wishlist' ? wishlistCount > 0 : totalUnfiltered > 0 || wishlistCount > 0) && (
                <a
                  id="export-csv-sheets-btn"
                  href={api.getExportSheetsUrl(
                    viewTab === 'wishlist' ? 'wishlist' : wishlistCount > 0 ? 'wishlist' : 'all',
                    'csv'
                  )}
                  download
                  className="btn btn--primary btn--sm"
                  title="Download file CSV (UTF-8) siap buka di Google Sheets atau Microsoft Excel"
                >
                  <FileSpreadsheet size={13} />
                  <Download size={12} />
                  {viewTab === 'wishlist' || wishlistCount > 0
                    ? `Export Sheets / Excel (${wishlistCount})`
                    : 'Export CSV'}
                </a>
              )}

              {copiedSheets && (
                <a
                  href="https://sheets.new"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn--subtle btn--sm"
                >
                  <ExternalLink size={12} /> Buka sheets.new
                </a>
              )}
            </div>
          </div>

          {viewTab === 'wishlist' && (
            <div
              style={{
                fontSize: 12,
                color: 'var(--ink-secondary)',
                padding: '8px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-soft)',
                border: '1px solid var(--border-accent)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span>
                <strong>Wishlist / Joblist Pribadi:</strong> Lowongan yang kamu simpan <strong>tidak ikut terhapus</strong> saat pencarian baru. Export ke Google Sheets sudah mencakup <em>Posisi, Perusahaan, Lokasi, Pengalaman, Gaji, Persyaratan Lengkap, Email HR, Link Mendaftar, &amp; Catatan</em>.
              </span>
              <a href="https://sheets.new" target="_blank" rel="noreferrer" style={{ color: 'var(--accent-primary-ink)', fontWeight: 600, whiteSpace: 'nowrap' }}>
                Buka sheets.new →
              </a>
            </div>
          )}

          {/* Shopee / Tokopedia Sort Bar */}
          <div className="sort-bar">
            <div className="sort-bar__left">
              <span style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                Menampilkan <strong style={{ color: 'var(--ink-primary)' }}>{displayJobs.length}</strong>
                {totalUnfiltered !== displayJobs.length ? ` dari ${totalUnfiltered}` : ''} lowongan
                {viewTab === 'wishlist' ? ' tersimpan' : ''}
              </span>

              <div className="segmented" style={{ marginLeft: 4 }}>
                {[
                  ['match', 'Paling Cocok'],
                  ['newest', 'Terbaru'],
                  ['salary', 'Gaji Tertinggi'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`segmented__btn ${sortBy === key ? 'segmented__btn--active' : ''}`}
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => setSortBy(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                id="jobs-add-manual-btn"
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={13} /> Import URL / CSV
              </button>
              {viewTab === 'all' && totalUnfiltered > 0 && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleClearOldJobs}
                  title="Bersihkan lowongan yang belum dilamar (Wishlist tetap aman)"
                >
                  <Trash2 size={13} /> Bersihkan
                </button>
              )}
            </div>
          </div>

          {/* Active Filter Chips Bar */}
          {activeFilterCount > 0 && (
            <div className="active-filters-bar">
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Filter aktif:</span>
              {filterCountries.map((c) => (
                <span key={c} className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Negara: {c}
                  <button type="button" className="chip__remove" onClick={() => toggleInArray(setFilterCountries, c)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              {filterCity.trim() && (
                <span className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Kota: {filterCity}
                  <button type="button" className="chip__remove" onClick={() => setFilterCity('')}>
                    <X size={12} />
                  </button>
                </span>
              )}
              {filterLevels.map((l) => (
                <span key={l} className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  {LEVEL_LABELS[l] || l}
                  <button type="button" className="chip__remove" onClick={() => toggleInArray(setFilterLevels, l)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              {filterWorkTypes.map((w) => (
                <span key={w} className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  {WORK_TYPE_LABELS[w] || w}
                  <button type="button" className="chip__remove" onClick={() => toggleInArray(setFilterWorkTypes, w)}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              {(appliedMinSal > 0 || appliedMaxSal > 0) && (
                <span className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Gaji: {appliedMinSal || 0}–{appliedMaxSal || '∞'} jt
                  <button
                    type="button"
                    className="chip__remove"
                    onClick={() => {
                      setSalaryMinInput('');
                      setSalaryMaxInput('');
                      setAppliedMinSal(0);
                      setAppliedMaxSal(0);
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              )}
              {filterHasSalary && (
                <span className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Ada Gaji
                  <button type="button" className="chip__remove" onClick={() => setFilterHasSalary(false)}>
                    <X size={12} />
                  </button>
                </span>
              )}
              {filterHasHrEmail && (
                <span className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Ada Email HR
                  <button type="button" className="chip__remove" onClick={() => setFilterHasHrEmail(false)}>
                    <X size={12} />
                  </button>
                </span>
              )}
              {filterMinScore > 0 && (
                <span className="chip chip--active" style={{ padding: '2px 9px', fontSize: 11.5 }}>
                  Match ≥ {filterMinScore}%
                  <button type="button" className="chip__remove" onClick={() => setFilterMinScore(0)}>
                    <X size={12} />
                  </button>
                </span>
              )}
            </div>
          )}

          {/* Job Cards */}
          {displayJobs.length === 0 ? (
            <div className="surface-card empty-state">
              <Briefcase size={26} color="var(--accent-primary)" />
              <h3>Tidak ada lowongan yang cocok dengan batas filter saat ini</h3>
              <p>
                {activeFilterCount > 0
                  ? 'Coba longgarkan sebagian checkbox di panel Filter sebelah kiri, atau klik Cari Lowongan di atas untuk scan baru.'
                  : 'Isi posisi & kriteria di atas, pilih lokasi (misal Indonesia atau Arab Saudi), lalu klik Cari Lowongan.'}
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                {activeFilterCount > 0 && (
                  <button type="button" className="btn btn--secondary" onClick={handleResetFilters}>
                    Reset Filter
                  </button>
                )}
                <button type="button" className="btn btn--primary" onClick={handleLiveSearch} disabled={searching}>
                  <RefreshCw size={14} className={searching ? 'spin' : ''} /> Cari Lowongan Sekarang
                </button>
              </div>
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
                    style={{ '--stagger': Math.min(idx, 10) }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="job-row__title-line">
                        <span className={`score-pill ${scoreCls}`}>{job.match_score}%</span>
                        <button
                          type="button"
                          className="job-row__title"
                          onClick={() => handleOpenDetail(job)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            textAlign: 'left',
                            cursor: 'pointer',
                            color: 'var(--ink-primary)',
                            textDecoration: 'underline',
                            textDecorationColor: 'var(--border-strong)',
                            textUnderlineOffset: '3px',
                          }}
                          title="Klik untuk lihat deskripsi & persyaratan lengkap"
                        >
                          {job.title}
                        </button>
                        <span className="badge badge--info" style={{ fontSize: 10.5 }}>
                          {job.country}
                        </span>
                        <span
                          className={`badge ${
                            job.experience_level === 'fresh_grad'
                              ? 'badge--success'
                              : job.experience_level === 'junior'
                              ? 'badge--accent'
                              : 'badge--neutral'
                          }`}
                          style={{ fontSize: 10.5 }}
                          title={`Level terdeteksi dari situs sumber: ${job.experience_label || LEVEL_LABELS[job.experience_level] || '-'}`}
                        >
                          {job.experience_label || LEVEL_LABELS[job.experience_level] || 'Cek di Situs'}
                        </span>
                        <span className="badge badge--neutral" style={{ fontSize: 10.5 }}>
                          {SOURCE_LABELS[job.source] || job.source}
                        </span>
                        {job.application_status === 'sent' && (
                          <span className="badge badge--success">
                            <CheckCircle2 size={11} /> Terkirim
                          </span>
                        )}
                      </div>

                      <div className="job-row__meta">
                        <span>
                          <Building2 size={13} /> <strong>{job.company}</strong>
                        </span>
                        <span>
                          <MapPin size={13} /> {job.location || job.country}
                        </span>
                        {job.salary && (
                          <span style={{ color: 'var(--status-success)', fontWeight: 600 }}>
                            {job.salary}
                          </span>
                        )}
                        {job.posted_at && <span className="mono" style={{ fontSize: 11 }}>{job.posted_at}</span>}
                        {job.hr_email && (
                          <span className={`badge ${conf.cls}`}>
                            <Mail size={11} /> {job.hr_email}
                          </span>
                        )}
                        {job.wishlist_note && (
                          <span className="badge badge--warning" style={{ fontSize: 11 }}>
                            Catatan: {job.wishlist_note.slice(0, 60)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="job-row__actions">
                      <button
                        type="button"
                        className={`btn btn--sm ${job.is_wishlisted ? 'btn--subtle' : 'btn--secondary'}`}
                        style={
                          job.is_wishlisted
                            ? { borderColor: 'var(--accent-primary)', color: 'var(--accent-primary-ink)' }
                            : undefined
                        }
                        onClick={(e) => handleToggleWishlist(job, e)}
                        title={job.is_wishlisted ? 'Tersimpan di Wishlist (klik untuk hapus)' : 'Simpan ke Wishlist / Joblist untuk export ke Sheets'}
                      >
                        <Bookmark size={13} fill={job.is_wishlisted ? 'currentColor' : 'none'} />
                        {job.is_wishlisted ? 'Tersimpan' : 'Simpan'}
                      </button>

                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleOpenDetail(job)}
                      >
                        <FileText size={13} /> Detail & Syarat
                      </button>

                      {job.url && (
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn--subtle btn--sm"
                          title={`Buka lowongan asli di ${getHostLabel(job.url)}`}
                        >
                          <ExternalLink size={13} /> Web Asli
                        </a>
                      )}

                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={busyJobId === job.id}
                        onClick={() => handleFindHr(job)}
                      >
                        <Mail size={13} className={isFindingHr ? 'spin' : ''} />
                        {isFindingHr ? '...' : job.hr_email ? 'Refresh HR' : 'Email HR'}
                      </button>

                      {job.linkedin_hr_url && (
                        <a
                          href={job.linkedin_hr_url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn--subtle btn--sm"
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

                      <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleDeleteJob(job.id)} title="Hapus">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Job Detail & Requirements Modal */}
      {selectedJob && (
        <div className="modal-backdrop" onClick={() => setSelectedJob(null)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 740, maxHeight: '88vh', display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-head" style={{ alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span
                    className={`score-pill ${
                      selectedJob.match_score >= 75
                        ? 'score-pill--high'
                        : selectedJob.match_score >= 55
                        ? 'score-pill--mid'
                        : 'score-pill--low'
                    }`}
                  >
                    {selectedJob.match_score}% Match
                  </span>
                  <span className="badge badge--info">{selectedJob.country}</span>
                  <span
                    className={`badge ${
                      selectedJob.experience_level === 'fresh_grad'
                        ? 'badge--success'
                        : selectedJob.experience_level === 'junior'
                        ? 'badge--accent'
                        : 'badge--neutral'
                    }`}
                  >
                    {selectedJob.experience_label || LEVEL_LABELS[selectedJob.experience_level] || 'Cek di Situs'}
                  </span>
                  <span className="badge badge--neutral">
                    {SOURCE_LABELS[selectedJob.source] || selectedJob.source}
                  </span>
                </div>
                <h2 style={{ fontSize: 18, lineHeight: 1.3 }}>{selectedJob.title}</h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginTop: 6, fontSize: 13, color: 'var(--ink-secondary)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Building2 size={14} /> <strong style={{ color: 'var(--ink-primary)' }}>{selectedJob.company}</strong>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <MapPin size={14} /> {selectedJob.location || selectedJob.country}
                  </span>
                  {selectedJob.work_type && (
                    <span className="badge badge--neutral">{selectedJob.work_type}</span>
                  )}
                  {selectedJob.salary && (
                    <span style={{ color: 'var(--status-success)', fontWeight: 600 }}>{selectedJob.salary}</span>
                  )}
                  {selectedJob.posted_at && (
                    <span className="mono" style={{ fontSize: 11.5 }}>Diposting: {selectedJob.posted_at}</span>
                  )}
                </div>
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelectedJob(null)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, paddingRight: 4 }}>
              {/* Match reasons & Tags */}
              {((selectedJob.match_reasons || []).length > 0 || (selectedJob.tags || []).length > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(selectedJob.match_reasons || []).map((r, i) => (
                    <span key={`r-${i}`} className="badge badge--accent" style={{ fontSize: 11.5 }}>
                      {r}
                    </span>
                  ))}
                  {(selectedJob.tags || []).slice(0, 8).map((t, i) => (
                    <span key={`t-${i}`} className="badge badge--neutral" style={{ fontSize: 11 }}>
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              {/* Full Description & Requirements */}
              <div
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '14px 16px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <FileText size={14} color="var(--accent-primary)" />
                    Deskripsi & Persyaratan Lowongan
                  </strong>
                  {loadingDetail && (
                    <span style={{ fontSize: 11.5, color: 'var(--accent-primary-ink)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <RefreshCw size={12} className="spin" /> Mengambil syarat lengkap dari situs asli...
                    </span>
                  )}
                </div>

                <div
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontSize: 13,
                    lineHeight: 1.65,
                    color: 'var(--ink-primary)',
                    wordBreak: 'break-word',
                  }}
                >
                  {selectedJob.description || 'Deskripsi singkat belum tersedia di preview. Klik "Buka Web Asli" di bawah untuk melihat persyaratan lengkap langsung di portal resminya.'}
                </div>

                {!loadingDetail && (selectedJob.description || '').length < 360 && selectedJob.url && (
                  <div
                    style={{
                      marginTop: 12,
                      paddingTop: 10,
                      borderTop: '1px dashed var(--border-subtle)',
                      fontSize: 12,
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    Portal sumber ({getHostLabel(selectedJob.url)}) hanya menampilkan ringkasan publik. Klik tombol{' '}
                    <strong>Buka Web Asli</strong> di bawah untuk membaca kualifikasi penuh & melamar langsung di situsnya.
                  </div>
                )}
              </div>

              {/* HR Email & Direct Source URL */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '10px 12px',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11, marginBottom: 4 }}>Email HR Terdeteksi</div>
                  {selectedJob.hr_email ? (
                    <strong style={{ color: 'var(--accent-primary-ink)', wordBreak: 'break-all' }}>{selectedJob.hr_email}</strong>
                  ) : (
                    <span style={{ color: 'var(--ink-secondary)' }}>Belum ditemukan — klik tombol Cari Email HR</span>
                  )}
                </div>

                <div
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '10px 12px',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11, marginBottom: 4 }}>Link Situs Asli</div>
                  {selectedJob.url ? (
                    <a
                      href={selectedJob.url}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--accent-primary-ink)', wordBreak: 'break-all', textDecoration: 'underline' }}
                    >
                      {selectedJob.url}
                    </a>
                  ) : (
                    <span style={{ color: 'var(--ink-secondary)' }}>Tidak ada URL eksternal</span>
                  )}
                </div>
              </div>
              {/* Personal Wishlist Note (exported to Sheets!) */}
              <div
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <label className="field__label" htmlFor="detail-wishlist-note" style={{ marginBottom: 0 }}>
                  Catatan Pribadi / Deadline (otomatis ikut saat Export ke Google Sheets)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    id="detail-wishlist-note"
                    className="input"
                    style={{ height: 34, fontSize: 12.5 }}
                    placeholder="misal: Prioritas 1, deadline 20 Des, perlu portofolio..."
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={savingNote}
                    onClick={handleSaveWishlistNote}
                  >
                    <Bookmark size={13} fill={selectedJob.is_wishlisted ? 'currentColor' : 'none'} />
                    {savingNote ? 'Menyimpan...' : 'Simpan Catatan'}
                  </button>
                </div>
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                paddingTop: 10,
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${selectedJob.is_wishlisted ? 'btn--subtle' : 'btn--secondary'}`}
                  style={
                    selectedJob.is_wishlisted
                      ? { borderColor: 'var(--accent-primary)', color: 'var(--accent-primary-ink)' }
                      : undefined
                  }
                  onClick={() => handleToggleWishlist(selectedJob)}
                >
                  <Bookmark size={14} fill={selectedJob.is_wishlisted ? 'currentColor' : 'none'} />
                  {selectedJob.is_wishlisted ? 'Tersimpan di Wishlist' : 'Simpan ke Wishlist'}
                </button>
                {selectedJob.url && (
                  <a
                    href={selectedJob.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--secondary"
                  >
                    <ExternalLink size={14} /> Buka Web Asli ({getHostLabel(selectedJob.url)})
                  </a>
                )}
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={busyJobId === selectedJob.id}
                  onClick={async () => {
                    await handleFindHr(selectedJob);
                    const refreshed = await api.getJobDetail(selectedJob.id).catch(() => null);
                    if (refreshed?.job) setSelectedJob(refreshed.job);
                  }}
                >
                  <Mail size={14} /> {selectedJob.hr_email ? 'Refresh HR' : 'Cari Email HR'}
                </button>
                {selectedJob.linkedin_hr_url && (
                  <a
                    href={selectedJob.linkedin_hr_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--subtle"
                  >
                    <Users size={14} /> HR LinkedIn
                  </a>
                )}
              </div>

              {selectedJob.application_id ? (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => {
                    const appId = selectedJob.application_id;
                    setSelectedJob(null);
                    onOpenApplication(appId);
                  }}
                >
                  Buka & Kirim Lamaran
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={busyJobId === selectedJob.id}
                  onClick={() => {
                    const jobToTailor = selectedJob;
                    setSelectedJob(null);
                    handleTailor(jobToTailor);
                  }}
                >
                  <Sparkles size={14} /> Siapkan Lamaran
                </button>
              )}
            </div>
          </div>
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
                      placeholder="contoh: PT Pertamina / SLB"
                      value={manualJob.company}
                      onChange={(e) => setManualJob({ ...manualJob, company: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label">Lokasi / Negara</label>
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
                    placeholder={`title,company,location,hr_email,url,description\nGeophysicist,PT Energi Nusantara,Jakarta Indonesia,hr@energi.co.id,,Seismic Processing`}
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
