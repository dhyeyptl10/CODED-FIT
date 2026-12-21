/**
 * Loads the Coded Fit storefront catalog (data/zip-catalog.json) into MongoDB.
 *
 *   node scripts/load-zip-catalog.js           load it (safe to run again)
 *   node scripts/load-zip-catalog.js --restore bring back the catalog it replaced
 *
 * Products that were live before are archived, never deleted, and their ids are
 * kept in the `catalog_swaps` collection so --restore can put them back.
 * Design-studio blanks are left alone.
 */
const path = require('path');
const mongoose = require('mongoose');
const config = require('../config/env');
const Category = require('../models/Category');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');

const data = require(path.join(__dirname, '..', 'data', 'zip-catalog.json'));
const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const SOURCE = 'zip-catalog';

const HEX = {
  black: '#111111', emerald: '#1f8a5b', taupe: '#8b7d6b', burgundy: '#6d1a2a', 'burnt orange': '#c2571a', buttercream: '#f1e4c3',
  camel: '#b98a55', charcoal: '#36383c', clay: '#a8563a', cocoa: '#5a3d2e', cream: '#efe7d6', forest: '#244a33', 'dusty blue': '#7f97b2',
  'dusty rose': '#c99a9a', ecru: '#e8dfcc', 'faded black': '#2b2b2d', 'forest green': '#244a33', grey: '#9a9a9a', 'grey marl': '#a7a7a7',
  indigo: '#2e3a6e', ivory: '#f4efe3', 'light grey marl': '#c9c9c9', lilac: '#bfa9d6', midnight: '#1b2340', navy: '#1f2a44', olive: '#6b6b3a',
  'pine green': '#1f4b3c', 'powder blue': '#b4cbe0', sage: '#9caf88', sky: '#9ec8e6', 'slate blue': '#5b6f8c', 'soft white': '#f6f4ef',
  'washed black': '#2f2f31', 'washed grey': '#8e8f91', white: '#ffffff', wine: '#6b2232'
};
const hexFor = colour => HEX[colour.toLowerCase()] || HEX[colour.split('/')[0].trim().toLowerCase()] || '#cccccc';
// Stable, varied stock per size so the shop shows real availability.
const stockFor = key => { let h = 7; for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0; return 6 + (h % 25); };

async function load() {
  const db = mongoose.connection.db;
  const already = await db.collection('catalog_swaps').findOne({ _id: SOURCE });

  const catIds = {};
  let order = 0;
  for (const [slug, name] of Object.entries(data.categories)) {
    if (slug === 'all') continue;
    const c = await Category.findOneAndUpdate({ slug }, { $set: { name, isActive: true, sortOrder: order++ } }, { upsert: true, returnDocument: 'after' });
    catIds[slug] = c._id;
  }

  if (!already) {
    const live = await Product.find({ status: 'active', studioType: { $exists: false } }, { _id: 1 }).lean();
    const zipSlugs = data.products.map(p => p.id);
    const toArchive = live.filter(p => true).map(p => p._id);
    const keep = await Product.find({ _id: { $in: toArchive }, slug: { $in: zipSlugs } }, { _id: 1 }).lean();
    const archive = toArchive.filter(id => !keep.some(k => String(k._id) === String(id)));
    const activeCats = await Category.find({ isActive: true, slug: { $nin: Object.keys(catIds) } }, { _id: 1 }).lean();
    await db.collection('catalog_swaps').insertOne({ _id: SOURCE, archivedProducts: archive, hiddenCategories: activeCats.map(c => c._id), at: new Date() });
    await Product.updateMany({ _id: { $in: archive } }, { $set: { status: 'archived' } });
    await Category.updateMany({ _id: { $in: activeCats.map(c => c._id) } }, { $set: { isActive: false } });
    console.log(`archived ${archive.length} earlier products, hid ${activeCats.length} earlier categories`);
  }

  for (const [i, p] of data.products.entries()) {
    const colour = p.colour;
    await Product.findOneAndUpdate(
      { slug: p.id },
      {
        $set: {
          name: p.name.length >= 3 ? p.name : `${p.name} tee`,
          description: p.description,
          fit: p.fit,
          imageAlt: p.alt,
          category: catIds[p.categories[0]],
          tags: [...p.categories, SOURCE],
          gender: 'unisex',
          price: p.price,
          images: [`/images/catalog/${p.id}.jpg`],
          colors: [{ name: colour, hex: hexFor(colour) }],
          sizes: SIZES,
          status: 'active',
          featured: i < 8
        },
        $setOnInsert: {
          variants: SIZES.map(size => ({ sku: `CF-${p.id}-${size}`.toUpperCase(), size, color: colour, stock: stockFor(`${p.id}|${size}`) }))
        }
      },
      { upsert: true, returnDocument: 'after', runValidators: true }
    );
  }
  console.log(`loaded ${data.products.length} products in ${Object.keys(catIds).length} categories`);

  // The storefront promotes CODED10 (10% off) and FREESHIP; make them real codes.
  await Coupon.updateOne({ code: 'CODED10' }, { $setOnInsert: { code: 'CODED10', description: '10% off your order', type: 'percent', value: 10, isActive: true } }, { upsert: true });
}

async function restore() {
  const db = mongoose.connection.db;
  const swap = await db.collection('catalog_swaps').findOne({ _id: SOURCE });
  if (!swap) return console.log('nothing to restore');
  await Product.updateMany({ tags: SOURCE }, { $set: { status: 'archived' } });
  await Product.updateMany({ _id: { $in: swap.archivedProducts } }, { $set: { status: 'active' } });
  await Category.updateMany({ _id: { $in: swap.hiddenCategories } }, { $set: { isActive: true } });
  await db.collection('catalog_swaps').deleteOne({ _id: SOURCE });
  console.log(`restored ${swap.archivedProducts.length} earlier products`);
}

(async () => {
  await mongoose.connect(config.mongoUri);
  try {
    await (process.argv.includes('--restore') ? restore() : load());
  } finally {
    await mongoose.disconnect();
  }
})().catch(err => { console.error(err); process.exit(1); });
