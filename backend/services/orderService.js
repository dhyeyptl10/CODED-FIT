/** Order lifecycle: stock reservation, payment, cancellation, refunds, expiry. */
const crypto = require('crypto');
const Order = require('../models/Order');
const Product = require('../models/Product');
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
      await Promise.all(done.map(d => Product.updateOne({ _id: d.product, 'variants._id': d.variantId }, { $inc: { 'variants.$.stock': d.qty } })));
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

/** Start a refund. Razorpay payments are refunded through Razorpay; anything else needs a manual payout. */
async function startRefund(order, amount, note) {
  amount = Math.min(Math.round(amount), order.totals.total);
  order.refund = order.refund || {};
  order.refund.amount = amount;
  order.refund.note = note;
  order.refund.at = new Date();
  const online = order.payment.method === 'razorpay' && order.payment.status === 'paid' && order.payment.razorpayPaymentId;
  if (online && razorpay.isConfigured()) {
    try {
      const r = await razorpay.refund(order.payment.razorpayPaymentId, amount * 100, { orderNumber: order.orderNumber });
      order.refund.razorpayRefundId = r.id;
      order.refund.status = r.status === 'processed' ? 'processed' : 'pending';
      if (order.refund.status === 'processed') order.payment.status = amount >= order.totals.total ? 'refunded' : 'partially_refunded';
      addTimeline(order, 'refund', `Refund of ₹${amount} started with Razorpay`);
    } catch (err) {
      order.refund.status = 'failed';
      order.refund.note = `${note}. Razorpay: ${err.message}`;
      addTimeline(order, 'refund', 'Refund could not be started automatically; the store will process it');
    }
  } else {
    order.refund.status = 'manual';
    addTimeline(order, 'refund', `Refund of ₹${amount} to be paid out by the store`);
  }
}

const CUSTOMER_CANCELLABLE = ['pending_payment', 'confirmed'];
const ADMIN_CANCELLABLE = ['pending_payment', 'confirmed', 'processing'];

async function cancelOrder(order, { by, reason, details }) {
  const allowed = by === 'admin' ? ADMIN_CANCELLABLE : CUSTOMER_CANCELLABLE;
  if (!allowed.includes(order.status)) {
    throw new AppError(409, by === 'admin' ? 'This order can no longer be cancelled.' : 'This order is already being prepared and can no longer be cancelled. You can request a return after delivery.');
  }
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

/** Record a successful payment. Safe to call more than once for the same payment. */
async function markPaid(order, paymentId, source) {
  if (order.payment.status === 'paid' || order.payment.status === 'refunded') return order;
  order.payment.status = 'paid';
  order.payment.razorpayPaymentId = paymentId;
  order.payment.paidAt = new Date();
  order.payment.failureReason = undefined;
  if (order.status === 'pending_payment' || order.status === 'payment_failed') {
    order.status = 'confirmed';
    order.expiresAt = undefined;
    addTimeline(order, 'confirmed', `Payment received (${source})`);
  } else if (order.status === 'cancelled') {
    addTimeline(order, 'payment', 'Payment arrived after the order was cancelled; refunding it');
    await startRefund(order, order.totals.total, 'Payment received after cancellation');
  }
  await order.save();
  return order;
}

/** Cancel unpaid online orders whose payment window has passed. Checks Razorpay first so a captured payment is never lost. */
async function expireUnpaidOrders() {
  const due = await Order.find({ status: 'pending_payment', 'payment.method': 'razorpay', expiresAt: { $lt: new Date() } }).limit(50);
  for (const order of due) {
    try {
      if (order.payment.razorpayOrderId && razorpay.isConfigured()) {
        const payments = await razorpay.fetchOrderPayments(order.payment.razorpayOrderId);
        const captured = payments.find(p => p.status === 'captured');
        if (captured) {
          await markPaid(order, captured.id, 'reconciled');
          continue;
        }
      }
      await cancelOrder(order, { by: 'system', reason: `Payment not completed within ${config.store.paymentWindowMinutes} minutes` });
    } catch (err) {
      console.error('[orders] expiry failed for', order.orderNumber, err.message);
    }
  }
}

function startExpiryJob() {
  const t = setInterval(() => expireUnpaidOrders().catch(e => console.error('[orders] expiry job:', e.message)), 60 * 1000);
  t.unref();
}

/** Fields the client needs on top of the stored order. */
function orderJSON(order) {
  const o = order.toObject ? order.toObject({ flattenMaps: true }) : order;
  delete o.__v;
  delete o.stockReleased;
  delete o.couponReserved;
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
  cancelOrder,
  markPaid,
  expireUnpaidOrders,
  startExpiryJob,
  orderJSON,
  ADMIN_CANCELLABLE
};
