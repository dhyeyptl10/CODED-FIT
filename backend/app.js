const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const { apiLimiter } = require('./middleware/rateLimiter');
const errorHandler = require('./middleware/errorHandler');
const routes = require('./routes');
const payments = require('./controllers/paymentController');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false, // the legacy web pages load scripts and fonts from CDNs
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);

// CORS: explicit origins from CLIENT_URL, plus localhost during development.
// Requests without an Origin (the native app, curl, Razorpay webhooks) are allowed.
const devOrigin = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.0\.2\.2|192\.168\.\d+\.\d+)(:\d+)?$/;
app.use(
  cors({
    origin(origin, cb) {
      if (!origin || config.clientUrls.includes(origin) || (!config.isProd && devOrigin.test(origin))) return cb(null, true);
      cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600
  })
);

// Razorpay webhook needs the exact raw bytes for its signature check.
app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json', limit: '1mb' }), payments.webhook);

// 12 MB covers a base64 try-on photo; everything else is far smaller.
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

app.use('/api', apiLimiter);
app.get('/api/health', (req, res) => res.json({ status: 'online', time: new Date().toISOString() }));
app.use('/api', routes);
app.use('/api', (req, res) => res.status(404).json({ success: false, message: 'Not found.' }));

// Uploaded product media. Try-on photos are never kept here.
app.use(
  '/uploads/media',
  express.static(path.join(__dirname, 'uploads/media'), {
    fallthrough: false,
    setHeaders: res => res.set('X-Content-Type-Options', 'nosniff')
  })
);

// Finished try-on previews: random 32-character names, deleted after 7 days.
app.use(
  '/uploads/tryon',
  express.static(path.join(__dirname, 'uploads/tryon'), {
    fallthrough: false,
    setHeaders: res => res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=86400' })
  })
);

// The shop's own pictures (catalog photos, studio blanks) for the mobile app, which has no web server of its own.
// The website serves the same files from /frontend/public.
app.use(
  '/images',
  express.static(path.join(__dirname, '..', 'frontend', 'public', 'images'), {
    fallthrough: false,
    maxAge: '7d',
    setHeaders: res => res.set('X-Content-Type-Options', 'nosniff')
  })
);

// The website is the Next.js app in /frontend; this server only answers the API and media.
app.use((req, res) => res.status(404).json({ success: false, message: 'Not found.' }));

app.use(errorHandler);

module.exports = app;
