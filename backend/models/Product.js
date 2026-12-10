const mongoose = require('mongoose');

const variantSchema = new mongoose.Schema({
  sku: { type: String, required: true },
  size: { type: String, required: true },
  color: { type: String, required: true },
  stock: { type: Number, default: 0, min: 0 }
});

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, default: '', maxlength: 3000 },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    gender: { type: String, enum: ['men', 'women', 'unisex', 'kids'], default: 'unisex', index: true },
    price: { type: Number, required: true, min: 1 },
    compareAtPrice: { type: Number, default: 0, min: 0 },
    images: { type: [String], validate: [v => v.length > 0, 'Add at least one image.'] },
    videos: { type: [String], default: [] },
    colors: [{ name: { type: String, required: true }, hex: { type: String, default: '#CCCCCC' } }],
    sizes: { type: [String], default: [] },
    variants: { type: [variantSchema], default: [] },
    badge: { type: String, default: '', maxlength: 24 },
    fabric: { type: String, default: '', maxlength: 200 },
    care: { type: String, default: '', maxlength: 300 },
    fit: { type: String, default: '', maxlength: 300 },
    imageAlt: { type: String, default: '', maxlength: 200 },
    tags: { type: [String], default: [] },
    status: { type: String, enum: ['active', 'draft', 'archived'], default: 'active', index: true },
    featured: { type: Boolean, default: false },
    customizable: { type: Boolean, default: false },
    // Blank base used by the Design studio for one garment type (tee, hoodie…).
    studioType: { type: String, default: undefined, index: { sparse: true } },
    ratings: { average: { type: Number, default: 0 }, count: { type: Number, default: 0 } }
  },
  { timestamps: true }
);

productSchema.index({ name: 'text', tags: 'text' });
productSchema.index({ status: 1, featured: -1, createdAt: -1 });

module.exports = mongoose.model('Product', productSchema);
