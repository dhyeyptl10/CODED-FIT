const rateLimit = require('express-rate-limit');

const crypto = require('node:crypto');
const mongoose = require('mongoose');
const config = require('../config/env');

const limits = mongoose.model('RequestLimit', new mongoose.Schema({
  _id: String, count: Number, until: { type: Date, expires: 0 }
}, { versionKey: false }));

// Each replica uses the same counter. Avoid storing IPs or account identifiers.
function sharedStore(scope, windowMs) {
  const id = value => crypto.createHmac('sha256', config.jwtSecret).update(scope + ':' + value).digest('hex');
  return {
    prefix: scope + ':',
    async increment(value) {
      const now = new Date();
      const fresh = { $lte: [{ $ifNull: ['$until', now] }, now] };
      const row = await limits.collection.findOneAndUpdate({ _id: id(value) }, [{ $set: {
        count: { $cond: [fresh, 1, { $add: ['$count', 1] }] },
        until: { $cond: [fresh, new Date(+now + windowMs), '$until'] }
      } }], { upsert: true, returnDocument: 'after', includeResultMetadata: false });
      return { totalHits: row.count, resetTime: row.until };
    },
    async decrement(value) { await limits.updateOne({ _id: id(value), count: { $gt: 0 } }, { $inc: { count: -1 } }); },
    async resetKey(value) { await limits.deleteOne({ _id: id(value) }); }
  };
}
const make = (scope, windowMs, max, message) =>
  rateLimit({ windowMs, max, ...(config.isProd && { store: sharedStore(scope, windowMs) }),
    standardHeaders: true, legacyHeaders: false, message: { success: false, message } });

module.exports = {
  sharedStore,
  apiLimiter: make('api', 15 * 60 * 1000, 1000, 'Too many requests. Please wait a moment.'),
  authLimiter: make('auth', 15 * 60 * 1000, 30, 'Too many sign-in attempts. Try again in 15 minutes.'),
  resetLimiter: make('reset', 60 * 60 * 1000, 10, 'Too many reset requests. Try again in an hour.'),
  aiLimiter: make('ai', 60 * 1000, 20, 'The assistant is busy. Try again in a moment.'),
  avatarLimiter: make('avatar', 24 * 60 * 60 * 1000, 10, 'You have made several 3D bodies today. Try again tomorrow.'),
  tryOnLimiter: make('tryOn', 60 * 60 * 1000, 30, 'You have made a lot of fittings. Try again later.')
};
