/**
 * CODED FIT: the store's products as clothes for the 3D bodies.
 *
 * The avatar engine keeps a copy of every product picture and makes each piece ready for every customer's
 * 3D body in the background, so trying something on in My Fit is only a change of clothes.
 * This runs when the server starts and after every change of a product.
 */
const crypto = require('crypto');
const Product = require('../models/Product');
const engine = require('./avatarEngine');
const { garmentDataUrl } = require('./localTryOnService');
const { AppError } = require('../utils/http');

const AREA = { top: 'upper', bottom: 'lower', shoes: 'shoes', cap: 'cap', outfit: 'overall' };
// Raise when the way products are sent changes, so all are sent again.
const VERSION = 1;

/** Which part of the body a product is worn on; '' when it can't be tried on. */
function kindOf(product) {
  const name = String(product.name || '').toLowerCase();
  const slug = (product.category && product.category.slug) || '';
  if (/\b(cap|hat|beanie)\b/.test(name)) return 'cap';
  if (/\b(shoes?|sneakers?|trainers?|boots?|loafers?)\b/.test(name)) return 'shoes';
  if (/trouser|jean|pant|jogger|^denim$|^shorts?$/.test(slug)) return 'bottom';
  if (slug === 'accessories') return '';
  return 'top';
}

/** The product as the engine knows it, or null when it is not sold or can't be worn. `mark` changes with the picture. */
function garmentOf(product) {
  const kind = kindOf(product);
  const image = (product.images || [])[0];
  if (product.status !== 'active' || product.studioType || !kind || !image) return null;
  const area = AREA[kind];
  return { key: `p-${product._id}`, area, title: product.name, image, mark: crypto.createHash('sha1').update(`${VERSION} ${area} ${image}`).digest('hex').slice(0, 16) };
}

const send = async (g, place) => engine.stock(g.key, { garment: await garmentDataUrl(g.image), area: g.area, title: g.title, mark: g.mark, place });

/** Makes sure the engine has this one piece, for somebody who wants it on now. */
async function put(garment) {
  if ((await engine.garments())[garment.key] === garment.mark) return;
  await send(garment, 0).catch(e => {
    throw e.statusCode ? e : new AppError(502, 'The picture of this piece could not be loaded.');
  });
}

/** Brings the engine's shelf in line with these products. Null when the engine is off. */
async function syncGarments(products) {
  let here;
  try {
    here = await engine.garments();
  } catch (e) {
    if (e.extra && e.extra.unavailable) return null;
    throw e;
  }
  const out = { sent: 0, removed: 0, failed: [] };
  const sold = products.map(garmentOf).filter(Boolean);
  for (const [place, g] of sold.entries()) {
    if (here[g.key] === g.mark) continue;
    try {
      await send(g, place);
      out.sent += 1;
    } catch {
      out.failed.push(g.title);
    }
  }
  const keep = new Set(sold.map(g => g.key));
  for (const key of Object.keys(here)) {
    if (keep.has(key)) continue;
    await engine.unstock(key).then(() => { out.removed += 1; }, () => {});
  }
  return out;
}

let running = null;
let again = false;
let timer = null;

async function now() {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      const products = await Product.find({ status: 'active', studioType: { $exists: false } }).sort({ featured: -1, createdAt: -1 }).populate('category', 'slug').lean();
      const r = await syncGarments(products);
      if (r && (r.sent || r.removed || r.failed.length)) console.log(`  3D clothes: ${r.sent} sent, ${r.removed} removed${r.failed.length ? `, not readable: ${r.failed.join(', ')}` : ''}`);
    } while (again);
  })()
    .catch(e => console.error('[avatarStore]', e.message))
    .finally(() => { running = null; });
  return running;
}

/** After a change in the store; several changes in a row make one run. */
function soon() {
  clearTimeout(timer);
  timer = setTimeout(now, 1500);
  timer.unref();
}

/** Also finds an engine that is switched on later than the website. */
function keepInStep() {
  now();
  setInterval(now, 10 * 60 * 1000).unref();
}

module.exports = { AREA, kindOf, garmentOf, put, syncGarments, now, soon, keepInStep };
