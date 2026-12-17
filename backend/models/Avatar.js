const mongoose = require('mongoose');

/**
 * A customer's 3D body. The photo, the 3D files and the progress live in the avatar engine;
 * here is only whose it is, the body numbers and what is worn. Store pieces have the key p-<product id>.
 */
const avatarSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    // Name of this body in the engine. Never sent to the browser.
    engineId: { type: String, required: true, select: false },
    consent: { acceptedAt: Date, version: String },
    // Height and weight on the day of the photo: the 3D body is this person.
    photoHeightCm: { type: Number, required: true, min: 120, max: 230 },
    photoWeightKg: { type: Number, required: true, min: 35, max: 200 },
    // Whose clothes this body wears: men's or women's. Unisex pieces suit both.
    cut: { type: String, enum: ['men', 'women'], default: 'men' },
    // What the customer looks at now.
    heightCm: { type: Number, required: true, min: 120, max: 230 },
    weightKg: { type: Number, required: true, min: 35, max: 200 },
    wearing: {
      top: { type: String, default: '' },
      bottom: { type: String, default: '' },
      shoes: { type: String, default: '' },
      cap: { type: String, default: '' }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model('Avatar', avatarSchema);
