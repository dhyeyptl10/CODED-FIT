const mongoose = require('mongoose');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Fabric = require('../models/Fabric');
const CustomOutfit = require('../models/CustomOutfit');
const { forOrder } = require('../services/garmentDesign');
const { buildCart, MAX_QTY } = require('../services/pricing');
const { AppError, ah, isId, str, num } = require('../utils/http');

const MAX_LINES = 30;
const FITS = ['slim', 'regular', 'relaxed', 'oversized'];
const MEASURE_KEYS = { heightCm: [120, 230], weightKg: [35, 200], chestIn: [25, 65], waistIn: [20, 60], hipIn: [25, 65], shoulderIn: [12, 26], inseamIn: [22, 40] };

const getCart = userId => Cart.findOneAndUpdate({ user: userId }, { $setOnInsert: { user: userId, items: [] } }, { returnDocument: 'after', upsert: true });

async function respond(res, cart, userId, status = 200) {
  const { cart: payload } = await buildCart(cart.items, cart.couponCode, userId);
  res.status(status).json({ success: true, cart: payload });
}

function qtyOf(v) {
  const q = parseInt(v, 10);
  if (!(q >= 1 && q <= MAX_QTY)) throw new AppError(400, `Choose a quantity from 1 to ${MAX_QTY}.`);
  return q;
}

/** Validate a product + variant pair for a standard line. */
async function standardVariant(productId, variantId) {
  if (!isId(productId) || !isId(variantId)) throw new AppError(404, 'That size or colour is not available.');
  const p = await Product.findOne({ _id: productId, status: 'active' }).lean();
  if (!p) throw new AppError(404, 'This piece is no longer available.');
  const v = p.variants.find(x => String(x._id) === variantId);
  if (!v) throw new AppError(404, 'That size or colour is not available.');
  return { p, v };
}

exports.get = ah(async (req, res) => respond(res, await getCart(req.user._id), req.user._id));

exports.addItem = ah(async (req, res) => {
  const { productId, variantId } = req.body;
  const qty = qtyOf(req.body.qty ?? 1);
  const { p, v } = await standardVariant(productId, variantId);
  const cart = await getCart(req.user._id);
  const line = cart.items.find(l => l.kind === 'standard' && String(l.variantId) === variantId);
  const want = (line ? line.qty : 0) + qty;
  if (v.stock <= 0) throw new AppError(409, `${p.name} in ${v.size} is sold out.`);
  if (want > Math.min(v.stock, MAX_QTY)) throw new AppError(409, `Only ${Math.min(v.stock, MAX_QTY)} of ${p.name} in ${v.size} can be added.`);
  if (line) line.qty = want;
  else {
    if (cart.items.length >= MAX_LINES) throw new AppError(400, 'Your bag is full. Remove something to add more.');
    cart.items.push({ kind: 'standard', product: p._id, variantId: v._id, size: v.size, color: v.color, qty });
  }
  await cart.save();
  respond(res, cart, req.user._id, 201);
});

function cleanMeasurements(m) {
  if (!m || typeof m !== 'object') return undefined;
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(MEASURE_KEYS)) {
    if (m[k] === undefined || m[k] === null || m[k] === '') continue;
    const n = num(m[k]);
    if (!(n >= lo && n <= hi)) throw new AppError(400, `Check the ${k.replace(/(Cm|Kg|In)$/, '').toLowerCase()} measurement.`);
    out[k] = n;
  }
  return out;
}

/** Made-to-measure or design-studio line. Priced by the server from the product, fabric and design. */
exports.addCustom = ah(async (req, res) => {
  const { productId } = req.body;
  if (!isId(productId)) throw new AppError(404, 'This piece could not be found.');
  const p = await Product.findOne({ _id: productId, status: 'active' }).lean();
  if (!p) throw new AppError(404, 'This piece is no longer available.');
  const c = req.body.custom || {};
  const qty = qtyOf(req.body.qty ?? 1);
  const size = str(req.body.size, 20);
  if (!size || (p.sizes.length && !p.sizes.includes(size))) throw new AppError(400, 'Choose a base size.');
  const color = str(req.body.color, 40);
  if (color && !c.outfitId && p.colors.length && !p.colors.some(x => x.name === color) && !p.studioType) throw new AppError(400, 'Choose one of the listed colours.');

  const custom = {};
  if (c.outfitId) {
    if (!isId(c.outfitId)) throw new AppError(404, 'That saved design could not be found.');
    const outfit = await CustomOutfit.findOne({ _id: c.outfitId, user: req.user._id, hidden: { $ne: true } }).lean();
    if (!outfit) throw new AppError(404, 'That saved design could not be found.');
    if (String(outfit.baseProduct) !== String(p._id)) throw new AppError(400, 'That design belongs to a different piece.');
    Object.assign(custom, {
      outfitId: outfit._id,
      title: outfit.title,
      fabricId: outfit.fabric,
      fabricName: outfit.fabricName,
      fit: outfit.fit,
      monogram: outfit.monogram,
      notes: outfit.notes,
      measurements: outfit.measurements,
      garmentType: outfit.garmentType,
      colorHex: outfit.colorHex,
      options: outfit.options,
      garment: forOrder(outfit.garment),
      previewImage: outfit.previewImage
    });
  } else {
    if (!p.customizable) throw new AppError(400, 'This piece is not offered made to measure.');
    if (!isId(c.fabricId)) throw new AppError(400, 'Choose a fabric.');
    const fabric = await Fabric.findById(c.fabricId).lean();
    if (!fabric) throw new AppError(400, 'Choose a fabric.');
    if (!fabric.inStock) throw new AppError(409, `${fabric.name} is out of stock.`);
    const monogram = str(c.monogram, 3).toUpperCase();
    if (monogram && !/^[A-Z]{1,3}$/.test(monogram)) throw new AppError(400, 'A monogram is up to 3 letters.');
    const fit = FITS.includes(c.fit) ? c.fit : 'regular';
    const measurements = cleanMeasurements(c.measurements);
    if (!measurements || ['heightCm', 'weightKg', 'chestIn', 'waistIn', 'hipIn'].some(k => measurements[k] === undefined)) {
      throw new AppError(400, 'Add your height, weight, chest, waist and hip measurements.');
    }
    Object.assign(custom, {
      title: str(c.title, 120) || `Made to measure ${p.name}`,
      fabricId: fabric._id,
      fabricName: fabric.name,
      fit,
      monogram: monogram || undefined,
      notes: str(c.notes, 300) || undefined,
      measurements,
      previewImage: p.images[0]
    });
  }

  const cart = await getCart(req.user._id);
  if (cart.items.length >= MAX_LINES) throw new AppError(400, 'Your bag is full. Remove something to add more.');
  cart.items.push({ kind: 'custom', product: p._id, size, color: color || undefined, qty, custom });
  await cart.save();
  respond(res, cart, req.user._id, 201);
});

