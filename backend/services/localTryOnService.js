/**
 * CODED FIT — local GPU try-on provider (VTO_PROVIDER=local).
 *
 * Talks to the private cfvton service on this computer's GPU.
 * The person photo is sent in memory only; the finished preview is written to
 * uploads/tryon/<random>.jpg and served at /uploads/tryon/. Previews are
 * deleted after RESULT_TTL_MS.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BASE = (process.env.LOCAL_TRYON_URL || 'http://127.0.0.1:7861').replace(/\/$/, '');
const RESULT_DIR = path.join(__dirname, '..', 'uploads', 'tryon');
const FRONTEND_PUBLIC = path.join(__dirname, '..', '..', 'frontend', 'public');
const RESULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 4 * 60 * 1000;

const AREA_BY_GARMENT = { top: 'upper', jacket: 'upper', bottom: 'lower', dress: 'overall' };
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

fs.mkdirSync(RESULT_DIR, { recursive: true });

const sweeper = setInterval(() => {
  fs.readdir(RESULT_DIR, (err, files) => {
    if (err) return;
    for (const f of files) {
      const p = path.join(RESULT_DIR, f);
      fs.stat(p, (e, s) => { if (!e && Date.now() - s.mtimeMs > RESULT_TTL_MS) fs.unlink(p, () => {}); });
    }
  });
}, 60 * 60 * 1000);
if (sweeper.unref) sweeper.unref();

async function health() {
  try {
    const res = await fetch(`${BASE}/health`, { redirect: 'error', signal: AbortSignal.timeout(3000) });
    if (!res.ok) return { ready: false, error: `HTTP ${res.status}` };
    const status = await res.json();
    if (process.env.NODE_ENV === 'production' && status.ready && (status.engine !== 'cfvton' ||
        status.baseModel !== 'fashn-vton-1.5' || !status.gpu || !status.model || /catvton/i.test(status.model))) {
      return { ready: false, error: 'Review the configured fit engine.' };
    }
    return status;
  } catch (e) {
    return { ready: false, error: 'The local try-on server is not running.' };
  }
}

/** Product images are site paths like /images/catalog/x.jpg; read them from the website's public folder. */
async function garmentDataUrl(garment) {
  if (garment.startsWith('data:')) return garment;
  let pathname = garment;
  try { pathname = new URL(garment).pathname; } catch (e) { /* already a path */ }
  const media = pathname.startsWith('/uploads/media/');
  const root = media ? path.join(__dirname, '..', 'uploads', 'media') : FRONTEND_PUBLIC;
  const local = path.join(root, decodeURIComponent(media ? pathname.slice('/uploads/media/'.length) : pathname));
  if (local.startsWith(root + path.sep) && MIME[path.extname(local).toLowerCase()] && fs.existsSync(local)) {
    return `data:${MIME[path.extname(local).toLowerCase()]};base64,${(await fs.promises.readFile(local)).toString('base64')}`;
  }
  // Missing local files must not turn an inbound Host header into a fetch target.
  const origins = (process.env.GARMENT_IMAGE_ORIGINS || '').split(',').map(s => s.trim());
  if (!/^https:\/\//i.test(garment) || !origins.includes(new URL(garment).origin)) throw new Error('Garment image not found.');
  const res = await fetch(garment, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/^image\/(jpeg|png|webp)/.test(type)) throw new Error('Garment image could not be loaded.');
  return `data:${type.split(';')[0]};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
}

async function executeTryOn({ modelImageBase64, garmentImageUrl, garmentType }) {
  const area = AREA_BY_GARMENT[garmentType];
  if (!area) return { success: false, message: 'This kind of piece can’t be previewed on a photo yet.' };

  const res = await fetch(`${BASE}/tryon`, {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ person: modelImageBase64, garment: await garmentDataUrl(garmentImageUrl), area }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.image !== 'string' || !data.image.startsWith('data:image/jpeg;base64,')) {
    return { success: false, message: data.detail || 'The fitting could not be made. Try a clearer, front-facing photo.' };
  }

  const name = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  fs.writeFileSync(path.join(RESULT_DIR, name), Buffer.from(data.image.split(',')[1], 'base64'));
  return {
    success: true,
    resultImageUrl: `/uploads/tryon/${name}`,
    message: `Preview made in ${data.seconds}s`
  };
}

module.exports = { health, executeTryOn, garmentDataUrl, AREA_BY_GARMENT };
