/**
 * Seed the local database with the CODED FIT catalogue.
 *   npm run seed
 *
 * Replaces catalogue, orders, carts and accounts in the configured database.
 * Product photos are Unsplash images checked by eye to match each product.
 * No reviews or ratings are seeded: those come only from real customers.
 *
 * Accounts: an admin and a test customer. Their passwords come from
 * SEED_ADMIN_PASSWORD / SEED_CUSTOMER_PASSWORD in server/.env; if those are
 * missing, random ones are generated and written to server/.env (gitignored).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const config = require('./config/env');
if (config.isProd) throw new Error('The demo seed is disabled in production. Use the first-admin command instead.');

const User = require('./models/User');
const Category = require('./models/Category');
const Product = require('./models/Product');
const Fabric = require('./models/Fabric');
const Coupon = require('./models/Coupon');

const ENV_PATH = path.join(__dirname, '.env');
const img = id => `https://images.unsplash.com/photo-${id}?w=1200&q=80&auto=format&fit=crop`;
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const WAIST = ['28', '30', '32', '34', '36', '38'];
const ONE = ['One size'];

const CATEGORIES = [
  { slug: 't-shirts', name: 'T-shirts', description: 'Organic cotton tees, plain and printed.', image: img('1521572163474-6864f9cf17ab') },
  { slug: 'shirts', name: 'Shirts', description: 'Oxford, chambray and flannel shirts.', image: img('1607345366928-199ea26cfe3e') },
  { slug: 'hoodies', name: 'Hoodies and sweatshirts', description: 'Heavy fleece and loopback cotton.', image: img('1564557287817-3785e38ec1f5') },
  { slug: 'jackets', name: 'Jackets and coats', description: 'Bombers, denim, leather and outerwear.', image: img('1591047139829-d91aecb6caea') },
  { slug: 'tailoring', name: 'Tailoring', description: 'Blazers and suits, made to measure on request.', image: img('1552374196-1ab2a1c593e8') },
  { slug: 'trousers-denim', name: 'Trousers and denim', description: 'Jeans, chinos, joggers and wide-leg trousers.', image: img('1624378439575-d8705ad7ae80') },
  { slug: 'accessories', name: 'Accessories', description: 'Caps and bags.', image: img('1553062407-98eeb64c6a62') }
];

// [category, name, gender, price, compareAt, images, colour {name, hex}, sizes, fabric, description, flags]
const P = (category, name, gender, price, compareAtPrice, images, color, sizes, fabric, description, flags = {}) => ({
  category, name, gender, price, compareAtPrice, images: images.map(img), color, sizes, fabric, description, ...flags
});

const PRODUCTS = [
  // T-shirts
  P('t-shirts', 'Organic cotton crew tee', 'unisex', 999, 0, ['1521572163474-6864f9cf17ab'], { name: 'White', hex: '#F4F3EE' }, SIZES, '100% GOTS organic cotton, 220 GSM', 'A clean, mid-weight crew neck cut from organic cotton jersey. Straight body, set-in sleeves, taped neck seam.', { featured: true, customizable: true, tags: ['tee', 'basics', 'organic'] }),
  P('t-shirts', 'Back print graphic tee', 'unisex', 1299, 1599, ['1564859228273-274232fdb516'], { name: 'White', hex: '#F4F3EE' }, SIZES, '100% cotton, 240 GSM', 'Relaxed tee with a large screen print across the back and a plain front.', { featured: true, badge: 'New', tags: ['tee', 'graphic', 'print'] }),
  P('t-shirts', 'Skeleton hand graphic tee', 'men', 1199, 0, ['1503341504253-dff4815485f1'], { name: 'Black', hex: '#1C1C1C' }, SIZES, '100% cotton, 240 GSM', 'Black cotton tee with a hand-drawn skeleton hand print on the chest.', { tags: ['tee', 'graphic'] }),
  P('t-shirts', 'Heavyweight black tee', 'men', 1099, 0, ['1618517351616-38fb9c5210c6', '1622519407650-3df9883f76a5'], { name: 'Black', hex: '#1C1C1C' }, SIZES, '100% cotton, 280 GSM', 'A dense, boxy tee that keeps its shape wash after wash. Dropped shoulder, ribbed collar.', { customizable: true, tags: ['tee', 'basics', 'heavyweight'] }),
  P('t-shirts', 'Lilac relaxed tee', 'unisex', 899, 0, ['1622470953794-aa9c70b0fb9d'], { name: 'Lilac', hex: '#B9A7D6' }, SIZES, '100% cotton, 200 GSM', 'Soft garment-dyed tee in lilac with a relaxed fit.', { tags: ['tee', 'colour'] }),
  P('t-shirts', 'Essential white tee', 'men', 799, 0, ['1581655353564-df123a1eb820', '1586790170083-2f9ceadc732d'], { name: 'White', hex: '#F4F3EE' }, SIZES, '100% cotton, 180 GSM', 'The everyday white tee. Regular fit, crew neck, light enough for summer.', { tags: ['tee', 'basics'] }),
  P('t-shirts', 'Fitted black tee', 'women', 899, 0, ['1583744946564-b52ac1c389c8'], { name: 'Black', hex: '#1C1C1C' }, SIZES, '95% cotton, 5% elastane', 'A close-fitting crew neck with a little stretch.', { tags: ['tee', 'basics'] }),

  // Shirts
  P('shirts', 'Check flannel shirt', 'men', 1799, 2199, ['1611312449412-6cefac5dc3e4', '1607345366928-199ea26cfe3e'], { name: 'Red check', hex: '#8E2F2B' }, SIZES, 'Brushed cotton flannel', 'A brushed cotton flannel in a classic check, with two chest pockets.', { featured: true, customizable: true, tags: ['shirt', 'flannel', 'check'] }),
  P('shirts', 'Chambray work shirt', 'men', 1899, 0, ['1596755094514-f87e34085b2c'], { name: 'Chambray blue', hex: '#7C93B5' }, SIZES, '100% cotton chambray', 'Light chambray shirt with a button-down collar and a single chest pocket.', { customizable: true, tags: ['shirt', 'chambray'] }),
  P('shirts', 'White oxford shirt', 'men', 1999, 0, ['1603252109303-2751441dd157', '1602810316498-ab67cf68c8e1'], { name: 'White', hex: '#F4F3EE' }, SIZES, '100% cotton oxford', 'A crisp oxford shirt for work or weekends. Available made to measure.', { featured: true, customizable: true, tags: ['shirt', 'oxford', 'formal'] }),

  // Hoodies and sweatshirts
  P('hoodies', 'Heavy fleece hoodie', 'unisex', 2499, 0, ['1556821840-3a63f95609a7'], { name: 'Heather grey', hex: '#9A9A98' }, SIZES, '450 GSM brushed cotton fleece', 'Our heaviest hoodie: brushed fleece inside, double-layer hood, kangaroo pocket.', { featured: true, customizable: true, tags: ['hoodie', 'fleece'] }),
  P('hoodies', 'Sand pullover hoodie', 'unisex', 2299, 2699, ['1564557287817-3785e38ec1f5'], { name: 'Sand', hex: '#D4C5B5' }, SIZES, '380 GSM loopback cotton', 'A soft loopback hoodie in a warm sand colour.', { featured: true, tags: ['hoodie'] }),
  P('hoodies', 'Mustard back graphic hoodie', 'unisex', 2599, 0, ['1609873814058-a8928924184a'], { name: 'Mustard', hex: '#C99A2E' }, SIZES, '400 GSM cotton fleece', 'Mustard hoodie with a large print across the back.', { badge: 'New', tags: ['hoodie', 'graphic'] }),
  P('hoodies', 'Garment-dyed orange hoodie', 'unisex', 2399, 0, ['1509942774463-acf339cf87d5'], { name: 'Orange', hex: '#D9652B' }, SIZES, '380 GSM cotton fleece', 'Dyed after sewing for a slightly washed, lived-in colour.', { tags: ['hoodie', 'colour'] }),
  P('hoodies', 'Off-white crew sweatshirt', 'unisex', 1999, 0, ['1620799140408-edc6dcb6d633'], { name: 'Off-white', hex: '#EDEAE2' }, SIZES, '340 GSM loopback cotton', 'A clean crew neck sweatshirt with ribbed cuffs and hem.', { tags: ['sweatshirt', 'basics'] }),
  P('hoodies', 'Washed pink sweatshirt', 'men', 1899, 0, ['1516826957135-700dedea698c'], { name: 'Washed pink', hex: '#D9A3A6' }, SIZES, '340 GSM cotton', 'A relaxed sweatshirt in a faded pink.', { tags: ['sweatshirt', 'colour'] }),
  P('hoodies', 'Orange knit sweater', 'women', 2199, 0, ['1578587018452-892bacefd3f2'], { name: 'Orange', hex: '#D9652B' }, SIZES, 'Cotton-wool blend knit', 'A chunky knit with dropped shoulders.', { tags: ['knit', 'sweater'] }),

  // Jackets and coats
  P('jackets', 'Tan bomber jacket', 'men', 3999, 4799, ['1591047139829-d91aecb6caea'], { name: 'Tan', hex: '#B08A5B' }, SIZES, 'Cotton twill shell, poly lining', 'A classic bomber with ribbed collar, cuffs and hem.', { featured: true, tags: ['jacket', 'bomber'] }),
  P('jackets', 'Leather biker jacket', 'men', 8999, 10999, ['1551028719-00167b16eac5', '1520975954732-35dd22299614'], { name: 'Black', hex: '#1C1C1C' }, SIZES, 'Full-grain lamb leather', 'Asymmetric zip, snap lapels and a belted waist. Softens with wear.', { featured: true, tags: ['jacket', 'leather'] }),
  P('jackets', 'Camel trench coat', 'women', 6999, 0, ['1539533018447-63fcce2678e3'], { name: 'Camel', hex: '#C19A6B' }, SIZES, 'Cotton gabardine', 'Double-breasted trench with a storm flap and belt.', { tags: ['coat', 'trench'] }),
  P('jackets', 'Olive field jacket', 'women', 3499, 0, ['1544022613-e87ca75a784a'], { name: 'Olive', hex: '#5B5F3A' }, SIZES, 'Cotton canvas', 'Four-pocket field jacket with a drawcord waist.', { tags: ['jacket', 'utility'] }),
  P('jackets', 'Denim trucker jacket', 'unisex', 3299, 0, ['1611312449408-fcece27cdbb7'], { name: 'Mid blue', hex: '#5A7BA6' }, SIZES, '13 oz cotton denim', 'The classic trucker with pleated front panels and button cuffs.', { tags: ['jacket', 'denim'] }),
  P('jackets', 'Sherpa-lined denim jacket', 'men', 3799, 0, ['1544923246-77307dd654cb'], { name: 'Indigo', hex: '#3E4E6E' }, SIZES, 'Denim with sherpa lining', 'Denim jacket lined with warm sherpa fleece.', { tags: ['jacket', 'denim', 'winter'] }),
  P('jackets', 'Olive hooded parka', 'men', 5499, 0, ['1548883354-94bcfe321cbb'], { name: 'Olive', hex: '#5B5F3A' }, SIZES, 'Water-repellent cotton-nylon', 'A long parka with an insulated hood and plenty of pockets.', { tags: ['parka', 'winter'] }),

  // Tailoring
  P('tailoring', 'Tan unstructured blazer', 'men', 5999, 0, ['1552374196-1ab2a1c593e8'], { name: 'Tan', hex: '#B08A5B' }, SIZES, 'Linen-cotton blend', 'A soft, unlined blazer with patch pockets. Available made to measure.', { featured: true, customizable: true, tags: ['blazer', 'tailoring'] }),
  P('tailoring', 'Navy two-piece suit', 'men', 12999, 0, ['1617137968427-85924c800a22'], { name: 'Navy', hex: '#1B2232' }, SIZES, 'Wool blend', 'Single-breasted navy suit. Cut to your measurements on request.', { customizable: true, tags: ['suit', 'tailoring', 'formal'] }),

  // Trousers and denim
  P('trousers-denim', 'Dark indigo slim jeans', 'men', 2499, 0, ['1624378439575-d8705ad7ae80'], { name: 'Dark indigo', hex: '#25324A' }, WAIST, '12 oz stretch denim', 'Slim through the thigh with a tapered leg.', { tags: ['jeans', 'denim'] }),
  P('trousers-denim', 'Light wash straight jeans', 'unisex', 2299, 0, ['1584370848010-d7fe6bc767ec'], { name: 'Light wash', hex: '#9DB3CF' }, WAIST, '13 oz rigid denim', 'A straight-leg jean in a light vintage wash.', { tags: ['jeans', 'denim'] }),
  P('trousers-denim', 'Khaki cotton chinos', 'men', 1999, 0, ['1473966968600-fa801b869a1a'], { name: 'Khaki', hex: '#BBA67E' }, WAIST, 'Cotton twill with stretch', 'Regular-fit chinos with a clean front.', { customizable: true, tags: ['chinos', 'trousers'] }),
  P('trousers-denim', 'Pink cargo joggers', 'unisex', 1799, 0, ['1594633312681-425c7b97ccd1'], { name: 'Pink', hex: '#D9A3A6' }, SIZES, 'Cotton fleece', 'Joggers with cargo pockets and elastic cuffs.', { tags: ['joggers', 'cargo'] }),
  P('trousers-denim', 'Wide-leg pleated trousers', 'women', 2499, 0, ['1517445312882-bc9910d016b7'], { name: 'Ecru', hex: '#E6DED0' }, SIZES, 'Viscose-linen blend', 'High-waisted trousers with a front pleat and full leg.', { tags: ['trousers', 'wide-leg'] }),
  P('trousers-denim', 'Striped wide trousers', 'women', 2299, 0, ['1521577352947-9bb58764b69a'], { name: 'Navy stripe', hex: '#2E3A55' }, SIZES, 'Cotton poplin', 'Breezy striped trousers with an elastic back waist.', { tags: ['trousers', 'stripe'] }),
  P('trousers-denim', 'Denim shorts', 'unisex', 1299, 0, ['1591195853828-11db59a44f6b'], { name: 'Mid blue', hex: '#5A7BA6' }, WAIST, 'Cotton denim', 'Five-pocket denim shorts with a rolled hem.', { tags: ['shorts', 'denim'] }),

  // Accessories
  P('accessories', 'Navy canvas backpack', 'unisex', 2999, 0, ['1553062407-98eeb64c6a62'], { name: 'Navy', hex: '#1B2232' }, ONE, 'Waxed cotton canvas', 'A 20-litre daypack with a padded laptop sleeve.', { tags: ['bag', 'backpack'] }),
  P('accessories', 'Leather rucksack', 'unisex', 5999, 0, ['1622560480605-d83c853bc5c3'], { name: 'Brown', hex: '#6B4A2E' }, ONE, 'Vegetable-tanned leather', 'A drawstring rucksack with a buckled flap.', { tags: ['bag', 'leather'] }),
  P('accessories', 'Washed grey cap', 'unisex', 799, 0, ['1521369909029-2afed882baee'], { name: 'Grey', hex: '#9A9A98' }, ONE, 'Cotton twill', 'Six-panel cap with an adjustable strap.', { tags: ['cap'] }),
  P('accessories', 'White twill cap', 'unisex', 799, 0, ['1622445275576-721325763afe'], { name: 'White', hex: '#F4F3EE' }, ONE, 'Cotton twill', 'A clean white cap with a curved peak.', { tags: ['cap'] })
];

// Blank bases for the Design studio (not listed in the shop).
const STUDIO = [
  { studioType: 'tee', category: 't-shirts', name: 'Studio blank tee', price: 1299, image: '1521572163474-6864f9cf17ab' },
  { studioType: 'hoodie', category: 'hoodies', name: 'Studio blank hoodie', price: 2499, image: '1556821840-3a63f95609a7' },
  { studioType: 'jacket', category: 'jackets', name: 'Studio blank jacket', price: 3499, image: '1591047139829-d91aecb6caea' },
  { studioType: 'jogger', category: 'trousers-denim', name: 'Studio blank jogger', price: 1999, image: '1594633312681-425c7b97ccd1' },
  { studioType: 'cap', category: 'accessories', name: 'Studio blank cap', price: 799, image: '1521369909029-2afed882baee' },
  // Plain pieces to print on in Customize (Print your own); the pictures are made from our own product photos.
  { studioType: 'sweatshirt', category: 'hoodies', name: 'Studio blank sweatshirt', price: 1799, picture: '/images/studio/sweatshirt-front.webp' },
  { studioType: 'zip-hoodie', category: 'hoodies', name: 'Studio blank zip hoodie', price: 2399, picture: '/images/studio/zip-hoodie-front.webp' },
  { studioType: 'tank', category: 't-shirts', name: 'Studio blank tank top', price: 999, picture: '/images/studio/tank-front.webp' }
];

const FABRICS = [
  { fabricId: 'gots_cotton', name: 'GOTS organic cotton', origin: 'Tiruppur, India', gsm: '280 GSM', composition: '100% organic cotton', priceAdd: 0, previewColor: '#F4F3EE' },
  { fabricId: 'french_terry', name: 'Heavy French terry', origin: 'Ludhiana, India', gsm: '450 GSM', composition: '100% cotton', priceAdd: 800, previewColor: '#9A9A98' },
  { fabricId: 'tencel_blend', name: 'TENCEL blend', origin: 'Austria', gsm: '240 GSM', composition: '70% TENCEL lyocell, 30% cotton', priceAdd: 1000, previewColor: '#B9C2C9' },
  { fabricId: 'selvedge_denim', name: 'Selvedge denim', origin: 'Okayama, Japan', gsm: '14.5 oz', composition: '100% cotton', priceAdd: 1200, previewColor: '#25324A' },
  { fabricId: 'italian_linen', name: 'Italian linen', origin: 'Biella, Italy', gsm: '210 GSM', composition: '100% linen', priceAdd: 1500, previewColor: '#D9CFBF' }
];

const COUPONS = [
  { code: 'WELCOME10', description: '10% off orders of ₹999 or more, up to ₹500.', type: 'percent', value: 10, maxDiscount: 500, minSubtotal: 999, usageLimit: 1000 },
  { code: 'FLAT300', description: '₹300 off orders of ₹2,499 or more.', type: 'flat', value: 300, minSubtotal: 2499 }
];

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Deterministic stock so repeated seeds give the same shop, with a few low and sold-out sizes. */
function stockFor(key) {
  const h = crypto.createHash('md5').update(key).digest()[0];
  if (h % 17 === 0) return 0;
  if (h % 7 === 0) return 2 + (h % 3);
  return 6 + (h % 19);
}

