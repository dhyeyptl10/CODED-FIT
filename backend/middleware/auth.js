const { verifyToken } = require('../utils/jwt');
const User = require('../models/User');

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : null;
}

async function loadUser(token) {
  const decoded = verifyToken(token);
  if (!decoded) return null;
  const user = await User.findById(decoded.id);
  if (!user || !user.isActive) return null;
  if ((user.tokenVersion || 0) !== (decoded.v || 0)) return null;
  return user;
}

/** Requires a valid session. Database errors surface as errors, never as a guessed identity. */
const protect = async (req, res, next) => {
  try {
    const token = bearer(req);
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
    const token = bearer(req);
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

module.exports = { protect, optionalAuth, adminOnly };
