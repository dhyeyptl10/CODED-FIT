/**
 * Adds the plain pieces Customize prints on (sweatshirt, zip hoodie, tank top) to a store
 * that was seeded before they existed. Safe to run again: each is found by its slug.
 *
 *   node scripts/add-studio-blanks.js
 *
 * Shop products are never touched: these are studio blanks, hidden from the shop.
 */
const mongoose = require('mongoose');
const config = require('../config/env');
const Category = require('../models/Category');
const Product = require('../models/Product');

const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const BLANKS = [
  { studioType: 'sweatshirt', category: ['sweatshirts', 'hoodies'], name: 'Studio blank sweatshirt', price: 1799 },
  { studioType: 'zip-hoodie', category: ['zip-hoodies', 'hoodies'], name: 'Studio blank zip hoodie', price: 2399 },
  { studioType: 'tank', category: ['tank-tops', 't-shirts'], name: 'Studio blank tank top', price: 999 }
];

async function main() {
  await mongoose.connect(config.mongoUri);
  for (const b of BLANKS) {
    const category = await Category.findOne({ slug: { $in: b.category } }).sort({ sortOrder: 1 }).lean();
    if (!category) throw new Error(`No category for ${b.name}`);
    const slug = `studio-${b.studioType}`;
    const doc = {
      name: b.name, slug, description: 'Blank base garment for the Design studio.', category: category._id, gender: 'unisex',
      price: b.price, images: [`/images/studio/${b.studioType}-front.webp`], colors: [], sizes: SIZES, variants: [], status: 'active', studioType: b.studioType
    };
    const had = await Product.exists({ slug });
    await Product.updateOne({ slug }, { $set: doc }, { upsert: true });
    console.log(`${had ? 'updated' : 'added'} ${b.name} (${category.slug}, ₹${b.price})`);
  }
  await mongoose.disconnect();
}

main().catch(e => { console.error(e.message); process.exit(1); });
