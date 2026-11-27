import { useState } from 'react';
import {
  Send,
  Download,
  Sparkles,
  Mail,
  ExternalLink,
  Copy,
  Check,
  Save,
  RefreshCw,
  FileText,
  Edit3,
  Trash2,
  Users,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client.js';

const STATUS_META = {
  ready_to_send: { label: 'Siap Kirim', cls: 'badge--accent' },
  sent: { label: 'Terkirim', cls: 'badge--success' },
  interview: { label: 'Interview', cls: 'badge--info' },
  offer: { label: 'Offering', cls: 'badge--success' },
  rejected: { label: 'Ditolak', cls: 'badge--danger' },
  failed: { label: 'Gagal Kirim', cls: 'badge--danger' },
};

function makeDraftFromApp(app) {
  if (!app) return null;
  return {
    hr_email: app.hr_email || '',
    email_subject: app.email_subject || '',
    email_body: app.email_body || '',
    cover_letter: app.cover_letter || '',
    use_original_pdf: Boolean(app.use_original_pdf),
    status: app.status || 'ready_to_send',
    tailored_cv: app.tailored_cv || {},
  };
}

export default function ApplicationsView({
  applications,
  smtpReady,
  selectedAppId,
  onSelectAppId,
  onReloadAll,
  onNavigate,
  notify,
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeSubTab, setActiveSubTab] = useState('submit');
  const [editCvMode, setEditCvMode] = useState(false);
  const [repolishNote, setRepolishNote] = useState('');
  const [busy, setBusy] = useState('');
  const [copiedKey, setCopiedKey] = useState('');

  const filtered = (applications || []).filter((a) =>
    statusFilter === 'all' ? true : a.status === statusFilter
  );

  const selected =
    filtered.find((a) => a.id === selectedAppId) ||
    (applications || []).find((a) => a.id === selectedAppId) ||
    filtered[0] ||
    null;

  const selectedKey = selected ? `${selected.id}:${selected.updated_at}` : '';
  const [draftState, setDraftState] = useState({ key: '', data: null });

  const draft = draftState.key === selectedKey ? draftState.data : makeDraftFromApp(selected);
  const setDraft = (updater) => {
    setDraftState((prev) => {
      const base = prev.key === selectedKey ? prev.data : makeDraftFromApp(selected);
      const next = typeof updater === 'function' ? updater(base) : updater;
      return { key: selectedKey, data: next };
    });
  };

  const copyText = async (key, value) => {
    try {
      await navigator.clipboard.writeText(value || '');
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch {
      notify('Gagal menyalin ke clipboard.', 'error');
    }
  };

  const handleSaveDraft = async (overrides = {}) => {
    if (!selected || !draft) return;
    setBusy('save');
    try {
      await api.updateApplication(selected.id, {
        ...draft,
        ...overrides,
      });
      await onReloadAll();
      notify('Perubahan lamaran & pilihan lampiran CV tersimpan.', 'success');
      setEditCvMode(false);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const handleRepolish = async () => {
    if (!selected) return;
    setBusy('repolish');
    try {
      const res = await api.tailorJob(selected.job_id, repolishNote);
      setRepolishNote('');
      await onReloadAll();
      onSelectAppId(res.application.id);
      notify(
        `CV selesai dipoles (${res.application.ai_model_used}) dengan menjaga keutuhan isi CV asli — ATS ${res.application.ats_score_after}%.`,
        'success'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const handleFindHrForApp = async () => {
    if (!selected) return;
    setBusy('hr');
    try {
      const res = await api.findHrEmail(selected.job_id);
      await onReloadAll();
      if (res.hrInfo.hr_email) {
        setDraft((prev) => ({ ...prev, hr_email: prev.hr_email || res.hrInfo.hr_email }));
        notify(`Email HR ditemukan: ${res.hrInfo.hr_email}`, 'success');
      } else {
        notify('Gunakan tombol HR LinkedIn atau Portal Resmi untuk kontak langsung.', 'info');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const handleSendSmtp = async (dryRun = false) => {
    if (!selected || !draft) return;
    if (!draft.hr_email?.trim()) {
      notify('Masukkan alamat email HR terlebih dahulu.', 'error');
      return;
    }
    setBusy('send');
    try {
      const res = await api.sendApplication(selected.id, {
        hr_email: draft.hr_email,
        email_subject: draft.email_subject,
        email_body: draft.email_body,
        use_original_pdf: draft.use_original_pdf,
        dry_run: dryRun,
      });
      await onReloadAll();
      if (res.simulated) {
        notify(`Simulasi kirim berhasil untuk ${selected.job_company}.`, 'success');
      } else {
        notify(`Lamaran + lampiran PDF CV terkirim ke ${draft.hr_email}!`, 'success');
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    try {
      await api.deleteApplication(selected.id);
      onSelectAppId(null);
      await onReloadAll();
      notify('Draft lamaran dihapus.', 'info');
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const buildMailtoHref = () => {
    if (!draft) return '#';
    return `mailto:${encodeURIComponent(draft.hr_email || '')}?subject=${encodeURIComponent(draft.email_subject || '')}&body=${encodeURIComponent(draft.email_body || '')}`;
  };

  const renderPaperEntries = (title, items) => {
    if (!Array.isArray(items) || items.length === 0) return null;
    return (
      <div className="cv-paper__section">
        <div className="cv-paper__section-title">{title}</div>
        {items.map((exp, i) => (
          <div key={i} className="cv-paper__exp">
            <div className="cv-paper__exp-head">
              <span>
                {exp.role}
                {exp.company ? ` — ${exp.company}` : ''}
              </span>
              <span style={{ fontWeight: 400, color: '#64748b', fontSize: 12 }}>
                {[exp.period, exp.location].filter(Boolean).join(' | ')}
              </span>
            </div>
            <ul>
              {(exp.highlights || []).map((h, hi) => (
                <li key={hi}>{h}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Pipeline filter header */}
      <div className="filter-bar">
        <div className="segmented" role="tablist">
          {[
            ['all', `Semua (${applications?.length || 0})`],
            ['ready_to_send', `Siap Kirim (${(applications || []).filter((a) => a.status === 'ready_to_send').length})`],
            ['sent', `Terkirim (${(applications || []).filter((a) => a.status === 'sent').length})`],
            ['interview', `Interview (${(applications || []).filter((a) => a.status === 'interview').length})`],
            ['offer', 'Offering'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`segmented__btn ${statusFilter === key ? 'segmented__btn--active' : ''}`}
              onClick={() => setStatusFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {!smtpReady && (
          <button
            type="button"
            className="btn btn--subtle btn--sm"
            onClick={() => onNavigate('settings')}
          >
            <Mail size={13} /> Atur SMTP Gmail untuk Kirim 1-Klik
          </button>
        )}
      </div>

      {!selected || !draft ? (
        <div className="surface-card empty-state">
          <FileText size={28} color="var(--accent-primary)" />
          <h3>Belum ada lamaran disiapkan</h3>
          <p>
            Pilih lowongan di langkah <strong>02 · Cari Lowongan</strong> lalu klik <strong>Siapkan Lamaran</strong>.
          </p>
          <button type="button" className="btn btn--primary" onClick={() => onNavigate('jobs')}>
            Ke 02 · Cari Lowongan
          </button>
        </div>
      ) : (
        <div className="studio-layout">
          {/* Left Queue */}
          <div className="app-queue">
            {filtered.map((item) => {
              const meta = STATUS_META[item.status] || { label: item.status, cls: 'badge--neutral' };
              const active = item.id === selected.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`app-queue-item ${active ? 'app-queue-item--active' : ''}`}
                  onClick={() => onSelectAppId(item.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span className={`badge ${meta.cls}`}>{meta.label}</span>
                    <span className="mono" style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--status-success)' }}>
                      ATS {item.ats_score_after}%
                    </span>
                  </div>
                  <div style={{ fontWeight: 650, fontSize: 13.5, color: 'var(--ink-primary)' }}>{item.job_title}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {item.job_company} • {item.job_country || item.job_location}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--accent-primary-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.hr_email || 'Portal Resmi / LinkedIn HR'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Studio Workspace */}
          <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
            {/* Studio Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2>{selected.job_title}</h2>
                  <span className="badge badge--success mono">
                    ATS {selected.ats_score_before}% → {selected.ats_score_after}%
                  </span>
                  <span className="badge badge--neutral mono" style={{ fontSize: 11 }}>
                    {selected.ai_model_used || 'fidelity-100%'}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 3 }}>
                  <strong>{selected.job_company}</strong> • {selected.job_location}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                {selected.job_linkedin_hr_url && (
                  <a
                    href={selected.job_linkedin_hr_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--subtle btn--sm"
                  >
                    <Users size={13} /> Cari HR di LinkedIn
                  </a>
                )}

                <select
                  aria-label="Status Lamaran"
                  className="select"
                  style={{ width: 'auto', height: 32, padding: '0 10px', fontSize: 12 }}
                  value={draft.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setDraft({ ...draft, status: nextStatus });
                    handleSaveDraft({ status: nextStatus });
                  }}
                >
                  <option value="ready_to_send">Siap Kirim</option>
                  <option value="sent">Sudah Terkirim</option>
                  <option value="interview">Interview</option>
                  <option value="offer">Offering</option>
                  <option value="rejected">Ditolak</option>
                </select>

                <a
                  id="download-tailored-pdf-btn"
                  href={api.getPdfUrl(selected.id, false, draft.use_original_pdf)}
                  className="btn btn--secondary btn--sm"
                >
                  <Download size={13} /> Unduh PDF
                </a>

                <button type="button" className="btn btn--ghost btn--sm" onClick={handleDelete} title="Hapus draft">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* CV Attachment Choice: Original PDF vs Surgical Polish */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '11px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <ShieldCheck size={16} color="var(--accent-primary)" />
                <span>
                  <strong>File CV yang Dilampirkan ke HR:</strong>
                </span>
              </div>

              <div className="segmented">
                <button
                  type="button"
                  className={`segmented__btn ${!draft.use_original_pdf ? 'segmented__btn--active' : ''}`}
                  onClick={() => {
                    setDraft({ ...draft, use_original_pdf: false });
                    handleSaveDraft({ use_original_pdf: false });
                  }}
                >
                  CV Surgical Polish (100% Isi & Gaya Asli)
                </button>
                {selected.has_original_pdf && (
                  <button
                    type="button"
                    className={`segmented__btn ${draft.use_original_pdf ? 'segmented__btn--active' : ''}`}
                    onClick={() => {
                      setDraft({ ...draft, use_original_pdf: true });
                      handleSaveDraft({ use_original_pdf: true });
                    }}
                  >
                    File PDF CV Asli Saya ({selected.original_cv_filename || 'Utuh'})
                  </button>
                )}
              </div>
            </div>

            {/* Re-Polish with AI Bar */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                id="repolish-instruction-input"
                className="input"
                style={{ flex: '1 1 240px' }}
                placeholder="Instruksi khusus ke AI (contoh: Jangan ubah poin pengalaman, cukup sesuaikan kalimat pembuka email ke bahasa Inggris formal)"
                value={repolishNote}
                onChange={(e) => setRepolishNote(e.target.value)}
              />
              <button
                id="repolish-ai-btn"
                type="button"
                className="btn btn--secondary"
                disabled={busy === 'repolish'}
                onClick={handleRepolish}
              >
                <Sparkles size={14} className={busy === 'repolish' ? 'spin' : ''} />
                {busy === 'repolish' ? 'Memproses...' : 'Sesuaikan dengan AI'}
              </button>
            </div>

            {/* Studio Sub-tabs */}
            <div className="segmented" style={{ alignSelf: 'flex-start' }}>
              <button
                type="button"
                className={`segmented__btn ${activeSubTab === 'submit' ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveSubTab('submit')}
              >
                Email HR & Kirim
              </button>
              <button
                type="button"
                className={`segmented__btn ${activeSubTab === 'cv' ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveSubTab('cv')}
              >
                Pratinjau CV Lengkap
              </button>
              <button
                type="button"
                className={`segmented__btn ${activeSubTab === 'jd' ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveSubTab('jd')}
              >
                Detail Lowongan
              </button>
            </div>

            {/* TAB 1: Email HR & One-Click Submit */}
            {activeSubTab === 'submit' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="field">
                  <label className="field__label" htmlFor="app-hr-email">
                    <span>Email HR Perusahaan Tujuan</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busy === 'hr'}
                      onClick={handleFindHrForApp}
                    >
                      <RefreshCw size={12} className={busy === 'hr' ? 'spin' : ''} /> Cari Ulang Email HR
                    </button>
                  </label>
                  <input
                    id="app-hr-email"
                    className="input input--mono"
                    type="email"
                    placeholder="recruitment@company.com"
                    value={draft.hr_email}
                    onChange={(e) => setDraft({ ...draft, hr_email: e.target.value })}
                  />
                  {(selected.hr_candidates || []).length > 0 && (
                    <div className="chip-list" style={{ marginTop: 4 }}>
                      {selected.hr_candidates.map((cand) => (
                        <button
                          key={cand.email}
                          type="button"
                          className={`chip ${draft.hr_email === cand.email ? 'chip--active' : ''}`}
                          onClick={() => setDraft({ ...draft, hr_email: cand.email })}
                          title={cand.source}
                        >
                          {cand.email}
                          <span style={{ fontSize: 10.5, opacity: 0.7 }}>({cand.source})</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="app-email-subject">
                    <span>Subjek Email</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => copyText('subject', draft.email_subject)}
                    >
                      {copiedKey === 'subject' ? <Check size={12} /> : <Copy size={12} />} Salin
                    </button>
                  </label>
                  <input
                    id="app-email-subject"
                    className="input"
                    value={draft.email_subject}
                    onChange={(e) => setDraft({ ...draft, email_subject: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="app-email-body">
                    <span>Isi Email Lamaran ke HR (Gaya Natural Manusia)</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => copyText('body', draft.email_body)}
                    >
                      {copiedKey === 'body' ? <Check size={12} /> : <Copy size={12} />} Salin
                    </button>
                  </label>
                  <textarea
                    id="app-email-body"
                    className="textarea"
                    rows={7}
                    value={draft.email_body}
                    onChange={(e) => setDraft({ ...draft, email_body: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="app-cover-letter">
                    <span>Cover Letter (untuk Portal Karir Resmi)</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => copyText('cl', draft.cover_letter)}
                    >
                      {copiedKey === 'cl' ? <Check size={12} /> : <Copy size={12} />} Salin
                    </button>
                  </label>
                  <textarea
                    id="app-cover-letter"
                    className="textarea"
                    rows={5}
                    value={draft.cover_letter}
                    onChange={(e) => setDraft({ ...draft, cover_letter: e.target.value })}
                  />
                </div>

                {/* Action Bar */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingTop: 6 }}>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn--secondary"
                      disabled={busy === 'save'}
                      onClick={() => handleSaveDraft()}
                    >
                      <Save size={14} /> Simpan Draft
                    </button>
                    <a href={buildMailtoHref()} className="btn btn--secondary">
                      <Mail size={14} /> Buka di Gmail
                    </a>
                    {(selected.job_career_portal_url || selected.job_url) && (
                      <a
                        href={selected.job_url || selected.job_career_portal_url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn--subtle"
                      >
                        <ExternalLink size={14} /> Portal Resmi {selected.job_company}
                      </a>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {!smtpReady && (
                      <button
                        id="send-dry-run-btn"
                        type="button"
                        className="btn btn--secondary"
                        disabled={busy === 'send'}
                        onClick={() => handleSendSmtp(true)}
                      >
                        Simulasi Kirim
                      </button>
                    )}
                    <button
                      id="send-application-smtp-btn"
                      type="button"
                      className="btn btn--primary btn--lg"
                      disabled={busy === 'send'}
                      onClick={() => handleSendSmtp(false)}
                    >
                      <Send size={15} />
                      {busy === 'send'
                        ? 'Mengirim ke HR...'
                        : selected.status === 'sent'
                        ? 'Kirim Ulang via SMTP'
                        : 'Kirim Lamaran ke HR Sekarang'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: Full CV Preview & Editor */}
            {activeSubTab === 'cv' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div className="chip-list">
                    {(selected.matched_keywords || []).slice(0, 10).map((kw) => (
                      <span key={kw} className="badge badge--success">✓ {kw}</span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <a
                      href={api.getPdfUrl(selected.id, true, draft.use_original_pdf)}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--subtle btn--sm"
                    >
                      Buka PDF Penuh <ExternalLink size={12} />
                    </a>
                    {!draft.use_original_pdf && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => setEditCvMode(!editCvMode)}
                      >
                        <Edit3 size={13} /> {editCvMode ? 'Lihat Pratinjau Kertas' : 'Edit Teks CV'}
                      </button>
                    )}
                    {editCvMode && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        disabled={busy === 'save'}
                        onClick={() => handleSaveDraft()}
                      >
                        <Save size={13} /> Simpan & Rebuild PDF
                      </button>
                    )}
                  </div>
                </div>

                {draft.use_original_pdf && selected.has_original_pdf ? (
                  <div className="surface-card surface-card--padded" style={{ textAlign: 'center', padding: '32px 20px' }}>
                    <FileText size={28} color="var(--accent-primary)" />
                    <h3 style={{ marginTop: 10 }}>Mode File PDF CV Asli Aktif</h3>
                    <p style={{ color: 'var(--ink-secondary)', maxWidth: 460, margin: '6px auto 16px', fontSize: 13 }}>
                      Saat mengirim email ke HR, sistem akan melampirkan 100% file PDF asli kamu (<strong>{selected.original_cv_filename}</strong>) tanpa perubahan desain sedikit pun.
                    </p>
                    <a
                      href={api.getOriginalMasterPdfUrl()}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn--primary btn--sm"
                    >
                      Lihat File PDF Asli Saya <ExternalLink size={13} />
                    </a>
                  </div>
                ) : editCvMode ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="field">
                      <label className="field__label">Headline CV</label>
                      <input
                        className="input"
                        value={draft.tailored_cv?.headline || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, tailored_cv: { ...draft.tailored_cv, headline: e.target.value } })
                        }
                      />
                    </div>
                    <div className="field">
                      <label className="field__label">Profil Profesional</label>
                      <textarea
                        className="textarea"
                        rows={4}
                        value={draft.tailored_cv?.summary || ''}
                        onChange={(e) =>
                          setDraft({ ...draft, tailored_cv: { ...draft.tailored_cv, summary: e.target.value } })
                        }
                      />
                    </div>
                    <div className="field">
                      <label className="field__label">Keahlian Teknis & Software (pisahkan koma)</label>
                      <input
                        className="input"
                        value={(draft.tailored_cv?.skills || []).join(', ')}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            tailored_cv: {
                              ...draft.tailored_cv,
                              skills: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                            },
                          })
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <div className="cv-paper">
                    <div className="cv-paper__name">{draft.tailored_cv?.full_name || 'Nama Kandidat'}</div>
                    {draft.tailored_cv?.headline && (
                      <div className="cv-paper__headline">{draft.tailored_cv.headline}</div>
                    )}
                    <div className="cv-paper__contacts">
                      {[
                        draft.tailored_cv?.location,
                        draft.tailored_cv?.email,
                        draft.tailored_cv?.phone,
                        draft.tailored_cv?.linkedin_url,
                        draft.tailored_cv?.github_url,
                      ]
                        .filter(Boolean)
                        .join('  •  ')}
                    </div>

                    {draft.tailored_cv?.summary && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Professional Profile</div>
                        <p>{draft.tailored_cv.summary}</p>
                      </div>
                    )}

                    {renderPaperEntries('Professional Experience', draft.tailored_cv?.experience)}
                    {renderPaperEntries('Projects, Research & Fieldwork', draft.tailored_cv?.projects)}
                    {renderPaperEntries('Leadership & Organizations', draft.tailored_cv?.organizations)}

                    {(draft.tailored_cv?.education || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Education</div>
                        {draft.tailored_cv.education.map((edu, i) => (
                          <div key={i} style={{ marginBottom: 7 }}>
                            <div>
                              <strong>{edu.degree}</strong>
                              {edu.school ? ` — ${edu.school}` : ''}{' '}
                              {edu.period && <span style={{ color: '#64748b' }}>({edu.period})</span>}
                            </div>
                            {edu.details && <div style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>{edu.details}</div>}
                          </div>
                        ))}
                      </div>
                    )}

                    {(draft.tailored_cv?.skills || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Technical Skills & Software</div>
                        <p>{draft.tailored_cv.skills.join('  •  ')}</p>
                      </div>
                    )}

                    {(draft.tailored_cv?.certifications || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Certifications, Training & Honors</div>
                        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                          {draft.tailored_cv.certifications.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: Job Description */}
            {activeSubTab === 'jd' && (
              <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5, lineHeight: 1.65, color: 'var(--ink-primary)' }}>
                {selected.job_description || 'Tidak ada deskripsi tambahan.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
