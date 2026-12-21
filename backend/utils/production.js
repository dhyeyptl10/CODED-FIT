const secureOrigin = value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value && !url.hostname.includes('*');
  } catch { return false; }
};

function privateService(value) {
  try {
    const url = new URL(value);
    return url.origin === value && !url.hostname.includes('*') &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)));
  } catch { return false; }
}

function problems(env) {
  const errors = [];
  const need = (test, hint) => { if (!test) errors.push(hint); };
  const strong = s => typeof s === 'string' && s.length >= 32 && new Set(s).size >= 12 && !/replace_with|change_me|dummy/i.test(s);
  need(env.NODE_ENV === 'production', 'Set NODE_ENV=production on the API host.');
  need(/^mongodb(\+srv)?:\/\/[^/?\s]+\/[^/?\s]+(?:\?.*)?$/.test(env.MONGODB_URI || '') &&
    !/[?&](?:(?:tls|ssl)=false|(?:tlsInsecure|tlsAllowInvalidCertificates|tlsAllowInvalidHostnames)=true)(?:&|$)/i.test(env.MONGODB_URI),
    'Set MONGODB_URI with a database name on a replica set or sharded cluster. Keep TLS verification enabled.');
  need(strong(env.JWT_SECRET), 'Set a random JWT_SECRET of 32+ characters.');
  need(strong(env.STAFF_MFA_KEY) && /^[0-9a-f]{64}$/i.test(env.STAFF_MFA_KEY) && env.STAFF_MFA_KEY !== env.JWT_SECRET,
    'Provide a separate STAFF_MFA_KEY with 32 random bytes encoded in hex.');
  need((env.CLIENT_URL || '').split(',').every(s => secureOrigin(s.trim())), 'Set CLIENT_URL to exact HTTPS origins without trailing slashes.');
  if (env.PUBLIC_URL) need(secureOrigin(env.PUBLIC_URL), 'Use an HTTPS origin for PUBLIC_URL.');
  need(env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'Enable TLS certificate validation.');
  need(!/(^|,)\s*(?:true|0\.0\.0\.0\/0|::\/0|\*)\s*(,|$)/i.test(env.TRUSTED_PROXIES || ''), 'Limit TRUSTED_PROXIES to the actual reverse proxies.');
  const port = Number(env.CLAMD_PORT);
  need(Number.isInteger(port) && port > 0 && port <= 65535, 'Set CLAMD_PORT for the local antivirus daemon.');
  const smtpPort = Number(env.SMTP_PORT || 587);
  need(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && /^[^\r\n]+@[^\r\n]+$/.test(env.MAIL_FROM || '') &&
    Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort <= 65535,
    'Configure SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM for staff verification and password resets.');
  if (env.RAZORPAY_KEY_ID || env.RAZORPAY_KEY_SECRET || env.RAZORPAY_WEBHOOK_SECRET) {
    need(/^rzp_live_/.test(env.RAZORPAY_KEY_ID || '') && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET,
      'Configure the complete live Razorpay key pair and webhook secret, or leave all three blank for COD only.');
  }
  need(!env.BOOTSTRAP_ADMIN_PASSWORD && !env.SEED_ADMIN_PASSWORD && !env.SEED_CUSTOMER_PASSWORD,
    'Remove seed and bootstrap credentials before running the web service.');
  need(['local', 'youcam'].includes(env.VTO_PROVIDER), 'Select the production fitting provider with VTO_PROVIDER.');
  if (env.VTO_PROVIDER === 'local') {
    need(privateService(env.LOCAL_TRYON_URL) && !/:7860$/.test(env.LOCAL_TRYON_URL),
      'Set LOCAL_TRYON_URL to the private fit engine on loopback (port 7861) or an internal HTTPS origin.');
  } else if (env.VTO_PROVIDER === 'youcam') {
    need(env.YOUCAM_API_KEY?.startsWith('sk-') && env.YOUCAM_SECRET_KEY &&
      (!env.YOUCAM_API_BASE || /^https:\/\/[^/@\s]+\//.test(env.YOUCAM_API_BASE)),
      'Set server-side YouCam credentials and its HTTPS endpoint.');
  }
  if (env.LOCAL_AVATAR_URL) need(privateService(env.LOCAL_AVATAR_URL), 'Use loopback or private HTTPS for LOCAL_AVATAR_URL.');
  if (env.GARMENT_IMAGE_ORIGINS) need(env.GARMENT_IMAGE_ORIGINS.split(',').every(s => secureOrigin(s.trim())),
    'Use exact HTTPS origins for GARMENT_IMAGE_ORIGINS.');
  return errors;
}

function enforce(env) {
  const errors = problems(env);
  if (errors.length) throw new Error('Production configuration incomplete.\n' + errors.join('\n'));
}
module.exports = { problems, enforce, secureOrigin };
