const path = require('path');
const fs = require('fs');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Coupon = require('../models/Coupon');
const Order = require('../models/Order');
const User = require('../models/User');
const config = require('../config/env');
const staff = require('../services/staffAccess');
const StaffActivity = require('../models/StaffActivity');
const Address = require('../models/Address');
const ReturnRequest = require('../models/ReturnRequest');
const CustomOutfit = require('../models/CustomOutfit');
const orders = require('../services/orderService');
const atomic = require('../services/atomic');
const avatarStore = require('../services/avatarStore');
const { productJSON } = require('../services/serialize');
const { validateImage, validateVideo } = require('../utils/media');
const { scanUpload } = require('../services/uploadScan');
const { IMAGE, mediaDir } = require('../middleware/upload');
const { AppError, ah, escapeRegex, isId, str, num, paging, slugify } = require('../utils/http');

const LOW_STOCK = 5;

// What the activity feed calls each kind of change. Anything with details of its own is worded below.
const ACTIONS = {
  'POST products': 'Added product', 'PUT products': 'Edited product', 'DELETE products': 'Removed product',
  'POST uploads': 'Uploaded a picture',
  'POST categories': 'Added category', 'PUT categories': 'Edited category', 'DELETE categories': 'Removed category',
  'POST orders cancel': 'Cancelled order', 'POST orders refund': 'Started refund', 'POST orders refund complete': 'Recorded payout'
};

// Store successful writes only. Never copy bodies, passwords, URLs or customer
// contact details into the activity feed.
exports.recordActivity = (req, res, next) => {
  if (['PATCH', 'PUT', 'POST', 'DELETE'].includes(req.method)) {
    const parts = req.path.split('/').filter(Boolean);
    const target = parts.find(isId);
    let action = [req.method, ...parts.filter(p => !isId(p))].join(' ');
    res.once('finish', () => {
      if (res.statusCode >= 300) return;
      if (action === 'PATCH customers role') action = req.body.role === 'manager' ? (config.staffMfa ? 'Invited manager' : 'Granted manager access') : 'Removed invitation or manager access';
      if (action === 'PATCH customers') action = req.body.isActive ? 'Reactivated account' : 'Suspended account';
      if (action === 'PATCH inventory') action = 'Set stock to ' + req.body.stock;
      if (action === 'PATCH orders status') action = 'Order ' + req.body.status.replace(/_/g, ' ');
      if (action === 'PATCH returns') action = 'Return ' + req.body.status;
      if (action === 'PATCH products') action = 'Updated product · ' + req.body.status;
      if (action === 'POST coupons') action = 'Added coupon ' + str(req.body.code, 24).toUpperCase();
      if (action === 'PUT coupons') action = (req.body.isActive === false ? 'Switched off coupon ' : 'Saved coupon ') + str(req.body.code, 24).toUpperCase();
      action = ACTIONS[action] || action;
      StaffActivity.create({ actor: req.user._id, role: req.user.role, action, target })
        .catch(() => console.error('[staff] Could not record activity.'));
    });
  }
  next();
};

exports.activity = ah(async (req, res) => {
  const items = await StaffActivity.find().sort({ at: -1 }).limit(50).populate('actor', 'name').lean();
  // Show the order number, product or person that changed. The feed itself only keeps the record's id.
  const _id = { $in: [...new Set(items.map(i => i.target).filter(Boolean))] };
  const [placed, products, people, returned] = await Promise.all([
    Order.find({ _id }).select('orderNumber').lean(),
    Product.find({ _id }).select('name').lean(),
    User.find({ _id }).select('name').lean(),
    ReturnRequest.find({ _id }).select('order').populate('order', 'orderNumber').lean()
  ]);
  const names = new Map([...placed, ...products, ...people, ...returned].map(d => [String(d._id), d.orderNumber || d.name || d.order?.orderNumber]));
  res.json({ items: items.map(i => ({ ...i, target: names.get(i.target) || '' })) });
});

/* ── Dashboard ─────────────────────────────────────────── */

