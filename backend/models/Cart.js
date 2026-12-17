const mongoose = require('mongoose');

const customSchema = new mongoose.Schema(
  {
    outfitId: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomOutfit' },
    title: String,
    fabricId: { type: mongoose.Schema.Types.ObjectId, ref: 'Fabric' },
    fabricName: String,
    fit: String,
    monogram: String,
    notes: String,
    measurements: { type: Map, of: Number },
    garmentType: String,
    colorHex: String,
    // Collar, cuff, buttons and pocket of a made-to-measure piece.
    options: { collar: String, cuff: String, button: String, pocket: String, _id: false },
    // A garment designed from scratch, without its pictures (they stay with the saved design).
    garment: mongoose.Schema.Types.Mixed,
    previewImage: String
  },
  { _id: false }
);

const lineSchema = new mongoose.Schema({
  kind: { type: String, enum: ['standard', 'custom'], default: 'standard' },
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
  variantId: { type: mongoose.Schema.Types.ObjectId },
  size: String,
  color: String,
  qty: { type: Number, min: 1, max: 10, default: 1 },
  custom: { type: customSchema, default: undefined }
});

const cartSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: { type: [lineSchema], default: [] },
    couponCode: { type: String, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Cart', cartSchema);
module.exports.customSchema = customSchema;
