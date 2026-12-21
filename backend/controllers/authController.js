const crypto = require('crypto');
const User = require('../models/User');
const config = require('../config/env');
const mail = require('../services/mailService');
const staff = require('../services/staffAccess');
const bcrypt = require('bcryptjs');
const { session, clearCookie } = require('../utils/session');
const { AppError, ah, str } = require('../utils/http');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function checkPassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Use at least 8 characters for your password.';
  if (Buffer.byteLength(pw) > 72) return 'Use a password of at most 72 bytes.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use both letters and numbers in your password.';
  return null;
}

function mobile(v) {
  if (typeof v !== 'string' || v.length > 32) return null;
  return /^(?:\+?91|0)?([6-9]\d{9})$/.exec(v.trim().replace(/[ -]/g, ''))?.[1] || null;
}

async function cleanPhone(v, exclude) {
  if (v == null || (typeof v === 'string' && !v.trim())) return '';
  const phone = mobile(v);
  if (!phone) throw new AppError(400, 'Enter a 10-digit Indian mobile number.');
  if (await User.exists({ phone, ...(exclude && { _id: { $ne: exclude } }) })) {
    throw new AppError(409, 'That mobile number is already in use.');
  }
  return phone;
}

const emailAddress = v => typeof v === 'string' && v.trim().length <= 120 ? v.trim().toLowerCase() : '';
const dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

exports.register = ah(async (req, res) => {
  const name = str(req.body.name, 60);
  const email = emailAddress(req.body.email);
  const { password } = req.body;
  if (name.length < 2) throw new AppError(400, 'Enter your name.');
  if (!EMAIL_RE.test(email)) throw new AppError(400, 'Enter a valid email address.');
  const pwErr = checkPassword(password);
  if (pwErr) throw new AppError(400, pwErr);
  const phone = await cleanPhone(req.body.phone);
  if (await User.exists({ email })) throw new AppError(409, 'An account with this email already exists. Sign in instead.');
  const user = new User({ name, email, phone, role: 'customer' });
  await user.setPassword(password);
  await user.save();
  session(req, res, user, 201);
});

exports.login = ah(async (req, res) => {
  const identifier = req.body.identifier ?? req.body.email ?? req.body.phone;
  const email = emailAddress(identifier);
  const phone = mobile(identifier);
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const filter = phone ? { phone } : EMAIL_RE.test(email) ? { email } : null;
  // Older stores may have duplicate numbers. Never pick one by insertion order.
  const matches = filter ? await User.find(filter).limit(2).select('+passwordHash') : [];
  const user = matches.length === 1 ? matches[0] : null;
  const valid = await bcrypt.compare(password, user?.passwordHash || dummyHash);
  const denied = new AppError(401, 'Check your email or mobile number and password. If your number is shared, use email.');
  if (!user || !valid || !user.isActive) throw denied;
  if (config.staffMfa && (user.role !== 'customer' || user.inviteUntil > new Date())) {
    return res.status(202).json(await staff.begin(user));
  }
  const current = await User.findOneAndUpdate(
    { _id: user._id, ...filter, isActive: true, role: user.role, passwordHash: user.passwordHash, tokenVersion: user.tokenVersion },
    { $set: { lastLoginAt: new Date() } }, { returnDocument: 'after' }
  );
  if (!current) throw denied;
  session(req, res, current);
});

exports.verifyStaff = ah(async (req, res) => {
  const result = await staff.verify(req.body);
  if (!result.user) return res.status(202).json(result);
  session(req, res, result.user, 200, true);
});

/** Ends every session for this account by bumping the token version. */
exports.logout = ah(async (req, res) => {
  clearCookie(req, res);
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
  if (req.body.phone !== undefined && req.body.phone !== user.phone) user.phone = await cleanPhone(req.body.phone, user._id);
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
  const updated = await User.findOneAndUpdate(
    { _id: user._id, tokenVersion: req.user.tokenVersion, isActive: true },
    { $set: { passwordHash: user.passwordHash }, $inc: { tokenVersion: 1 }, $unset: { reset: 1 } }, { returnDocument: 'after' }
  );
  if (!updated) throw new AppError(401, 'Please sign in again.');
  session(req, res, updated, 200, updated.role !== 'customer' && config.staffMfa);
});

const hashCode = code => crypto.createHash('sha256').update(`${code}:${config.jwtSecret}`).digest('hex');

exports.forgotPassword = ah(async (req, res) => {
  const email = emailAddress(req.body.email);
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
    if (!sent) {
      await User.updateOne({ _id: user._id, 'reset.codeHash': hashCode(code) }, { $unset: { reset: 1 } });
      console.warn('[auth] Password reset email unavailable. Check SMTP.');
    }
  }
  // Same response whether or not the account exists.
  res.json({ success: true, message: 'If an account exists for that email, we’ve sent a 6-digit code. It expires in 15 minutes.' });
});

exports.resetPassword = ah(async (req, res) => {
  const email = emailAddress(req.body.email);
  const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
  const pwErr = checkPassword(req.body.password);
  if (pwErr) throw new AppError(400, pwErr);
  const invalid = new AppError(400, 'That code is wrong or has expired. Request a new one.');
  if (!/^\d{6}$/.test(code)) throw invalid;
  // Claim an attempt atomically, then consume exactly this code once.
  const user = await User.findOneAndUpdate(
    { email, isActive: true, 'reset.expiresAt': { $gt: new Date() }, 'reset.attempts': { $lt: 5 } },
    { $inc: { 'reset.attempts': 1 } }
  ).select('+reset.codeHash');
  if (!user?.reset?.codeHash) throw invalid;
  const ok = crypto.timingSafeEqual(Buffer.from(hashCode(code)), Buffer.from(user.reset.codeHash));
  if (!ok) throw invalid;
  await user.setPassword(req.body.password);
  const saved = await User.updateOne(
    { _id: user._id, isActive: true, 'reset.codeHash': user.reset.codeHash, 'reset.expiresAt': { $gt: new Date() } },
    { $set: { passwordHash: user.passwordHash }, $unset: { reset: 1 }, $inc: { tokenVersion: 1 } }
  );
  if (!saved.modifiedCount) throw invalid;
  res.json({ success: true, message: 'Password updated. Sign in with your new password.' });
});

exports.checkPassword = checkPassword;
exports.mobile = mobile;
