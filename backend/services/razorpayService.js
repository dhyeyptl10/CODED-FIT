/**
 * Razorpay wrapper. Uses only keys from the environment; when they are absent
 * every call reports "not configured" and nothing is simulated.
 */
const crypto = require('crypto');
const Razorpay = require('razorpay');
const config = require('../config/env');

let client = null;

const isConfigured = () => !!(config.razorpay.keyId && config.razorpay.keySecret);
const mode = () => (config.razorpay.keyId.startsWith('rzp_live_') ? 'live' : 'test');
const webhookConfigured = () => !!config.razorpay.webhookSecret;

function rz() {
  if (!isConfigured()) {
    const e = new Error('Online payments are not set up yet.');
    e.statusCode = 503;
    e.isOperational = true;
    throw e;
  }
  if (!client) client = new Razorpay({ key_id: config.razorpay.keyId, key_secret: config.razorpay.keySecret });
  return client;
}

/** Razorpay SDK errors carry { statusCode, error: { description } }. */
function wrap(err) {
  const e = new Error(err?.error?.description || err?.message || 'Razorpay request failed.');
  e.statusCode = 502;
  e.isOperational = true;
  e.razorpay = err?.error;
  return e;
}

async function createOrder({ amountPaise, receipt, notes }) {
  try {
    return await rz().orders.create({ amount: amountPaise, currency: 'INR', receipt, notes, payment_capture: 1 });
  } catch (err) {
    if (err.isOperational) throw err;
    throw wrap(err);
  }
}

async function fetchPayment(paymentId) {
  try {
    return await rz().payments.fetch(paymentId);
  } catch (err) {
    if (err.isOperational) throw err;
    throw wrap(err);
  }
}

async function fetchOrderPayments(orderId) {
  try {
    const res = await rz().orders.fetchPayments(orderId);
    return res.items || [];
  } catch (err) {
    if (err.isOperational) throw err;
    throw wrap(err);
  }
}

// The installed SDK filters custom headers. Use the provider's HTTPS endpoint
// directly to carry the same idempotency key on every retry of this refund.
async function refund(paymentId, amountPaise, notes, requestKey) {
  if (!isConfigured() || !requestKey) throw new Error('Refund configuration unavailable');
  const auth = Buffer.from(config.razorpay.keyId + ':' + config.razorpay.keySecret).toString('base64');
  const response = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId) + '/refund', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json', 'X-Refund-Idempotency': requestKey },
    body: JSON.stringify({ amount: amountPaise, speed: 'normal', notes })
  });
  if (!response.ok) throw new Error('Refund needs reconciliation');
  return response.json();
}

const fetchRefund = id => rz().refunds.fetch(id);

function safeEqualHex(a, b) {
  const x = Buffer.from(String(a), 'utf8');
  const y = Buffer.from(String(b), 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Checkout handler signature: HMAC-SHA256(order_id|payment_id, key_secret). */
function verifyCheckoutSignature(orderId, paymentId, signature) {
  if (!isConfigured() || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', config.razorpay.keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
}

/** Webhook signature: HMAC-SHA256(raw body, webhook secret). */
function verifyWebhookSignature(rawBody, signature) {
  if (!webhookConfigured() || !rawBody || !signature) return false;
  const expected = crypto.createHmac('sha256', config.razorpay.webhookSecret).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}

module.exports = {
  isConfigured,
  webhookConfigured,
  mode,
  createOrder,
  fetchPayment,
  fetchOrderPayments,
  refund,
  fetchRefund,
  verifyCheckoutSignature,
  verifyWebhookSignature
};
