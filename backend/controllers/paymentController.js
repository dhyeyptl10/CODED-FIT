/**
 * Razorpay payments (test mode until live keys are configured).
 * A payment is only recorded after its signature is verified with the key
 * secret, or after a signed webhook arrives. Nothing is simulated.
 */
const Order = require('../models/Order');
const atomic = require('../services/atomic');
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
  if (order.payment.awaitingCapture) throw new AppError(409, 'Waiting for payment confirmation. Do not pay again.');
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
    // Two tabs may ask for checkout together. Both must get the same provider order.
    const saved = await Order.findOneAndUpdate({
      _id: order._id, status: 'pending_payment', 'payment.razorpayOrderId': null
    }, { $set: { 'payment.razorpayOrderId': rzpOrder.id } }, { returnDocument: 'after' });
    const active = saved || await payableOrder(req.body.orderId, req.user._id);
    order.payment.razorpayOrderId = active.payment.razorpayOrderId;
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
  if (typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) throw new AppError(400, 'Invalid payment reference.');
  if (!order.payment.razorpayOrderId || rzpOrderId !== order.payment.razorpayOrderId) throw new AppError(400, 'This payment does not belong to this order.');
  if (!razorpay.verifyCheckoutSignature(rzpOrderId, str(paymentId, 64), str(signature, 128))) {
    throw new AppError(400, 'We couldn’t verify this payment. If money left your account, it will be refunded automatically by Razorpay.');
  }
  // Confirm the amount and state with Razorpay before recording it.
  const payment = await razorpay.fetchPayment(paymentId);
  if (payment.id !== paymentId || payment.order_id !== rzpOrderId || payment.currency !== 'INR' || payment.amount !== Math.round(order.totals.total * 100)) {
    throw new AppError(400, 'The payment does not match this order.');
  }
  if (payment.status === 'authorized') {
    const waiting = await Order.findOneAndUpdate({ _id: order._id, status: 'pending_payment', 'payment.status': 'pending' },
      { $set: { 'payment.awaitingCapture': true, 'payment.razorpayPaymentId': paymentId } }, { returnDocument: 'after' });
    return res.status(202).json({ pending: true, order: orders.orderJSON(waiting || await Order.findById(order._id)) });
  }
  if (!orders.capturedFor(order, payment)) throw new AppError(400, 'This payment has not completed.');
  const current = await atomic(async () => {
    const fresh = await Order.findById(order._id);
    if (!fresh || !orders.capturedFor(fresh, payment)) throw new AppError(409, 'Check your order before continuing.');
    return orders.markPaid(fresh, paymentId, 'checkout');
  });
  res.json({ success: true, order: orders.orderJSON(current) });
});

async function handleEvent(event, eventId) {
  if (await PaymentEvent.exists({ eventId })) return { duplicate: true };
  const pay = event.payload?.payment?.entity;
  const refund = event.payload?.refund?.entity;
  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    const order = pay?.order_id && await Order.findOne({ 'payment.method': 'razorpay', 'payment.razorpayOrderId': pay.order_id });
    if (!order || !orders.capturedFor(order, pay)) throw new Error('Capture needs reconciliation');
    await orders.markPaid(order, pay.id, 'webhook');
  } else if (event.event === 'payment.failed' && pay?.order_id) {
    await Order.updateOne({
      'payment.razorpayOrderId': pay.order_id, 'payment.status': 'pending', status: 'pending_payment',
      $or: [{ 'payment.awaitingCapture': { $ne: true }, 'payment.failureReason': { $exists: false } }, { 'payment.razorpayPaymentId': pay.id, 'payment.awaitingCapture': true }]
    }, {
      $set: { 'payment.failureReason': 'Payment failed', 'payment.awaitingCapture': false },
      $push: { timeline: { status: 'payment_failed', note: 'Payment failed', at: new Date() } }
    });
  } else if (event.event === 'refund.processed' || event.event === 'refund.failed') {
    if (!refund?.id || !refund.payment_id) throw new Error('Missing refund reference');
    await orders.reconcileRefund({ ...refund, status: event.event.split('.')[1] });
  }
  // Persist acknowledgement together with the order changes, after processing.
  await PaymentEvent.create({ eventId, type: event.event });
  return {};
}

exports.webhook = async (req, res) => {
  if (!razorpay.webhookConfigured()) return res.status(503).json({ success: false });
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
  if (!razorpay.verifyWebhookSignature(raw, req.get('x-razorpay-signature'))) return res.status(400).json({ success: false });
  const eventId = req.get('x-razorpay-event-id') || require('node:crypto').createHash('sha256').update(raw).digest('hex');
  try {
    const event = JSON.parse(raw.toString('utf8'));
    const result = await atomic(() => handleEvent(event, eventId));
    res.json({ success: true, ...result });
  } catch (err) {
    if (err.code === 11000 && err.keyPattern?.eventId) return res.json({ success: true, duplicate: true });
    console.error('[webhook] delivery failed', err.name);
    res.status(500).json({ success: false });
  }
};
