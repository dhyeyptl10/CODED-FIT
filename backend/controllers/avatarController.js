/**
 * My 3D: the customer's own body in 3D, and the pieces tried on it.
 * GET    /api/avatar                the body, its wardrobe, and how far each one is
 * POST   /api/avatar                make the body (a new photo, or the saved body photo)
 * PATCH  /api/avatar                height, weight, men's or women's clothes, and what is worn
 * POST   /api/avatar/pieces         put a product or an own picture on
 * DELETE /api/avatar/pieces/:key
 * GET    /api/avatar/files/:name    3D file or picture, only for its owner
 * DELETE /api/avatar                everything, the engine's copy included
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const Avatar = require('../models/Avatar');
const FitProfile = require('../models/FitProfile');
const Product = require('../models/Product');
const engine = require('../services/avatarEngine');
const store = require('../services/avatarStore');
const { bodyDir } = require('../middleware/upload');
const { AppError, ah, isId, num, str, bool } = require('../utils/http');

const CONSENT_VERSION = 'avatar-v1';
const KINDS = ['top', 'bottom', 'shoes', 'cap'];
const PICTURE = { 'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8, 'image/png': b => b.readUInt32BE(0) === 0x89504e47, 'image/webp': b => b.slice(8, 12).toString('latin1') === 'WEBP' };

function bodyNumbers(body, fallback) {
  const out = {};
  for (const [key, min, max, label] of [['heightCm', 120, 230, 'Height'], ['weightKg', 35, 200, 'Weight']]) {
    const given = body[key] !== undefined && body[key] !== '';
    const v = given ? num(body[key]) : fallback && fallback[key];
    if (given && !(v >= min && v <= max)) throw new AppError(400, `${label} must be between ${min} and ${max}${key === 'heightCm' ? ' cm' : ' kg'}.`);
    if (v) out[key] = Math.round(v * 10) / 10;
  }
  return out;
}

function picture(file, what) {
  if (!PICTURE[file.mimetype] || file.buffer.length < 1000 || !PICTURE[file.mimetype](file.buffer)) throw new AppError(400, `The ${what} is not a valid picture. Use a JPG, PNG or WebP.`);
  return engine.dataUrl(file.buffer, file.mimetype);
}

const mine = async (req, must = true) => {
  const avatar = await Avatar.findOne({ userId: req.user._id }).select('+engineId');
  if (!avatar && must) throw new AppError(404, 'You have no 3D body yet.');
  return avatar;
};

/** What the page needs: our record joined with the engine's progress, and store pieces as they are sold now. */
const CUTS = ['men', 'women'];
/** Whether a piece of this cut ('men', 'women', 'unisex', 'kids', or '' for an own picture) can go on this body. */
const suits = (bodyCut, pieceCut) => !pieceCut || pieceCut === 'unisex' || pieceCut === (CUTS.includes(bodyCut) ? bodyCut : 'men');
/** The cut of a new body: the one chosen, else the account's, else men's. */
const cutFor = (chosen, user) => (CUTS.includes(chosen) ? chosen : CUTS.includes(user && user.gender) ? user.gender : 'men');
const notYours = (bodyCut, pieceCut) =>
  new AppError(400, pieceCut === 'kids' ? 'Kids’ pieces can’t go on your 3D body.' : `This piece is cut for ${pieceCut}, and your 3D body wears ${bodyCut === 'women' ? 'women’s' : 'men’s'} clothes. Choose one cut for ${bodyCut === 'women' ? 'women' : 'men'}, or a unisex piece.`);

