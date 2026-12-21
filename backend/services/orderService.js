/** Order lifecycle: stock reservation, payment, cancellation, refunds, expiry. */
const crypto = require('crypto');
const Order = require('../models/Order');
const Product = require('../models/Product');
const atomic = require('./atomic');
const Coupon = require('../models/Coupon');
const config = require('../config/env');
const razorpay = require('./razorpayService');
const { AppError } = require('../utils/http');

function newOrderNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `CF${ymd}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

/** Atomically take stock for standard items; undo everything if any line can't be filled. */
async function reserveStock(items) {
  const done = [];
  for (const it of items) {
    if (it.kind !== 'standard') continue;
    const res = await Product.updateOne(
      { _id: it.product, status: 'active', variants: { $elemMatch: { _id: it.variantId, stock: { $gte: it.qty } } } },
      { $inc: { 'variants.$.stock': -it.qty } }
    );
    if (res.modifiedCount !== 1) {
      for (const d of done) await Product.updateOne({ _id: d.product, 'variants._id': d.variantId }, { $inc: { 'variants.$.stock': d.qty } });
      throw new AppError(409, `${it.name} (${it.size}) just sold out or has fewer pieces left. Review your bag and try again.`);
    }
    done.push(it);
  }
}

async function releaseStock(order, items = order.items) {
  for (const it of items) {
    if (it.kind !== 'standard' || !it.variantId) continue;
    await Product.updateOne({ _id: it.product, 'variants._id': it.variantId }, { $inc: { 'variants.$.stock': it.qty } });
  }
}

/** Count one use of a coupon; false if it ran out in the meantime. */
async function reserveCoupon(code) {
  const res = await Coupon.updateOne(
    {
      code,
      isActive: true,
      $or: [{ usageLimit: { $exists: false } }, { usageLimit: null }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }]
    },
    { $inc: { usedCount: 1 } }
  );
  return res.modifiedCount === 1;
}

const releaseCoupon = code => Coupon.updateOne({ code, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } });

function addTimeline(order, status, note) {
  order.timeline.push({ status, note, at: new Date() });
}

// Record the intent in the same commit as the cancellation or return.
function startRefund(order, amount, note) {
  amount = Math.min(Math.round(amount), order.totals.total);
  if (!(amount > 0) || order.payment.status !== 'paid' || !['none', 'failed'].includes(order.refund.status || 'none')) {
    throw new AppError(409, 'Check the payment and existing refund before proceeding.');
  }
  const online = order.payment.method === 'razorpay';
  if (order.refund.status === 'failed' && !order.refund.razorpayRefundId) {
    throw new AppError(409, 'Confirm the existing refund with the provider before recording a manual payout.');
  }
  order.refund = {
    status: online ? 'pending' : 'manual', amount, note, at: new Date(),
    ...(online && { requestKey: crypto.randomUUID(), nextCheck: new Date(), attempts: 0 })
  };
  addTimeline(order, 'refund', 'Refund of ₹' + amount + (online ? ' queued for Razorpay' : ' to be paid out by the store'));
}

async function reconcileRefund(refund) {
  if (!refund?.id || !refund.payment_id || !['processed', 'failed', 'pending'].includes(refund.status)) return;
  const order = await Order.findOne({ 'payment.razorpayPaymentId': refund.payment_id });
  if (!order || order.refund?.status === 'processed') return;
  if (!['pending', 'failed'].includes(order.refund?.status) || refund.amount !== Math.round(order.refund.amount * 100) ||
      (refund.currency && refund.currency !== 'INR') ||
      (order.refund.razorpayRefundId && order.refund.razorpayRefundId !== refund.id)) {
    throw new AppError(409, 'Refund does not match this order.');
  }
  if (order.refund.status === 'failed' && refund.status !== 'processed') return;
  const changes = { 'refund.razorpayRefundId': refund.id, 'refund.status': refund.status };
  const update = { $set: changes };
  if (refund.status === 'processed') {
    changes['payment.status'] = refund.amount >= Math.round(order.totals.total * 100) ? 'refunded' : 'partially_refunded';
    changes['refund.at'] = new Date();
    update.$push = { timeline: { status: 'refunded', note: '₹' + order.refund.amount + ' refunded', at: new Date() } };
  } else if (refund.status === 'failed') {
    update.$push = { timeline: { status: 'refund', note: 'Refund failed. The store will follow up.', at: new Date() } };
  }
  await Order.updateOne({ _id: order._id, 'refund.status': order.refund.status, 'payment.status': 'paid',
    'refund.razorpayRefundId': order.refund.razorpayRefundId || null }, update);
}

// A timed lease allows another worker to recover after an interrupted request.
// Never initiate a new payment for an unknown outcome. Reuse the original key.
async function processRefund(id) {
  if (!razorpay.isConfigured()) return;
  const order = await Order.findOneAndUpdate({
    _id: id, 'refund.status': 'pending', 'payment.method': 'razorpay', 'payment.status': 'paid',
    'refund.nextCheck': { $lte: new Date() }, 'refund.requestKey': { $exists: true }
  }, { $set: { 'refund.nextCheck': new Date(Date.now() + 120000) }, $inc: { 'refund.attempts': 1 } }, { returnDocument: 'after' });
  if (!order) return;
  const r = order.refund;
  try {
    if (!order.payment.razorpayPaymentId) throw new Error();
    if (!r.razorpayRefundId && (r.attempts > 6 || Date.now() - r.at.getTime() > 3600000)) {
      await Order.updateOne({ _id: id, 'refund.status': 'pending', 'refund.razorpayRefundId': null },
        { $unset: { 'refund.nextCheck': 1 }, $set: { 'refund.note': 'Check payment provider before taking further action' } });
      console.error('[refund] provider review required', order.orderNumber);
      return;
    }
    const result = r.razorpayRefundId ? await razorpay.fetchRefund(r.razorpayRefundId)
      : await razorpay.refund(order.payment.razorpayPaymentId, Math.round(r.amount * 100), { orderNumber: order.orderNumber }, r.requestKey);
    if (result.payment_id !== order.payment.razorpayPaymentId) throw new Error();
    await reconcileRefund(result);
  } catch {
    console.error('[refund] reconciliation scheduled', order.orderNumber);
  }
}

async function processRefundQueue() {
  const due = await Order.find({ 'refund.status': 'pending', 'refund.nextCheck': { $lte: new Date() } }).sort({ 'refund.nextCheck': 1 }).limit(30).select('_id');
  for (const order of due) await processRefund(order._id);
}

const CUSTOMER_CANCELLABLE = ['pending_payment', 'confirmed'];
const ADMIN_CANCELLABLE = ['pending_payment', 'confirmed', 'processing'];

async function cancelOrder(order, { by, reason, details }) {
  const cancelled = await atomic(async () => {
    const fresh = await Order.findById(order._id);
    if (!fresh) throw new AppError(404, 'Order not found.');
    if (by === 'system' && fresh.status !== 'pending_payment') return fresh;
    return applyCancellation(fresh, { by, reason, details });
  });
  await processRefund(cancelled._id);
  return Order.findById(cancelled._id).populate('returnRequest');
}

async function applyCancellation(order, { by, reason, details }) {
  const allowed = by === 'admin' ? ADMIN_CANCELLABLE : CUSTOMER_CANCELLABLE;
  if (!allowed.includes(order.status)) {
    throw new AppError(409, by === 'admin' ? 'This order can no longer be cancelled.' : 'This order is already being prepared and can no longer be cancelled. You can request a return after delivery.');
  }
  order.$where = { status: order.status, 'payment.status': order.payment.status };
  const wasPending = order.status === 'pending_payment';
  order.status = 'cancelled';
  order.expiresAt = undefined;
  order.cancellation = { reason, details, at: new Date(), by };
  addTimeline(order, 'cancelled', reason);
  if (!order.stockReleased) {
    await releaseStock(order);
    order.stockReleased = true;
  }
  if (wasPending && order.couponReserved && order.totals.couponCode) {
    await releaseCoupon(order.totals.couponCode);
    order.couponReserved = false;
  }
  if (order.payment.status === 'paid') await startRefund(order, order.totals.total, 'Order cancelled');
  await order.save();
  return order;
}

function capturedFor(order, payment) {
  return !!payment?.id && payment.status === 'captured' && payment.currency === 'INR' &&
    payment.order_id === order.payment.razorpayOrderId && payment.amount === Math.round(order.totals.total * 100);
}

async function markPaid(order, paymentId, source) {
  if (['paid', 'refunded', 'partially_refunded'].includes(order.payment.status)) {
    if (order.payment.razorpayPaymentId !== paymentId) throw new AppError(409, 'Review the payment reference.');
    return order;
  }
  if (order.payment.method !== 'razorpay' || !['pending_payment', 'payment_failed', 'cancelled'].includes(order.status)) {
    throw new AppError(409, 'Check the current order status.');
  }
  order.$where = { status: order.status, 'payment.status': order.payment.status };
  order.payment.status = 'paid';
  order.payment.razorpayPaymentId = paymentId;
  order.payment.paidAt = new Date();
  order.payment.failureReason = undefined;
  order.payment.awaitingCapture = false;
  if (order.status !== 'cancelled') {
    order.status = 'confirmed';
    order.expiresAt = undefined;
    addTimeline(order, 'confirmed', 'Payment received (' + source + ')');
  } else {
    startRefund(order, order.totals.total, 'Payment received after cancellation');
  }
  await order.save();
  return order;
}

/** Cancel unpaid online orders whose payment window has passed. Checks Razorpay first so a captured payment is never lost. */
async function expireUnpaidOrders() {
  const due = await Order.find({
    status: 'pending_payment', 'payment.method': 'razorpay',
    $or: [{ expiresAt: { $lt: new Date() } }, { 'payment.awaitingCapture': true }]
  }).sort({ 'payment.lastCheckedAt': 1, expiresAt: 1 }).limit(50);
  for (const order of due) {
    try {
      if (order.payment.razorpayOrderId && !razorpay.isConfigured()) continue;
      await Order.updateOne({ _id: order._id, status: 'pending_payment' }, { $set: { 'payment.lastCheckedAt': new Date() } });
      if (order.payment.razorpayOrderId) {
        const payments = await razorpay.fetchOrderPayments(order.payment.razorpayOrderId);
        const captured = payments.find(p => capturedFor(order, p));
        if (!captured && payments.some(p => ['captured', 'authorized'].includes(p.status))) {
          console.warn('[orders] awaiting provider reconciliation', order.orderNumber);
          continue;
        }
        if (captured) {
          await markPaid(order, captured.id, 'reconciled');
          continue;
        }
      }
      if (order.expiresAt > new Date()) continue;
      await cancelOrder(order, { by: 'system', reason: `Payment not completed within ${config.store.paymentWindowMinutes} minutes` });
    } catch (err) {
      console.error('[orders] expiry failed for', order.orderNumber, err.name);
    }
  }
}

function startExpiryJob() {
  const t = setInterval(() => {
    expireUnpaidOrders().catch(() => console.error('[orders] expiry job failed'));
    processRefundQueue().catch(() => console.error('[refund] queue failed'));
  }, 60 * 1000);
  t.unref();
}

/** Fields the client needs on top of the stored order. */
function orderJSON(order) {
  const o = order.toObject ? order.toObject({ flattenMaps: true }) : order;
  delete o.__v;
  delete o.stockReleased;
  delete o.couponReserved;
  if (o.refund) {
    delete o.refund.requestKey;
    delete o.refund.nextCheck;
    delete o.refund.attempts;
    delete o.refund.note;
  }
  const deliveredAt = o.deliveredAt ? new Date(o.deliveredAt) : null;
  const inWindow = deliveredAt && Date.now() - deliveredAt.getTime() < config.store.returnWindowDays * 86400000;
  o.canCancel = CUSTOMER_CANCELLABLE.includes(o.status);
  o.canReturn = o.status === 'delivered' && !!inWindow && !o.returnRequest && o.items.some(i => i.kind === 'standard');
  o.returnRequest = o.returnRequest && typeof o.returnRequest === 'object' && o.returnRequest.status ? o.returnRequest : null;
  if (!o.refund || !o.refund.status) o.refund = { status: 'none' };
  return o;
}

module.exports = {
  newOrderNumber,
  reserveStock,
  releaseStock,
  reserveCoupon,
  releaseCoupon,
  addTimeline,
  startRefund,
  processRefund,
  processRefundQueue,
  ADMIN_CANCELLABLE,
  reconcileRefund,
  capturedFor,
  cancelOrder,
  markPaid,
  expireUnpaidOrders,
  startExpiryJob,
  orderJSON,
  ADMIN_CANCELLABLE
};
