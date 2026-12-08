/** Addresses, wishlist and saved designs. */
const Address = require('../models/Address');
const User = require('../models/User');
const Product = require('../models/Product');
const Fabric = require('../models/Fabric');
const CustomOutfit = require('../models/CustomOutfit');
const { productJSON, plain } = require('../services/serialize');
const { customUnitPrice } = require('../services/pricing');
const { AppError, ah, isId, str, num } = require('../utils/http');

/* ── Addresses ─────────────────────────────────────────── */

const MAX_ADDRESSES = 10;

function addressInput(b) {
  const a = {
    label: str(b.label, 30),
    fullName: str(b.fullName, 80),
    phone: String(b.phone || '').replace(/\D/g, '').slice(-10),
    line1: str(b.line1, 120),
    line2: str(b.line2, 120),
    city: str(b.city, 60),
    state: str(b.state, 60),
    postalCode: String(b.postalCode || '').replace(/\D/g, ''),
    country: 'India'
  };
  const errors = {};
  if (a.fullName.length < 2) errors.fullName = 'Enter the recipient’s name.';
  if (!/^[6-9]\d{9}$/.test(a.phone)) errors.phone = 'Enter a 10-digit mobile number.';
  if (a.line1.length < 3) errors.line1 = 'Enter the house and street.';
  if (a.city.length < 2) errors.city = 'Enter the city.';
  if (a.state.length < 2) errors.state = 'Enter the state.';
  if (!/^[1-9]\d{5}$/.test(a.postalCode)) errors.postalCode = 'Enter a 6-digit PIN code.';
  if (Object.keys(errors).length) throw new AppError(400, Object.values(errors)[0], { errors });
  return a;
}

const listFor = userId => Address.find({ user: userId }).sort({ isDefault: -1, updatedAt: -1 }).lean();

async function ownAddress(req) {
  if (!isId(req.params.id)) throw new AppError(404, 'That address could not be found.');
  const a = await Address.findOne({ _id: req.params.id, user: req.user._id });
  if (!a) throw new AppError(404, 'That address could not be found.');
  return a;
}

async function makeDefault(userId, id) {
  await Address.updateMany({ user: userId, _id: { $ne: id } }, { $set: { isDefault: false } });
  await Address.updateOne({ _id: id }, { $set: { isDefault: true } });
}

exports.listAddresses = ah(async (req, res) => res.json({ success: true, addresses: await listFor(req.user._id) }));

exports.createAddress = ah(async (req, res) => {
  const data = addressInput(req.body);
  const count = await Address.countDocuments({ user: req.user._id });
  if (count >= MAX_ADDRESSES) throw new AppError(400, `You can save up to ${MAX_ADDRESSES} addresses.`);
  const a = await Address.create({ ...data, user: req.user._id, isDefault: count === 0 });
  if (req.body.isDefault === true && count > 0) await makeDefault(req.user._id, a._id);
  res.status(201).json({ success: true, address: a, addresses: await listFor(req.user._id) });
});

exports.updateAddress = ah(async (req, res) => {
  const a = await ownAddress(req);
  Object.assign(a, addressInput(req.body));
  await a.save();
  if (req.body.isDefault === true) await makeDefault(req.user._id, a._id);
  res.json({ success: true, address: a, addresses: await listFor(req.user._id) });
});

exports.patchAddress = ah(async (req, res) => {
  const a = await ownAddress(req);
  if (req.body.isDefault === true) await makeDefault(req.user._id, a._id);
  res.json({ success: true, addresses: await listFor(req.user._id) });
});

exports.deleteAddress = ah(async (req, res) => {
  const a = await ownAddress(req);
  await a.deleteOne();
  if (a.isDefault) {
    const next = await Address.findOne({ user: req.user._id }).sort({ updatedAt: -1 });
    if (next) await makeDefault(req.user._id, next._id);
  }
  res.json({ success: true, addresses: await listFor(req.user._id) });
});

/* ── Wishlist ──────────────────────────────────────────── */

async function wishlistItems(userId) {
  const u = await User.findById(userId, { wishlist: 1 }).lean();
  const items = await Product.find({ _id: { $in: u?.wishlist || [] }, status: 'active' }).populate('category', 'name slug').lean();
  const order = new Map((u?.wishlist || []).map((id, i) => [String(id), i]));
  return items.sort((a, b) => (order.get(String(b._id)) ?? 0) - (order.get(String(a._id)) ?? 0)).map(productJSON);
}

exports.getWishlist = ah(async (req, res) => res.json({ success: true, items: await wishlistItems(req.user._id) }));

exports.addWishlist = ah(async (req, res) => {
  if (!isId(req.params.productId) || !(await Product.exists({ _id: req.params.productId, status: 'active' }))) {
    throw new AppError(404, 'This piece is no longer available.');
  }
  await User.updateOne({ _id: req.user._id }, { $addToSet: { wishlist: req.params.productId } });
  await User.updateOne({ _id: req.user._id }, { $push: { wishlist: { $each: [], $slice: -200 } } });
  res.status(201).json({ success: true, items: await wishlistItems(req.user._id) });
});

exports.removeWishlist = ah(async (req, res) => {
  if (isId(req.params.productId)) await User.updateOne({ _id: req.user._id }, { $pull: { wishlist: req.params.productId } });
  res.json({ success: true, items: await wishlistItems(req.user._id) });
});

