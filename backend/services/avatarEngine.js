/**
 * CODED FIT: client for the avatar engine (a 3D body from one photo, and pieces to wear on it).
 *
 * The engine runs next to the graphics card and listens on this computer only,
 * at LOCAL_AVATAR_URL (default http://127.0.0.1:7870). Photos go there and nowhere else.
 */
const { Readable } = require('stream');
const { AppError } = require('../utils/http');

const base = () => (process.env.LOCAL_AVATAR_URL || 'http://127.0.0.1:7870').replace(/\/$/, '');
const OFF = 'The 3D studio is switched off right now. Please try again later.';
const FILE = /^[a-z0-9][a-z0-9-]{0,60}\.(glb|jpg)$/;

async function ask(method, path, body, timeout = 20000) {
  let res;
  try {
    res = await fetch(`${base()}${path}`, {
      method, redirect: 'error',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout)
    });
  } catch {
    throw new AppError(503, OFF, { unavailable: true });
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status === 404) throw new AppError(404, 'Your 3D body was not found. Please make it again.', { gone: true });
  // Its own messages are written for customers; a list is a validation report and is not.
  throw new AppError(res.status >= 500 ? 502 : res.status, typeof data.detail === 'string' ? data.detail : 'The 3D studio could not use that.');
}

const dataUrl = (buffer, mime) => `data:${mime};base64,${buffer.toString('base64')}`;

/** A 3D file or picture as a stream, or null when it is not there. */
async function file(id, name) {
  if (!FILE.test(name)) return null;
  let res;
  try {
    res = await fetch(`${base()}/avatars/${id}/files/${name}`, { redirect: 'error', signal: AbortSignal.timeout(60000) });
  } catch {
    throw new AppError(503, OFF, { unavailable: true });
  }
  if (!res.ok || !res.body) return null;
  return { stream: Readable.fromWeb(res.body), length: res.headers.get('content-length'), type: name.endsWith('.glb') ? 'model/gltf-binary' : 'image/jpeg' };
}

/** Deletes a body with everything in it. Already gone is fine. */
async function remove(id) {
  try {
    await ask('DELETE', `/avatars/${id}`);
  } catch (e) {
    if (!(e.extra && e.extra.gone)) throw e;
  }
}

module.exports = {
  dataUrl,
  file,
  remove,
  create: photo => ask('POST', '/avatars', { photo, consent: true }, 60000),
  status: id => ask('GET', `/avatars/${id}`, null, 5000),
  wear: (id, piece) => ask('POST', `/avatars/${id}/wear`, piece, 60000),
  drop: (id, key) => ask('DELETE', `/avatars/${id}/pieces/${key}`),
  garments: () => ask('GET', '/garments', null, 5000),
  stock: (key, garment) => ask('PUT', `/garments/${key}`, garment, 60000),
  unstock: key => ask('DELETE', `/garments/${key}`)
};