/** The ready-made pieces that sold most since a date, and how many days their stock lasts at that pace. */
async function bestSellers(since, days) {
  const sold = await Order.aggregate([
    { $match: { createdAt: { $gte: since }, status: { $nin: ['pending_payment', 'payment_failed', 'cancelled'] } } },
    { $unwind: '$items' },
    { $match: { 'items.kind': 'standard' } },
    { $group: { _id: '$items.product', sold: { $sum: '$items.qty' } } },
    { $lookup: { from: Product.collection.name, localField: '_id', foreignField: '_id', as: 'product' } },
    { $unwind: '$product' },
    { $match: { 'product.status': 'active' } },
    { $sort: { sold: -1, 'product.name': 1 } },
    { $limit: 5 }
  ]);
  return sold.map(({ _id, sold, product }) => {
    const stock = product.variants.reduce((n, v) => n + v.stock, 0);
    return {
      _id, name: product.name, image: product.images[0], sold, stock,
      low: [...new Set(product.variants.filter(v => v.stock <= LOW_STOCK).map(v => v.size))],
      daysLeft: Math.floor((stock * days) / sold)
    };
  });
}

exports.metrics = ah(async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const [counts, low, openReturns, recent, best] = await Promise.all([
    Order.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Product.aggregate([{ $match: { status: 'active' } }, { $unwind: '$variants' }, { $match: { 'variants.stock': { $lte: LOW_STOCK } } }, { $count: 'n' }]),
    ReturnRequest.countDocuments({ status: { $in: ['requested', 'approved', 'received'] } }),
    Order.find({ status: { $in: ['confirmed', 'processing', 'shipped', 'out_for_delivery'] } })
      .select('orderNumber status createdAt shippingAddress.fullName items.qty').sort({ createdAt: -1 }).limit(6).lean(),
    bestSellers(since, 30)
  ]);
  const byStatus = Object.fromEntries(counts.map(c => [c._id, c.n]));
  const metrics = {
    awaitingFulfilment: (byStatus.confirmed || 0) + (byStatus.processing || 0),
    inTransit: (byStatus.shipped || 0) + (byStatus.out_for_delivery || 0),
    lowStockVariants: low[0]?.n || 0, openReturns, recentOrders: recent, bestSellers: best,
    stages: ['confirmed', 'processing', 'shipped', 'out_for_delivery'].map(status => ({ status, count: byStatus[status] || 0 }))
  };
  if (req.user.role === 'admin') {
    const placed = { status: { $nin: ['pending_payment', 'payment_failed'] } };
    const [rev, orders30d, customers, products, pendingRefunds] = await Promise.all([
      Order.aggregate([
        { $match: { 'payment.status': { $in: ['paid', 'partially_refunded'] } } },
        { $project: { paidAt: { $ifNull: ['$payment.paidAt', '$createdAt'] }, paid: { $subtract: ['$totals.total', { $cond: [
          { $eq: ['$refund.status', 'processed'] }, { $ifNull: ['$refund.amount', 0] }, 0
        ] }] } } },
        { $group: { _id: null, total: { $sum: '$paid' }, recent: { $sum: { $cond: [{ $gte: ['$paidAt', since] }, '$paid', 0] } } } }
      ]),
      Order.countDocuments({ ...placed, createdAt: { $gte: since } }),
      User.countDocuments({ role: 'customer' }),
      Product.countDocuments({ status: 'active', studioType: { $exists: false } }),
      Order.countDocuments({ 'refund.status': { $in: ['pending', 'manual', 'failed'] } })
    ]);
    Object.assign(metrics, {
      revenue: rev[0]?.total || 0, revenue30d: rev[0]?.recent || 0, orders30d,
      orders: counts.filter(c => !placed.status.$nin.includes(c._id)).reduce((n, c) => n + c.n, 0),
      customers, products, pendingRefunds
    });
  }
  res.json({ success: true, metrics });
});

/* ── Uploads ───────────────────────────────────────────── */

exports.upload = ah(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose a file to upload.');
  const ext = path.extname(req.file.filename).toLowerCase();
  const { file } = req;
  try {
    if (IMAGE[ext]) {
      if (file.size > 10 * 1024 * 1024) throw new AppError(413, 'Images can be up to 10 MB.');
      validateImage(await fs.promises.readFile(file.path), file.mimetype);
    } else {
      const stream = await fs.promises.open(file.path, 'r');
      try {
        const header = Buffer.alloc(512);
        await stream.read(header);
        validateVideo(header, file.mimetype);
      } finally {
        await stream.close();
      }
    }
    await scanUpload(file.path);
    await fs.promises.rename(file.path, path.join(mediaDir, file.filename));
  } finally {
    await fs.promises.unlink(file.path).catch(() => {});
  }
  res.status(201).json({ success: true, url: `/uploads/media/${req.file.filename}` });
});