/** Read SEED_* values from .env, generating and saving any that are missing. */
function seedAccounts() {
  const env = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const read = k => (env.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.trim();
  const add = [];
  const get = (k, make) => {
    const v = process.env[k] || read(k);
    if (v) return v;
    const nv = make();
    add.push(`${k}=${nv}`);
    return nv;
  };
  const pw = () => `${crypto.randomBytes(9).toString('base64url')}7a`;
  const accounts = {
    admin: { email: get('SEED_ADMIN_EMAIL', () => 'admin@codedfit.test'), password: get('SEED_ADMIN_PASSWORD', pw) },
    customer: { email: get('SEED_CUSTOMER_EMAIL', () => 'customer@codedfit.test'), password: get('SEED_CUSTOMER_PASSWORD', pw) }
  };
  if (add.length) {
    fs.appendFileSync(ENV_PATH, `${env && !env.endsWith('\n') ? '\n' : ''}# Local test accounts created by seed.js\n${add.join('\n')}\n`);
  }
  return { accounts, wroteEnv: add.length > 0 };
}

async function run() {
  if (config.isProd && process.env.ALLOW_PROD_SEED !== 'yes') {
    throw new Error('Refusing to seed a production database. Set ALLOW_PROD_SEED=yes if you really mean it.');
  }
  await mongoose.connect(config.mongoUri);
  const db = mongoose.connection.db;
  const wipe = ['users', 'categories', 'products', 'fabrics', 'coupons', 'carts', 'orders', 'returnrequests', 'reviews', 'addresses', 'customoutfits', 'tryonsessions', 'paymentevents', 'fitprofiles', 'inventories', 'designs'];
  const existing = new Set((await db.listCollections().toArray()).map(c => c.name));
  for (const name of wipe) if (existing.has(name)) await db.dropCollection(name);
  await Promise.all([User, Category, Product, Fabric, Coupon].map(m => m.syncIndexes()));

  const cats = await Category.insertMany(CATEGORIES.map((c, i) => ({ ...c, sortOrder: i, isActive: true })));
  const catId = Object.fromEntries(cats.map(c => [c.slug, c._id]));

  const docs = PRODUCTS.map((p, i) => {
    const slug = slugify(p.name);
    return {
      name: p.name.charAt(0).toUpperCase() + p.name.slice(1),
      slug,
      description: p.description,
      category: catId[p.category],
      gender: p.gender,
      price: p.price,
      compareAtPrice: p.compareAtPrice,
      images: p.images,
      videos: [],
      colors: [p.color],
      sizes: p.sizes,
      variants: p.sizes.map(size => ({ sku: `${slug}-${slugify(p.color.name)}-${size}`.toUpperCase(), color: p.color.name, size, stock: stockFor(`${slug}|${size}`) })),
      badge: p.badge || '',
      fabric: p.fabric,
      care: 'Machine wash cold, inside out. Do not tumble dry.',
      tags: p.tags || [],
      status: 'active',
      featured: !!p.featured,
      customizable: !!p.customizable,
      // Spread creation times so "newest" has a real order.
      createdAt: new Date(Date.now() - (PRODUCTS.length - i) * 3600 * 1000)
    };
  });
  const studio = STUDIO.map(s => ({
    name: s.name.charAt(0).toUpperCase() + s.name.slice(1),
    slug: `studio-${s.studioType}`,
    description: 'Blank base garment for the Design studio.',
    category: catId[s.category],
    gender: 'unisex',
    price: s.price,
    images: [s.picture || img(s.image)],
    colors: [],
    sizes: SIZES,
    variants: [],
    status: 'active',
    studioType: s.studioType
  }));
  await Product.insertMany([...docs, ...studio]);
  await Fabric.insertMany(FABRICS.map(f => ({ ...f, stockMeters: 200, reservedMeters: 0, availableMeters: 200, inStock: true })));
  await Coupon.insertMany(COUPONS);

  const { accounts, wroteEnv } = seedAccounts();
  for (const [role, a] of Object.entries(accounts)) {
    const u = new User({ name: role === 'admin' ? 'Store admin' : 'Test customer', email: a.email, role: role === 'admin' ? 'admin' : 'customer' });
    await u.setPassword(a.password);
    await u.save();
  }

  console.log(`Seeded ${cats.length} categories, ${docs.length} products (+${studio.length} studio blanks), ${FABRICS.length} fabrics, ${COUPONS.length} coupons, 2 accounts.`);
  console.log(`Accounts: ${accounts.admin.email} (admin), ${accounts.customer.email} (customer).`);
  console.log(wroteEnv ? 'Their passwords were generated and saved in server/.env (SEED_*_PASSWORD).' : 'Passwords are the SEED_*_PASSWORD values in server/.env.');
  await mongoose.disconnect();
}

run().catch(async err => {
  console.error('Seed failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
