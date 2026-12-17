/**
 * "Design from scratch": which parts a garment can have, what the work costs, and a clean copy of what the browser sent.
 * The browser shows the same lists and prices (frontend/lib/designer/parts.ts); tests/garmentDesign.test.js keeps the two equal.
 */
const { AppError, str, num } = require('../utils/http');

// Finishing: buttons, zip, cords and thread.
const BUTTONS = ['matching', 'matte', 'pearl', 'horn', 'brass', 'wood'];
const ZIPS = ['matching', 'silver', 'black', 'brass'];
const CORDS = ['flat', 'round', 'none'];
const STITCHES = ['tone', 'contrast', 'double'];
const OPTIONS = {
  top: {
    body: ['fitted', 'straight', 'loose', 'flared'],
    length: ['crop', 'waist', 'hip', 'thigh', 'knee', 'calf'],
    neck: ['round', 'v', 'deep', 'square', 'boat', 'high', 'shirt', 'band', 'hood'],
    sleeve: ['none', 'cap', 'short', 'elbow', 'quarter', 'long'],
    sleeveShape: ['straight', 'loose', 'puff', 'bell'],
    cuff: ['plain', 'ribbed', 'button'],
    front: ['closed', 'placket', 'buttons', 'zip'],
    hem: ['straight', 'curved', 'slits', 'ribbed'],
    pocket: ['none', 'chest', 'sides', 'pouch'],
    button: BUTTONS,
    zipper: ZIPS,
    cord: CORDS,
    stitch: STITCHES
  },
  dress: {
    body: ['fitted', 'straight', 'loose', 'flared'],
    length: ['thigh', 'knee', 'calf', 'ankle'],
    neck: ['round', 'v', 'deep', 'square', 'boat', 'high', 'shirt', 'band'],
    sleeve: ['none', 'cap', 'short', 'elbow', 'quarter', 'long'],
    sleeveShape: ['straight', 'loose', 'puff', 'bell'],
    cuff: ['plain', 'button'],
    front: ['closed', 'placket', 'buttons'],
    hem: ['straight', 'slits'],
    waist: ['none', 'seam', 'belt'],
    pocket: ['none', 'sides'],
    button: BUTTONS,
    stitch: STITCHES
  },
  trousers: {
    body: ['slim', 'straight', 'wide', 'flared'],
    length: ['short', 'knee', 'calf', 'ankle'],
    waist: ['band', 'elastic', 'drawstring'],
    hem: ['straight', 'turned', 'ribbed'],
    pocket: ['none', 'sides', 'cargo'],
    button: BUTTONS,
    zipper: ZIPS,
    cord: CORDS,
    stitch: STITCHES
  },
  skirt: {
    body: ['straight', 'flared', 'pleated'],
    length: ['thigh', 'knee', 'calf', 'ankle'],
    waist: ['band', 'elastic', 'drawstring'],
    hem: ['straight', 'slits'],
    pocket: ['none', 'sides'],
    button: BUTTONS,
    zipper: ZIPS,
    cord: CORDS,
    stitch: STITCHES
  }
};
const PARTS = ['body', 'length', 'neck', 'sleeve', 'sleeveShape', 'cuff', 'front', 'hem', 'pocket', 'waist', 'button', 'zipper', 'cord', 'stitch'];
const PLAIN = { body: 'straight', length: 'hip', neck: 'round', sleeve: 'short', sleeveShape: 'straight', cuff: 'plain', front: 'closed', hem: 'straight', pocket: 'none', waist: 'none', button: 'matching', zipper: 'matching', cord: 'flat', stitch: 'tone' };
const PATTERNS = ['plain', 'stripes', 'pinstripe', 'checks', 'gingham', 'dots', 'block', 'ombre', 'floral', 'own'];

/** The plain studio garment each kind is priced from, and what the extra work costs, in rupees. Change a price here and in parts.ts. */
const PRICES = {
  base: { top: 'tee', dress: 'tee', trousers: 'jogger', skirt: 'jogger' },
  kind: { dress: 700 },
  neck: { high: 100, shirt: 200, band: 200, hood: 500 },
  sleeve: { quarter: 150, long: 200 },
  sleeveShape: { puff: 150, bell: 150 },
  front: { placket: 150, buttons: 300, zip: 300 },
  length: { thigh: 200, knee: 300, calf: 450, ankle: 550 },
  body: { flared: 250, pleated: 350 },
  pocket: { chest: 100, sides: 150, pouch: 200, cargo: 250 },
  pattern: { own: 400 },
  button: { pearl: 200, horn: 150, brass: 100, wood: 100 },
  zipper: { silver: 150, black: 150, brass: 150 },
  stitch: { contrast: 100, double: 150 },
  printedSide: 199
};

