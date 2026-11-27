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

  const handleSaveDraft = async (overrideStatus) => {
    if (!selected || !draft) return;
    setBusy('save');
    try {
      await api.updateApplication(selected.id, {
        ...draft,
        ...(overrideStatus ? { status: overrideStatus } : {}),
      });
      await onReloadAll();
      notify('Perubahan lamaran & PDF CV berhasil diperbarui.', 'success');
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
        `CV berhasil dipoles ulang (${res.application.ai_model_used}) — ATS ${res.application.ats_score_after}%.`,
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
        notify(`Ditemukan ${res.hrInfo.hr_candidates.length} kandidat email HR untuk ${selected.job_company}.`, 'success');
      } else {
        notify('Email HR belum ditemukan otomatis — silakan masukkan email HR secara manual.', 'info');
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
        dry_run: dryRun,
      });
      await onReloadAll();
      if (res.simulated) {
        notify(`Simulasi kirim berhasil untuk ${selected.job_company} (alamat .example / Dry-Run).`, 'success');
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Pipeline filter header */}
      <div className="filter-bar">
        <div className="segmented" role="tablist" aria-label="Filter status lamaran">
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
            <Mail size={13} /> Atur SMTP Gmail untuk Kirim 1-Klik / Otomatis
          </button>
        )}
      </div>

      {!selected || !draft ? (
        <div className="surface-card empty-state">
          <FileText size={28} color="var(--ink-muted)" />
          <h3>Belum ada lamaran pada tahap ini</h3>
          <p>
            Pilih lowongan di tab <strong>Cari Lowongan</strong> lalu klik <strong>Poles CV & Siapkan</strong> agar AI membuat CV ATS-friendly + draft email HR khusus untuk perusahaan tersebut.
          </p>
          <button type="button" className="btn btn--primary" onClick={() => onNavigate('jobs')}>
            Buka Cari Lowongan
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
                    {item.job_company} • {item.job_location}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.hr_email || 'Belum ada email HR'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Studio Workspace */}
          <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Studio Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h2>{selected.job_title}</h2>
                  <span className="badge badge--success mono">
                    ATS {selected.ats_score_before}% → {selected.ats_score_after}%
                  </span>
                  <span className="badge badge--neutral mono" style={{ fontSize: 11 }}>
                    {selected.ai_model_used || 'local'}
                  </span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 3 }}>
                  <strong>{selected.job_company}</strong> • {selected.job_location}
                  {selected.job_salary ? ` • ${selected.job_salary}` : ''}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  aria-label="Status Lamaran"
                  className="select"
                  style={{ width: 'auto', height: 34, padding: '0 10px' }}
                  value={draft.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    setDraft({ ...draft, status: nextStatus });
                    handleSaveDraft(nextStatus);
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
                  href={api.getPdfUrl(selected.id)}
                  className="btn btn--secondary btn--sm"
                  style={{ height: 34 }}
                >
                  <Download size={14} /> Unduh PDF CV
                </a>

                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleDelete}
                  title="Hapus draft"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* Re-Polish with AI Bar */}
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                background: 'var(--bg-canvas)',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <input
                id="repolish-instruction-input"
                className="input"
                style={{ flex: '1 1 240px', background: '#fff' }}
                placeholder="Instruksi khusus poles AI (misal: Tekankan proyek PostgreSQL & buat email lebih singkat dalam Bahasa Indonesia)"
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
                {busy === 'repolish' ? 'Memoles AI...' : 'Poles Ulang CV dengan AI'}
              </button>
            </div>

            {/* Studio Sub-tabs */}
            <div className="segmented" style={{ alignSelf: 'flex-start' }}>
              <button
                type="button"
                className={`segmented__btn ${activeSubTab === 'submit' ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveSubTab('submit')}
              >
                Email HR & Tinggal Kirim
              </button>
              <button
                type="button"
                className={`segmented__btn ${activeSubTab === 'cv' ? 'segmented__btn--active' : ''}`}
                onClick={() => setActiveSubTab('cv')}
              >
                CV Hasil Poles AI (ATS)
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
                {/* AI Notes & Keywords summary */}
                {(selected.tailor_notes || []).length > 0 && (
                  <div
                    style={{
                      background: 'var(--accent-primary-soft)',
                      borderRadius: 'var(--radius-md)',
                      padding: '11px 14px',
                      fontSize: 12.5,
                      color: 'var(--accent-primary-ink)',
                    }}
                  >
                    <strong>Peningkatan CV oleh AI:</strong>
                    <ul style={{ margin: '5px 0 0', paddingLeft: 18 }}>
                      {selected.tailor_notes.slice(0, 4).map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="field">
                  <label className="field__label" htmlFor="app-hr-email">
                    <span>Email HR Perusahaan Tujuan</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      disabled={busy === 'hr'}
                      onClick={handleFindHrForApp}
                    >
                      <RefreshCw size={12} className={busy === 'hr' ? 'spin' : ''} /> Scan Ulang Email HR
                    </button>
                  </label>
                  <input
                    id="app-hr-email"
                    className="input input--mono"
                    type="email"
                    placeholder="recruitment@perusahaan.co.id"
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
                          <span style={{ fontSize: 10.5, opacity: 0.7 }}>({cand.confidence})</span>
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
                    <span>Isi Email Lamaran ke HR</span>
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
                    rows={8}
                    value={draft.email_body}
                    onChange={(e) => setDraft({ ...draft, email_body: e.target.value })}
                  />
                </div>

                <div className="field">
                  <label className="field__label" htmlFor="app-cover-letter">
                    <span>Cover Letter Lengkap (untuk Portal / LinkedIn)</span>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => copyText('cl', draft.cover_letter)}
                    >
                      {copiedKey === 'cl' ? <Check size={12} /> : <Copy size={12} />} Salin Cover Letter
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

                {/* Attachment indicator */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface-hover)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                    <FileText size={16} color="var(--accent-primary)" />
                    <span>
                      Lampiran otomatis: <strong>CV PDF Poles AI ({selected.job_company})</strong>
                    </span>
                  </div>
                  <a
                    href={api.getPdfUrl(selected.id, true)}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn--ghost btn--sm"
                  >
                    Buka PDF di Tab Baru <ExternalLink size={12} />
                  </a>
                </div>

                {selected.error_message && (
                  <div className="badge badge--danger" style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', whiteSpace: 'normal' }}>
                    Error terakhir: {selected.error_message}
                  </div>
                )}

                {/* Action Bar: Tinggal Kirim */}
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
                      <Mail size={14} /> Buka di Gmail / Mail Client
                    </a>
                    {selected.job_url && (
                      <a href={selected.job_url} target="_blank" rel="noreferrer" className="btn btn--subtle">
                        <ExternalLink size={14} /> Portal Apply Asli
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
                        Simulasi Kirim (Dry-Run)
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

            {/* TAB 2: ATS CV Preview & Editor */}
            {activeSubTab === 'cv' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                  <div className="chip-list">
                    {(selected.matched_keywords || []).slice(0, 10).map((kw) => (
                      <span key={kw} className="badge badge--success">✓ {kw}</span>
                    ))}
                    {(selected.missing_keywords || []).slice(0, 5).map((kw) => (
                      <span key={kw} className="badge badge--warning">Gap: {kw}</span>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => setEditCvMode(!editCvMode)}
                    >
                      <Edit3 size={13} /> {editCvMode ? 'Lihat Pratinjau Kertas' : 'Edit Isi CV'}
                    </button>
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

                {editCvMode ? (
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
                      <label className="field__label">Ringkasan Profesional (Disesuaikan AI)</label>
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
                      <label className="field__label">Keahlian Utama (pisahkan dengan koma)</label>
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
                        <div className="cv-paper__section-title">Ringkasan Profesional</div>
                        <p>{draft.tailored_cv.summary}</p>
                      </div>
                    )}

                    {(draft.tailored_cv?.skills || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Keahlian Utama</div>
                        <p>{draft.tailored_cv.skills.join('  •  ')}</p>
                      </div>
                    )}

                    {(draft.tailored_cv?.experience || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Pengalaman Kerja</div>
                        {draft.tailored_cv.experience.map((exp, i) => (
                          <div key={i} className="cv-paper__exp">
                            <div className="cv-paper__exp-head">
                              <span>
                                {exp.role}
                                {exp.company ? ` — ${exp.company}` : ''}
                              </span>
                              <span style={{ fontWeight: 400, color: 'var(--ink-muted)', fontSize: 12 }}>
                                {exp.period}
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
                    )}

                    {(draft.tailored_cv?.education || []).length > 0 && (
                      <div className="cv-paper__section">
                        <div className="cv-paper__section-title">Pendidikan</div>
                        {draft.tailored_cv.education.map((edu, i) => (
                          <div key={i} style={{ marginBottom: 6 }}>
                            <strong>{edu.degree}</strong>
                            {edu.school ? ` — ${edu.school}` : ''}{' '}
                            {edu.period && <span style={{ color: 'var(--ink-muted)' }}>({edu.period})</span>}
                          </div>
                        ))}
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
