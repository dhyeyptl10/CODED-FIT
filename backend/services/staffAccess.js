const crypto = require('node:crypto');
const { TOTP, Secret } = require('otpauth');
const config = require('../config/env');
const User = require('../models/User');
const mail = require('./mailService');
const { AppError } = require('../utils/http');

const digest = value => crypto.createHmac('sha256', config.jwtSecret).update('staff:' + value).digest('hex');
const randomCode = () => String(crypto.randomInt(100000, 1000000));
const denied = () => new AppError(400, 'That code is invalid, expired or already used. Try the next code or sign in again.');
const until = minutes => new Date(Date.now() + minutes * 60000);
const key = () => {
  if (!/^[a-f0-9]{64}$/i.test(config.mfaKey)) throw new AppError(503, 'Staff authentication needs configuration.');
  return Buffer.from(config.mfaKey, 'hex');
};

function seal(secret, id) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(String(id)));
  return Buffer.concat([iv, cipher.update(secret, 'ascii'), cipher.final(), cipher.getAuthTag()]).toString('base64');
}
function open(box, id) {
  const data = Buffer.from(box, 'base64');
  const cipher = crypto.createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(-16));
  cipher.setAAD(Buffer.from(String(id)));
  return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('ascii');
}

// Invitations never carry a session. The recipient must also know their password
// and confirm a fresh authenticator key before the database role changes.
async function invite(id) {
  key();
  const code = randomCode();
  const hash = digest(String(id) + ':' + code);
  const user = await User.findOneAndUpdate({ _id: id, role: 'customer', isActive: true }, {
    $set: { inviteHash: hash, inviteUntil: until(15), inviteAttempts: 0 },
    $unset: { challenge: 1 }
  }, { returnDocument: 'after' });
  if (!user) throw new AppError(409, 'Check the account and try again.');
  const sent = await mail.send({ to: user.email, subject: 'Your CODED FIT manager invitation',
    text: 'Your manager invitation code is ' + code + '. Sign in to CODED FIT within 15 minutes and set up your authenticator. If unexpected, ignore this email. Never share this code.' });
  if (!sent) {
    await User.updateOne({ _id: id, inviteHash: hash }, { $unset: { inviteHash: 1, inviteUntil: 1, inviteAttempts: 1, challenge: 1 } });
    throw new AppError(503, 'Could not deliver the invitation. Check SMTP.');
  }
}

async function begin(user) {
  key();
  const pending = user.role === 'customer';
  const enrolled = await User.exists({ _id: user._id, staffSecret: { $exists: true } });
  const stage = pending ? 'invite' : enrolled ? 'verify' : 'email';
  const token = crypto.randomBytes(32).toString('hex');
  const code = stage === 'email' && randomCode();
  const challenge = { id: digest(token), stage, attempts: 0, version: user.tokenVersion, until: until(5) };
  if (code) challenge.otp = digest(token + code);
  const saved = await User.updateOne({
    _id: user._id, role: user.role, isActive: true, tokenVersion: user.tokenVersion,
    ...(pending && { inviteUntil: { $gt: new Date() }, inviteAttempts: { $lt: 5 } })
  }, { $set: { challenge } });
  if (!saved.matchedCount) throw denied();
  if (code && !await mail.send({ to: user.email, subject: 'Set up CODED FIT staff access',
    text: 'Your staff setup code is ' + code + '. It expires in 5 minutes. Never share it.' })) {
    await User.updateOne({ _id: user._id, 'challenge.id': challenge.id }, { $unset: { challenge: 1 } });
    throw new AppError(503, 'Could not deliver the verification code. Check SMTP.');
  }
  return { stage, challenge: token };
}

async function verify({ challenge: token, code }) {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token) || typeof code !== 'string' || code.length > 32) throw denied();
  const base = { isActive: true, 'challenge.id': digest(token), 'challenge.until': { $gt: new Date() } };
  const user = await User.findOneAndUpdate({ ...base, 'challenge.attempts': { $lt: 5 } },
    { $inc: { 'challenge.attempts': 1 } }).select('+challenge +staffSecret +inviteHash +inviteAttempts');
  const c = user?.challenge;
  if (!c || c.version !== user.tokenVersion) throw denied();
  const pending = user.role === 'customer';
  const guard = { ...base, _id: user._id, tokenVersion: c.version, role: user.role, 'challenge.stage': c.stage };
  if (pending) guard.inviteUntil = { $gt: new Date() };
  if (c.stage === 'invite' || c.stage === 'email') {
    if (pending) {
      if (c.stage !== 'invite' || user.inviteAttempts >= 5 || digest(String(user._id) + ':' + code) !== user.inviteHash) {
        await User.updateOne({ ...guard, inviteAttempts: { $lt: 5 } }, { $inc: { inviteAttempts: 1 } });
        throw denied();
      }
      guard.inviteAttempts = { $lt: 5 };
    } else if (c.stage !== 'email' || digest(token + code) !== c.otp) throw denied();
    const secret = new Secret({ size: 20 }).base32;
    const recovery = Array.from({ length: 6 }, () => crypto.randomBytes(8).toString('hex'));
    const nextToken = crypto.randomBytes(32).toString('hex');
    const saved = await User.updateOne(guard, { $set: { challenge: {
      id: digest(nextToken), stage: 'setup', attempts: 0, version: c.version, until: until(10),
      sealed: seal(secret, user._id), recovery: recovery.map(digest)
    } } });
    if (!saved.matchedCount) throw denied();
    return { stage: 'setup', challenge: nextToken, secret, recovery };
  }

  const update = { $unset: { challenge: 1 }, $set: { lastLoginAt: new Date() } };
  const setup = c.stage === 'setup';
  if (!setup && (pending || c.stage !== 'verify' || !user.staffSecret)) throw denied();
  if (!setup && /^[0-9a-f]{16}$/i.test(code)) {
    guard.recovery = digest(code.toLowerCase());
    update.$pull = { recovery: guard.recovery };
  } else {
    const secret = open(setup ? c.sealed : user.staffSecret, user._id);
    if (!/^\d{6}$/.test(code)) throw denied();
    const totp = new TOTP({ secret, digits: 6, period: 30 });
    const timestamp = Date.now();
    const delta = totp.validate({ token: code, window: 1, timestamp });
    if (delta === null) throw denied();
    const counter = Math.floor(timestamp / 30000) + delta;
    if (!setup) guard.staffCounter = { $lt: counter };
    update.$set.staffCounter = counter;
  }
  if (setup) {
    Object.assign(update.$set, { staffSecret: c.sealed, recovery: c.recovery, role: pending ? 'manager' : user.role });
    update.$inc = { tokenVersion: 1 };
    Object.assign(update.$unset, { inviteUntil: 1, inviteHash: 1, inviteAttempts: 1, reset: 1 });
  }
  const current = await User.findOneAndUpdate(guard, update, { returnDocument: 'after' });
  if (!current) throw denied();
  return { user: current };
}

module.exports = { begin, verify, invite };
