import express from 'express';
import fs from 'node:fs';
import multer from 'multer';
import path from 'node:path';
import { getUserUploadsDir, getProfile, updateProfile, db, logActivity } from '../db/database.js';
import { extractTextFromCvFile, parseCvTextHeuristically } from '../services/cvParser.js';
import { parseCvWithAiIfConfigured } from '../services/aiService.js';
import { computeJobMatch } from '../utils/text.js';

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, getUserUploadsDir()),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.txt').toLowerCase();
    cb(null, `master_cv_${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 12 * 1024 * 1024 },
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

router.get('/original-pdf', (_req, res) => {
  const prof = getProfile();
  if (!prof.cv_file_path || !fs.existsSync(prof.cv_file_path)) {
    return res.status(404).json({ error: 'File CV asli belum tersedia.' });
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${prof.cv_filename || 'Master_CV.pdf'}"`);
  fs.createReadStream(path.resolve(prof.cv_file_path)).pipe(res);
});

router.put('/', (req, res) => {
  try {
    const updated = updateProfile(req.body || {});
    rescoreAllJobs(updated);
    logActivity('system', `Profil & preferensi target diperbarui (${(updated.target_roles || []).join(', ')}).`, 'info');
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
      return res.status(400).json({ error: 'Teks tidak dapat diekstrak dari file CV (pastikan PDF bukan scan gambar kosong).' });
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
          skills: Array.isArray(aiParsed.skills) && aiParsed.skills.length
            ? [...new Set([...aiParsed.skills, ...(heuristic.skills || [])])]
            : heuristic.skills,
          experience: Array.isArray(aiParsed.experience) && aiParsed.experience.length ? aiParsed.experience : heuristic.experience,
          projects: Array.isArray(aiParsed.projects) && aiParsed.projects.length ? aiParsed.projects : heuristic.projects,
          organizations: Array.isArray(aiParsed.organizations) && aiParsed.organizations.length ? aiParsed.organizations : heuristic.organizations,
          education: Array.isArray(aiParsed.education) && aiParsed.education.length ? aiParsed.education : heuristic.education,
          certifications: Array.isArray(aiParsed.certifications) && aiParsed.certifications.length ? aiParsed.certifications : heuristic.certifications,
          languages: Array.isArray(aiParsed.languages) && aiParsed.languages.length ? aiParsed.languages : heuristic.languages,
        }
      : heuristic;

    const current = getProfile();
    const updated = updateProfile({
      ...mergedParsed,
      location: mergedParsed.location || current.location,
      languages: mergedParsed.languages?.length ? mergedParsed.languages : current.languages,
      raw_cv_text: rawText,
      cv_filename: req.file.originalname,
      cv_file_path: req.file.path,
    });

    rescoreAllJobs(updated);
    logActivity(
      'system',
      `Master CV "${req.file.originalname}" berhasil diunggah utuh (${rawText.length} karakter, ${(updated.experience || []).length} pengalaman, ${(updated.projects || []).length} proyek/riset).`,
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
