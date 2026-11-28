import { useState } from 'react';
import { LogIn, UserPlus, UserCheck, ShieldCheck, ArrowRight } from 'lucide-react';
import { api } from '../api/client.js';

export default function AuthScreen({ onAuthenticated }) {
  const [tab, setTab] = useState('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const formatAuthError = (err) => {
    if (err?.status === 404) {
      return 'Server backend lama masih jalan di port 3001! Tutup terminal server lama (atau jalankan ulang deploy-public-online.bat versi terbaru) lalu refresh halaman ini.';
    }
    return err?.message || 'Gagal masuk. Coba lagi.';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res =
        tab === 'login'
          ? await api.login({ email, password })
          : await api.register({ display_name: displayName, email, password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGuest = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await api.enterGuest(displayName);
      onAuthenticated(res.user);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand__mark" style={{ width: 40, height: 40, fontSize: 16 }}>LF</div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 750, letterSpacing: '-0.025em' }}>LamarFlow</div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              AI Job Hunter & Multi-User Workspace
            </div>
          </div>
        </div>

        <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
          Setiap pengguna memiliki ruang kerja terpisah secara pribadi — CV, pencarian lowongan, API AI, email HR, dan jadwal bot tidak saling tercampur.
        </p>

        {/* Quick 1-Click Guest Entry */}
        <button
          id="auth-guest-btn"
          type="button"
          className="btn btn--primary btn--lg"
          disabled={busy}
          onClick={handleGuest}
          style={{ width: '100%' }}
        >
          <UserCheck size={16} />
          {busy ? 'Menyiapkan Ruang Kerja...' : 'Masuk Cepat sebagai Tamu (Guest)'}
          <ArrowRight size={15} />
        </button>

        <div className="auth-divider">atau pakai akun permanen</div>

        <div className="segmented" style={{ width: '100%' }}>
          <button
            type="button"
            className={`segmented__btn ${tab === 'login' ? 'segmented__btn--active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              setTab('login');
              setError('');
            }}
          >
            Masuk (Login)
          </button>
          <button
            type="button"
            className={`segmented__btn ${tab === 'register' ? 'segmented__btn--active' : ''}`}
            style={{ flex: 1 }}
            onClick={() => {
              setTab('register');
              setError('');
            }}
          >
            Daftar Akun Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {tab === 'register' && (
            <div className="field">
              <label className="field__label" htmlFor="auth-name">Nama Lengkap</label>
              <input
                id="auth-name"
                className="input"
                required
                placeholder="Nama kamu"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div className="field">
            <label className="field__label" htmlFor="auth-email">Email</label>
            <input
              id="auth-email"
              className="input"
              type="email"
              required
              autoComplete="email"
              placeholder="nama@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              className="input"
              type="password"
              required
              minLength={6}
              autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              placeholder="Minimal 6 karakter"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div
              className="badge badge--danger"
              style={{ padding: '8px 12px', borderRadius: 'var(--radius-md)', whiteSpace: 'normal' }}
            >
              {error}
            </div>
          )}

          <button
            id="auth-submit-btn"
            type="submit"
            className="btn btn--secondary btn--lg"
            disabled={busy}
            style={{ width: '100%', marginTop: 4 }}
          >
            {tab === 'login' ? <LogIn size={15} /> : <UserPlus size={15} />}
            {busy ? 'Memproses...' : tab === 'login' ? 'Masuk ke Akun' : 'Buat Akun Pribadi'}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 11.5, color: 'var(--ink-muted)' }}>
          <ShieldCheck size={14} color="var(--accent-primary)" />
          <span>Data Guest bisa di-upgrade jadi akun permanen kapan saja tanpa kehilangan CV & lamaran.</span>
        </div>
      </div>
    </div>
  );
}
