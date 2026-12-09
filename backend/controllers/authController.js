const crypto = require('crypto');
const User = require('../models/User');
const config = require('../config/env');
const mail = require('../services/mailService');
const { generateToken } = require('../utils/jwt');
const { AppError, ah, str } = require('../utils/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters for your password.';
  if (pw.length > 128) return 'That password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use both letters and numbers in your password.';
  return null;
}

function cleanPhone(v) {
  const digits = String(v || '').replace(/\D/g, '');
  if (!digits) return '';
  const ten = digits.slice(-10);
  if (ten.length !== 10 || !/^[6-9]/.test(ten)) throw new AppError(400, 'Enter a 10-digit Indian mobile number.');
  return ten;
}

const session = (res, user, status = 200) => res.status(status).json({ success: true, token: generateToken(user), user: user.toPublic() });

exports.register = ah(async (req, res) => {
  const name = str(req.body.name, 60);
  const email = str(req.body.email, 120).toLowerCase();
  const { password } = req.body;
  if (name.length < 2) throw new AppError(400, 'Enter your name.');
  if (!EMAIL_RE.test(email)) throw new AppError(400, 'Enter a valid email address.');
  const pwErr = checkPassword(password);
  if (pwErr) throw new AppError(400, pwErr);
  const phone = cleanPhone(req.body.phone);
  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists. Sign in instead.');
  const user = new User({ name, email, phone, role: 'customer' });
  await user.setPassword(password);
  await user.save();
  session(res, user, 201);
});

exports.login = ah(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const user = email ? await User.findOne({ email }).select('+passwordHash') : null;
  // Same answer for unknown email and wrong password.
  if (!user || !(await user.checkPassword(password))) throw new AppError(401, 'That email and password don’t match.');
  if (!user.isActive) throw new AppError(403, 'This account has been suspended. Contact support for help.');
  user.lastLoginAt = new Date();
  await user.save();
  session(res, user);
});

/** Ends every session for this account by bumping the token version. */
exports.logout = ah(async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
  res.json({ success: true });
});

exports.me = ah(async (req, res) => res.json({ success: true, user: req.user.toPublic() }));

exports.updateMe = ah(async (req, res) => {
  const user = req.user;
  if (req.body.name !== undefined) {
    const name = str(req.body.name, 60);
    if (name.length < 2) throw new AppError(400, 'Enter your name.');
    user.name = name;
  }
  if (req.body.phone !== undefined) user.phone = cleanPhone(req.body.phone);
  if (req.body.gender !== undefined) {
    if (!['', 'men', 'women', 'other'].includes(req.body.gender)) throw new AppError(400, 'Choose a valid option.');
    user.gender = req.body.gender;
  }
  await user.save();
  res.json({ success: true, user: user.toPublic() });
});

exports.changePassword = ah(async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await user.checkPassword(String(req.body.currentPassword || '')))) throw new AppError(400, 'Your current password is incorrect.');
  const pwErr = checkPassword(req.body.newPassword);
  if (pwErr) throw new AppError(400, pwErr);
  await user.setPassword(req.body.newPassword);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  session(res, user);
});

const hashCode = code => crypto.createHash('sha256').update(`${code}:${config.jwtSecret}`).digest('hex');

exports.forgotPassword = ah(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new AppError(400, 'Enter a valid email address.');
  const user = await User.findOne({ email, isActive: true });
  if (user) {
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    user.reset = { codeHash: hashCode(code), expiresAt: new Date(Date.now() + 15 * 60 * 1000), attempts: 0 };
    await user.save();
    const sent = await mail.send({
      to: user.email,
      subject: 'Your CODED FIT reset code',
      text: `Your code to reset your CODED FIT password is ${code}. It expires in 15 minutes. If you didn't ask for this, you can ignore this email.`
    });
    if (!sent && !config.isProd) console.log(`[dev] Password reset code for ${user.email}: ${code} (SMTP is not configured)`);
    if (!sent && config.isProd) console.error('[auth] reset code could not be emailed: SMTP is not configured');
  }
  // Same response whether or not the account exists.
  res.json({ success: true, message: 'If an account exists for that email, we’ve sent a 6-digit code. It expires in 15 minutes.' });
});

exports.resetPassword = ah(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  const code = str(req.body.code, 6);
  const pwErr = checkPassword(req.body.password);
  if (pwErr) throw new AppError(400, pwErr);
  const user = await User.findOne({ email }).select('+reset.codeHash +reset.expiresAt +reset.attempts');
  const invalid = new AppError(400, 'That code is wrong or has expired. Request a new one.');
  if (!user || !user.reset?.codeHash || !user.reset.expiresAt || user.reset.expiresAt < new Date()) throw invalid;
  if ((user.reset.attempts || 0) >= 5) throw new AppError(429, 'Too many wrong codes. Request a new one.');
  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(user.reset.codeHash));
  if (!ok) {
    user.reset.attempts = (user.reset.attempts || 0) + 1;
    await user.save();
    throw invalid;
  }
  await user.setPassword(req.body.password);
  user.reset = { codeHash: undefined, expiresAt: undefined, attempts: 0 };
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
});

exports.checkPassword = checkPassword;