/* ── Products ──────────────────────────────────────────── */

exports.listProducts = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50, 200);
  const filter = {};
  if (['active', 'draft', 'archived'].includes(req.query.status)) filter.status = req.query.status;
  const search = str(req.query.search, 60);
  if (search) filter.name = new RegExp(escapeRegex(search), 'i');
  const [items, total] = await Promise.all([
    Product.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).populate('category', 'name slug').lean(),
    Product.countDocuments(filter)
  ]);
  res.json({ items: items.map(productJSON), total, page, pages: Math.ceil(total / limit) });
});

exports.getProduct = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Product not found.');
  const p = await Product.findById(req.params.id).populate('category', 'name slug').lean();
  if (!p) throw new AppError(404, 'Product not found.');
  res.json({ success: true, product: productJSON(p) });
});

const mediaUrl = u => typeof u === 'string' && (/^https:\/\//.test(u) || /^\/uploads\/media\/[\w.-]+$/.test(u));

/** Whitelisted product fields only — never the raw request body. */
async function productInput(b, existing) {
  const name = str(b.name, 120);
  if (name.length < 3) throw new AppError(400, 'Name must be at least 3 characters.');
  if (!isId(b.category) || !(await Category.exists({ _id: b.category }))) throw new AppError(400, 'Choose a category.');
  const price = num(b.price);
  if (!(price > 0 && price < 1000000)) throw new AppError(400, 'Enter a price above zero.');
  const compareAtPrice = num(b.compareAtPrice) || 0;
  if (compareAtPrice && compareAtPrice <= price) throw new AppError(400, 'The compare-at price must be higher than the price.');
  const images = (Array.isArray(b.images) ? b.images : []).filter(mediaUrl).slice(0, 12);
  if (!images.length) throw new AppError(400, 'Add at least one product image.');
  const videos = (Array.isArray(b.videos) ? b.videos : []).filter(mediaUrl).slice(0, 4);
  const colors = (Array.isArray(b.colors) ? b.colors : [])
    .map(c => ({ name: str(c?.name, 30), hex: /^#[0-9a-f]{6}$/i.test(c?.hex) ? c.hex : '#CCCCCC' }))
    .filter(c => c.name)
    .slice(0, 12);
  const sizes = [...new Set((Array.isArray(b.sizes) ? b.sizes : []).map(s => str(s, 10)).filter(Boolean))].slice(0, 12);
  if (!colors.length || !sizes.length) throw new AppError(400, 'Add at least one size and one colour.');

  const prior = new Map((existing?.variants || []).map(v => [`${v.color}|${v.size}`, v]));
  const given = new Map((Array.isArray(b.variants) ? b.variants : []).map(v => [`${str(v?.color, 30)}|${str(v?.size, 10)}`, Math.max(0, parseInt(v?.stock, 10) || 0)]));
  const slugBase = existing?.slug || slugify(name);
  const variants = [];
  for (const c of colors) {
    for (const s of sizes) {
      const key = `${c.name}|${s}`;
      const old = prior.get(key);
      variants.push({
        ...(old ? { _id: old._id } : {}),
        sku: old?.sku || `${slugBase}-${slugify(c.name)}-${slugify(s)}`.toUpperCase().slice(0, 60),
        color: c.name,
        size: s,
        stock: given.has(key) ? given.get(key) : old?.stock || 0
      });
    }
  }
  return {
    name,
    description: str(b.description, 3000),
    category: b.category,
    gender: ['men', 'women', 'unisex', 'kids'].includes(b.gender) ? b.gender : 'unisex',
    price,
    compareAtPrice,
    fabric: str(b.fabric, 200),
    care: str(b.care, 300),
    badge: str(b.badge, 24),
    status: ['active', 'draft', 'archived'].includes(b.status) ? b.status : 'draft',
    featured: b.featured === true,
    customizable: b.customizable === true,
    images,
    videos,
    colors,
    sizes,
    variants
  };
}

async function uniqueSlug(name) {
  const base = slugify(name) || 'product';
  let slug = base;
  for (let i = 2; await Product.exists({ slug }); i++) slug = `${base}-${i}`;
  return slug;
}

exports.createProduct = ah(async (req, res) => {
  const data = await productInput(req.body);
  const p = await Product.create({ ...data, slug: await uniqueSlug(data.name) });
  avatarStore.soon();
  res.status(201).json({ success: true, product: productJSON(p) });
});

exports.updateProduct = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Product not found.');
  const p = await Product.findById(req.params.id);
  if (!p) throw new AppError(404, 'Product not found.');
  Object.assign(p, await productInput(req.body, p));
  await p.save();
  avatarStore.soon();
  res.json({ success: true, product: productJSON(p) });
});

// Publishing must not rewrite variants, photos, or concurrent stock reservations.
exports.editListing = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Product not found.');
  const { price, status, featured } = req.body;
  if (!Number.isSafeInteger(price) || price < 1 || price >= 1000000 ||
      !['draft', 'active', 'archived'].includes(status) || typeof featured !== 'boolean') {
    throw new AppError(400, 'Check the price and listing status.');
  }
  const p = await Product.findById(req.params.id);
  if (!p) throw new AppError(404, 'Product not found.');
  if (p.compareAtPrice && p.compareAtPrice <= price) throw new AppError(400, 'Price must stay below the compare-at price.');
  Object.assign(p, { price, status, featured: featured && status === 'active' });
  await p.save();
  avatarStore.soon();
  res.json({ success: true });
});

