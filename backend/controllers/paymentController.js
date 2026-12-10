/**
 * Razorpay payments (test mode until live keys are configured).
 * A payment is only recorded after its signature is verified with the key
 * secret, or after a signed webhook arrives. Nothing is simulated.
 */
const Order = require('../models/Order');
const PaymentEvent = require('../models/PaymentEvent');
const razorpay = require('../services/razorpayService');
const orders = require('../services/orderService');
const config = require('../config/env');
const { signPaymentToken, verifyPaymentToken } = require('../utils/jwt');
const { AppError, ah, isId, str } = require('../utils/http');

async function payableOrder(orderId, userId) {
  if (!isId(orderId)) throw new AppError(404, 'That order could not be found.');
  const order = await Order.findOne({ _id: orderId, user: userId }).populate('user', 'name email phone');
  if (!order) throw new AppError(404, 'That order could not be found.');
  if (order.payment.method !== 'razorpay') throw new AppError(400, 'This order is cash on delivery.');
  if (order.payment.status === 'paid') throw new AppError(409, 'This order is already paid.');
  if (order.status !== 'pending_payment') throw new AppError(409, 'This order can no longer be paid. Place a new order from your bag.');
  if (order.expiresAt && order.expiresAt < new Date()) throw new AppError(409, 'The payment window for this order has closed. Place it again from your bag.');
  return order;
}

exports.createSession = ah(async (req, res) => {
  if (!razorpay.isConfigured()) {
    throw new AppError(503, 'Online payments are not set up for this store yet. Your order is saved; you can cancel it or contact support.');
  }
  const order = await payableOrder(req.body.orderId, req.user._id);
  const amountPaise = Math.round(order.totals.total * 100);
  if (!order.payment.razorpayOrderId) {
    const rzpOrder = await razorpay.createOrder({ amountPaise, receipt: order.orderNumber, notes: { orderId: String(order._id) } });
    order.payment.razorpayOrderId = rzpOrder.id;
    await order.save();
  }
  const sessionToken = signPaymentToken({ orderId: String(order._id), rzp: order.payment.razorpayOrderId });
  res.json({
    success: true,
    mode: razorpay.mode(),
    keyId: config.razorpay.keyId,
    razorpayOrderId: order.payment.razorpayOrderId,
    amount: amountPaise,
    currency: 'INR',
    orderNumber: order.orderNumber,
    sessionToken,
    checkoutUrl: `/api/payments/razorpay/checkout?token=${encodeURIComponent(sessionToken)}`,
    prefill: { name: order.user.name, email: order.user.email, contact: order.user.phone || undefined }
  });
});

