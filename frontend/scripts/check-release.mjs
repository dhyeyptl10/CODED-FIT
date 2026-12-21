import nextEnv from '@next/env';
import production from '../../backend/utils/production.js';

const { secureOrigin } = production;
nextEnv.loadEnvConfig(process.cwd(), false);
const { SITE_URL, API_ORIGIN, NEXT_PUBLIC_API_URL } = process.env;
if (!secureOrigin(SITE_URL) || /^(localhost|127\.|\[::1\])/.test(new URL(SITE_URL).hostname)) {
  throw new Error('Set SITE_URL to the public HTTPS store origin before building.');
}
if (!secureOrigin(API_ORIGIN) && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(API_ORIGIN || '')) {
  throw new Error('Set API_ORIGIN to the private loopback API or an HTTPS origin.');
}
if (NEXT_PUBLIC_API_URL && NEXT_PUBLIC_API_URL !== '/api' && NEXT_PUBLIC_API_URL !== SITE_URL + '/api') {
  throw new Error('Use the same-origin /api proxy for this release.');
}
if (Object.keys(process.env).some(name => name.startsWith('NEXT_PUBLIC_') &&
    /(?:SECRET|PASS|TOKEN|CREDENTIAL|MONGODB|MFA_KEY|YOUCAM_API_KEY)/i.test(name) && process.env[name])) {
  throw new Error('Remove credentials from NEXT_PUBLIC_ variables.');
}