exports.updateItem = ah(async (req, res) => {
  const qty = qtyOf(req.body.qty);
  const cart = await getCart(req.user._id);
  const line = isId(req.params.lineId) ? cart.items.id(req.params.lineId) : null;
  if (!line) throw new AppError(404, 'That item is no longer in your bag.');
  if (line.kind === 'standard' && qty > line.qty) {
    const { v } = await standardVariant(String(line.product), String(line.variantId));
    if (qty > v.stock) throw new AppError(409, v.stock ? `Only ${v.stock} left in this size.` : 'This size is sold out.');
  }
  line.qty = qty;
  await cart.save();
  respond(res, cart, req.user._id);
});

exports.removeItem = ah(async (req, res) => {
  const cart = await getCart(req.user._id);
  const line = isId(req.params.lineId) ? cart.items.id(req.params.lineId) : null;
  if (line) {
    line.deleteOne();
    await cart.save();
  }
  respond(res, cart, req.user._id);
});

exports.applyCoupon = ah(async (req, res) => {
  const code = str(req.body.code, 24).toUpperCase();
  if (!code) throw new AppError(400, 'Enter a code.');
  const cart = await getCart(req.user._id);
  const { couponInvalid, cart: payload } = await buildCart(cart.items, code, req.user._id);
  if (couponInvalid) throw new AppError(400, payload.totals.couponMessage || "This code isn't valid.");
  cart.couponCode = code;
  await cart.save();
  res.json({ success: true, cart: payload });
});

exports.removeCoupon = ah(async (req, res) => {
  const cart = await getCart(req.user._id);
  cart.couponCode = null;
  await cart.save();
  respond(res, cart, req.user._id);
});

/** Parse guest lines [{ productId, variantId, qty }] into raw cart lines. Unknown ids are dropped. */
async function guestLines(items) {
  if (!Array.isArray(items)) return [];
  const clean = items
    .slice(0, MAX_LINES)
    .filter(i => i && isId(i.productId) && isId(i.variantId))
    .map(i => ({ productId: i.productId, variantId: i.variantId, qty: Math.min(MAX_QTY, Math.max(1, parseInt(i.qty, 10) || 1)) }));
  const products = await Product.find({ _id: { $in: [...new Set(clean.map(i => i.productId))] } }, { variants: 1 }).lean();
  const pMap = new Map(products.map(p => [String(p._id), p]));
  return clean.map(i => {
    const v = pMap.get(i.productId)?.variants.find(x => String(x._id) === i.variantId);
    return { _id: `g_${i.variantId}`, kind: 'standard', product: i.productId, variantId: i.variantId, size: v?.size, color: v?.color, qty: i.qty };
  });
}

/** Price a guest bag (kept on the device) without storing it. */
exports.quote = ah(async (req, res) => {
  const lines = await guestLines(req.body.items);
  const { cart } = await buildCart(lines, str(req.body.couponCode, 24).toUpperCase() || null, req.user?._id);
  res.json({ success: true, cart });
});

/** Fold a guest bag into the account bag after sign-in. Quantities are capped at stock. */
exports.merge = ah(async (req, res) => {
  const lines = await guestLines(req.body.items);
  const cart = await getCart(req.user._id);
  const products = await Product.find({ _id: { $in: lines.map(l => l.product) }, status: 'active' }).lean();
  const pMap = new Map(products.map(p => [String(p._id), p]));
  for (const l of lines) {
    const v = pMap.get(String(l.product))?.variants.find(x => String(x._id) === String(l.variantId));
    if (!v || v.stock <= 0) continue;
    const existing = cart.items.find(x => x.kind === 'standard' && String(x.variantId) === String(l.variantId));
    const qty = Math.min(MAX_QTY, v.stock, (existing ? existing.qty : 0) + l.qty);
    if (existing) existing.qty = qty;
    else if (cart.items.length < MAX_LINES) cart.items.push({ kind: 'standard', product: l.product, variantId: new mongoose.Types.ObjectId(String(l.variantId)), size: v.size, color: v.color, qty });
  }
  await cart.save();
  respond(res, cart, req.user._id);
});

exports.getCart = getCart;
