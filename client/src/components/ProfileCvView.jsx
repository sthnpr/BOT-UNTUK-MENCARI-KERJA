import { useState, useRef } from 'react';
import { Upload, Plus, X, Save, Sparkles, FileCheck2, Trash2 } from 'lucide-react';
import { api } from '../api/client.js';

const PRESET_ROLES = [
  'Geofisika / Geophysicist',
  'Geologist / Geoscience',
  'Mining Engineer',
  'Petroleum Engineer',
  'GIS Specialist',
  'Civil Engineer',
  'Mechanical Engineer',
  'Electrical Engineer',
  'HSE / Environmental',
  'Data Analyst',
  'Software Engineer',
  'Backend Engineer',
  'Finance & Accounting',
  'Digital Marketing',
  'Legal Counsel',
  'HR & Talent Acquisition',
];

const PRESET_LOCATIONS = [
  'Jakarta',
  'Bandung',
  'Surabaya',
  'Yogyakarta',
  'Bali',
  'Tangerang',
  'Bekasi',
  'Semarang',
  'Medan',
  'Remote Indonesia',
  'Remote Worldwide',
];

const SAMPLE_CV_TEXT = `Raka Pratama Wijaya
Backend & Fullstack Software Engineer
Jakarta Selatan, Indonesia | raka.wijaya@example.com | +62 812-3456-7890
LinkedIn: https://linkedin.com/in/rakapratama | GitHub: https://github.com/rakapratama

RINGKASAN PROFESIONAL
Software Engineer dengan 3+ tahun pengalaman membangun REST API, layanan backend skalabel, dan aplikasi web modern menggunakan Node.js, TypeScript, Go, PostgreSQL, Redis, dan React. Berpengalaman di lingkungan startup teknologi Indonesia dengan fokus pada keandalan sistem, optimasi query, dan kolaborasi lintas tim.

PENGALAMAN KERJA
Software Engineer | PT Teknologi Karya Nusantara | Jan 2024 - Sekarang
- Merancang dan memelihara layanan backend Node.js & PostgreSQL yang menangani 120.000+ transaksi harian dengan uptime 99.95%.
- Mengoptimalkan query SQL dan menerapkan caching Redis sehingga waktu respons API turun 48%.
- Membangun pipeline CI/CD menggunakan Docker dan GitHub Actions yang memangkas waktu deployment dari 35 menit menjadi 6 menit.

Junior Fullstack Developer | Studio Digital Merah Putih | Jul 2022 - Des 2023
- Mengembangkan dashboard operasional internal dengan React, TypeScript, dan Express.js untuk 50+ pengguna aktif.
- Mengintegrasikan payment gateway Midtrans/Xendit serta sistem notifikasi WhatsApp & email otomatis.

PENDIDIKAN
S1 Teknik Informatika — Institut Teknologi Bandung (2018 - 2022)

KEAHLIAN
Node.js, TypeScript, JavaScript, React, PostgreSQL, MySQL, Redis, Docker, Git, REST API, Microservices, CI/CD, AWS, Agile`;

