const crypto = require('node:crypto');
const config = require('../config/env');
const { AppError } = require('../utils/http');

const file = /^[a-f0-9]{32}\.jpg$/;
const ttl = 5 * 60 * 1000;
const signature = (name, expires) => crypto.createHmac('sha256', config.jwtSecret)
  .update('tryon:' + name + ':' + expires).digest('hex');

// Store the file path. Issue a fresh, short-lived URL after checking job/history ownership.
function previewUrl(raw, now = Date.now()) {
  if (!raw) return raw;
  let path;
  try { path = new URL(raw, 'http://localhost').pathname; } catch { return null; }
  if (!path.startsWith('/uploads/tryon/')) return raw;
  const name = path.slice('/uploads/tryon/'.length);
  if (!file.test(name)) return null;
  const expires = now + ttl;
  return path + '?expires=' + expires + '&sig=' + signature(name, expires);
}

function checkPreview(req, res, next) {
  const { name } = req.params;
  const { expires, sig } = req.query;
  const now = Date.now();
  res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
  if (!file.test(name) || typeof expires !== 'string' || !/^\d{13}$/.test(expires) ||
      Number(expires) <= now || Number(expires) > now + ttl || typeof sig !== 'string' ||
      !/^[a-f0-9]{64}$/.test(sig) || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(signature(name, expires)))) {
    return next(new AppError(404, 'Preview unavailable. Refresh your fittings.'));
  }
  next();
}

module.exports = { previewUrl, checkPreview };
