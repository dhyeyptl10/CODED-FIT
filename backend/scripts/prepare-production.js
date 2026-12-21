// Run once on a new API host. Never overwrite an existing installation's keys.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { secureOrigin } = require('../utils/production');

function prepare(origin, target) {
  if (!secureOrigin(origin) || !target || !path.isAbsolute(target)) {
    throw new Error('Supply the HTTPS shop origin and an absolute destination outside the project.');
  }
  const root = fs.realpathSync(path.resolve(__dirname, '../..'));
  const directory = fs.realpathSync(path.dirname(target));
  const relative = path.relative(root, directory);
  if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)) {
    throw new Error('Store deployment secrets outside the project.');
  }
  const random = bytes => crypto.randomBytes(bytes).toString('hex');
  const file = [
    'NODE_ENV=production', 'PORT=5000', 'BIND_HOST=127.0.0.1', 'TRUSTED_PROXIES=loopback',
    'CLIENT_URL=' + origin, 'PUBLIC_URL=' + origin,
    'JWT_SECRET=' + random(48), 'STAFF_MFA_KEY=' + random(32),
    'MONGODB_URI=', 'SMTP_HOST=', 'SMTP_PORT=587', 'SMTP_USER=', 'SMTP_PASS=', 'MAIL_FROM=',
    'CLAMD_PORT=3310', 'VTO_PROVIDER=local', 'LOCAL_TRYON_URL=http://127.0.0.1:7861',
    'LOCAL_AVATAR_URL=http://127.0.0.1:7870',
    '# Leave all three empty for COD only.',
    'RAZORPAY_KEY_ID=', 'RAZORPAY_KEY_SECRET=', 'RAZORPAY_WEBHOOK_SECRET=', ''
  ].join('\n');
  fs.writeFileSync(target, file, { flag: 'wx', mode: 0o600 });
}

if (require.main === module) {
  try {
    prepare(process.argv[2], process.argv[3]);
    console.log('Created a private API configuration. Fill the empty fields and back up the keys securely.');
  } catch (err) {
    console.error(err.code ? 'Could not create a new file. Check the directory, permissions and existing files.' : err.message);
    process.exitCode = 1;
  }
}
module.exports = { prepare };