export default function ProfileCvView({ profile, onProfileUpdated, notify }) {
  const [form, setForm] = useState(profile);
  const [roleInput, setRoleInput] = useState('');
  const [locInput, setLocInput] = useState('');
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
        `CV "${file.name}" berhasil diekstrak (${res.extractedChars} karakter, mode ${res.parsedBy === 'ai' ? 'AI' : 'Lokal'}).`,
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
      notify('Tempel teks CV Anda terlebih dahulu di kotak Teks CV.', 'error');
      return;
    }
    setUploading(true);
    try {
      const res = await api.parseCvText(form.raw_cv_text);
      setForm(res.profile);
      onProfileUpdated(res.profile);
      notify(`Teks CV berhasil diparsing (${res.parsedBy === 'ai' ? 'AI' : 'Lokal'}) ke profil terstruktur.`, 'success');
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
      notify('Profil, CV, dan preferensi target kerja berhasil disimpan. Skor kecocokan lowongan diperbarui.', 'success');
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateExperience = (idx, patch) => {
    const next = [...(form.experience || [])];
    next[idx] = { ...next[idx], ...patch };
    setField('experience', next);
  };

  const addExperience = () => {
    setField('experience', [
      ...(form.experience || []),
      { role: '', company: '', period: '', location: '', highlights: [''] },
    ]);
  };

  const removeExperience = (idx) => {
    setField('experience', (form.experience || []).filter((_, i) => i !== idx));
  };

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top row: CV Upload + Target Roles & Locations */}
      <div className="two-col">
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <h2>1. Unggah Master CV Anda</h2>
              <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                Format PDF, DOCX, TXT, atau Markdown. AI akan memoles versi khusus dari CV ini untuk tiap lowongan.
              </p>
            </div>
            <button
              id="fill-sample-cv-btn"
              type="button"
              className="btn btn--subtle btn--sm"
              onClick={() => setField('raw_cv_text', SAMPLE_CV_TEXT)}
            >
              Isi Contoh CV
            </button>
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
                ? 'Sedang mengekstrak & menganalisis CV...'
                : form.cv_filename
                ? `File aktif: ${form.cv_filename}`
                : 'Klik atau seret file CV ke sini (PDF / DOCX / TXT)'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 3 }}>
              Maksimal 10 MB • Data tersimpan lokal di server Anda
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="raw-cv-textarea">
              <span>Teks CV Mentah (Hasil Ekstraksi / Paste Manual)</span>
              <button
                id="parse-cv-text-btn"
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={uploading}
                onClick={handleParsePastedCv}
              >
                <Sparkles size={13} /> Ekstrak ke Profil
              </button>
            </label>
            <textarea
              id="raw-cv-textarea"
              className="textarea"
              rows={8}
              placeholder="Tempel teks CV Anda di sini lalu klik 'Ekstrak ke Profil', atau unggah PDF/DOCX di atas..."
              value={form.raw_cv_text || ''}
              onChange={(e) => setField('raw_cv_text', e.target.value)}
            />
          </div>
        </div>

        {/* Target Roles & Locations */}
        <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2>2. Target Bidang & Lokasi Kerja</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Bot 24/7 akan mencari lowongan berdasarkan kata kunci peran dan kota/remote berikut.
            </p>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="target-role-input">
              Bidang / Posisi yang Dicari
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="target-role-input"
                className="input"
                placeholder="Tambah posisi (misal: Backend Engineer, UI/UX Designer)"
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
                    aria-label={`Hapus ${r}`}
                    onClick={() => setField('target_roles', form.target_roles.filter((x) => x !== r))}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 6 }}>Pilih cepat:</div>
            <div className="chip-list">
              {PRESET_ROLES.filter((r) => !(form.target_roles || []).includes(r)).slice(0, 9).map((r) => (
                <button key={r} type="button" className="chip" onClick={() => toggleChip('target_roles', r)}>
                  + {r}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="target-loc-input">
              Lokasi Kerja (Indonesia & Remote)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="target-loc-input"
                className="input"
                placeholder="Tambah kota / negara (misal: Jakarta Selatan, Singapore)"
                value={locInput}
                onChange={(e) => setLocInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addChip('target_locations', locInput, setLocInput);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => addChip('target_locations', locInput, setLocInput)}
              >
                <Plus size={15} /> Tambah
              </button>
            </div>
            <div className="chip-list" style={{ marginTop: 6 }}>
              {PRESET_LOCATIONS.map((loc) => {
                const active = (form.target_locations || []).includes(loc);
                return (
                  <button
                    key={loc}
                    type="button"
                    className={`chip ${active ? 'chip--active' : ''}`}
                    onClick={() => toggleChip('target_locations', loc)}
                  >
                    {loc}
                  </button>
                );
              })}
              {(form.target_locations || [])
                .filter((l) => !PRESET_LOCATIONS.includes(l))
                .map((loc) => (
                  <span key={loc} className="chip chip--active">
                    {loc}
                    <button
                      type="button"
                      className="chip__remove"
                      onClick={() => toggleChip('target_locations', loc)}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ))}
            </div>
          </div>

          <div className="form-grid">
            <div className="field">
              <label className="field__label" htmlFor="pref-language">Bahasa CV & Email HR</label>
              <select
                id="pref-language"
                className="select"
                value={form.preferred_language || 'auto'}
                onChange={(e) => setField('preferred_language', e.target.value)}
              >
                <option value="auto">Otomatis sesuai bahasa lowongan</option>
                <option value="id">Selalu Bahasa Indonesia</option>
                <option value="en">Selalu Bahasa Inggris</option>
              </select>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="expected-salary">Ekspektasi Gaji (Opsional)</label>
              <input
                id="expected-salary"
                className="input"
                placeholder="misal: Rp 12.000.000 - Rp 18.000.000"
                value={form.expected_salary || ''}
                onChange={(e) => setField('expected_salary', e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Structured Candidate Data */}
      <div className="surface-card surface-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2>3. Identitas, Keahlian & Pengalaman Terstruktur</h2>
            <p style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Dipakai AI untuk merakit CV PDF ATS-friendly yang akurat tanpa mengarang data.
            </p>
          </div>
          <button id="save-profile-top" type="submit" className="btn btn--primary" disabled={saving}>
            <Save size={15} /> {saving ? 'Menyimpan...' : 'Simpan Profil & CV'}
          </button>
        </div>

        <div className="form-grid">
          <div className="field">
            <label className="field__label" htmlFor="prof-fullname">Nama Lengkap</label>
            <input
              id="prof-fullname"
              className="input"
              placeholder="Nama lengkap sesuai CV"
              value={form.full_name || ''}
              onChange={(e) => setField('full_name', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-headline">Headline Profesional</label>
            <input
              id="prof-headline"
              className="input"
              placeholder="misal: Backend Engineer | Node.js & PostgreSQL"
              value={form.headline || ''}
              onChange={(e) => setField('headline', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-email">Email Kontak</label>
            <input
              id="prof-email"
              className="input"
              type="email"
              placeholder="nama@gmail.com"
              value={form.email || ''}
              onChange={(e) => setField('email', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-phone">Nomor WhatsApp / Telepon</label>
            <input
              id="prof-phone"
              className="input"
              placeholder="+62 812-xxxx-xxxx"
              value={form.phone || ''}
              onChange={(e) => setField('phone', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-location">Domisili Saat Ini</label>
            <input
              id="prof-location"
              className="input"
              placeholder="Jakarta Selatan, Indonesia"
              value={form.location || ''}
              onChange={(e) => setField('location', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-linkedin">URL LinkedIn</label>
            <input
              id="prof-linkedin"
              className="input"
              placeholder="https://linkedin.com/in/username"
              value={form.linkedin_url || ''}
              onChange={(e) => setField('linkedin_url', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-github">URL GitHub (Opsional)</label>
            <input
              id="prof-github"
              className="input"
              placeholder="https://github.com/username"
              value={form.github_url || ''}
              onChange={(e) => setField('github_url', e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="prof-portfolio">URL Portfolio / Website</label>
            <input
              id="prof-portfolio"
              className="input"
              placeholder="https://portfolio-anda.com"
              value={form.portfolio_url || ''}
              onChange={(e) => setField('portfolio_url', e.target.value)}
            />
          </div>

          <div className="field form-grid--full">
            <label className="field__label" htmlFor="prof-summary">Ringkasan Profesional</label>
            <textarea
              id="prof-summary"
              className="textarea"
              rows={3}
              placeholder="Ceritakan pengalaman inti dan pencapaian utama Anda..."
              value={form.summary || ''}
              onChange={(e) => setField('summary', e.target.value)}
            />
          </div>

          <div className="field form-grid--full">
            <label className="field__label" htmlFor="prof-skill-input">Keahlian / Skills Utama</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="prof-skill-input"
                className="input"
                placeholder="Tambah skill lalu tekan Enter (misal: React, SQL, Excel, Figma)"
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addChip('skills', skillInput, setSkillInput);
                  }
                }}
              />
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => addChip('skills', skillInput, setSkillInput)}
              >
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
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Experience list */}
        <div className="divider" />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3>Pengalaman Kerja ({(form.experience || []).length})</h3>
          <button type="button" className="btn btn--secondary btn--sm" onClick={addExperience}>
            <Plus size={14} /> Tambah Pengalaman
          </button>
        </div>

        {(form.experience || []).map((exp, idx) => (
          <div
            key={idx}
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div className="form-grid">
              <input
                className="input"
                placeholder="Jabatan / Role"
                value={exp.role || ''}
                onChange={(e) => updateExperience(idx, { role: e.target.value })}
              />
              <input
                className="input"
                placeholder="Nama Perusahaan"
                value={exp.company || ''}
                onChange={(e) => updateExperience(idx, { company: e.target.value })}
              />
              <input
                className="input"
                placeholder="Periode (misal: Jan 2023 - Sekarang)"
                value={exp.period || ''}
                onChange={(e) => updateExperience(idx, { period: e.target.value })}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="input"
                  placeholder="Lokasi"
                  value={exp.location || ''}
                  onChange={(e) => updateExperience(idx, { location: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  style={{ height: 38 }}
                  onClick={() => removeExperience(idx)}
                  aria-label="Hapus pengalaman"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
            <textarea
              className="textarea"
              rows={3}
              placeholder="Pencapaian (satu poin per baris)"
              value={(exp.highlights || []).join('\n')}
              onChange={(e) =>
                updateExperience(idx, {
                  highlights: e.target.value.split('\n').map((l) => l.trim()).filter(Boolean),
                })
              }
            />
          </div>
        ))}

        <div className="field">
          <label className="field__label" htmlFor="prof-notes">
            Catatan Tambahan untuk AI (Opsional)
          </label>
          <textarea
            id="prof-notes"
            className="textarea"
            rows={2}
            placeholder="Contoh: Tersedia mulai kerja dalam 2 minggu (notice period), bersedia WFO Jakarta atau remote penuh..."
            value={form.additional_notes || ''}
            onChange={(e) => setField('additional_notes', e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button id="save-profile-bottom" type="submit" className="btn btn--primary btn--lg" disabled={saving}>
            <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Semua Perubahan'}
          </button>
        </div>
      </div>
    </form>
  );
}