function present(avatar, status, products = []) {
  const sold = new Map(products.map(p => [`p-${p._id}`, p]));
  return {
    state: status.state,
    say: status.say || '',
    step: status.step || '',
    minutes: status.minutes ?? null,
    hasPhoto: !!status.photo,
    files: status.files || {},
    photoHeightCm: avatar.photoHeightCm,
    photoWeightKg: avatar.photoWeightKg,
    cut: CUTS.includes(avatar.cut) ? avatar.cut : 'men',
    heightCm: avatar.heightCm,
    weightKg: avatar.weightKg,
    wearing: { top: avatar.wearing.top, bottom: avatar.wearing.bottom, shoes: avatar.wearing.shoes, cap: avatar.wearing.cap },
    createdAt: avatar.createdAt,
    pieces: (status.pieces || []).map(p => {
      const product = sold.get(p.key);
      return { ...p, title: product ? product.name : p.title, image: (product && product.images[0]) || '', productId: product ? String(product._id) : '', slug: product ? product.slug : '' };
    })
  };
}

const OFFLINE = { state: 'offline', say: 'The 3D studio is switched off right now. Your 3D body is safe and comes back when it is on.', files: {}, pieces: [] };

async function answer(res, avatar, status, code = 200, more = {}) {
  const ids = (status.pieces || []).filter(p => p.store).map(p => p.key.slice(2));
  const products = ids.length ? await Product.find({ _id: { $in: ids } }).select('name slug images').lean() : [];
  res.status(code).json({ success: true, ...more, avatar: present(avatar, status, products) });
}

exports.getAvatar = ah(async (req, res) => {
  const avatar = await mine(req, false);
  if (!avatar) return res.json({ success: true, avatar: null });
  try {
    await answer(res, avatar, await engine.status(avatar.engineId));
  } catch (e) {
    if (e.extra && e.extra.unavailable) return answer(res, avatar, OFFLINE);
    if (e.extra && e.extra.gone) {
      await avatar.deleteOne();
      return res.json({ success: true, avatar: null });
    }
    throw e;
  }
});

exports.createAvatar = ah(async (req, res) => {
  if (!bool(req.body.consent)) throw new AppError(400, 'Agree to making a 3D body from your photo first.');
  const profile = await FitProfile.findOne({ userId: req.user._id }).select('+photo.file');
  const numbers = bodyNumbers(req.body, profile);
  if (!numbers.heightCm || !numbers.weightKg) throw new AppError(400, 'Add your height and weight first.');
  let photo;
  if (req.file) photo = picture(req.file, 'photo');
  else {
    const name = profile && profile.photo && profile.photo.file;
    if (!name || !/^[a-f0-9-]+\.(jpg|webp)$/.test(name)) throw new AppError(400, 'Add a full-length photo first.');
    const buffer = await fs.readFile(path.join(bodyDir, name)).catch(() => { throw new AppError(400, 'Your saved photo is gone. Please upload it again.'); });
    photo = engine.dataUrl(buffer, name.endsWith('.webp') ? 'image/webp' : 'image/jpeg');
  }
  const old = await mine(req, false);
  const status = await engine.create(photo);
  const values = {
    engineId: status.id,
    consent: { acceptedAt: new Date(), version: CONSENT_VERSION },
    photoHeightCm: numbers.heightCm,
    photoWeightKg: numbers.weightKg,
    cut: cutFor(str(req.body.cut, 10), req.user),
    ...numbers,
    wearing: { top: '', bottom: '', shoes: '', cap: '' }
  };
  let avatar;
  try {
    avatar = await Avatar.findOneAndUpdate({ userId: req.user._id }, { $set: values }, { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true });
  } catch (e) {
    await engine.remove(status.id).catch(() => {});
    throw e;
  }
  if (old) await engine.remove(old.engineId).catch(() => {});
  store.soon(); // the engine should have the whole store by the time the body is ready
  await answer(res, avatar, status, 201);
});