/** Products that appear in orders are archived, not deleted, so order history stays intact. */
exports.deleteProduct = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Product not found.');
  const p = await Product.findById(req.params.id);
  if (!p) throw new AppError(404, 'Product not found.');
  if (await Order.exists({ 'items.product': p._id })) {
    p.status = 'archived';
    p.featured = false;
    await p.save();
    avatarStore.soon();
    return res.json({ success: true, archived: true, message: 'This product has orders, so it was archived instead of deleted.' });
  }
  await p.deleteOne();
  avatarStore.soon();
  res.json({ success: true, message: 'Product deleted.' });
});

/* ── Categories ────────────────────────────────────────── */

exports.listCategories = ah(async (req, res) => {
  const [cats, counts] = await Promise.all([
    Category.find().sort({ sortOrder: 1, name: 1 }).lean(),
    Product.aggregate([{ $group: { _id: '$category', n: { $sum: 1 } } }])
  ]);
  const m = new Map(counts.map(c => [String(c._id), c.n]));
  res.json({ success: true, categories: cats.map(c => ({ ...c, productCount: m.get(String(c._id)) || 0 })) });
});

function categoryInput(b) {
  const name = str(b.name, 60);
  if (name.length < 2) throw new AppError(400, 'Enter a name.');
  return {
    name,
    description: str(b.description, 300),
    image: mediaUrl(b.image) ? b.image : '',
    sortOrder: parseInt(b.sortOrder, 10) || 0,
    isActive: b.isActive !== false
  };
}

exports.createCategory = ah(async (req, res) => {
  const data = categoryInput(req.body);
  const slug = slugify(data.name);
  if (await Category.exists({ slug })) throw new AppError(409, 'A category with this name already exists.');
  res.status(201).json({ success: true, category: await Category.create({ ...data, slug }) });
});

exports.updateCategory = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Category not found.');
  const c = await Category.findById(req.params.id);
  if (!c) throw new AppError(404, 'Category not found.');
  Object.assign(c, categoryInput(req.body));
  await c.save();
  res.json({ success: true, category: c });
});

exports.deleteCategory = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Category not found.');
  const n = await Product.countDocuments({ category: req.params.id });
  if (n) throw new AppError(409, `Move or delete the ${n} product${n === 1 ? '' : 's'} in this category first.`);
  await Category.deleteOne({ _id: req.params.id });
  res.json({ success: true });
});

/* ── Inventory ─────────────────────────────────────────── */

