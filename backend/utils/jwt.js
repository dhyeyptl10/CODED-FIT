const jwt = require('jsonwebtoken');
const config = require('../config/env');

/** Session token. `v` is the user's tokenVersion: bumping it revokes every token. */
const generateToken = (user, staffVerified = false) =>
  jwt.sign({ typ: 'session', id: String(user._id), v: user.tokenVersion || 0, staffVerified }, config.jwtSecret, {
    expiresIn: user.role === 'customer' ? config.jwtExpiresIn : '8h',
    algorithm: 'HS256'
  });

const verify = token => {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
};

const verifyToken = token => {
  const d = verify(token);
  return d?.typ === 'session' && /^[a-f0-9]{24}$/i.test(d.id) && Number.isInteger(d.v) ? d : null;
};

/** Short-lived signed token for the hosted Razorpay checkout page. */
const signPaymentToken = payload => jwt.sign({ ...payload, typ: 'pay' }, config.jwtSecret, { expiresIn: '20m', algorithm: 'HS256' });
const verifyPaymentToken = token => {
  const d = verify(token);
  return d && d.typ === 'pay' ? d : null;
};

module.exports = { generateToken, verifyToken, signPaymentToken, verifyPaymentToken };
