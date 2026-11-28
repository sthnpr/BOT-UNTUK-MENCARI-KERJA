import express from 'express';
import {
  createGuestUser,
  registerUser,
  loginUser,
  upgradeGuestUser,
  getUserBySessionToken,
  deleteSessionToken,
  parseSessionCookie,
} from '../db/authDb.js';
import { getDbForUser, updateProfile } from '../db/database.js';
import { runWithUserContext } from '../utils/userContext.js';
import { syncSchedulerFromConfig } from '../services/scheduler.js';

const router = express.Router();

export function extractTokenFromRequest(req) {
  const cookieToken = parseSessionCookie(req.headers.cookie || '');
  if (cookieToken) return cookieToken;
  const headerToken = req.headers['x-session-token'];
  if (headerToken) return String(headerToken).trim();
  if (req.query?.token) return String(req.query.token).trim();
  return '';
}

function setSessionCookie(req, res, token) {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAge = 30 * 24 * 60 * 60; // 30 days
  const parts = [
    `lamarflow_session=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (isSecure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'lamarflow_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
}

router.get('/me', (req, res) => {
  const token = extractTokenFromRequest(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return res.json({ authenticated: false, user: null });
  }
  return res.json({ authenticated: true, user });
});

router.post('/guest', (req, res) => {
  try {
    const { display_name = '' } = req.body || {};
    const { user, session } = createGuestUser(display_name);
    getDbForUser(user.id); // initialize private workspace
    runWithUserContext(user.id, () => {
      updateProfile({ full_name: user.display_name });
    });
    setSessionCookie(req, res, session.token);
    res.json({ ok: true, user, token: session.token });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/register', (req, res) => {
  try {
    const { email, password, display_name } = req.body || {};
    const { user, session } = registerUser({ email, password, display_name });
    getDbForUser(user.id);
    runWithUserContext(user.id, () => {
      updateProfile({ full_name: user.display_name, email: user.email });
    });
    setSessionCookie(req, res, session.token);
    res.json({ ok: true, user, token: session.token });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    const { user, session } = loginUser({ email, password });
    getDbForUser(user.id);
    runWithUserContext(user.id, () => {
      syncSchedulerFromConfig();
    });
    setSessionCookie(req, res, session.token);
    res.json({ ok: true, user, token: session.token });
  } catch (err) {
    res.status(401).json({ error: err.message });
  }
});

router.post('/upgrade-guest', (req, res) => {
  try {
    const token = extractTokenFromRequest(req);
    const current = getUserBySessionToken(token);
    if (!current) {
      return res.status(401).json({ error: 'Sesi tidak ditemukan.' });
    }
    if (!current.is_guest) {
      return res.status(400).json({ error: 'Akun kamu sudah terdaftar permanen.' });
    }
    const { email, password, display_name } = req.body || {};
    const upgraded = upgradeGuestUser(current.id, { email, password, display_name });
    runWithUserContext(upgraded.id, () => {
      updateProfile({ full_name: upgraded.display_name, email: upgraded.email });
    });
    res.json({ ok: true, user: upgraded });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/logout', (req, res) => {
  const token = extractTokenFromRequest(req);
  deleteSessionToken(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

export default router;