exports.inventory = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 500, 500);
  const filter = ['low', 'out', 'all'].includes(req.query.filter) ? req.query.filter : 'low';
  const stockMatch = filter === 'low' ? { 'variants.stock': { $lte: LOW_STOCK } } : filter === 'out' ? { 'variants.stock': { $lte: 0 } } : {};
  const search = str(req.query.search, 60);
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    stockMatch.$or = [{ name: re }, { 'variants.sku': re }];
  }
  const [[{ rows, count }], held] = await Promise.all([
    Product.aggregate([
      { $match: { status: { $ne: 'archived' } } },
      { $unwind: '$variants' },
      { $match: stockMatch },
      { $project: { productId: '$_id', productName: '$name', variantId: '$variants._id', sku: '$variants.sku', size: '$variants.size', color: '$variants.color', stock: '$variants.stock' } },
      { $facet: {
        rows: [{ $sort: { stock: 1, productName: 1, variantId: 1 } }, { $skip: skip }, { $limit: limit }],
        count: [{ $count: 'n' }]
      } }
    ]),
    // Units in unpaid orders are already taken off stock; report them as reserved.
    Order.aggregate([{ $match: { status: 'pending_payment' } }, { $unwind: '$items' }, { $group: { _id: '$items.variantId', n: { $sum: '$items.qty' } } }])
  ]);
  const h = new Map(held.map(x => [String(x._id), x.n]));
  res.json({
    success: true,
    page, pages: Math.ceil((count[0]?.n || 0) / limit),
    rows: rows.map(r => ({ ...r, _id: undefined, reserved: h.get(String(r.variantId)) || 0, available: Math.max(0, r.stock) }))
  });
});

exports.setStock = ah(async (req, res) => {
  const { productId, variantId } = req.params;
  if (!isId(productId) || !isId(variantId)) throw new AppError(404, 'Variant not found.');
  const { stock, previous } = req.body;
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > 100000) throw new AppError(400, 'Enter a whole number from 0 to 100,000.');
  const match = { _id: variantId };
  if (previous !== undefined) {
    if (!Number.isSafeInteger(previous)) throw new AppError(400, 'Invalid previous count.');
    match.stock = previous;
  }
  const r = await Product.updateOne({ _id: productId, status: { $ne: 'archived' }, variants: { $elemMatch: match } }, { $set: { 'variants.$.stock': stock } });
  if (!r.matchedCount) throw new AppError(409, 'This size or stock level changed. Refresh and try again.');
  res.json({ success: true });
});

/* ── Coupons ───────────────────────────────────────────── */

exports.listCoupons = ah(async (req, res) => res.json({ success: true, coupons: await Coupon.find().sort({ createdAt: -1 }).lean() }));

function couponInput(b) {
  const code = str(b.code, 24).toUpperCase();
  if (!/^[A-Z0-9]{3,24}$/.test(code)) throw new AppError(400, 'Use 3 to 24 letters or numbers for the code.');
  const type = b.type === 'flat' ? 'flat' : 'percent';
  const value = num(b.value);
  if (!(value > 0) || (type === 'percent' && value > 90)) throw new AppError(400, 'Enter a value (percent up to 90).');
  const opt = v => (Number.isFinite(num(v)) && num(v) > 0 ? num(v) : undefined);
  const expiresAt = b.expiresAt ? new Date(b.expiresAt) : undefined;
  return {
    code,
    description: str(b.description, 160),
    type,
    value,
    maxDiscount: opt(b.maxDiscount),
    minSubtotal: opt(b.minSubtotal) || 0,
    usageLimit: opt(b.usageLimit),
    expiresAt: expiresAt && !isNaN(expiresAt) ? expiresAt : undefined,
    isActive: b.isActive !== false
  };
}

exports.createCoupon = ah(async (req, res) => {
  const data = couponInput(req.body);
  if (await Coupon.exists({ code: data.code })) throw new AppError(409, 'That code already exists.');
  res.status(201).json({ success: true, coupon: await Coupon.create(data) });
});

exports.updateCoupon = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Coupon not found.');
  const c = await Coupon.findById(req.params.id);
  if (!c) throw new AppError(404, 'Coupon not found.');
  const data = couponInput(req.body);
  if (data.code !== c.code && (await Coupon.exists({ code: data.code }))) throw new AppError(409, 'That code already exists.');
  for (const k of ['maxDiscount', 'usageLimit', 'expiresAt']) if (data[k] === undefined) c[k] = undefined;
  Object.assign(c, data);
  await c.save();
  res.json({ success: true, coupon: c });
});

/* ── Orders ────────────────────────────────────────────── */

