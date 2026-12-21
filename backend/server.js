const app = require('./app');
const connectDB = require('./config/db');
const config = require('./config/env');
const razorpay = require('./services/razorpayService');
const mail = require('./services/mailService');
const { startExpiryJob } = require('./services/orderService');
const avatarStore = require('./services/avatarStore');

async function start() {
  await connectDB();
  if (config.isProd) await require('./services/uploadScan').scanUpload(Buffer.from('CODED FIT scanner check'));
  app.listen(config.port, process.env.BIND_HOST || (config.isProd ? '127.0.0.1' : undefined), () => {
    console.log(`CODED FIT API on http://localhost:${config.port}/api (${config.nodeEnv})`);
    console.log(`  Razorpay: ${razorpay.isConfigured() ? `configured (${razorpay.mode()} mode)` : 'not configured, online payments off'}`);
    console.log(`  Razorpay webhook: ${razorpay.webhookConfigured() ? 'configured' : 'not configured'}`);
    console.log(`  Email (SMTP): ${mail.isConfigured() ? 'configured' : 'not configured'}`);
  });
  startExpiryJob();
  avatarStore.keepInStep();
}
start().catch(err => {
  console.error('[startup]', err.isOperational || err.message.startsWith('Production configuration') ? err.message : err.name);
  process.exit(1);
});

process.on('unhandledRejection', err => console.error('[unhandledRejection]', err?.name));
