import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '../..');
const SECRET_FILE = path.join(ROOT_DIR, '.app-secret');

let cachedKey = null;

function getEncryptionKey() {
  if (cachedKey) return cachedKey;

  const envKey = process.env.APP_ENCRYPTION_KEY;
  if (envKey && envKey.trim().length >= 16) {
    cachedKey = crypto.createHash('sha256').update(envKey.trim()).digest();
    return cachedKey;
  }

  let rawSecret;
  if (fs.existsSync(SECRET_FILE)) {
    rawSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    rawSecret = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, rawSecret, { mode: 0o600 });
  }
  cachedKey = crypto.createHash('sha256').update(rawSecret).digest();
  return cachedKey;
}

export function encryptSecret(plainText) {
  if (!plainText) return '';
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(cipherText) {
  if (!cipherText) return '';
  if (!String(cipherText).startsWith('enc:v1:')) return String(cipherText);
  try {
    const [, , ivHex, tagHex, dataHex] = String(cipherText).split(':');
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(plainText) {
  if (!plainText) return '';
  const str = String(plainText);
  if (str.length <= 8) return '••••••••';
  return `${str.slice(0, 4)}••••••${str.slice(-4)}`;
}
