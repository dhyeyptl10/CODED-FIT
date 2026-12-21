const config = require('../config/env');
const { generateToken, verifyToken } = require('./jwt');

// Only the web API client sends this non-simple header. Cross-origin JavaScript
// must pass our CORS preflight. Plain forms and image requests cannot supply it.
const isWeb = req => req.get('X-Coded-Fit') === 'web';
const name = config.isProd ? '__Host-cf_session' : 'cf_session';
const options = { httpOnly: true, secure: config.isProd, sameSite: 'strict', path: '/' };

function sessionToken(req) {
  if (isWeb(req)) {
    const cookie = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
    return cookie?.slice(name.length + 1);
  }
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

function session(req, res, user, status = 200, staffVerified = false) {
  const token = generateToken(user, staffVerified);
  const body = { success: true, user: user.toPublic() };
  if (isWeb(req)) {
    res.cookie(name, token, { ...options, expires: new Date(verifyToken(token).exp * 1000) });
  } else {
    body.token = token; // Native API clients keep bearer tokens in secure storage.
  }
  res.status(status).json(body);
}

function clearCookie(req, res) {
  if (isWeb(req)) res.clearCookie(name, options);
}

module.exports = { session, sessionToken, clearCookie };
