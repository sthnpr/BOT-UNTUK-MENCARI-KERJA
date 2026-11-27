import { useState, useRef } from 'react';
import { Upload, Plus, X, Save, Sparkles, FileCheck2, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';
import LocationPicker from './LocationPicker.jsx';

const PRESET_ROLES = [
  'Geophysicist',
  'Geofisika',
  'Geologist',
  'Petroleum Engineer',
  'Reservoir Engineer',
  'Mining Engineer',
  'Geotechnical Engineer',
  'GIS Specialist',
  'Civil Engineer',
  'Mechanical Engineer',
  'Electrical Engineer',
  'HSE Specialist',
  'Data Analyst',
  'Software Engineer',
  'Finance & Accounting',
];

export default function ProfileCvView({ profile, onProfileUpdated, notify }) {
  const [form, setForm] = useState(profile);
  const [roleInput, setRoleInput] = useState('');
  const [skillInput, setSkillInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef(null);

  if (!form) return null;

  const setField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const addChip = (key, rawVal, resetFn) => {
    const val = rawVal.trim();
    if (!val) return;
    const list = form[key] || [];
    if (!list.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setField(key, [...list, val]);
    }
    resetFn('');
  };

  const toggleChip = (key, val) => {
    const list = form[key] || [];
    if (list.includes(val)) {
      setField(key, list.filter((x) => x !== val));
    } else {
      setField(key, [...list, val]);
    }
  };

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.uploadCvFile(file);
      setForm(res.profile);
      onProfileUpdated(res.profile);
      notify(
        `CV "${file.name}" berhasil diekstrak utuh (${res.extractedChars} karakter, ${(res.profile.experience || []).length} pengalaman, ${(res.profile.projects || []).length} proyek/riset).`,
        'success'
      );
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleParsePastedCv = async () => {
    if (!form.raw_cv_text || form.raw_cv_text.trim().length < 20) {
      notify('Tempel teks CV terlebih dahulu.', 'error');
      return;
    }
    setUploading(true);
    try {
      const res = await api.parseCvText(form.raw_cv_text);
      setForm(res.profile);
      onProfileUpdated(res.profile);
      notify('Seluruh bagian CV berhasil diekstrak tanpa pemotongan.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      const updated = await api.saveProfile(form);
      setForm(updated);
      onProfileUpdated(updated);
      notify('Profil, CV & target negara berhasil disimpan.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateBlockList = (listKey, idx, patch) => {
    const next = [...(form[listKey] || [])];
    next[idx] = { ...next[idx], ...patch };
    setField(listKey, next);
  };

  const addBlockItem = (listKey) => {
    setField(listKey, [
      ...(form[listKey] || []),
      { role: '', company: '', period: '', location: '', highlights: [''] },
    ]);
  };

  const removeBlockItem = (listKey, idx) => {
    setField(listKey, (form[listKey] || []).filter((_, i) => i !== idx));
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="two-col">
        {/* Master CV Upload & Preservation Strategy */}
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2>1. Master CV & Gaya Penulisan</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
              Seluruh isi, proyek, riset, dan gaya tulisan CV kamu dipertahankan 100% tanpa dipotong atau dibuat kaku seperti robot AI.
            </p>
          </div>

          <div
            className={`dropzone ${dragOver ? 'dropzone--drag' : ''}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFileUpload(e.dataTransfer.files?.[0]);
            }}
          >
            <input
              ref={fileRef}
              id="cv-file-input"
              type="file"
              accept=".pdf,.docx,.txt,.md"
              style={{ display: 'none' }}
              onChange={(e) => handleFileUpload(e.target.files?.[0])}
            />
            {form.cv_filename ? (
              <FileCheck2 size={26} color="var(--accent-primary)" />
            ) : (
              <Upload size={24} color="var(--ink-muted)" />
            )}
            <div style={{ fontWeight: 600, marginTop: 8 }}>
              {uploading
                ? 'Mengekstrak seluruh isi CV...'
                : form.cv_filename
                ? `CV Aktif: ${form.cv_filename}`
                : 'Klik atau seret file CV ke sini (PDF / DOCX / TXT)'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
              File PDF asli juga disimpan utuh bila ingin langsung dilampirkan apa adanya
            </div>
          </div>

          <div className="field">
            <label className="field__label">Mode Default Lampiran CV</label>
            <div className="mode-grid">
              <button
                type="button"
                className={`mode-option ${(form.cv_tailor_mode || 'surgical') === 'surgical' ? 'mode-option--active' : ''}`}
                onClick={() => setField('cv_tailor_mode', 'surgical')}
              >
                <div style={{ fontWeight: 650, fontSize: 13 }}>Surgical Polish (Anti-AI)</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                  Ikuti gaya bahasa & panjang asli CV kamu, hanya selaraskan keyword posisi tujuan tanpa memotong poin.
                </div>
              </button>
              <button
                type="button"
                className={`mode-option ${form.cv_tailor_mode === 'original_pdf' ? 'mode-option--active' : ''}`}
                onClick={() => setField('cv_tailor_mode', 'original_pdf')}
              >
                <div style={{ fontWeight: 650, fontSize: 13 }}>Kirim PDF CV Asli Saya (Utuh)</div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                  Jangan ubah file PDF CV saya sama sekali — AI cukup membuatkan Email HR & Cover Letter natural.
                </div>
              </button>
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="raw-cv-textarea">
              <span>Teks Lengkap CV ({(form.raw_cv_text || '').length.toLocaleString()} karakter)</span>
              <button
                id="parse-cv-text-btn"
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={uploading}
                onClick={handleParsePastedCv}
              >
                <Sparkles size={13} /> Ekstrak Ulang ke Profil
              </button>
            </label>
            <textarea
              id="raw-cv-textarea"
              className="textarea"
              rows={7}
              placeholder="Tempel teks CV lengkap kamu di sini atau upload file PDF/DOCX di atas..."
              value={form.raw_cv_text || ''}
              onChange={(e) => setField('raw_cv_text', e.target.value)}
            />
          </div>
        </div>

        {/* Target Roles */}
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 15 }}>
          <div>
            <h2>2. Target Bidang Kerja</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
              Pilih satu atau beberapa bidang yang akan dicari otomatis oleh Radar & Bot 24/7.
            </p>
          </div>

          <div className="field">
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="target-role-input"
                className="input"
                placeholder="Ketik posisi (contoh: Geophysicist, Seismic Interpreter, Petrophysicist)"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addChip('target_roles', roleInput, setRoleInput);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => addChip('target_roles', roleInput, setRoleInput)}
              >
                <Plus size={15} /> Tambah
              </button>
            </div>

            <div className="chip-list" style={{ marginTop: 6 }}>
              {(form.target_roles || []).map((r) => (
                <span key={r} className="chip chip--active">
                  {r}
                  <button
                    type="button"
                    className="chip__remove"
                    onClick={() => setField('target_roles', form.target_roles.filter((x) => x !== r))}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6 }}>Klik untuk tambah cepat:</div>
            <div className="chip-list">
              {PRESET_ROLES.filter((r) => !(form.target_roles || []).includes(r)).map((r) => (
                <button key={r} type="button" className="chip" onClick={() => toggleChip('target_roles', r)}>
                  + {r}
                </button>
              ))}
            </div>
          </div>

          <div className="form-grid" style={{ marginTop: 'auto' }}>
            <div className="field">
              <label className="field__label" htmlFor="pref-language">Bahasa Email & Dokumen</label>
              <select
                id="pref-language"
                className="select"
                value={form.preferred_language || 'auto'}
                onChange={(e) => setField('preferred_language', e.target.value)}
              >
                <option value="auto">Otomatis (Inggris untuk Saudi/MNC, ID untuk Lokal)</option>
                <option value="en">Selalu Bahasa Inggris</option>
                <option value="id">Selalu Bahasa Indonesia</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="expected-salary">Ekspektasi Gaji (Opsional)</label>
              <input
                id="expected-salary"
                className="input"
                placeholder="IDR / USD / SAR"
                value={form.expected_salary || ''}
                onChange={(e) => setField('expected_salary', e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Country & City Map Selector */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2>3. Peta Target Negara & Kota (Multi-Select)</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Klik negara di peta atau pilih kota spesifik (Saudi Arabia, UAE, Qatar, Indonesia, Malaysia, Australia, dll.).
            </p>
          </div>
          <button id="save-profile-top" type="submit" className="btn btn--primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Profil & Target'}
          </button>
        </div>

        <LocationPicker
          selected={form.target_locations || ['Indonesia']}
          onChange={(locs) => setField('target_locations', locs)}
        />
      </div>

      {/* Structured Candidate Data */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2>4. Detail Identitas, Pengalaman & Proyek/Riset</h2>

        <div className="form-grid">
          <div className="field">
            <label className="field__label">Nama Lengkap</label>
            <input
              className="input"
              value={form.full_name || ''}
              onChange={(e) => setField('full_name', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">Headline</label>
            <input
              className="input"
              value={form.headline || ''}
              onChange={(e) => setField('headline', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">Email</label>
            <input
              className="input"
              type="email"
              value={form.email || ''}
              onChange={(e) => setField('email', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">Telepon / WhatsApp</label>
            <input
              className="input"
              value={form.phone || ''}
              onChange={(e) => setField('phone', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">Domisili</label>
            <input
              className="input"
              value={form.location || ''}
              onChange={(e) => setField('location', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label">LinkedIn URL</label>
            <input
              className="input"
              value={form.linkedin_url || ''}
              onChange={(e) => setField('linkedin_url', e.target.value)}
            />
          </div>

          <div className="field form-grid--full">
            <label className="field__label">Profil Profesional</label>
            <textarea
              className="textarea"
              rows={3}
              value={form.summary || ''}
              onChange={(e) => setField('summary', e.target.value)}
            />
          </div>

          <div className="field form-grid--full">
            <label className="field__label">Keahlian Teknis & Software</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                placeholder="Tambah skill / software (contoh: Petrel, Kingdom, Oasis Montaj, Python, ArcGIS)..."
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addChip('skills', skillInput, setSkillInput);
                  }
                }}
              />
              <button type="button" className="btn btn--secondary" onClick={() => addChip('skills', skillInput, setSkillInput)}>
                <Plus size={15} /> Tambah
              </button>
            </div>
            <div className="chip-list" style={{ marginTop: 6 }}>
              {(form.skills || []).map((s) => (
                <span key={s} className="chip chip--active">
                  {s}
                  <button
                    type="button"
                    className="chip__remove"
                    onClick={() => setField('skills', form.skills.filter((x) => x !== s))}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Experience */}
        <div className="divider" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Pengalaman Kerja & Magang ({(form.experience || []).length})</h3>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => addBlockItem('experience')}>
            <Plus size={14} /> Tambah
          </button>
        </div>
        {(form.experience || []).map((exp, idx) => (
          <div key={idx} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-grid">
              <input className="input" placeholder="Posisi" value={exp.role || ''} onChange={(e) => updateBlockList('experience', idx, { role: e.target.value })} />
              <input className="input" placeholder="Perusahaan" value={exp.company || ''} onChange={(e) => updateBlockList('experience', idx, { company: e.target.value })} />
              <input className="input" placeholder="Periode" value={exp.period || ''} onChange={(e) => updateBlockList('experience', idx, { period: e.target.value })} />
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" placeholder="Lokasi" value={exp.location || ''} onChange={(e) => updateBlockList('experience', idx, { location: e.target.value })} />
                <button type="button" className="btn btn--danger btn--sm" style={{ height: 38 }} onClick={() => removeBlockItem('experience', idx)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <textarea
              className="textarea"
              rows={3}
              placeholder="Detail poin pekerjaan (1 poin per baris)"
              value={(exp.highlights || []).join('\n')}
              onChange={(e) => updateBlockList('experience', idx, { highlights: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean) })}
            />
          </div>
        ))}

        {/* Projects / Research / Fieldwork */}
        <div className="divider" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Proyek, Riset, Fieldwork & Tugas Akhir ({(form.projects || []).length})</h3>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => addBlockItem('projects')}>
            <Plus size={14} /> Tambah Proyek/Riset
          </button>
        </div>
        {(form.projects || []).map((proj, idx) => (
          <div key={idx} style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-grid">
              <input className="input" placeholder="Judul Proyek / Riset / Fieldwork" value={proj.role || ''} onChange={(e) => updateBlockList('projects', idx, { role: e.target.value })} />
              <input className="input" placeholder="Institusi / Lokasi Cekungan" value={proj.company || ''} onChange={(e) => updateBlockList('projects', idx, { company: e.target.value })} />
              <input className="input" placeholder="Periode" value={proj.period || ''} onChange={(e) => updateBlockList('projects', idx, { period: e.target.value })} />
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" placeholder="Lokasi" value={proj.location || ''} onChange={(e) => updateBlockList('projects', idx, { location: e.target.value })} />
                <button type="button" className="btn btn--danger btn--sm" style={{ height: 38 }} onClick={() => removeBlockItem('projects', idx)}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <textarea
              className="textarea"
              rows={3}
              placeholder="Detail metode & hasil (1 poin per baris)"
              value={(proj.highlights || []).join('\n')}
              onChange={(e) => updateBlockList('projects', idx, { highlights: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean) })}
            />
          </div>
        ))}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button id="save-profile-bottom" type="submit" className="btn btn--primary btn--lg" disabled={saving}>
            <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Semua Perubahan'}
          </button>
        </div>
      </div>
    </form>
  );
}
