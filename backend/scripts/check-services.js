// Run on the API host after deploying behind HTTPS. Never send a message,
// place an order, run an inference or write to the store during this check.
require('../config/loadEnv');
const { problems } = require('../utils/production');

async function probe(name, operation) {
  try {
    if (!(await operation())) throw new Error();
    console.log('[ok]', name);
    return true;
  } catch {
    // Driver/provider messages can contain connection strings and private URLs.
    console.error('[failed]', name);
    return false;
  }
}

async function checkServices() {
  const errors = problems(process.env);
  if (errors.length) {
    for (const error of errors) console.error('[configuration]', error);
    return false;
  }
  const config = require('../config/env');
  const mongoose = require('mongoose');
  const { verifyTopology, verifyIndexes } = require('../config/db');
  const site = config.clientUrls[0];
  const get = (url, headers) => fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(12000) });
  const checks = [
    probe('Mongo replica set and unique indexes', async () => {
      mongoose.set('autoCreate', false);
      mongoose.set('autoIndex', false);
      require('../models/User');
      require('../models/PaymentEvent');
      require('../models/ReturnRequest');
      try {
        await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000, socketTimeoutMS: 12000 });
        await verifyTopology(mongoose.connection.db);
        await verifyIndexes();
        return true;
      } finally { await mongoose.disconnect(); }
    }),
    probe('ClamAV stream scan', async () => {
      await require('../services/uploadScan').scanUpload(Buffer.from('CODED FIT readiness check'), 5000);
      return true;
    }),
    probe('SMTP TLS and authentication', () => require('../services/mailService').verify()),
    probe('3D avatar service', async () => {
      const shelf = await require('../services/avatarEngine').garments();
      return shelf && typeof shelf === 'object' && !Array.isArray(shelf);
    }),
    probe('HTTPS storefront and security headers', async () => {
      const page = await get(site);
      await page.body?.cancel();
      return page.ok && page.headers.get('content-type')?.includes('text/html') &&
        page.headers.has('strict-transport-security') && page.headers.has('content-security-policy');
    }),
    probe('HTTPS API readiness', async () => {
      const response = await get(site + '/api/ready');
      return response.ok && (await response.json()).ready === true;
    })
  ];
  if (process.env.VTO_PROVIDER === 'local') {
    checks.push(probe('Private FASHN GPU engine', async () => (await require('../services/localTryOnService').health()).ready === true));
  } else console.log('[manual] Verify the configured external fitting service separately.');
  if (config.razorpay.keyId) {
    checks.push(probe('Razorpay read-only authentication', async () => {
      const auth = Buffer.from(config.razorpay.keyId + ':' + config.razorpay.keySecret).toString('base64');
      const response = await get('https://api.razorpay.com/v1/orders?count=1', { Authorization: 'Basic ' + auth });
      await response.body?.cancel();
      return response.ok;
    }));
  } else console.log('[COD only] Online payments disabled.');
  return (await Promise.all(checks)).every(Boolean);
}

if (require.main === module) checkServices().then(ok => { if (!ok) process.exitCode = 1; })
  .catch(() => { console.error('Service verification failed.'); process.exitCode = 1; });
module.exports = { probe };