function staffOrder(req, order) {
  const o = orders.orderJSON(order);
  if (req.user.role === 'admin') return { ...o, storeCanCancel: orders.ADMIN_CANCELLABLE.includes(o.status) };
  // Enough for dispatch, including COD, without payment IDs or account details.
  return {
    _id: o._id, orderNumber: o.orderNumber, status: o.status, createdAt: o.createdAt,
    items: o.items, shippingAddress: o.shippingAddress, tracking: o.tracking,
    totals: { total: o.totals.total }, payment: { method: o.payment.method, status: o.payment.status }
  };
}

exports.listOrders = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50, 200);
  const filter = {};
  const s = req.query.status;
  if (s === 'refunds' && req.user.role !== 'admin') throw new AppError(403, 'Admin access only.');
  if (s === 'refunds') filter['refund.status'] = { $in: ['pending', 'manual', 'failed'] };
  else if (s === 'dispatch') filter.status = { $in: ['confirmed', 'processing'] };
  else if (s === 'transit') filter.status = { $in: ['shipped', 'out_for_delivery'] };
  else if (Order.STATUSES.includes(s)) filter.status = s;
  const search = str(req.query.search, 60);
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ orderNumber: re }, { 'shippingAddress.fullName': re }];
    if (req.user.role === 'admin') {
      const users = await User.find({ $or: [{ email: re }, { name: re }] }, { _id: 1 }).limit(50).lean();
      filter.$or.push({ user: { $in: users.map(u => u._id) } });
    }
  }
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'name email phone'),
    Order.countDocuments(filter)
  ]);
  res.json({ items: items.map(o => staffOrder(req, o)), total, page, pages: Math.ceil(total / limit) });
});

async function findOrder(id) {
  if (!isId(id)) throw new AppError(404, 'Order not found.');
  const o = await Order.findById(id).populate('user', 'name email phone').populate('returnRequest');
  if (!o) throw new AppError(404, 'Order not found.');
  return o;
}

exports.getOrder = ah(async (req, res) => res.json({ success: true, order: staffOrder(req, await findOrder(req.params.id)) }));

/** The whole design of an ordered piece, with its pictures, for the workshop. */
exports.getDesign = ah(async (req, res) => {
  const ordered = isId(req.params.id) && await Order.exists({ 'items.custom.outfitId': req.params.id });
  const outfit = ordered && await CustomOutfit.findById(req.params.id).select('title source garment print').lean();
  if (!outfit) throw new AppError(404, 'That design could not be found.');
  res.json({ success: true, outfit });
});

const NEXT = { confirmed: ['processing'], processing: ['shipped'], shipped: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'] };

exports.setOrderStatus = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  const to = req.body.status;
  if (!(NEXT[order.status] || []).includes(to)) throw new AppError(409, `An order that is ${order.status.replace(/_/g, ' ')} can't move to ${String(to).replace(/_/g, ' ')}.`);
  if (to === 'shipped') {
    const t = req.body.tracking || {};
    const number = str(t.number, 60);
    if (!number) throw new AppError(400, 'Add a tracking number before shipping.');
    const url = str(t.url, 300);
    order.tracking = { carrier: str(t.carrier, 60), number, url: /^https?:\/\//.test(url) ? url : '' };
  }
  if (to === 'delivered') {
    order.deliveredAt = new Date();
    if (order.payment.method === 'cod' && order.payment.status === 'pending') {
      order.payment.status = 'paid';
      order.payment.paidAt = new Date();
    }
  }
  order.$where = { status: order.status };
  order.status = to;
  orders.addTimeline(order, to, str(req.body.note, 300) || undefined);
  await order.save();
  res.json({ success: true, order: staffOrder(req, order) });
});

exports.cancelOrder = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  const cancelled = await orders.cancelOrder(order, { by: 'admin', reason: str(req.body.reason, 200) || 'Cancelled by store' });
  res.json({ success: true, order: staffOrder(req, cancelled) });
});

exports.refundOrder = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  if (order.payment.status !== 'paid') throw new AppError(409, 'Only paid orders can be refunded.');
  if (!['cancelled', 'returned'].includes(order.status)) throw new AppError(409, 'Cancel the order or complete a return before refunding.');
  if (order.refund && !['none', 'failed'].includes(order.refund.status)) throw new AppError(409, 'A refund is already in progress for this order.');
  const amount = order.returnRequest?.refundAmount ?? order.totals.total;
  order.$where = { 'refund.status': order.refund.status, 'payment.status': 'paid' };
  orders.startRefund(order, amount, str(req.body.note, 200) || 'Refund by store');
  await order.save();
  await orders.processRefund(order._id);
  res.json({ success: true, order: orders.orderJSON(await findOrder(order._id)) });
});

