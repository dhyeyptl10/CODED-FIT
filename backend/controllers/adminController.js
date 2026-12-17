const path = require('path');
const fs = require('fs');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Coupon = require('../models/Coupon');
const Order = require('../models/Order');
const User = require('../models/User');
const Address = require('../models/Address');
const ReturnRequest = require('../models/ReturnRequest');
const CustomOutfit = require('../models/CustomOutfit');
const orders = require('../services/orderService');
const avatarStore = require('../services/avatarStore');
const { productJSON } = require('../services/serialize');
const { IMAGE } = require('../middleware/upload');
const { AppError, ah, escapeRegex, isId, str, num, paging, slugify } = require('../utils/http');

const LOW_STOCK = 5;

/* ── Dashboard ─────────────────────────────────────────── */

exports.metrics = ah(async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const paid = { 'payment.status': { $in: ['paid', 'partially_refunded'] } };
  const [rev, rev30, ordersN, orders30, awaiting, customers, products, low, openReturns, pendingRefunds, recent] = await Promise.all([
    Order.aggregate([{ $match: paid }, { $group: { _id: null, s: { $sum: '$totals.total' } } }]),
    Order.aggregate([{ $match: { ...paid, createdAt: { $gte: since } } }, { $group: { _id: null, s: { $sum: '$totals.total' } } }]),
    Order.countDocuments({ status: { $ne: 'pending_payment' } }),
    Order.countDocuments({ status: { $ne: 'pending_payment' }, createdAt: { $gte: since } }),
    Order.countDocuments({ status: { $in: ['confirmed', 'processing'] } }),
    User.countDocuments({ role: 'customer' }),
    Product.countDocuments({ status: 'active', studioType: { $exists: false } }),
    Product.aggregate([{ $match: { status: 'active' } }, { $unwind: '$variants' }, { $match: { 'variants.stock': { $lte: LOW_STOCK } } }, { $count: 'n' }]),
    ReturnRequest.countDocuments({ status: { $in: ['requested', 'approved', 'received'] } }),
    Order.countDocuments({ 'refund.status': { $in: ['pending', 'manual', 'failed'] } }),
    Order.find().sort({ createdAt: -1 }).limit(8).populate('user', 'name email')
  ]);
  res.json({
    success: true,
    metrics: {
      revenue: rev[0]?.s || 0,
      revenue30d: rev30[0]?.s || 0,
      orders: ordersN,
      orders30d: orders30,
      awaitingFulfilment: awaiting,
      customers,
      products,
      lowStockVariants: low[0]?.n || 0,
      openReturns,
      pendingRefunds,
      recentOrders: recent.map(orders.orderJSON)
    }
  });
});

/* ── Uploads ───────────────────────────────────────────── */

exports.upload = ah(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose a file to upload.');
  const ext = path.extname(req.file.filename).toLowerCase();
  if (IMAGE[ext] && req.file.size > 10 * 1024 * 1024) {
    fs.unlink(req.file.path, () => {});
    throw new AppError(413, 'Images can be up to 10 MB.');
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
  const filter = ['low', 'out', 'all'].includes(req.query.filter) ? req.query.filter : 'low';
  const stockMatch = filter === 'low' ? { 'variants.stock': { $lte: LOW_STOCK } } : filter === 'out' ? { 'variants.stock': { $lte: 0 } } : {};
  const [rows, held] = await Promise.all([
    Product.aggregate([
      { $match: { status: { $ne: 'archived' } } },
      { $unwind: '$variants' },
      { $match: stockMatch },
      { $sort: { 'variants.stock': 1, name: 1 } },
      { $limit: 500 },
      { $project: { productId: '$_id', productName: '$name', variantId: '$variants._id', sku: '$variants.sku', size: '$variants.size', color: '$variants.color', stock: '$variants.stock' } }
    ]),
    // Units in unpaid orders are already taken off stock; report them as reserved.
    Order.aggregate([{ $match: { status: 'pending_payment' } }, { $unwind: '$items' }, { $group: { _id: '$items.variantId', n: { $sum: '$items.qty' } } }])
  ]);
  const h = new Map(held.map(x => [String(x._id), x.n]));
  res.json({
    success: true,
    rows: rows.map(r => ({ ...r, _id: undefined, reserved: h.get(String(r.variantId)) || 0, available: Math.max(0, r.stock) }))
  });
});

exports.setStock = ah(async (req, res) => {
  const { productId, variantId } = req.params;
  if (!isId(productId) || !isId(variantId)) throw new AppError(404, 'Variant not found.');
  const stock = parseInt(req.body.stock, 10);
  if (!(stock >= 0 && stock <= 100000)) throw new AppError(400, 'Enter a stock count of 0 or more.');
  const r = await Product.updateOne({ _id: productId, 'variants._id': variantId }, { $set: { 'variants.$.stock': stock } });
  if (!r.matchedCount) throw new AppError(404, 'Variant not found.');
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

exports.listOrders = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50, 200);
  const filter = {};
  const s = req.query.status;
  if (s === 'refunds') filter['refund.status'] = { $in: ['pending', 'manual', 'failed'] };
  else if (Order.STATUSES.includes(s)) filter.status = s;
  const search = str(req.query.search, 60);
  if (search) {
    const re = new RegExp(escapeRegex(search), 'i');
    const users = await User.find({ $or: [{ email: re }, { name: re }] }, { _id: 1 }).limit(50).lean();
    filter.$or = [{ orderNumber: re }, { user: { $in: users.map(u => u._id) } }];
  }
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'name email phone'),
    Order.countDocuments(filter)
  ]);
  res.json({ items: items.map(orders.orderJSON), total, page, pages: Math.ceil(total / limit) });
});

