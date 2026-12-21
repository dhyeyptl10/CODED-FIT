const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 15, default: '' },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['customer', 'manager', 'admin'], default: 'customer', index: true },
    gender: { type: String, enum: ['', 'men', 'women', 'other'], default: '' },
    isActive: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 },
    staffSecret: { type: String, select: false },
    staffCounter: { type: Number, select: false },
    recovery: { type: [String], default: undefined, select: false },
    inviteUntil: Date,
    inviteHash: { type: String, select: false },
    inviteAttempts: { type: Number, select: false },
    challenge: { type: new mongoose.Schema({
      id: String, stage: String, until: Date, version: Number, attempts: Number,
      otp: String, sealed: String, recovery: [String]
    }, { _id: false }), select: false },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    reset: {
      codeHash: { type: String, select: false },
      expiresAt: { type: Date, select: false },
      attempts: { type: Number, default: 0, select: false }
    },
    lastLoginAt: Date
  },
  { timestamps: true }
);

// A mobile number is an optional login alias. Many users may omit it.
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $gt: '' } } });

userSchema.methods.setPassword = async function (plain) {
  this.passwordHash = await bcrypt.hash(plain, 12);
};

userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash || '');
};

userSchema.methods.toPublic = function () {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    phone: this.phone || '',
    role: this.role,
    gender: this.gender || '',
    createdAt: this.createdAt
  };
};

module.exports = mongoose.model('User', userSchema);
