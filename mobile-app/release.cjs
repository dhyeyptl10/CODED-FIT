// Values with the EXPO_PUBLIC_ prefix can end up in the distributed application.
function checkRelease(env) {
  const site = env.EXPO_PUBLIC_WEB_BASE;
  const api = env.EXPO_PUBLIC_API_BASE;
  const isOrigin = value => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value && !url.hostname.includes('*') &&
        !/^(?:localhost|127\.|10\.0\.2\.2$|\[::1\])/.test(url.hostname);
    } catch { return false; }
  };
  if (!isOrigin(site)) throw new Error('Set EXPO_PUBLIC_WEB_BASE to the exact public HTTPS store origin.');
  if (api && (!api.endsWith('/api') || !isOrigin(api.slice(0, -4)))) {
    throw new Error('Set EXPO_PUBLIC_API_BASE to an HTTPS origin followed by /api or leave it blank.');
  }
  if (Object.keys(env).some(name => name.startsWith('EXPO_PUBLIC_') &&
      /(?:KEY|SECRET|PASS|TOKEN|CREDENTIAL|MONGODB)/i.test(name) && env[name])) {
    throw new Error('Remove credentials from EXPO_PUBLIC_ variables before building.');
  }
}
module.exports = { checkRelease };
