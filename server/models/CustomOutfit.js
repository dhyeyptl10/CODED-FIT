const mongoose = require('mongoose');

const outfitSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    source: { type: String, enum: ['bespoke', 'design-studio'], required: true },
    title: { type: String, required: true, maxlength: 120 },
    baseProduct: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    size: String,
    color: String,
    colorHex: String,
    fabric: { type: mongoose.Schema.Types.ObjectId, ref: 'Fabric' },
    fabricName: String,
    fit: String,
    monogram: String,
    notes: String,
    measurements: { type: Map, of: Number },
    design: {
      text: [{ text: String, color: String, fontId: String, size: Number, x: Number, y: Number, face: String, _id: false }],
      graphics: [{ graphicId: String, symbol: String, color: String, size: Number, x: Number, y: Number, face: String, _id: false }]
    },
    previewImage: String,
    estimatedPrice: Number
  },
  { timestamps: true }
);

module.exports = mongoose.model('CustomOutfit', outfitSchema);
