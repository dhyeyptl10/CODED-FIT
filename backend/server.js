const app = require('./app');
const connectDB = require('./config/db');
const config = require('./config/env');
const razorpay = require('./services/razorpayService');
const mail = require('./services/mailService');
const { startExpiryJob } = require('./services/orderService');
const avatarStore = require('./services/avatarStore');

connectDB().then(() => {
  app.listen(config.port, () => {
    console.log(`CODED FIT API on http://localhost:${config.port}/api (${config.nodeEnv})`);
    console.log(`  Razorpay: ${razorpay.isConfigured() ? `configured (${razorpay.mode()} mode)` : 'not configured, online payments off'}`);
    console.log(`  Razorpay webhook: ${razorpay.webhookConfigured() ? 'configured' : 'not configured'}`);
    console.log(`  Email (SMTP): ${mail.isConfigured() ? 'configured' : 'not configured'}`);
  });
  startExpiryJob();
  avatarStore.keepInStep();
});

process.on('unhandledRejection', err => console.error('[unhandledRejection]', err && err.message));
