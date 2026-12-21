const { verifyToken } = require('../utils/jwt');
const User = require('../models/User');

const { sessionToken } = require('../utils/session');

async function loadUser(token) {
  const decoded = verifyToken(token);
  if (!decoded) return null;
  const user = await User.findById(decoded.id);
  if (!user || !user.isActive) return null;
  if (user.role !== 'customer' && require('../config/env').staffMfa && decoded.staffVerified !== true) return null;
  if ((user.tokenVersion || 0) !== (decoded.v || 0)) return null;
  return user;
}

/** Requires a valid session. Database errors surface as errors, never as a guessed identity. */
const protect = async (req, res, next) => {
  try {
    const token = sessionToken(req);
    if (!token) return res.status(401).json({ success: false, message: 'Please sign in to continue.' });
    const user = await loadUser(token);
    if (!user) return res.status(401).json({ success: false, message: 'Your session has ended. Please sign in again.' });
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
};

const optionalAuth = async (req, res, next) => {
  try {
    const token = sessionToken(req);
    if (token) {
      const user = await loadUser(token);
      if (user) req.user = user;
    }
    next();
  } catch (err) {
    next(err);
  }
};

const adminOnly = (req, res, next) => {
  if (req.user && req.user.role === 'admin') return next();
  return res.status(403).json({ success: false, message: 'Admin access only.' });
};

const staffOnly = (req, res, next) => {
  if (['admin', 'manager'].includes(req.user?.role)) return next();
  return res.status(403).json({ success: false, message: 'Staff access only.' });
};

module.exports = { protect, optionalAuth, adminOnly, staffOnly };
