const jwt = require('jsonwebtoken');
const config = require('../config/env');

/** Session token. `v` is the user's tokenVersion: bumping it revokes every token. */
const generateToken = user =>
  jwt.sign({ id: String(user._id), v: user.tokenVersion || 0 }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256'
  });

const verifyToken = token => {
  try {
    return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }
};

/** Short-lived signed token for the hosted Razorpay checkout page. */
const signPaymentToken = payload => jwt.sign({ ...payload, typ: 'pay' }, config.jwtSecret, { expiresIn: '20m', algorithm: 'HS256' });
const verifyPaymentToken = token => {
  const d = verifyToken(token);
  return d && d.typ === 'pay' ? d : null;
};

module.exports = { generateToken, verifyToken, signPaymentToken, verifyPaymentToken };
