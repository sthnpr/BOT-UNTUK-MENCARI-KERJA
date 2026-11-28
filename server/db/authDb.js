import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const AUTH_DB_PATH = path.join(DATA_DIR, 'auth.db');
export const authDb = new DatabaseSync(AUTH_DB_PATH);
authDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

authDb.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE,
    password_hash TEXT DEFAULT '',
    display_name TEXT NOT NULL,
    is_guest INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    last_active_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`);

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !String(storedHash).startsWith('scrypt:')) return false;
  const [, salt, hex] = String(storedHash).split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function generateId(prefix = 'usr') {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

export function formatPublicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email || '',
    display_name: row.display_name || 'Pengguna',
    is_guest: Boolean(row.is_guest),
    created_at: row.created_at,
  };
}

export function createSessionForUser(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  authDb.prepare(`
    INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)
  `).run(token, userId, expiresAt);
  authDb.prepare(`UPDATE users SET last_active_at = datetime('now') WHERE id = ?`).run(userId);
  return { token, expiresAt };
}

export function getUserBySessionToken(token) {
  if (!token) return null;
  const row = authDb.prepare(`
    SELECT u.*, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    authDb.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
    return null;
  }
  return formatPublicUser(row);
}

export function deleteSessionToken(token) {
  if (!token) return;
  authDb.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function createGuestUser(customName = '') {
  const id = generateId('guest');
  const suffix = id.slice(-4).toUpperCase();
  const displayName = String(customName || '').trim() || `Tamu #${suffix}`;
  authDb.prepare(`
    INSERT INTO users (id, email, password_hash, display_name, is_guest)
    VALUES (?, NULL, '', ?, 1)
  `).run(id, displayName);
  const user = formatPublicUser(authDb.prepare(`SELECT * FROM users WHERE id = ?`).get(id));
  const session = createSessionForUser(id);
  return { user, session };
}

export function registerUser({ email, password, display_name }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(display_name || '').trim() || cleanEmail.split('@')[0] || 'Pengguna';
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  if (!password || String(password).length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }
  const existing = authDb.prepare(`SELECT id FROM users WHERE email = ?`).get(cleanEmail);
  if (existing) {
    throw new Error('Email sudah terdaftar. Silakan masuk (Login) dengan email tersebut.');
  }

  const id = generateId('usr');
  const passwordHash = hashPassword(password);
  authDb.prepare(`
    INSERT INTO users (id, email, password_hash, display_name, is_guest)
    VALUES (?, ?, ?, ?, 0)
  `).run(id, cleanEmail, passwordHash, cleanName);

  const user = formatPublicUser(authDb.prepare(`SELECT * FROM users WHERE id = ?`).get(id));
  const session = createSessionForUser(id);
  return { user, session };
}

/**
 * Upgrade a Guest account into a permanent Registered account while preserving 100% of their workspace DB!
 */
export function upgradeGuestUser(userId, { email, password, display_name }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(display_name || '').trim() || cleanEmail.split('@')[0] || 'Pengguna';
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Masukkan alamat email yang valid.');
  }
  if (!password || String(password).length < 6) {
    throw new Error('Password minimal 6 karakter.');
  }
  const existing = authDb.prepare(`SELECT id FROM users WHERE email = ? AND id != ?`).get(cleanEmail, userId);
  if (existing) {
    throw new Error('Email tersebut sudah dipakai akun lain.');
  }

  const passwordHash = hashPassword(password);
  authDb.prepare(`
    UPDATE users SET email = ?, password_hash = ?, display_name = ?, is_guest = 0, last_active_at = datetime('now')
    WHERE id = ?
  `).run(cleanEmail, passwordHash, cleanName, userId);

  return formatPublicUser(authDb.prepare(`SELECT * FROM users WHERE id = ?`).get(userId));
}

export function loginUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const row = authDb.prepare(`SELECT * FROM users WHERE email = ?`).get(cleanEmail);
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new Error('Email atau password salah.');
  }
  const user = formatPublicUser(row);
  const session = createSessionForUser(row.id);
  return { user, session };
}

export function listAllUsers() {
  return authDb.prepare(`SELECT id, email, display_name, is_guest, created_at FROM users ORDER BY last_active_at DESC`).all().map(formatPublicUser);
}

export function parseSessionCookie(cookieHeader = '') {
  if (!cookieHeader) return '';
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'lamarflow_session') {
      return decodeURIComponent(rest.join('='));
    }
  }
  return '';
}
