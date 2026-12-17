/**
 * AES-256-GCM encryption for secrets stored in MongoDB (OAuth tokens).
 * Key: TOKEN_ENCRYPTION_KEY (32 bytes, hex or base64). Output format:
 * v1:<iv b64>:<tag b64>:<ciphertext b64>
 */
const crypto = require('crypto');

let cached = null;
function key() {
  if (cached) return cached;
  const raw = process.env.TOKEN_ENCRYPTION_KEY;
  if (raw) {
    const buf = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (buf.length !== 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 32 bytes (64 hex chars or base64).');
    cached = buf;
  } else {
    if (process.env.NODE_ENV === 'production') throw new Error('TOKEN_ENCRYPTION_KEY is required in production.');
    cached = crypto.createHash('sha256').update(`dev-token-key|${process.env.JWT_SECRET || ''}`).digest();
  }
  return cached;
}

function seal(plain) {
  if (plain == null) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}

function open(sealed) {
  if (!sealed) return null;
  const [v, iv, tag, data] = String(sealed).split(':');
  if (v !== 'v1') throw new Error('Unknown secret format.');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}

module.exports = { seal, open, _reset: () => { cached = null; } };
