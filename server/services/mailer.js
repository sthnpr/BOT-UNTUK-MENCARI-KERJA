import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { getSetting, getProfile } from '../db/database.js';
import { slugifyFilename } from '../utils/text.js';

export function getSmtpConfig(overrides = {}) {
  const host = overrides.smtp_host ?? getSetting('smtp_host', 'smtp.gmail.com');
  const port = Number(overrides.smtp_port ?? getSetting('smtp_port', '465')) || 465;
  const secureRaw = overrides.smtp_secure ?? getSetting('smtp_secure', port === 465 ? 'true' : 'false');
  const secure = secureRaw === true || String(secureRaw) === 'true';
  const user = overrides.smtp_user ?? getSetting('smtp_user', '');
  const pass = overrides.smtp_pass ?? getSetting('smtp_pass', '');
  const fromName = overrides.smtp_from_name ?? getSetting('smtp_from_name', '');

  return {
    host: String(host || '').trim(),
    port,
    secure,
    user: String(user || '').trim(),
    pass: String(pass || '').trim(),
    fromName: String(fromName || '').trim(),
  };
}

export function isSmtpConfigured() {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass);
}

function createTransporter(cfg) {
  if (!cfg.host || !cfg.user || !cfg.pass) {
    throw new Error('Konfigurasi SMTP belum lengkap (Host, Email/User, dan App Password diperlukan).');
  }
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 10000,
  });
}

export async function testSmtpConnection(overrides = {}) {
  const cfg = getSmtpConfig(overrides);
  const transporter = createTransporter(cfg);
  await transporter.verify();

  if (overrides.sendTestEmail) {
    const recipient = overrides.testRecipient || cfg.user;
    const info = await transporter.sendMail({
      from: cfg.fromName ? `"${cfg.fromName}" <${cfg.user}>` : cfg.user,
      to: recipient,
      subject: 'LamarFlow — Tes Koneksi Email SMTP Berhasil',
      text: `Halo!\n\nEmail ini menandakan konfigurasi SMTP di LamarFlow sudah aktif dan siap digunakan untuk mengirim lamaran kerja beserta lampiran CV PDF yang telah dipoles AI.\n\nWaktu: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`,
    });
    return { ok: true, verified: true, testSentTo: recipient, messageId: info.messageId };
  }

  return { ok: true, verified: true, host: cfg.host, user: cfg.user };
}

export async function sendApplicationEmail({ to, subject, body, pdfPath, jobTitle, company }) {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) {
    throw new Error('Alamat email HR tujuan tidak valid.');
  }
  const cfg = getSmtpConfig();
  const profile = getProfile();
  const transporter = createTransporter(cfg);

  const senderName = cfg.fromName || profile.full_name || '';
  const from = senderName ? `"${senderName}" <${cfg.user}>` : cfg.user;

  const attachments = [];
  if (pdfPath && fs.existsSync(pdfPath)) {
    const cleanAttachName = `CV_${slugifyFilename(profile.full_name || 'Applicant')}_${slugifyFilename(jobTitle || company || 'Application')}.pdf`;
    attachments.push({
      filename: cleanAttachName,
      path: path.resolve(pdfPath),
      contentType: 'application/pdf',
    });
  }

  const info = await transporter.sendMail({
    from,
    replyTo: profile.email || cfg.user,
    to: to.trim(),
    subject: subject || `Application - ${jobTitle || 'Job Opening'}`,
    text: body || '',
    attachments,
  });

  return {
    ok: true,
    messageId: info.messageId || '',
    accepted: info.accepted || [],
    attachedCv: attachments[0]?.filename || null,
  };
}
