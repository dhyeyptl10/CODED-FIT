const Product = require('../models/Product');
const FitProfile = require('../models/FitProfile');
const Order = require('../models/Order');
const Category = require('../models/Category');
const { escapeRegex } = require('../utils/http');
const rx = v => new RegExp(escapeRegex(String(v).slice(0, 60)), 'i');
const Fabric = require('../models/Fabric');

const aiTools = {
  // 1. Search real products with filters
  async searchProducts({ query, category, color, maxPrice, minPrice, gender, fabric, limit = 6 }) {
    const filter = { status: 'active' };

    filter.studioType = { $exists: false };
    if (category) {
      const cats = await Category.find({ $or: [{ slug: rx(category) }, { name: rx(category) }] }, { _id: 1 }).lean();
      filter.category = { $in: cats.map(c => c._id) };
    }
    if (gender && gender !== 'all') {
      filter.gender = { $in: [gender, 'unisex'] };
    }
    if (maxPrice || minPrice) {
      filter.price = {};
      if (maxPrice) filter.price.$lte = Number(maxPrice);
      if (minPrice) filter.price.$gte = Number(minPrice);
    }
    if (color) {
      filter['colors.name'] = rx(color);
    }
    if (fabric) {
      filter.fabric = rx(fabric);
    }
    if (query) {
      filter.$or = [
        { name: rx(query) },
        { tags: rx(query) },
        { fabric: rx(query) }
      ];
    }

    try {
      const products = await Product.find(filter)
        .limit(limit)
        .select('name slug price compareAtPrice fabric gender images colors sizes badge');
      return products;
    } catch (e) {
      console.error('[AI Tools] searchProducts error:', e.message);
      return [];
    }
  },

  // 2. Get single product by slug or ID
  async getProduct({ id, slug }) {
    try {
      const query = slug ? { slug: String(slug) } : { _id: String(id) };
      return await Product.findOne({ ...query, status: 'active' });
    } catch (e) {
      return null;
    }
  },

  // 3. Get user's saved fit profile
  async getFitProfile({ userId }) {
    if (!userId) return null;
    try {
      return await FitProfile.findOne({ userId });
    } catch (e) {
      return null;
    }
  },

  // 4. Update user's fit profile
  async updateFitProfile({ userId, heightCm, weightKg, chestIn, waistIn, hipIn, preferredFit, bodyShape }) {
    if (!userId) return null;
    try {
      let profile = await FitProfile.findOne({ userId });
      if (!profile) {
        profile = new FitProfile({ userId });
      }
      if (heightCm) profile.heightCm = heightCm;
      if (weightKg) profile.weightKg = weightKg;
      if (chestIn) profile.chestIn = chestIn;
      if (waistIn) profile.waistIn = waistIn;
      if (hipIn) profile.hipIn = hipIn;
      if (preferredFit) profile.preferredFit = preferredFit;
      if (bodyShape) profile.bodyShape = bodyShape;
      await profile.save();
      return profile;
    } catch (e) {
      return null;
    }
  },

  // 5. Get order status
  async getOrderStatus({ orderNumber, userId }) {
    // Orders are only visible to their owner.
    if (!userId || !orderNumber) return null;
    try {
      return await Order.findOne({ orderNumber: String(orderNumber).trim().toUpperCase(), user: userId }).select(
        'orderNumber status items.name items.qty totals.total createdAt tracking'
      );
    } catch (e) {
      return null;
    }
  },

  // 6. Get personalized recommendations based on Fit Profile
  async getRecommendations({ bodyShape, preferredFit, gender, limit = 4 }) {
    try {
      const filter = { status: 'active' };
      if (gender && gender !== 'all') {
        filter.gender = { $in: [gender, 'unisex'] };
      }
      return await Product.find({ ...filter, studioType: { $exists: false } }).sort({ featured: -1 }).limit(limit);
    } catch (e) {
      return [];
    }
  },

  // 7. Calculate custom price for Made-to-Measure garment
  async calculateCustomPrice({ fabricId, collarId, cuffId, buttonId, monogram }) {
    let basePrice = 2499;
    let fabricAdd = 0;
    let optionsAdd = 0;

    const fabricPrices = {
      gots_cotton: 0,
      selvedge_denim: 1200,
      french_terry: 800,
      italian_linen: 1500,
      tencel_blend: 1000
    };

    const collarPrices = { cutaway: 0, button_down: 150, mandarin: 200 };
    const cuffPrices = { single_barrel: 0, french_cuff: 350, angled_cuff: 200 };
    const buttonPrices = { mother_pearl: 400, horn: 300, matte_black: 250 };

    if (fabricId && fabricPrices[fabricId] !== undefined) fabricAdd = fabricPrices[fabricId];
    if (collarId && collarPrices[collarId] !== undefined) optionsAdd += collarPrices[collarId];
    if (cuffId && cuffPrices[cuffId] !== undefined) optionsAdd += cuffPrices[cuffId];
    if (buttonId && buttonPrices[buttonId] !== undefined) optionsAdd += buttonPrices[buttonId];
    const monogramAdd = monogram && monogram.trim().length > 0 ? 299 : 0;

    const total = basePrice + fabricAdd + optionsAdd + monogramAdd;

    return {
      basePrice,
      fabricAdd,
      optionsAdd,
      monogramAdd,
      total
    };
  },

  // 8. Check real-time inventory
  async checkInventory({ productId, size, color }) {
    try {
      const p = await Product.findOne({ _id: String(productId), status: 'active' }).lean();
      if (!p) return { inStock: false, available: 0 };
      const vs = p.variants.filter(v => (!size || v.size === size) && (!color || v.color === color));
      const available = vs.reduce((n, v) => n + Math.max(0, v.stock), 0);
      return { inStock: available > 0, available };
    } catch (e) {
      return { inStock: false, available: 0 };
    }
  }
};

module.exports = aiTools;
