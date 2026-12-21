const Order = require('../models/Order');
const atomic = require('../services/atomic');
const Address = require('../models/Address');
const ReturnRequest = require('../models/ReturnRequest');
const config = require('../config/env');
const razorpay = require('../services/razorpayService');
const orders = require('../services/orderService');
const { buildCart } = require('../services/pricing');
const { getCart } = require('./cartController');
const { AppError, ah, isId, str } = require('../utils/http');

const codAvailable = total => total <= config.store.codLimit;

exports.quote = ah(async (req, res) => {
  const cart = await getCart(req.user._id);
  const { cart: payload } = await buildCart(cart.items, cart.couponCode, req.user._id);
  res.json({
    success: true,
    totals: payload.totals,
    codAvailable: codAvailable(payload.totals.total),
    codLimit: config.store.codLimit,
    onlinePaymentsEnabled: razorpay.isConfigured(),
    hasIssues: payload.hasIssues
  });
});

async function placeOrder(req) {
  const method = req.body.paymentMethod;
  if (!['razorpay', 'cod'].includes(method)) throw new AppError(400, 'Choose how you want to pay.');
  if (method === 'razorpay' && !razorpay.isConfigured()) throw new AppError(503, 'Online payment is not available right now. Choose cash on delivery.');
  if (!isId(req.body.addressId)) throw new AppError(400, 'Choose a delivery address.');
  const address = await Address.findOne({ _id: req.body.addressId, user: req.user._id }).lean();
  if (!address) throw new AppError(400, 'Choose a delivery address.');

  const cart = await getCart(req.user._id);
  if (!cart.items.length) throw new AppError(400, 'Your bag is empty.');
  const { cart: priced, coupon } = await buildCart(cart.items, cart.couponCode, req.user._id);
  if (priced.hasIssues) throw new AppError(409, 'Some items in your bag need attention before you can check out.');
  if (method === 'cod' && !codAvailable(priced.totals.total)) {
    throw new AppError(400, `Cash on delivery is available on orders up to ₹${config.store.codLimit.toLocaleString('en-IN')}.`);
  }

  const items = priced.items.map(l => ({
    product: l.product._id,
    variantId: l.variantId,
    name: l.product.name,
    image: l.custom?.previewImage || l.product.images[0],
    size: l.size,
    color: l.color,
    qty: l.qty,
    unitPrice: l.unitPrice,
    lineTotal: l.lineTotal,
    kind: l.kind,
    custom: l.custom || undefined
  }));

  await orders.reserveStock(items);
  let couponReserved = false;
  if (coupon && priced.totals.discount > 0) {
    couponReserved = await orders.reserveCoupon(coupon.code);
    if (!couponReserved) {
      await orders.releaseStock({ items });
      throw new AppError(409, `${coupon.code} has just run out. Remove it and try again.`);
    }
  }

  const online = method === 'razorpay';
  const { _id, user, isDefault, label, createdAt, updatedAt, __v, ...shippingAddress } = address;
  let order;
  try {
    order = await Order.create({
      orderNumber: orders.newOrderNumber(),
      user: req.user._id,
      items,
      shippingAddress,
      totals: priced.totals,
      couponReserved,
      status: online ? 'pending_payment' : 'confirmed',
      payment: { method, status: 'pending' },
      expiresAt: online ? new Date(Date.now() + config.store.paymentWindowMinutes * 60 * 1000) : undefined,
      timeline: [
        { status: 'placed', note: online ? 'Order placed, waiting for payment' : 'Order placed, cash on delivery', at: new Date() },
        ...(online ? [] : [{ status: 'confirmed', note: 'Confirmed for cash on delivery', at: new Date() }])
      ]
    });
  } catch (err) {
    await orders.releaseStock({ items });
    if (couponReserved) await orders.releaseCoupon(coupon.code);
    throw err;
  }

  cart.items = [];
  cart.couponCode = null;
  await cart.save();
  return order;
}

exports.create = ah(async (req, res) => {
  const order = await atomic(() => placeOrder(req));
  res.status(201).json({ success: true, order: orders.orderJSON(order) });
});

exports.list = ah(async (req, res) => {
  const list = await Order.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100).populate('returnRequest');
  res.json({ success: true, orders: list.map(orders.orderJSON) });
});

async function ownOrder(req) {
  if (!isId(req.params.id)) throw new AppError(404, 'That order could not be found.');
  const order = await Order.findOne({ _id: req.params.id, user: req.user._id }).populate('returnRequest');
  if (!order) throw new AppError(404, 'That order could not be found.');
  return order;
}

exports.get = ah(async (req, res) => res.json({ success: true, order: orders.orderJSON(await ownOrder(req)) }));

exports.cancel = ah(async (req, res) => {
  const order = await ownOrder(req);
  const reason = str(req.body.reason, 80);
  if (!reason) throw new AppError(400, 'Tell us why you’re cancelling.');
  const cancelled = await orders.cancelOrder(order, { by: 'customer', reason, details: str(req.body.details, 500) });
  res.json({ success: true, order: orders.orderJSON(cancelled) });
});

async function requestReturn(req) {
  const order = await ownOrder(req);
  const json = orders.orderJSON(order);
  if (!json.canReturn) throw new AppError(409, `Returns are open for ${config.store.returnWindowDays} days after delivery, for ready-made pieces.`);
  const reason = str(req.body.reason, 80);
  if (!reason) throw new AppError(400, 'Choose a reason for the return.');
  const wanted = Array.isArray(req.body.items) ? req.body.items : [];
  const items = [];
  for (const w of wanted) {
    const it = order.items.find(i => String(i._id) === String(w?.orderItem));
    if (!it || it.kind !== 'standard') continue;
    if (items.some(i => i.orderItem.equals(it._id))) throw new AppError(400, 'Choose each item only once.');
    const qty = Math.min(it.qty, Math.max(1, parseInt(w.qty, 10) || it.qty));
    items.push({ orderItem: it._id, qty });
  }
  if (!items.length) throw new AppError(400, 'Choose at least one ready-made item to return.');
  const rr = await ReturnRequest.create({ order: order._id, user: req.user._id, items, reason, details: str(req.body.details, 1000) });
  order.returnRequest = rr._id;
  orders.addTimeline(order, 'return_requested', reason);
  await order.save();
  return order.populate('returnRequest');
}

exports.requestReturn = ah(async (req, res) => {
  const order = await atomic(() => requestReturn(req));
  res.status(201).json({ success: true, order: orders.orderJSON(order) });
});
