const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, default: '', maxlength: 30 },
    fullName: { type: String, required: true, maxlength: 80 },
    phone: { type: String, required: true, maxlength: 15 },
    line1: { type: String, required: true, maxlength: 120 },
    line2: { type: String, default: '', maxlength: 120 },
    city: { type: String, required: true, maxlength: 60 },
    state: { type: String, required: true, maxlength: 60 },
    postalCode: { type: String, required: true, maxlength: 10 },
    country: { type: String, default: 'India', maxlength: 60 },
    isDefault: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Address', addressSchema);
