const Product = require('../models/Product');
const Category = require('../models/Category');
const Fabric = require('../models/Fabric');
const Review = require('../models/Review');
const Order = require('../models/Order');
const { productJSON } = require('../services/serialize');
const { TAILORABLE } = require('../services/madeToMeasure');
const { AppError, ah, escapeRegex, isId, str, num, bool, paging } = require('../utils/http');

const SORTS = {
  featured: { featured: -1, createdAt: -1 },
  newest: { createdAt: -1 },
  name: { name: 1 },
  'price-asc': { price: 1, createdAt: -1 },
  'price-desc': { price: -1, createdAt: -1 },
  rating: { 'ratings.average': -1, 'ratings.count': -1 }
};

exports.listProducts = ah(async (req, res) => {
  const q = req.query;
  const { page, limit, skip } = paging(q, 24, 48);
  const filter = { status: 'active' };

  const search = str(q.search, 60);
  if (search) {
    const categories = await Category.find({ isActive: true }).select('name slug').lean();
    filter.$and = [...new Set(search.split(/\s+/))].map(word => {
      const re = new RegExp(escapeRegex(word), 'i');
      const ids = categories.filter(c => re.test(c.slug) || re.test(c.name)).map(c => c._id);
      return { $or: [{ name: re }, { tags: re }, { fabric: re }, { description: re }, { 'colors.name': re }, { category: { $in: ids } }] };
    });
  }
  if (q.category && q.category !== 'all') {
    const key = str(q.category, 80);
    const cat = await Category.findOne({ $or: [{ slug: key }, { name: new RegExp('^' + escapeRegex(key) + '$', 'i') }], isActive: true }).lean();
    if (!cat) return res.json({ items: [], total: 0, page, pages: 0 });
    filter.category = cat._id;
  }
  if (['men', 'women', 'kids', 'unisex'].includes(q.gender)) {
    filter.gender = q.gender === 'men' || q.gender === 'women' ? { $in: [q.gender, 'unisex'] } : q.gender;
  }
  const size = str(q.size, 10);
  if (size) filter.variants = { $elemMatch: { size, ...(bool(q.inStock) ? { stock: { $gt: 0 } } : {}) } };
  else if (bool(q.inStock)) filter['variants.stock'] = { $gt: 0 };
  const min = num(q.minPrice);
  const max = num(q.maxPrice);
  if (Number.isFinite(min) || Number.isFinite(max)) {
    filter.price = {};
    if (Number.isFinite(min)) filter.price.$gte = min;
    if (Number.isFinite(max)) filter.price.$lte = max;
  }
  if (bool(q.featured)) filter.featured = true;
  // Design-studio blanks are bases for custom work, not shop listings: only Customize asks for them.
  if (bool(q.studio)) filter.studioType = { $exists: true };
  else if (bool(q.customizable)) filter.$and = [...(filter.$and || []), TAILORABLE];
  else filter.studioType = { $exists: false };

  const sort = { ...(Object.hasOwn(SORTS, q.sort) ? SORTS[q.sort] : SORTS.featured), _id: 1 };
  const [items, total] = await Promise.all([
    Product.find(filter).sort(sort).collation({ locale: 'en', strength: 2 }).skip(skip).limit(limit).maxTimeMS(5000).populate('category', 'name slug').lean(),
    Product.countDocuments(filter).maxTimeMS(5000)
  ]);
  res.json({ items: items.map(productJSON), total, page, pages: Math.ceil(total / limit) });
});

exports.getProduct = ah(async (req, res) => {
  const key = str(req.params.idOrSlug, 120);
  const filter = isId(key) ? { _id: key } : { slug: key.toLowerCase() };
  const p = await Product.findOne({ ...filter, status: 'active' }).populate('category', 'name slug').lean();
  if (!p) throw new AppError(404, 'This piece is no longer available.');
  res.json({ success: true, product: productJSON(p) });
});

exports.listCategories = ah(async (req, res) => {
  const [cats, counts] = await Promise.all([
    Category.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Product.aggregate([{ $match: { status: 'active', studioType: { $exists: false } } }, { $group: { _id: '$category', n: { $sum: 1 } } }])
  ]);
  const cMap = new Map(counts.map(c => [String(c._id), c.n]));
  res.json({
    success: true,
    categories: cats.map(c => ({ _id: c._id, name: c.name, slug: c.slug, description: c.description, image: c.image, sortOrder: c.sortOrder, productCount: cMap.get(String(c._id)) || 0 }))
  });
});

exports.listFabrics = ah(async (req, res) => {
  const fabrics = await Fabric.find().sort({ priceAdd: 1, name: 1 }).lean();
  res.json({
    success: true,
    fabrics: fabrics.map(f => ({
      _id: f._id,
      fabricId: f.fabricId,
      name: f.name,
      origin: f.origin,
      gsm: f.gsm,
      composition: f.composition,
      priceAdd: f.priceAdd || 0,
      previewColor: f.previewColor,
      inStock: f.inStock !== false && (f.availableMeters ?? 1) > 0
    }))
  });
});

exports.listReviews = ah(async (req, res) => {
  if (!isId(req.params.idOrSlug)) throw new AppError(404, 'This piece could not be found.');
  const reviews = await Review.find({ product: req.params.idOrSlug }).sort({ createdAt: -1 }).limit(50).populate('user', 'name').lean();
  res.json({
    success: true,
    reviews: reviews.map(r => ({
      _id: r._id,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      fitFeedback: r.fitFeedback,
      sizePurchased: r.sizePurchased,
      verifiedPurchase: r.verifiedPurchase,
      // First name only on public reviews.
      user: { name: (r.user?.name || 'Customer').split(' ')[0] },
      createdAt: r.createdAt
    }))
  });
});

exports.createReview = ah(async (req, res) => {
  const productId = req.params.idOrSlug;
  if (!isId(productId)) throw new AppError(404, 'This piece could not be found.');
  const product = await Product.findOne({ _id: productId, status: 'active' });
  if (!product) throw new AppError(404, 'This piece could not be found.');
  const rating = parseInt(req.body.rating, 10);
  if (!(rating >= 1 && rating <= 5)) throw new AppError(400, 'Choose a rating from 1 to 5.');
  const comment = str(req.body.comment, 1000);
  if (comment.length < 10) throw new AppError(400, 'Write at least 10 characters.');
  const fitFeedback = ['small', 'true', 'large'].includes(req.body.fitFeedback) ? req.body.fitFeedback : '';
  const bought = await Order.findOne({ user: req.user._id, status: { $in: ['delivered', 'returned'] }, 'items.product': product._id }, { 'items.$': 1 }).lean();
  if (await Review.exists({ product: product._id, user: req.user._id })) throw new AppError(409, 'You have already reviewed this piece.');
  const review = await Review.create({
    product: product._id,
    user: req.user._id,
    rating,
    title: str(req.body.title, 80),
    comment,
    fitFeedback,
    sizePurchased: bought?.items?.[0]?.size || '',
    verifiedPurchase: !!bought
  });
  const [agg] = await Review.aggregate([{ $match: { product: product._id } }, { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } }]);
  product.ratings = { average: Math.round((agg?.avg || 0) * 10) / 10, count: agg?.n || 0 };
  await product.save();
  res.status(201).json({ success: true, review });
});
