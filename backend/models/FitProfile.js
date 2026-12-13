const mongoose = require('mongoose');

const fitProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    heightCm: {
      type: Number,
      required: true,
      min: 120,
      max: 230,
      default: 175
    },
    weightKg: {
      type: Number,
      required: true,
      min: 35,
      max: 200,
      default: 70
    },
    chestIn: {
      type: Number,
      required: true,
      min: 25,
      max: 65,
      default: 40
    },
    waistIn: {
      type: Number,
      required: true,
      min: 20,
      max: 60,
      default: 32
    },
    hipIn: {
      type: Number,
      required: true,
      min: 25,
      max: 65,
      default: 38
    },
    shoulderIn: { type: Number, min: 12, max: 30, default: 18 },
    sleeveIn: { type: Number, min: 15, max: 40, default: 25 },
    inseamIn: { type: Number, min: 20, max: 42, default: 31 },
    neckIn: { type: Number, min: 11, max: 24, default: 15.5 },
    bodyShape: {
      type: String,
      enum: ['athletic', 'hourglass', 'rectangle', 'pear', 'inverted_triangle', 'plus'],
      default: 'athletic'
    },
    preferredFit: {
      type: String,
      enum: ['slim', 'regular', 'relaxed', 'oversized'],
      default: 'regular'
    },
    preferredLength: {
      type: String,
      enum: ['cropped', 'standard', 'longline'],
      default: 'standard'
    },
    bmi: {
      type: Number
    },
    recommendedSize: {
      type: String,
      enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Bespoke'],
      default: 'M'
    },
    source: {
      type: String,
      enum: ['manual', 'reference_garment', 'camera_scan', 'photo_scan', 'ai_recommendation', 'fit_twin'],
      default: 'manual'
    },
    // A shirt the customer already loves, measured flat (circumferences in inches).
    referenceGarment: {
      chestIn: Number,
      waistIn: Number,
      shoulderIn: Number,
      sleeveIn: Number,
      lengthIn: Number,
      collarIn: Number,
      measuredAt: Date
    },
    // Body scan. Files live in uploads/private and are only ever streamed to their owner.
    consent: {
      photoProcessing: { type: Boolean, default: false },
      acceptedAt: Date,
      version: String
    },
    photo: {
      file: { type: String, select: false },
      cutoutFile: { type: String, select: false },
      width: Number,
      height: Number,
      cutoutWidth: Number,
      cutoutHeight: Number,
      bytes: Number,
      uploadedAt: Date
    },
    scan: {
      model: String,
      // 33 pose points [x, y, z, visibility], x/y relative to the cut-out image.
      landmarks: { type: [[Number]], default: undefined },
      // Top of the head and soles of the feet, as fractions of the cut-out height.
      bodyTop: Number,
      bodyBottom: Number,
      quality: { score: Number, warnings: [String] },
      estimates: {
        chestIn: Number,
        waistIn: Number,
        hipIn: Number,
        shoulderIn: Number,
        sleeveIn: Number,
        inseamIn: Number
      },
      analyzedAt: Date
    },
    verifiedByTailor: {
      type: Boolean,
      default: false
    },
    lastUpdated: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        const has = !!(doc.photo && doc.photo.uploadedAt);
        if (ret.photo) {
          delete ret.photo.file;
          delete ret.photo.cutoutFile;
          ret.photo.hasPhoto = has;
        }
        delete ret.__v;
        return ret;
      }
    }
  }
);

fitProfileSchema.index({ userId: 1 }, { unique: true });

fitProfileSchema.pre('save', function (next) {
  if (this.heightCm && this.weightKg) {
    const heightM = this.heightCm / 100;
    this.bmi = parseFloat((this.weightKg / (heightM * heightM)).toFixed(1));
  }
  if (this.chestIn) {
    if (this.chestIn < 36) this.recommendedSize = 'XS';
    else if (this.chestIn < 39) this.recommendedSize = 'S';
    else if (this.chestIn < 42) this.recommendedSize = 'M';
    else if (this.chestIn < 45) this.recommendedSize = 'L';
    else if (this.chestIn < 48) this.recommendedSize = 'XL';
    else this.recommendedSize = 'XXL';
  }
  this.lastUpdated = new Date();
  next();
});

module.exports = mongoose.model('FitProfile', fitProfileSchema);
