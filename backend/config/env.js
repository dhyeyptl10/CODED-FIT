require('./loadEnv');
const crypto = require('crypto');

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

// JWT secret: required in production. In development a missing secret gets a
// random per-process value (sessions end on restart) rather than a guessable default.
let jwtSecret = process.env.JWT_SECRET || '';
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProd) throw new Error('JWT_SECRET (32+ characters) must be set in production.');
  jwtSecret = crypto.randomBytes(48).toString('hex');
  console.warn('[env] JWT_SECRET missing or short; using a random secret for this run.');
}

const list = v =>
  String(v || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv,
  isProd,
  staffMfa: isProd || process.env.STAFF_MFA === 'required',
  mfaKey: process.env.STAFF_MFA_KEY || '',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/coded_fit',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Browser origins allowed by CORS. Native apps send no Origin header.
  clientUrls: list(process.env.CLIENT_URL).filter(u => u !== '*'),
  publicUrl: process.env.PUBLIC_URL || '',
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || ''
  },
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || ''
  },
  youcam: {
    apiKey: process.env.YOUCAM_API_KEY || '',
    secretKey: process.env.YOUCAM_SECRET_KEY || '',
    apiBase: process.env.YOUCAM_API_BASE || 'https://yce-api-01.makeupar.com/wow/api/v1'
  },
  ollama: {
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    model: process.env.OLLAMA_MODEL || 'qwen3:8b',
    visionModel: process.env.OLLAMA_VISION_MODEL || 'qwen3-vl:8b'
  },
  store: {
    freeShippingThreshold: 1999,
    shippingFee: 99,
    codLimit: 10000,
    paymentWindowMinutes: 30,
    returnWindowDays: 15
  }
};