/* ── Saved designs (custom outfits) ────────────────────── */

const FITS = ['slim', 'regular', 'relaxed', 'oversized'];
const MEASURE_KEYS = { heightCm: [120, 230], weightKg: [35, 200], chestIn: [25, 65], waistIn: [20, 60], hipIn: [25, 65] };
const STUDIO_TYPES = ['tee', 'hoodie', 'jacket', 'jogger', 'cap'];
const HEX = /^#[0-9a-f]{6}$/i;

const outfitJSON = o => {
  const x = plain(o);
  delete x.__v;
  return x;
};

exports.listOutfits = ah(async (req, res) => {
  const outfits = await CustomOutfit.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100).populate('baseProduct', 'name slug images').lean();
  res.json({ success: true, outfits: outfits.map(outfitJSON) });
});

exports.createOutfit = ah(async (req, res) => {
  const b = req.body || {};
  const count = await CustomOutfit.countDocuments({ user: req.user._id });
  if (count >= 100) throw new AppError(400, 'You can keep up to 100 designs. Delete one to save another.');
  let doc;
  if (b.source === 'design-studio') {
    if (!STUDIO_TYPES.includes(b.studioType)) throw new AppError(400, 'Choose a garment.');
    const base = await Product.findOne({ studioType: b.studioType, status: 'active' }).lean();
    if (!base) throw new AppError(409, 'That garment isn’t available in the studio right now.');
    const size = str(b.size, 10);
    if (!base.sizes.includes(size)) throw new AppError(400, 'Choose a size.');
    const layer = (l, keys) => {
      const o = {};
      for (const k of keys) {
        if (['x', 'y'].includes(k)) o[k] = Math.min(1, Math.max(0, num(l[k]) || 0));
        else if (k === 'size') o[k] = Math.min(120, Math.max(6, num(l[k]) || 16));
        else if (k === 'color') o[k] = HEX.test(l[k]) ? l[k] : '#000000';
        else if (k === 'face') o[k] = l[k] === 'back' ? 'back' : 'front';
        else o[k] = str(l[k], k === 'text' ? 40 : 20);
      }
      return o;
    };
    const text = (Array.isArray(b.design?.text) ? b.design.text : []).slice(0, 8).map(l => layer(l, ['text', 'color', 'fontId', 'size', 'x', 'y', 'face'])).filter(l => l.text);
    const graphics = (Array.isArray(b.design?.graphics) ? b.design.graphics : []).slice(0, 8).map(l => layer(l, ['graphicId', 'symbol', 'color', 'size', 'x', 'y', 'face']));
    const design = { text, graphics };
    doc = {
      source: 'design-studio',
      title: str(b.title, 120) || `Custom ${b.studioType}`,
      baseProduct: base._id,
      size,
      color: str(b.color, 40),
      colorHex: HEX.test(b.colorHex) ? b.colorHex : undefined,
      design,
      previewImage: base.images[0],
      estimatedPrice: customUnitPrice(base, null, null, { source: 'design-studio', design })
    };
  } else if (b.source === 'bespoke') {
    if (!isId(b.productId)) throw new AppError(400, 'Choose a piece.');
    const p = await Product.findOne({ _id: b.productId, status: 'active', customizable: true }).lean();
    if (!p) throw new AppError(400, 'This piece is not offered made to measure.');
    if (!isId(b.fabricId)) throw new AppError(400, 'Choose a fabric.');
    const fabric = await Fabric.findById(b.fabricId).lean();
    if (!fabric) throw new AppError(400, 'Choose a fabric.');
    const size = str(b.size, 10);
    if (!p.sizes.includes(size)) throw new AppError(400, 'Choose a base size.');
    const measurements = {};
    for (const [k, [lo, hi]] of Object.entries(MEASURE_KEYS)) {
      const n = num(b.measurements?.[k]);
      if (!(n >= lo && n <= hi)) throw new AppError(400, 'Add your height, weight, chest, waist and hip measurements.');
      measurements[k] = n;
    }
    const monogram = str(b.monogram, 3).toUpperCase();
    if (monogram && !/^[A-Z]{1,3}$/.test(monogram)) throw new AppError(400, 'A monogram is up to 3 letters.');
    doc = {
      source: 'bespoke',
      title: str(b.title, 120) || `Made to measure ${p.name}`,
      baseProduct: p._id,
      size,
      color: str(b.color, 40),
      fabric: fabric._id,
      fabricName: fabric.name,
      fit: FITS.includes(b.fit) ? b.fit : 'regular',
      monogram: monogram || undefined,
      notes: str(b.notes, 300) || undefined,
      measurements,
      previewImage: p.images[0],
      estimatedPrice: customUnitPrice(p, { monogram }, fabric, null)
    };
  } else {
    throw new AppError(400, 'Unknown design type.');
  }
  const outfit = await CustomOutfit.create({ ...doc, user: req.user._id });
  await outfit.populate('baseProduct', 'name slug images');
  res.status(201).json({ success: true, outfit: outfitJSON(outfit) });
});

exports.deleteOutfit = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'That design could not be found.');
  const r = await CustomOutfit.deleteOne({ _id: req.params.id, user: req.user._id });
  if (!r.deletedCount) throw new AppError(404, 'That design could not be found.');
  res.json({ success: true });
});
