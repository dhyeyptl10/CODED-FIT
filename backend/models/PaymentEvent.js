const mongoose = require('mongoose');

/** Razorpay webhook events already handled — makes webhook processing idempotent. */
const eventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true },
    type: String,
    razorpayOrderId: String
  },
  { timestamps: true }
);

module.exports = mongoose.model('PaymentEvent', eventSchema);