async function findOrder(id) {
  if (!isId(id)) throw new AppError(404, 'Order not found.');
  const o = await Order.findById(id).populate('user', 'name email phone').populate('returnRequest');
  if (!o) throw new AppError(404, 'Order not found.');
  return o;
}

exports.getOrder = ah(async (req, res) => res.json({ success: true, order: orders.orderJSON(await findOrder(req.params.id)) }));

/** The whole design of an ordered piece, with its pictures, for the workshop. */
exports.getDesign = ah(async (req, res) => {
  const outfit = isId(req.params.id) && (await CustomOutfit.findById(req.params.id).lean());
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
  order.status = to;
  orders.addTimeline(order, to, str(req.body.note, 300) || undefined);
  await order.save();
  res.json({ success: true, order: orders.orderJSON(order) });
});

exports.cancelOrder = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  await orders.cancelOrder(order, { by: 'admin', reason: str(req.body.reason, 200) || 'Cancelled by store' });
  res.json({ success: true, order: orders.orderJSON(order) });
});

exports.refundOrder = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  if (order.payment.status !== 'paid') throw new AppError(409, 'Only paid orders can be refunded.');
  if (!['cancelled', 'returned'].includes(order.status)) throw new AppError(409, 'Cancel the order or complete a return before refunding.');
  if (order.refund && !['none', 'failed'].includes(order.refund.status)) throw new AppError(409, 'A refund is already in progress for this order.');
  const amount = order.returnRequest?.refundAmount || order.totals.total;
  await orders.startRefund(order, amount, str(req.body.note, 200) || 'Refund by store');
  await order.save();
  res.json({ success: true, order: orders.orderJSON(order) });
});

/** Record a refund the store paid outside Razorpay (e.g. bank transfer for COD). */
exports.completeRefund = ah(async (req, res) => {
  const order = await findOrder(req.params.id);
  if (!order.refund || !['manual', 'failed', 'pending'].includes(order.refund.status)) throw new AppError(409, 'There is no open refund on this order.');
  const reference = str(req.body.reference, 100);
  if (!reference) throw new AppError(400, 'Add the payout reference (UTR or transaction id).');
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
    { $group: { _id: '$user', n: { $sum: 1 }, s: { $sum: '$totals.total' } } }
  ]);
  const m = new Map(stats.map(s => [String(s._id), s]));
  return users.map(u => ({
    _id: u._id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
    orderCount: m.get(String(u._id))?.n || 0,
    totalSpent: m.get(String(u._id))?.s || 0
  }));
}

exports.listCustomers = ah(async (req, res) => {
  const { page, limit, skip } = paging(req.query, 50, 200);
  const filter = {};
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

exports.updateCustomer = ah(async (req, res) => {
  if (!isId(req.params.id)) throw new AppError(404, 'Customer not found.');
  if (String(req.params.id) === String(req.user._id)) throw new AppError(400, 'You can’t suspend your own account.');
  const u = await User.findById(req.params.id);
  if (!u) throw new AppError(404, 'Customer not found.');
  if (u.role === 'admin') throw new AppError(400, 'Admin accounts can’t be suspended here.');
  if (typeof req.body.isActive !== 'boolean') throw new AppError(400, 'Nothing to update.');
  u.isActive = req.body.isActive;
  if (!u.isActive) u.tokenVersion = (u.tokenVersion || 0) + 1; // sign them out everywhere
  await u.save();
  const [customer] = await withStats([u.toObject()]);
  res.json({ success: true, customer });
});

/* ── Returns ───────────────────────────────────────────── */

exports.listReturns = ah(async (req, res) => {
  const filter = ['requested', 'approved', 'rejected', 'received', 'refunded'].includes(req.query.status) ? { status: req.query.status } : {};
  const list = await ReturnRequest.find(filter).sort({ createdAt: -1 }).limit(200).populate('user', 'name email').populate('order').lean();
  res.json({ success: true, returns: list });
});

const RETURN_NEXT = { requested: ['approved', 'rejected'], approved: ['received'], received: ['refunded'] };

exports.updateReturn = ah(async (req, res) => {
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

  if (to === 'received' && !rr.restocked) {
    await orders.releaseStock(order, returned.map(({ it, qty }) => ({ kind: it.kind, product: it.product, variantId: it.variantId, qty })));
    rr.restocked = true;
  }
  if (to === 'refunded') {
    // Refund the returned items' share of what was paid for goods (shipping isn't refunded).
    const goods = returned.reduce((s, { it, qty }) => s + it.unitPrice * qty, 0);
    const share = order.totals.subtotal > 0 ? (order.totals.subtotal - order.totals.discount) / order.totals.subtotal : 1;
    rr.refundAmount = Math.round(goods * share);
    order.status = 'returned';
    orders.addTimeline(order, 'returned', 'Return received');
    if (order.payment.status === 'paid') await orders.startRefund(order, rr.refundAmount, 'Return refund');
  }
  rr.status = to;
  orders.addTimeline(order, `return_${to}`, rr.adminNote || undefined);
  await rr.save();
  await order.save();
  res.json({ success: true, return: rr });
});