/** Record a refund the store paid outside Razorpay (e.g. bank transfer for COD). */
exports.completeRefund = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  if (!order.refund || !['manual', 'failed'].includes(order.refund.status)) throw new AppError(409, 'There is no manual payout to record on this order.');
  const reference = str(req.body.reference, 100);
  if (!reference) throw new AppError(400, 'Add the payout reference (UTR or transaction id).');
  order.$where = { 'refund.status': order.refund.status, 'payment.status': 'paid' };
  order.refund.status = 'processed';
  order.refund.reference = reference;
  order.refund.at = new Date();
  order.payment.status = (order.refund.amount || 0) >= order.totals.total ? 'refunded' : 'partially_refunded';
  orders.addTimeline(order, 'refunded', `₹${order.refund.amount} refunded (ref ${reference})`);
  await order.save();
  res.json({ success: true, order: orders.orderJSON(order) });
});

/* ── Customers ─────────────────────────────────────────── */

async function withStats(users) {
  const ids = users.map(u => u._id);
  const stats = await Order.aggregate([
    { $match: { user: { $in: ids }, status: { $nin: ['pending_payment', 'cancelled'] } } },
    { $group: { _id: '$user', n: { $sum: 1 }, s: { $sum: { $cond: [
      { $in: ['$payment.status', ['paid', 'partially_refunded']] },
      { $subtract: ['$totals.total', { $cond: [{ $eq: ['$refund.status', 'processed'] }, { $ifNull: ['$refund.amount', 0] }, 0] }] },
      0
    ] } } } }
  ]);
  const m = new Map(stats.map(s => [String(s._id), s]));
  return users.map(u => ({
    _id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    invited: u.inviteUntil > new Date(),
    isActive: u.isActive,
    createdAt: u.createdAt,
    orderCount: m.get(String(u._id))?.n || 0,
    totalSpent: m.get(String(u._id))?.s || 0
  }));
}

exports.listCustomers = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50, 200);
  const filter = {};
  if (['customer', 'manager', 'admin'].includes(req.query.role)) filter.role = req.query.role;
  const search = str(req.query.search, 60);
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: re }, { email: re }, { phone: re }];
  }
  const [users, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), User.countDocuments(filter)]);
  res.json({ items: await withStats(users), total, page, pages: Math.ceil(total / limit) });
});

exports.getCustomer = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Customer not found.');
  const u = await User.findById(req.params.id).lean();
  if (!u) throw new AppError(404, 'Customer not found.');
  const [[customer], list, addresses] = await Promise.all([
    withStats([u]),
    Order.find({ user: u._id }).sort({ createdAt: -1 }).limit(50),
    Address.find({ user: u._id }).lean()
  ]);
  res.json({ success: true, customer, orders: list.map(orders.orderJSON), addresses });
});

exports.changeRole = ah(async (req, res) => {
  const { id } = req.params;
  const { role, password } = req.body;
  if (!isId(id) || id === String(req.user._id) || !['customer', 'manager'].includes(role)) {
    throw new AppError(400, 'Choose another account and a valid role.');
  }
  const admin = await User.findOne({ _id: req.user._id, isActive: true, role: 'admin', tokenVersion: req.user.tokenVersion }).select('+passwordHash');
  if (!admin || typeof password !== 'string' || password.length > 128 || !(await admin.checkPassword(password))) {
    throw new AppError(403, 'Confirm your admin password.');
  }
  if (role === 'manager' && config.staffMfa) {
    await staff.invite(id);
    return res.status(202).json({ success: true, invited: true });
  }
  // Never grant admin here. Revoke existing sessions and outstanding reset codes.
  const user = await User.findOneAndUpdate(
    { _id: id, ...(role === 'manager' ? { role: 'customer', isActive: true } : {
      $or: [{ role: 'manager' }, { role: 'customer', inviteUntil: { $gt: new Date() } }]
    }) },
    { $set: { role }, $inc: { tokenVersion: 1 }, $unset: { reset: 1, challenge: 1, staffSecret: 1, staffCounter: 1, recovery: 1, inviteHash: 1, inviteUntil: 1, inviteAttempts: 1 } }, { returnDocument: 'after' }
  );
  if (!user) throw new AppError(409, 'Check the account is active and its role has not changed.');
  res.json({ success: true, user: user.toPublic() });
});

