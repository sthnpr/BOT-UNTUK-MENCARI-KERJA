import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encryptSecret, decryptSecret, maskSecret } from '../utils/crypto.js';
import { broadcastEvent } from '../utils/sse.js';
import { getCurrentUserId } from '../utils/userContext.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const WORKSPACES_DIR = path.join(DATA_DIR, 'workspaces');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const GENERATED_CVS_DIR = path.join(DATA_DIR, 'generated-cvs');

for (const dir of [DATA_DIR, WORKSPACES_DIR, UPLOADS_DIR, GENERATED_CVS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const DEFAULT_SOURCES = [
  'maganghub',
  'karirhub',
  'dealls',
  'telegram_loker',
  'linkedin',
  'jobstreet',
  'kalibrr',
  'smartrecruiters',
  'corporate_portals',
  'remotive',
  'remoteok',
  'jobicy',
  'himalayas',
  'arbeitnow',
];

function sanitizeUserId(userId) {
  return String(userId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

export function getUserUploadsDir(explicitUserId) {
  const dir = path.join(UPLOADS_DIR, sanitizeUserId(explicitUserId || getCurrentUserId()));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getUserGeneratedCvsDir(explicitUserId) {
  const dir = path.join(GENERATED_CVS_DIR, sanitizeUserId(explicitUserId || getCurrentUserId()));
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function ensureColumn(conn, table, column, definition) {
  const cols = conn.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    conn.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function initWorkspaceSchema(conn) {
  conn.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  conn.exec(`
    CREATE TABLE IF NOT EXISTS profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      full_name TEXT DEFAULT '',
      email TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      location TEXT DEFAULT 'Jakarta, Indonesia',
      linkedin_url TEXT DEFAULT '',
      portfolio_url TEXT DEFAULT '',
      github_url TEXT DEFAULT '',
      headline TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      raw_cv_text TEXT DEFAULT '',
      cv_filename TEXT DEFAULT '',
      cv_file_path TEXT DEFAULT '',
      cv_tailor_mode TEXT DEFAULT 'surgical',
      search_criteria_json TEXT DEFAULT '{}',
      skills_json TEXT DEFAULT '[]',
      experience_json TEXT DEFAULT '[]',
      projects_json TEXT DEFAULT '[]',
      organizations_json TEXT DEFAULT '[]',
      education_json TEXT DEFAULT '[]',
      certifications_json TEXT DEFAULT '[]',
      languages_json TEXT DEFAULT '["Bahasa Indonesia (Native)", "English (Professional)"]',
      target_roles_json TEXT DEFAULT '[]',
      target_locations_json TEXT DEFAULT '["Indonesia"]',
      work_types_json TEXT DEFAULT '["full-time", "remote", "hybrid"]',
      experience_level TEXT DEFAULT 'mid',
      expected_salary TEXT DEFAULT '',
      preferred_language TEXT DEFAULT 'auto',
      additional_notes TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT DEFAULT '',
      is_secret INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS automation_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      enabled INTEGER DEFAULT 0,
      mode TEXT DEFAULT 'review',
      schedule_type TEXT DEFAULT 'weekly_quota',
      interval_minutes INTEGER DEFAULT 60,
      weekly_day INTEGER DEFAULT 1,
      weekly_hour INTEGER DEFAULT 9,
      weekly_quota INTEGER DEFAULT 4,
      daily_limit INTEGER DEFAULT 3,
      weekly_days_json TEXT DEFAULT '[1,2,4,5]',
      custom_cron TEXT DEFAULT '0 9 * * 1,2,4,5',
      min_match_score INTEGER DEFAULT 60,
      sources_json TEXT DEFAULT '["maganghub","karirhub","dealls","telegram_loker","linkedin","jobstreet","kalibrr","smartrecruiters","corporate_portals","remotive","remoteok","jobicy","himalayas","arbeitnow"]',
      company_blacklist_json TEXT DEFAULT '[]',
      company_cooldown_days INTEGER DEFAULT 30,
      dry_run INTEGER DEFAULT 0,
      auto_find_hr_email INTEGER DEFAULT 1,
      allow_mx_alias_fallback INTEGER DEFAULT 0,
      last_run_at TEXT,
      next_run_at TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT UNIQUE,
      source TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      company_domain TEXT DEFAULT '',
      company_logo TEXT DEFAULT '',
      location TEXT DEFAULT '',
      country TEXT DEFAULT '',
      work_type TEXT DEFAULT '',
      salary TEXT DEFAULT '',
      experience_level TEXT DEFAULT 'unspecified',
      experience_label TEXT DEFAULT '',
      salary_monthly_idr INTEGER DEFAULT 0,
      url TEXT DEFAULT '',
      career_portal_url TEXT DEFAULT '',
      linkedin_hr_url TEXT DEFAULT '',
      description TEXT DEFAULT '',
      requirements_json TEXT DEFAULT '[]',
      tags_json TEXT DEFAULT '[]',
      posted_at TEXT DEFAULT '',
      match_score INTEGER DEFAULT 0,
      match_reasons_json TEXT DEFAULT '[]',
      hr_email TEXT DEFAULT '',
      hr_email_confidence TEXT DEFAULT 'none',
      hr_candidates_json TEXT DEFAULT '[]',
      is_wishlisted INTEGER DEFAULT 0,
      wishlist_note TEXT DEFAULT '',
      wishlisted_at TEXT DEFAULT '',
      status TEXT DEFAULT 'discovered',
      discovered_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL UNIQUE REFERENCES jobs(id) ON DELETE CASCADE,
      status TEXT DEFAULT 'ready_to_send',
      ai_provider_used TEXT DEFAULT '',
      ai_model_used TEXT DEFAULT '',
      ats_score_before INTEGER DEFAULT 0,
      ats_score_after INTEGER DEFAULT 0,
      matched_keywords_json TEXT DEFAULT '[]',
      missing_keywords_json TEXT DEFAULT '[]',
      tailor_notes_json TEXT DEFAULT '[]',
      tailored_cv_json TEXT DEFAULT '{}',
      tailored_cv_markdown TEXT DEFAULT '',
      tailored_pdf_path TEXT DEFAULT '',
      use_original_pdf INTEGER DEFAULT 0,
      cover_letter TEXT DEFAULT '',
      hr_email TEXT DEFAULT '',
      email_subject TEXT DEFAULT '',
      email_body TEXT DEFAULT '',
      send_method TEXT DEFAULT '',
      smtp_message_id TEXT DEFAULT '',
      error_message TEXT DEFAULT '',
      sent_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT DEFAULT 'info',
      stage TEXT DEFAULT 'system',
      message TEXT NOT NULL,
      meta_json TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_score ON jobs(match_score DESC);
    CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
    CREATE INDEX IF NOT EXISTS idx_apps_status ON applications(status);
    CREATE INDEX IF NOT EXISTS idx_apps_sent_at ON applications(sent_at);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON activity_logs(created_at DESC);
  `);

  ensureColumn(conn, 'profile', 'cv_file_path', "TEXT DEFAULT ''");
  ensureColumn(conn, 'profile', 'cv_tailor_mode', "TEXT DEFAULT 'surgical'");
  ensureColumn(conn, 'profile', 'projects_json', "TEXT DEFAULT '[]'");
  ensureColumn(conn, 'profile', 'organizations_json', "TEXT DEFAULT '[]'");
  ensureColumn(conn, 'profile', 'search_criteria_json', "TEXT DEFAULT '{}'");

  ensureColumn(conn, 'jobs', 'country', "TEXT DEFAULT ''");
  ensureColumn(conn, 'jobs', 'career_portal_url', "TEXT DEFAULT ''");
  ensureColumn(conn, 'jobs', 'linkedin_hr_url', "TEXT DEFAULT ''");
  ensureColumn(conn, 'jobs', 'experience_level', "TEXT DEFAULT 'unspecified'");
  ensureColumn(conn, 'jobs', 'experience_label', "TEXT DEFAULT ''");
  ensureColumn(conn, 'jobs', 'salary_monthly_idr', 'INTEGER DEFAULT 0');
  ensureColumn(conn, 'jobs', 'is_wishlisted', 'INTEGER DEFAULT 0');
  ensureColumn(conn, 'jobs', 'wishlist_note', "TEXT DEFAULT ''");
  ensureColumn(conn, 'jobs', 'wishlisted_at', "TEXT DEFAULT ''");

  ensureColumn(conn, 'applications', 'use_original_pdf', 'INTEGER DEFAULT 0');

  conn.prepare(`INSERT OR IGNORE INTO profile (id) VALUES (1)`).run();
  conn.prepare(`INSERT OR IGNORE INTO automation_config (id) VALUES (1)`).run();

  const autoRow = conn.prepare(`SELECT sources_json FROM automation_config WHERE id = 1`).get();
  if (autoRow?.sources_json) {
    try {
      const existingSources = JSON.parse(autoRow.sources_json);
      const mustHave = ['maganghub', 'karirhub', 'dealls', 'telegram_loker', 'jobstreet', 'kalibrr', 'smartrecruiters', 'corporate_portals', 'remoteok'];
      if (Array.isArray(existingSources) && mustHave.some((s) => !existingSources.includes(s))) {
        const merged = [...new Set([...mustHave, ...existingSources])];
        conn.prepare(`UPDATE automation_config SET sources_json = ? WHERE id = 1`).run(JSON.stringify(merged));
      }
    } catch {
      // ignore
    }
  }
}

// LRU pool of isolated per-user SQLite connections
const dbPool = new Map();
const MAX_OPEN_DBS = 40;

export function getDbForUser(userId) {
  const safeId = sanitizeUserId(userId);
  if (dbPool.has(safeId)) {
    const conn = dbPool.get(safeId);
    // refresh LRU order
    dbPool.delete(safeId);
    dbPool.set(safeId, conn);
    return conn;
  }

  if (dbPool.size >= MAX_OPEN_DBS) {
    const oldestKey = dbPool.keys().next().value;
    const oldestConn = dbPool.get(oldestKey);
    dbPool.delete(oldestKey);
    try { oldestConn.close(); } catch { /* ignore */ }
  }

  const dbFile = path.join(WORKSPACES_DIR, `${safeId}.db`);
  const conn = new DatabaseSync(dbFile);
  initWorkspaceSchema(conn);
  dbPool.set(safeId, conn);
  return conn;
}

// Transparent Proxy routing all db.prepare/db.exec calls to the active user's isolated database
export const db = new Proxy(
  {},
  {
    get(_target, prop) {
      const activeConn = getDbForUser(getCurrentUserId());
      const value = activeConn[prop];
      return typeof value === 'function' ? value.bind(activeConn) : value;
    },
  }
);

export function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export const DEFAULT_SEARCH_CRITERIA = {
  mode: 'criteria', // 'criteria' (tanpa CV) | 'cv' (berbasis Master CV)
  years_experience: 'fresh_grad', // 'fresh_grad' | '1-2' | '3-5' | '5+'
  experience_summary: '', // pengalaman kerja/magang/bidang
  education_level: 'S1', // 'SMA/SMK' | 'D3' | 'S1' | 'S2' | 'S3'
  university: '',
  major: '',
  gpa: '',
  salary_min_jt: '', // dalam juta Rupiah/bulan
  salary_max_jt: '',
  preferred_work_types: ['full-time', 'hybrid', 'remote'],
  skills_quick: '',
};

export function getProfile() {
  const row = db.prepare(`SELECT * FROM profile WHERE id = 1`).get();
  const parsedCriteria = safeJsonParse(row.search_criteria_json, {});
  return {
    id: row.id,
    full_name: row.full_name || '',
    email: row.email || '',
    phone: row.phone || '',
    location: row.location || '',
    linkedin_url: row.linkedin_url || '',
    portfolio_url: row.portfolio_url || '',
    github_url: row.github_url || '',
    headline: row.headline || '',
    summary: row.summary || '',
    raw_cv_text: row.raw_cv_text || '',
    cv_filename: row.cv_filename || '',
    cv_file_path: row.cv_file_path || '',
    has_original_pdf: Boolean(row.cv_file_path && row.cv_file_path.toLowerCase().endsWith('.pdf') && fs.existsSync(row.cv_file_path)),
    cv_tailor_mode: row.cv_tailor_mode || 'surgical',
    search_criteria: { ...DEFAULT_SEARCH_CRITERIA, ...parsedCriteria },
    skills: safeJsonParse(row.skills_json, []),
    experience: safeJsonParse(row.experience_json, []),
    projects: safeJsonParse(row.projects_json, []),
    organizations: safeJsonParse(row.organizations_json, []),
    education: safeJsonParse(row.education_json, []),
    certifications: safeJsonParse(row.certifications_json, []),
    languages: safeJsonParse(row.languages_json, []),
    target_roles: safeJsonParse(row.target_roles_json, []),
    target_locations: safeJsonParse(row.target_locations_json, []),
    work_types: safeJsonParse(row.work_types_json, []),
    experience_level: row.experience_level || 'mid',
    expected_salary: row.expected_salary || '',
    preferred_language: row.preferred_language || 'auto',
    additional_notes: row.additional_notes || '',
    updated_at: row.updated_at,
  };
}

export function updateProfile(data) {
  const current = getProfile();
  const merged = {
    ...current,
    ...data,
    search_criteria: {
      ...DEFAULT_SEARCH_CRITERIA,
      ...(current.search_criteria || {}),
      ...(data?.search_criteria || {}),
    },
  };
  db.prepare(`
    UPDATE profile SET
      full_name = ?, email = ?, phone = ?, location = ?,
      linkedin_url = ?, portfolio_url = ?, github_url = ?,
      headline = ?, summary = ?, raw_cv_text = ?, cv_filename = ?,
      cv_file_path = ?, cv_tailor_mode = ?, search_criteria_json = ?,
      skills_json = ?, experience_json = ?, projects_json = ?, organizations_json = ?,
      education_json = ?, certifications_json = ?, languages_json = ?,
      target_roles_json = ?, target_locations_json = ?, work_types_json = ?,
      experience_level = ?, expected_salary = ?, preferred_language = ?,
      additional_notes = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(
    merged.full_name || '',
    merged.email || '',
    merged.phone || '',
    merged.location || '',
    merged.linkedin_url || '',
    merged.portfolio_url || '',
    merged.github_url || '',
    merged.headline || '',
    merged.summary || '',
    merged.raw_cv_text || '',
    merged.cv_filename || '',
    merged.cv_file_path || '',
    merged.cv_tailor_mode || 'surgical',
    JSON.stringify(merged.search_criteria || DEFAULT_SEARCH_CRITERIA),
    JSON.stringify(merged.skills || []),
    JSON.stringify(merged.experience || []),
    JSON.stringify(merged.projects || []),
    JSON.stringify(merged.organizations || []),
    JSON.stringify(merged.education || []),
    JSON.stringify(merged.certifications || []),
    JSON.stringify(merged.languages || []),
    JSON.stringify(merged.target_roles || []),
    JSON.stringify(merged.target_locations || []),
    JSON.stringify(merged.work_types || []),
    merged.experience_level || 'mid',
    merged.expected_salary || '',
    merged.preferred_language || 'auto',
    merged.additional_notes || ''
  );
  return getProfile();
}

const ENV_FALLBACKS = {
  ai_provider: 'AI_PROVIDER',
  api_key_deepseek: 'DEEPSEEK_API_KEY',
  api_key_gemini: 'GEMINI_API_KEY',
  api_key_openai: 'OPENAI_API_KEY',
  api_key_openrouter: 'OPENROUTER_API_KEY',
  api_key_groq: 'GROQ_API_KEY',
  api_key_anthropic: 'ANTHROPIC_API_KEY',
  smtp_host: 'SMTP_HOST',
  smtp_port: 'SMTP_PORT',
  smtp_secure: 'SMTP_SECURE',
  smtp_user: 'SMTP_USER',
  smtp_pass: 'SMTP_PASS',
  serpapi_key: 'SERPAPI_KEY',
  rapidapi_jsearch_key: 'RAPIDAPI_JSEARCH_KEY',
  adzuna_app_id: 'ADZUNA_APP_ID',
  adzuna_app_key: 'ADZUNA_APP_KEY',
  jooble_api_key: 'JOOBLE_API_KEY',
  hunter_api_key: 'HUNTER_API_KEY',
  telegram_bot_token: 'TELEGRAM_BOT_TOKEN',
  telegram_chat_id: 'TELEGRAM_CHAT_ID',
  discord_webhook_url: 'DISCORD_WEBHOOK_URL',
};

export const SECRET_SETTING_KEYS = new Set([
  'api_key_deepseek',
  'api_key_gemini',
  'api_key_openai',
  'api_key_openrouter',
  'api_key_groq',
  'api_key_anthropic',
  'api_key_custom',
  'smtp_pass',
  'serpapi_key',
  'rapidapi_jsearch_key',
  'adzuna_app_key',
  'jooble_api_key',
  'hunter_api_key',
  'telegram_bot_token',
  'discord_webhook_url',
]);

export function getSetting(key, defaultValue = '') {
  const row = db.prepare(`SELECT value, is_secret FROM settings WHERE key = ?`).get(key);
  if (row && row.value !== '') {
    return row.is_secret ? decryptSecret(row.value) : row.value;
  }
  const envKey = ENV_FALLBACKS[key];
  if (envKey && process.env[envKey]) {
    return process.env[envKey];
  }
  return defaultValue;
}

export function setSetting(key, value) {
  const isSecret = SECRET_SETTING_KEYS.has(key) ? 1 : 0;
  const valStr = value === null || value === undefined ? '' : String(value).trim();
  const storedValue = isSecret && valStr ? encryptSecret(valStr) : valStr;
  db.prepare(`
    INSERT INTO settings (key, value, is_secret, updated_at)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      is_secret = excluded.is_secret,
      updated_at = datetime('now')
  `).run(key, storedValue, isSecret);
}

export function getPublicSettings() {
  const allKeys = [
    'ai_provider', 'ai_model', 'ai_base_url', 'ai_temperature', 'ai_custom_prompt',
    'api_key_deepseek', 'api_key_gemini', 'api_key_openai', 'api_key_openrouter',
    'api_key_groq', 'api_key_anthropic', 'api_key_custom',
    'smtp_host', 'smtp_port', 'smtp_secure', 'smtp_user', 'smtp_pass', 'smtp_from_name',
    'serpapi_key', 'rapidapi_jsearch_key', 'adzuna_app_id', 'adzuna_app_key',
    'jooble_api_key', 'hunter_api_key',
    'telegram_bot_token', 'telegram_chat_id', 'discord_webhook_url',
  ];

  const result = {};
  const secretStatus = {};
  for (const key of allKeys) {
    const val = getSetting(key, '');
    if (SECRET_SETTING_KEYS.has(key)) {
      result[key] = '';
      secretStatus[key] = {
        configured: Boolean(val),
        masked: val ? maskSecret(val) : '',
      };
    } else {
      result[key] = val;
    }
  }
  return { values: result, secrets: secretStatus };
}

export function getAutomationConfig() {
  const row = db.prepare(`SELECT * FROM automation_config WHERE id = 1`).get();
  return {
    enabled: Boolean(row.enabled),
    mode: row.mode || 'review',
    schedule_type: row.schedule_type || 'weekly_quota',
    interval_minutes: Number(row.interval_minutes) || 60,
    weekly_day: Number(row.weekly_day ?? 1),
    weekly_hour: Number(row.weekly_hour ?? 9),
    weekly_quota: Number(row.weekly_quota) || 4,
    daily_limit: Number(row.daily_limit) || 3,
    weekly_days: safeJsonParse(row.weekly_days_json, [1, 2, 4, 5]),
    custom_cron: row.custom_cron || '0 9 * * 1,2,4,5',
    min_match_score: Number(row.min_match_score ?? 60),
    sources: safeJsonParse(row.sources_json, DEFAULT_SOURCES),
    company_blacklist: safeJsonParse(row.company_blacklist_json, []),
    company_cooldown_days: Number(row.company_cooldown_days ?? 30),
    dry_run: Boolean(row.dry_run),
    auto_find_hr_email: Boolean(row.auto_find_hr_email),
    allow_mx_alias_fallback: Boolean(row.allow_mx_alias_fallback),
    last_run_at: row.last_run_at,
    next_run_at: row.next_run_at,
    updated_at: row.updated_at,
  };
}

export function updateAutomationConfig(patch) {
  const curr = getAutomationConfig();
  const next = { ...curr, ...patch };
  db.prepare(`
    UPDATE automation_config SET
      enabled = ?, mode = ?, schedule_type = ?, interval_minutes = ?,
      weekly_day = ?, weekly_hour = ?, weekly_quota = ?, daily_limit = ?,
      weekly_days_json = ?, custom_cron = ?, min_match_score = ?,
      sources_json = ?, company_blacklist_json = ?, company_cooldown_days = ?,
      dry_run = ?, auto_find_hr_email = ?, allow_mx_alias_fallback = ?,
      last_run_at = ?, next_run_at = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(
    next.enabled ? 1 : 0,
    next.mode,
    next.schedule_type,
    Number(next.interval_minutes) || 60,
    Number(next.weekly_day ?? 1),
    Number(next.weekly_hour ?? 9),
    Math.max(1, Number(next.weekly_quota) || 4),
    Math.max(1, Number(next.daily_limit) || 3),
    JSON.stringify(Array.isArray(next.weekly_days) ? next.weekly_days : [1, 2, 4, 5]),
    next.custom_cron || '0 9 * * 1,2,4,5',
    Math.max(0, Math.min(100, Number(next.min_match_score ?? 60))),
    JSON.stringify(Array.isArray(next.sources) ? next.sources : DEFAULT_SOURCES),
    JSON.stringify(Array.isArray(next.company_blacklist) ? next.company_blacklist : []),
    Math.max(0, Number(next.company_cooldown_days ?? 30)),
    next.dry_run ? 1 : 0,
    next.auto_find_hr_email ? 1 : 0,
    next.allow_mx_alias_fallback ? 1 : 0,
    next.last_run_at || null,
    next.next_run_at || null
  );
  return getAutomationConfig();
}

export function logActivity(stage, message, level = 'info', meta = {}) {
  const info = db.prepare(`
    INSERT INTO activity_logs (level, stage, message, meta_json)
    VALUES (?, ?, ?, ?)
  `).run(level, stage, message, JSON.stringify(meta));
  const row = db.prepare(`SELECT * FROM activity_logs WHERE id = ?`).get(info.lastInsertRowid);
  const formatted = {
    ...row,
    meta: safeJsonParse(row.meta_json, {}),
  };
  broadcastEvent('activity', formatted);
  return formatted;
}

export function formatJobRow(row) {
  if (!row) return null;
  return {
    ...row,
    is_wishlisted: Boolean(row.is_wishlisted),
    wishlist_note: row.wishlist_note || '',
    wishlisted_at: row.wishlisted_at || '',
    requirements: safeJsonParse(row.requirements_json, []),
    tags: safeJsonParse(row.tags_json, []),
    match_reasons: safeJsonParse(row.match_reasons_json, []),
    hr_candidates: safeJsonParse(row.hr_candidates_json, []),
  };
}

export function formatApplicationRow(row) {
  if (!row) return null;
  return {
    ...row,
    use_original_pdf: Boolean(row.use_original_pdf),
    matched_keywords: safeJsonParse(row.matched_keywords_json, []),
    missing_keywords: safeJsonParse(row.missing_keywords_json, []),
    tailor_notes: safeJsonParse(row.tailor_notes_json, []),
    tailored_cv: safeJsonParse(row.tailored_cv_json, {}),
  };
}

export function getWeeklyAndDailyApplicationCounts() {
  const sentThisWeek = db.prepare(`
    SELECT COUNT(*) AS count FROM applications
    WHERE status IN ('sent', 'interview', 'offer')
      AND sent_at IS NOT NULL
      AND datetime(sent_at) >= datetime('now', '-7 days')
  `).get().count;

  const sentToday = db.prepare(`
    SELECT COUNT(*) AS count FROM applications
    WHERE status IN ('sent', 'interview', 'offer')
      AND sent_at IS NOT NULL
      AND date(sent_at) = date('now')
  `).get().count;

  return { sentThisWeek, sentToday };
}