/** Minimal hosted page for the native app's WebView. Posts the result back with ReactNativeWebView.postMessage. */
exports.checkoutPage = ah(async (req, res) => {
  const t = verifyPaymentToken(String(req.query.token || ''));
  if (!t) return res.status(400).type('text/plain').send('This payment link has expired. Go back and try again.');
  const order = await Order.findById(t.orderId).populate('user', 'name email phone');
  if (!order || order.payment.razorpayOrderId !== t.rzp || order.status !== 'pending_payment') {
    return res.status(409).type('text/plain').send('This order can no longer be paid. Go back to the app.');
  }
  const opts = {
    key: config.razorpay.keyId,
    amount: Math.round(order.totals.total * 100),
    currency: 'INR',
    order_id: order.payment.razorpayOrderId,
    name: 'CODED FIT',
    description: `Order ${order.orderNumber}`,
    prefill: { name: order.user.name, email: order.user.email, contact: order.user.phone || undefined },
    theme: { color: '#1C1C1C' }
  };
  // JSON in a script tag: escape "<" so the data can't close the tag.
  const data = JSON.stringify(opts).replace(/</g, '\\u003c');
  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CODED FIT payment</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;color:#1C1C1C}</style></head>
<body><p id="m">Opening secure checkout…</p>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
(function(){
  function post(msg){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }
  if (!window.Razorpay) { document.getElementById('m').textContent = 'Could not load Razorpay.'; post({status:'failed', error:'Could not load Razorpay checkout.'}); return; }
  var o = ${data};
  o.handler = function(r){ post({status:'success', response:r}); };
  o.modal = { ondismiss: function(){ post({status:'dismissed'}); } };
  var rzp = new window.Razorpay(o);
  rzp.on('payment.failed', function(r){ post({status:'failed', error: r && r.error && r.error.description}); });
  rzp.open();
})();
</script></body></html>`);
});

exports.verify = ah(async (req, res) => {
  const { orderId, razorpay_order_id: rzpOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (!isId(orderId)) throw new AppError(404, 'That order could not be found.');
  const order = await Order.findOne({ _id: orderId, user: req.user._id });
  if (!order) throw new AppError(404, 'That order could not be found.');
  if (order.payment.status === 'paid' && order.payment.razorpayPaymentId === paymentId) {
    return res.json({ success: true, order: orders.orderJSON(order) });
  }
  if (!order.payment.razorpayOrderId || rzpOrderId !== order.payment.razorpayOrderId) throw new AppError(400, 'This payment does not belong to this order.');
  if (!razorpay.verifyCheckoutSignature(rzpOrderId, str(paymentId, 64), str(signature, 128))) {
    throw new AppError(400, 'We couldn’t verify this payment. If money left your account, it will be refunded automatically by Razorpay.');
  }
  // Confirm the amount and state with Razorpay before recording it.
  const payment = await razorpay.fetchPayment(paymentId);
  if (payment.order_id !== rzpOrderId || payment.amount !== Math.round(order.totals.total * 100)) {
    throw new AppError(400, 'The payment amount does not match this order.');
  }
  if (!['captured', 'authorized'].includes(payment.status)) throw new AppError(400, 'This payment has not completed.');
  await orders.markPaid(order, paymentId, 'checkout');
  res.json({ success: true, order: orders.orderJSON(order) });
});

/** Razorpay webhook. Needs the raw request body (mounted with express.raw). */
exports.webhook = async (req, res) => {
  try {
    if (!razorpay.webhookConfigured()) return res.status(503).json({ success: false, message: 'Webhook secret not configured.' });
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (!razorpay.verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) return res.status(400).json({ success: false });
    const event = JSON.parse(raw.toString('utf8'));
    const eventId = req.get('x-razorpay-event-id') || `${event.event}:${event.created_at}:${event.payload?.payment?.entity?.id || event.payload?.refund?.entity?.id}`;
    try {
      await PaymentEvent.create({ eventId, type: event.event });
    } catch (e) {
      if (e.code === 11000) return res.json({ success: true, duplicate: true });
      throw e;
    }
    const pay = event.payload?.payment?.entity;
    const refund = event.payload?.refund?.entity;

    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const order = pay?.order_id && (await Order.findOne({ 'payment.razorpayOrderId': pay.order_id }));
      if (order && pay.amount === Math.round(order.totals.total * 100)) await orders.markPaid(order, pay.id, 'webhook');
    } else if (event.event === 'payment.failed') {
      const order = pay?.order_id && (await Order.findOne({ 'payment.razorpayOrderId': pay.order_id }));
      if (order && order.payment.status === 'pending') {
        order.payment.failureReason = pay.error_description || 'Payment failed';
        orders.addTimeline(order, 'payment_failed', order.payment.failureReason);
        await order.save();
      }
    } else if (event.event === 'refund.processed' || event.event === 'refund.failed') {
      const order = refund?.payment_id && (await Order.findOne({ 'payment.razorpayPaymentId': refund.payment_id }));
      if (order) {
        order.refund.razorpayRefundId = refund.id;
        if (event.event === 'refund.processed') {
          order.refund.status = 'processed';
          order.payment.status = refund.amount >= Math.round(order.totals.total * 100) ? 'refunded' : 'partially_refunded';
          orders.addTimeline(order, 'refunded', `₹${refund.amount / 100} refunded`);
        } else {
          order.refund.status = 'failed';
          orders.addTimeline(order, 'refund', 'Refund failed at Razorpay; the store will follow up');
        }
        await order.save();
      }
    }
    res.json({ success: true });
  } catch (err) {
    console.error('[webhook]', err.message);
    res.status(500).json({ success: false });
  }
};
