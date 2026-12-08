const mongoose = require('mongoose');

/** A completed fitting for a signed-in user. The user's own photo is never stored. */
const tryOnSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    provider: String,
    resultImageUrl: { type: String, required: true },
    fitScore: Number
  },
  { timestamps: true }
);

module.exports = mongoose.model('TryOnSession', tryOnSchema);
