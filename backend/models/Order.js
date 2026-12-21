const mongoose = require('mongoose');
const { customSchema } = require('./Cart');

const itemSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  variantId: mongoose.Schema.Types.ObjectId,
  name: String,
  image: String,
  size: String,
  color: String,
  qty: Number,
  unitPrice: Number,
  lineTotal: Number,
  taxRate: Number,
  kind: { type: String, enum: ['standard', 'custom'], default: 'standard' },
  custom: { type: customSchema, default: undefined }
});

const STATUSES = ['pending_payment', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'payment_failed', 'returned'];

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: [itemSchema],
    shippingAddress: {
      fullName: String,
      phone: String,
      line1: String,
      line2: String,
      city: String,
      state: String,
      postalCode: String,
      country: String
    },
    totals: {
      subtotal: Number,
      discount: Number,
      shipping: Number,
      tax: Number,
      total: Number,
      couponCode: String,
      freeShippingThreshold: Number
    },
    couponReserved: { type: Boolean, default: false },
    status: { type: String, enum: STATUSES, default: 'pending_payment', index: true },
    payment: {
      method: { type: String, enum: ['razorpay', 'cod'], required: true },
      status: { type: String, enum: ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'], default: 'pending' },
      razorpayOrderId: { type: String, index: true },
      razorpayPaymentId: String,
      paidAt: Date,
      awaitingCapture: Boolean,
      lastCheckedAt: { type: Date, select: false },
      failureReason: String
    },
    expiresAt: Date,
    stockReleased: { type: Boolean, default: false },
    tracking: { carrier: String, number: String, url: String },
    deliveredAt: Date,
    timeline: [{ status: String, note: String, at: { type: Date, default: Date.now } }],
    cancellation: { reason: String, details: String, at: Date, by: String },
    refund: {
      status: { type: String, enum: ['none', 'pending', 'processed', 'failed', 'manual'], default: 'none' },
      amount: Number,
      reference: String,
      razorpayRefundId: String,
      requestKey: String,
      nextCheck: Date,
      attempts: Number,
      note: String,
      at: Date
    },
    returnRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ReturnRequest' }
  },
  { timestamps: true }
);

orderSchema.index({ status: 1, expiresAt: 1 });
orderSchema.index({ 'refund.status': 1, 'refund.nextCheck': 1 });

module.exports = mongoose.model('Order', orderSchema);
module.exports.STATUSES = STATUSES;