const HEX = /^#[0-9a-f]{6}$/i;
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const FONTS = ['sans-serif', 'serif', 'monospace'];
const between = (v, lo, hi, d) => {
  const x = num(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const picture = (v, most = 750000) => {
  if (typeof v !== 'string' || v.length >= most || !IMAGE.test(v)) throw new AppError(400, 'A picture must be a PNG, JPG or WebP image under 5 MB.');
  return v;
};

/** The design as it may be kept: known parts, real colours, small pictures, and nothing else. */
function clean(b) {
  const given = (b && b.parts) || {}, options = Object.hasOwn(OPTIONS, given.kind) ? OPTIONS[given.kind] : null;
  if (!options) throw new AppError(400, 'Choose a garment to start from.');
  const parts = { kind: given.kind, cut: given.cut === 'women' ? 'women' : 'men' };
  for (const p of PARTS) {
    const list = options[p];
    // A part this garment does not have (cuffs on a skirt) keeps its plain word, so old designs open again as they were.
    if (!list) parts[p] = PLAIN[p];
    else parts[p] = list.includes(given[p]) ? given[p] : list[0];
  }
  const l = (b && b.look) || {}, colour = (v, d) => (HEX.test(v) ? v : d), main = colour(l.main, '#f2efe8');
  const look = { main, sleeves: colour(l.sleeves, main), trim: colour(l.trim, main), detail: colour(l.detail, '#f2efe8'), pattern: PATTERNS.includes(l.pattern) ? l.pattern : 'plain', second: colour(l.second, '#1f2a44'), scale: between(l.scale, 0.5, 2, 1) };
  if (look.pattern === 'own') look.tile = picture(l.tile);
  const raw = Array.isArray(b.layers) ? b.layers : [];
  if (raw.length > 8) throw new AppError(400, 'Use up to 8 words and pictures.');
  let chars = (look.tile || '').length;
  const layers = raw.map((x, i) => {
    const layer = {
      id: str(x?.id, 100) || `layer-${i}`,
      kind: x?.kind === 'image' ? 'image' : 'text',
      side: x?.side === 'back' ? 'back' : 'front',
      text: str(x?.text, 40),
      color: colour(x?.color, '#111111'),
      font: FONTS.includes(x?.font) ? x.font : 'sans-serif',
      x: between(x?.x, 0, 100, 50),
      y: between(x?.y, 0, 100, 25),
      scale: between(x?.scale, 10, 100, 60),
      rotation: between(x?.rotation, -180, 180, 0)
    };
    if (layer.kind === 'image') chars += (layer.image = picture(x.image)).length;
    return layer;
  });
  if (chars > 4000000) throw new AppError(400, 'Your pictures are too large in total. Use fewer or smaller ones.');
  return { parts, look, layers, notes: str(b.notes, 500) };
}

const printedSides = layers => new Set((layers || []).filter(l => (l.kind === 'image' ? !!l.image : !!(l.text || '').trim())).map(l => l.side)).size;

/** What the work costs on top of the plain garment and the cloth. */
function makingPrice({ parts: p, look, layers }) {
  const of = (list, key) => PRICES[list][key] || 0, upper = p.kind === 'top' || p.kind === 'dress';
  let sum = of('kind', p.kind) + of('body', p.body) + of('pocket', p.pocket) + of('pattern', look.pattern) + of('button', p.button) + of('zipper', p.zipper) + of('stitch', p.stitch);
  if (upper) sum += of('neck', p.neck) + of('sleeve', p.sleeve) + (p.sleeve === 'none' || p.sleeve === 'cap' ? 0 : of('sleeveShape', p.sleeveShape)) + of('front', p.front) + of('length', p.length);
  return sum + printedSides(layers) * PRICES.printedSide;
}

/** The plain garment (studioType) a design is priced from. */
const blankFor = kind => PRICES.base[kind];

/** The copy an order carries for the workshop: everything but the pictures, which stay with the saved design. */
const forOrder = g => (g ? { parts: g.parts, look: { ...g.look, tile: undefined }, layers: (g.layers || []).map(l => ({ ...l, image: undefined })), notes: g.notes } : undefined);

module.exports = { OPTIONS, PRICES, clean, makingPrice, blankFor, forOrder, picture };
