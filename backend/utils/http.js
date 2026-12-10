const mongoose = require('mongoose');

class AppError extends Error {
  constructor(statusCode, message, extra) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    this.extra = extra;
  }
}

/** Wrap an async route handler so rejections reach the error middleware. */
const ah = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const escapeRegex = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isId = v => typeof v === 'string' && /^[a-f0-9]{24}$/i.test(v) && mongoose.isValidObjectId(v);

function requireId(v, what = 'item') {
  if (!isId(v)) throw new AppError(404, `That ${what} could not be found.`);
  return v;
}

/** Trimmed string or '' — never trusts non-string input. */
const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const num = v => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : NaN;
};

const bool = v => v === true || v === 'true' || v === '1';

function paging(query, def = 24, max = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(max, Math.max(1, parseInt(query.limit, 10) || def));
  return { page, limit, skip: (page - 1) * limit };
}

const slugify = s =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

const round2 = n => Math.round(n * 100) / 100;

module.exports = { AppError, ah, escapeRegex, isId, requireId, str, num, bool, paging, slugify, round2 };
