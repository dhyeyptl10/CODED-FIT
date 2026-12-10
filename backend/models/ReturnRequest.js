const mongoose = require('mongoose');

const returnSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: [{ orderItem: mongoose.Schema.Types.ObjectId, qty: Number }],
    reason: { type: String, required: true, maxlength: 80 },
    details: { type: String, default: '', maxlength: 1000 },
    status: { type: String, enum: ['requested', 'approved', 'rejected', 'received', 'refunded'], default: 'requested', index: true },
    adminNote: { type: String, default: '', maxlength: 500 },
    refundAmount: Number,
    restocked: { type: Boolean, default: false }
  },
  { timestamps: true }
);

module.exports = mongoose.model('ReturnRequest', returnSchema);
