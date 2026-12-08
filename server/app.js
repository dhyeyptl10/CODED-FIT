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

// Legacy web pages in the repository root. Source folders are never served.
const root = path.join(__dirname, '..');
const blocked = /^\/(server|mobile-app|docs|node_modules|scratch|\.claude|\.git)(\/|$)|^\/package(-lock)?\.json$/i;
app.use((req, res, next) => (blocked.test(req.path) ? res.status(404).end() : next()));
app.use(express.static(root, { dotfiles: 'deny', index: 'index.html' }));
app.get('*', (req, res) => res.sendFile(path.join(root, 'index.html')));

app.use(errorHandler);

module.exports = app;