exports.updateAvatar = ah(async (req, res) => {
  const avatar = await mine(req);
  Object.assign(avatar, bodyNumbers(req.body));
  if (CUTS.includes(req.body.cut) && req.body.cut !== avatar.cut) {
    avatar.cut = req.body.cut;
    for (const kind of KINDS) avatar.wearing[kind] = ''; // what it wore was chosen for the other cut
  }
  const wearing = req.body.wearing;
  if (wearing && typeof wearing === 'object') {
    for (const kind of KINDS) {
      if (wearing[kind] === undefined) continue;
      const key = str(wearing[kind], 60);
      if (key && !/^[a-z0-9-]+$/.test(key)) throw new AppError(400, 'Choose a piece from your wardrobe.');
      avatar.wearing[kind] = key;
    }
    // Shop pieces worn must suit this body's cut.
    const ids = KINDS.map(k => avatar.wearing[k]).filter(k => /^p-[a-f0-9]{24}$/.test(k)).map(k => k.slice(2));
    for (const p of ids.length ? await Product.find({ _id: { $in: ids } }).select('gender').lean() : []) {
      if (!suits(avatar.cut, p.gender)) throw notYours(avatar.cut, p.gender);
    }
  }
  await avatar.save();
  res.json({ success: true });
});

exports.addPiece = ah(async (req, res) => {
  const avatar = await mine(req);
  let piece;
  if (req.file) {
    const area = store.AREA[str(req.body.kind, 10)];
    if (!area) throw new AppError(400, 'Say what it is: a top, trousers, shoes or a cap.');
    const cut = str(req.body.cut, 10);
    if (!suits(avatar.cut, cut)) throw notYours(avatar.cut, cut);
    piece = { key: `own-${crypto.randomBytes(6).toString('hex')}`, garment: picture(req.file, 'picture of the piece'), area, title: str(req.body.title, 80) || 'My own piece' };
  } else {
    if (!isId(req.body.productId)) throw new AppError(400, 'Choose a piece to try on.');
    const product = await Product.findOne({ _id: req.body.productId, status: 'active' }).populate('category', 'slug').lean();
    if (!product) throw new AppError(404, 'This piece is no longer available.');
    if (!suits(avatar.cut, product.gender)) throw notYours(avatar.cut, product.gender);
    const garment = store.garmentOf(product);
    if (!garment) throw new AppError(400, 'This piece can’t be tried on in 3D yet.');
    await store.put(garment);
    piece = { key: garment.key };
  }
  await answer(res, avatar, await engine.wear(avatar.engineId, piece), 202, { key: piece.key });
});

exports.removePiece = ah(async (req, res) => {
  const avatar = await mine(req);
  const key = str(req.params.key, 60);
  if (!/^(?!p-)[a-z0-9-]+$/.test(key)) throw new AppError(404, 'That piece could not be found.');
  let status;
  try {
    status = await engine.drop(avatar.engineId, key);
  } catch (e) {
    if (!(e.extra && e.extra.gone)) throw e;
    status = await engine.status(avatar.engineId);
  }
  for (const kind of KINDS) if (avatar.wearing[kind] === key) avatar.wearing[kind] = '';
  await avatar.save();
  await answer(res, avatar, status);
});

exports.getFile = ah(async (req, res) => {
  const avatar = await mine(req);
  const file = await engine.file(avatar.engineId, req.params.name);
  if (!file) throw new AppError(404, 'That file could not be found.');
  res.set({ 'Content-Type': file.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
  if (file.length) res.set('Content-Length', file.length);
  file.stream.on('error', () => res.destroy());
  file.stream.pipe(res);
});

async function removeFor(userId) {
  const avatar = await Avatar.findOne({ userId }).select('+engineId');
  if (!avatar) return;
  // The engine first: if it is off, the record stays, so the photo is never left there unnoticed.
  await engine.remove(avatar.engineId);
  await avatar.deleteOne();
}
exports.removeFor = removeFor;
exports.present = present;
exports.suits = suits;
exports.cutFor = cutFor;

exports.deleteAvatar = ah(async (req, res) => {
  await removeFor(req.user._id);
  res.json({ success: true, message: 'Your 3D body, its photo and its wardrobe are deleted.' });
});
