// A deployed process must not import development credentials from a checkout.
const file = process.env.CODED_FIT_ENV_FILE;
if (file || process.env.NODE_ENV !== 'production') {
  const result = require('dotenv').config({ path: file || require('node:path').join(__dirname, '..', '.env') });
  if (file && result.error) throw new Error('Cannot read the configured environment file.');
}
