const mongoose = require('mongoose');

const outfitSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    source: { type: String, enum: ['bespoke', 'design-studio', 'print-studio', 'tailoring', 'design'], required: true },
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
    garmentType: String,
    // Print studio: artwork layers placed on the front or back.
    print: {
      layers: [
        {
          id: String, kind: String, side: String, text: String, color: String, font: String,
          x: Number, y: Number, scale: Number, rotation: Number, image: String, _id: false
        }
      ]
    },
    // Tailoring studio: construction details.
    options: { collar: String, cuff: String, button: String, pocket: String, _id: false },
    // Design from scratch: parts, colours, pattern, words and pictures (cleaned by services/garmentDesign.js).
    garment: mongoose.Schema.Types.Mixed,
    previewImage: String,
    // Deleted by the customer after it was ordered: kept for the workshop only.
    hidden: Boolean,
    estimatedPrice: Number
  },
  { timestamps: true }
);

module.exports = mongoose.model('CustomOutfit', outfitSchema);
