import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { UPLOADS_DIR, getProfile, updateProfile, db, logActivity } from '../db/database.js';
import { extractTextFromCvFile, parseCvTextHeuristically } from '../services/cvParser.js';
import { parseCvWithAiIfConfigured } from '../services/aiService.js';
import { computeJobMatch } from '../utils/text.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.txt').toLowerCase();
    cb(null, `cv_${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.pdf', '.docx', '.txt', '.md'].includes(ext)) return cb(null, true);
    cb(new Error('Format CV yang didukung: PDF, DOCX, TXT, atau MD.'));
  },
});

function rescoreAllJobs(profile) {
  const jobs = db.prepare(`SELECT id, title, location, work_type, description, tags_json FROM jobs`).all();
  const stmt = db.prepare(`UPDATE jobs SET match_score = ?, match_reasons_json = ? WHERE id = ?`);
  for (const j of jobs) {
    let tags = [];
    try { tags = JSON.parse(j.tags_json || '[]'); } catch { tags = []; }
    const match = computeJobMatch(profile, { ...j, tags });
    stmt.run(match.score, JSON.stringify(match.reasons), j.id);
  }
}

router.get('/', (_req, res) => {
  res.json(getProfile());
});

router.put('/', (req, res) => {
  try {
    const updated = updateProfile(req.body || {});
    rescoreAllJobs(updated);
    logActivity('system', `Profil & preferensi kerja diperbarui (${(updated.target_roles || []).join(', ') || 'belum ada role'}).`, 'info');
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/upload-cv', upload.single('cv'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'File CV tidak ditemukan.' });
    }
    const rawText = await extractTextFromCvFile(req.file.path, req.file.originalname);
    if (!rawText || rawText.length < 20) {
      return res.status(400).json({ error: 'Teks tidak dapat diekstrak dari file CV (pastikan PDF bukan hasil scan gambar kosong).' });
    }

    const heuristic = parseCvTextHeuristically(rawText);
    const aiParsed = await parseCvWithAiIfConfigured(rawText);
    const mergedParsed = aiParsed
      ? {
          full_name: aiParsed.full_name || heuristic.full_name,
          email: aiParsed.email || heuristic.email,
          phone: aiParsed.phone || heuristic.phone,
          location: aiParsed.location || undefined,
          linkedin_url: aiParsed.linkedin_url || heuristic.linkedin_url,
          github_url: aiParsed.github_url || heuristic.github_url,
          portfolio_url: aiParsed.portfolio_url || heuristic.portfolio_url,
          headline: aiParsed.headline || heuristic.headline,
          summary: aiParsed.summary || heuristic.summary,
          skills: Array.isArray(aiParsed.skills) && aiParsed.skills.length ? aiParsed.skills : heuristic.skills,
          experience: Array.isArray(aiParsed.experience) && aiParsed.experience.length ? aiParsed.experience : heuristic.experience,
          education: Array.isArray(aiParsed.education) && aiParsed.education.length ? aiParsed.education : heuristic.education,
          certifications: Array.isArray(aiParsed.certifications) ? aiParsed.certifications : [],
          languages: Array.isArray(aiParsed.languages) && aiParsed.languages.length ? aiParsed.languages : undefined,
        }
      : heuristic;

    const current = getProfile();
    const updated = updateProfile({
      ...mergedParsed,
      location: mergedParsed.location || current.location,
      languages: mergedParsed.languages || current.languages,
      raw_cv_text: rawText,
      cv_filename: req.file.originalname,
    });

    rescoreAllJobs(updated);
    logActivity(
      'system',
      `CV "${req.file.originalname}" berhasil diunggah & diparsing (${updated.skills.length} skill terdeteksi${aiParsed ? ' via AI' : ' secara lokal'}).`,
      'success'
    );

    res.json({
      profile: updated,
      parsedBy: aiParsed ? 'ai' : 'heuristic',
      extractedChars: rawText.length,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/parse-text', async (req, res) => {
  try {
    const rawText = String(req.body?.raw_cv_text || '').trim();
    if (rawText.length < 20) {
      return res.status(400).json({ error: 'Tempel minimal 20 karakter teks CV Anda.' });
    }
    const heuristic = parseCvTextHeuristically(rawText);
    const aiParsed = await parseCvWithAiIfConfigured(rawText);
    const merged = aiParsed ? { ...heuristic, ...aiParsed } : heuristic;
    const current = getProfile();
    const updated = updateProfile({
      ...merged,
      location: merged.location || current.location,
      languages: merged.languages?.length ? merged.languages : current.languages,
      raw_cv_text: rawText,
      cv_filename: current.cv_filename || 'pasted-cv.txt',
    });
    rescoreAllJobs(updated);
    res.json({ profile: updated, parsedBy: aiParsed ? 'ai' : 'heuristic' });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
