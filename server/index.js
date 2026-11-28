import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import authRoutes, { extractTokenFromRequest } from './routes/auth.js';
import profileRoutes from './routes/profile.js';
import settingsRoutes from './routes/settings.js';
import jobsRoutes from './routes/jobs.js';
import applicationsRoutes from './routes/applications.js';
import automationRoutes from './routes/automation.js';
import { getUserBySessionToken, listAllUsers } from './db/authDb.js';
import { runWithUserContext } from './utils/userContext.js';
import { syncSchedulerFromConfig } from './services/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '../client/dist');

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.set('trust proxy', true);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'LamarFlow API', multiUser: true, time: new Date().toISOString() });
});

// Public Auth Routes (Guest, Login, Register, Upgrade Guest, Logout, Me)
app.use('/api/auth', authRoutes);

// Strict Per-User Authentication & Workspace Isolation Middleware
function requireUserWorkspace(req, res, next) {
  const token = extractTokenFromRequest(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Silakan masuk (Login) atau lanjut sebagai Guest terlebih dahulu.' });
  }
  req.user = user;
  return runWithUserContext(user.id, () => next());
}

app.use('/api/profile', requireUserWorkspace, profileRoutes);
app.use('/api/settings', requireUserWorkspace, settingsRoutes);
app.use('/api/jobs', requireUserWorkspace, jobsRoutes);
app.use('/api/applications', requireUserWorkspace, applicationsRoutes);
app.use('/api/automation', requireUserWorkspace, automationRoutes);

// Serve built frontend in production (or redirect to Vite dev server when running npm run dev without dist)
if (fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
} else {
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    const devUiUrl = process.env.CLIENT_DEV_URL || 'http://localhost:5173';
    res.redirect(302, `${devUiUrl}${req.originalUrl}`);
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Terjadi kesalahan pada server.' });
});

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const list of Object.values(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n==================================================`);
  console.log(`  LamarFlow Multi-User Server AKTIF!`);
  console.log(`  Local PC  : http://localhost:${PORT}`);
  for (const ip of getLanIps()) {
    console.log(`  Wi-Fi/HP  : http://${ip}:${PORT}`);
  }
  console.log(`==================================================\n`);

  // Resume active 24/7 / weekly schedulers for all registered users
  try {
    for (const u of listAllUsers()) {
      runWithUserContext(u.id, () => {
        syncSchedulerFromConfig();
      });
    }
  } catch (err) {
    console.error('[Scheduler Bootstrap Error]', err.message);
  }
});
