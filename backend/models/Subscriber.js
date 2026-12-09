const mongoose = require('mongoose');

const subscriberSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 200 },
    consentAt: { type: Date, required: true },
    source: { type: String, default: 'footer' }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Subscriber', subscriberSchema);