exports.updateCustomer = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Customer not found.');
  if (String(req.params.id) === String(req.user._id)) throw new AppError(400, 'You can’t suspend your own account.');
  if (typeof req.body.isActive !== 'boolean') throw new AppError(400, 'Nothing to update.');
  const u = await User.findOneAndUpdate(
    { _id: req.params.id, role: { $in: ['manager', 'customer'] }, isActive: !req.body.isActive },
    { $set: { isActive: req.body.isActive }, $inc: { tokenVersion: 1 }, $unset: { reset: 1, challenge: 1, inviteHash: 1, inviteUntil: 1, inviteAttempts: 1 } }, { returnDocument: 'after' }
  );
  if (!u) throw new AppError(409, 'This account cannot be changed. Refresh and try again.');
  const [customer] = await withStats([u.toObject()]);
  res.json({ success: true, customer });
});

/* ── Returns ───────────────────────────────────────────── */

exports.listReturns = ah(async (req, res) => {
  const filter = ['requested', 'approved', 'rejected', 'received', 'refunded'].includes(req.query.status) ? { status: req.query.status } : {};
  const { page, limit, skip } = paging(req.query, 200, 200);
  const manager = req.user.role === 'manager';
  const [list, total] = await Promise.all([
    ReturnRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit)
      .select(manager ? '-refundAmount' : '').populate('user', manager ? 'name' : 'name email')
      .populate('order', 'orderNumber items._id items.name items.size items.color' + (manager ? '' : ' refund.status')).lean(),
    ReturnRequest.countDocuments(filter)
  ]);
  res.json({ success: true, returns: list, page, pages: Math.ceil(total / limit) });
});

const RETURN_NEXT = { requested: ['approved', 'rejected'], approved: ['received'], received: ['refunded'] };

async function updateReturn(req) {
  if (req.body.status === 'refunded' && req.user.role !== 'admin') throw new AppError(403, 'Only administrators can issue refunds.');
  if (!isId(req.params.id)) throw new AppError(404, 'Return not found.');
  const rr = await ReturnRequest.findById(req.params.id);
  if (!rr) throw new AppError(404, 'Return not found.');
  const to = req.body.status;
  if (!(RETURN_NEXT[rr.status] || []).includes(to)) throw new AppError(409, `A ${rr.status} return can't move to ${to}.`);
  const order = await Order.findById(rr.order);
  if (!order) throw new AppError(404, 'The order for this return no longer exists.');
  rr.adminNote = str(req.body.adminNote, 500) || rr.adminNote;

  const returned = rr.items
    .map(ri => {
      const it = order.items.id(ri.orderItem);
      return it ? { it, qty: Math.min(ri.qty, it.qty) } : null;
    })
    .filter(Boolean);

  const restock = to === 'received' && !rr.restocked;
  if (restock) rr.restocked = true;
  if (to === 'refunded') {
    // Refund the returned items' share of what was paid for goods (shipping isn't refunded).
    const goods = returned.reduce((s, { it, qty }) => s + it.unitPrice * qty, 0);
    const share = order.totals.subtotal > 0 ? (order.totals.subtotal - order.totals.discount) / order.totals.subtotal : 1;
    rr.refundAmount = Math.round(goods * share);
    order.status = 'returned';
    orders.addTimeline(order, 'returned', 'Return received');
  }
  // A single writer wins the transition before any payout or stock increment.
  rr.$where = { status: rr.status };
  rr.status = to;
  orders.addTimeline(order, `return_${to}`, rr.adminNote || undefined);
  await rr.save();
  if (restock) await orders.releaseStock(order, returned.map(({ it, qty }) => ({ kind: it.kind, product: it.product, variantId: it.variantId, qty })));
  if (to === 'refunded' && order.payment.status === 'paid') await orders.startRefund(order, rr.refundAmount, 'Return refund');
  await order.save();
  return rr;
}

exports.updateReturn = ah(async (req, res) => {
  const rr = await atomic(() => updateReturn(req));
  if (rr.status === 'refunded') await orders.processRefund(rr.order);
  res.json({ success: true, return: rr });
});
