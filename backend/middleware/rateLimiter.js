const rateLimit = require('express-rate-limit');

const make = (windowMs, max, message) =>
  rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message } });

module.exports = {
  apiLimiter: make(15 * 60 * 1000, 1000, 'Too many requests. Please wait a moment.'),
  authLimiter: make(15 * 60 * 1000, 30, 'Too many sign-in attempts. Try again in 15 minutes.'),
  resetLimiter: make(60 * 60 * 1000, 10, 'Too many reset requests. Try again in an hour.'),
  aiLimiter: make(60 * 1000, 20, 'The assistant is busy. Try again in a moment.'),
  tryOnLimiter: make(60 * 60 * 1000, 30, 'You have made a lot of fittings. Try again later.')
};
