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
// Only trust forwarded addresses from the local Next proxy by default.
app.set('trust proxy', process.env.TRUSTED_PROXIES || 'loopback');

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
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Coded-Fit'],
    maxAge: 600
  })
);

// Razorpay webhook needs the exact raw bytes for its signature check.
app.post('/api/payments/razorpay/webhook', express.raw({ type: 'application/json', limit: '1mb' }), payments.webhook);

app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

// Liveness cannot depend on the database-backed limiter. Coalesce concurrent
// readiness probes so each instance sends at most one scan every two seconds.
app.get('/api/health', (req, res) => res.json({ status: 'online', time: new Date().toISOString() }));
let pendingProbe;
async function ready() {
  const db = require('mongoose').connection;
  try {
    if (db.readyState !== 1) throw new Error();
    await db.db.command({ ping: 1 }, { timeoutMS: 3000 });
    if (config.isProd) await require('./services/uploadScan').scanUpload(Buffer.from('CODED FIT scanner check'), 4000);
    return true;
  } catch { return false; }
}
app.get('/api/ready', async (_req, res) => {
  pendingProbe ??= ready().finally(() => {
    setTimeout(() => { pendingProbe = undefined; }, 2000).unref();
  });
  const available = await pendingProbe;
  res.status(available ? 200 : 503).json({ ready: available });
});
app.use('/api', apiLimiter);
app.use('/api/auth', express.json({ limit: '8kb' }), express.urlencoded({ extended: false, limit: '8kb' }));
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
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

// Never mount the entire customer preview directory as public static storage.
app.get('/uploads/tryon/:name', require('./services/previewLinks').checkPreview, (req, res, next) => {
  res.sendFile(req.params.name, {
    root: path.join(__dirname, 'uploads/tryon'), cacheControl: false, lastModified: false,
    acceptRanges: false, dotfiles: 'deny'
  }, err => { if (err) next(err); });
});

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
