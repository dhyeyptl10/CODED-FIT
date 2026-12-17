/**
 * Server-side pricing. Every price the client sees or pays is computed here
 * from database values; client-sent prices are never used.
 */
const Product = require('../models/Product');
const Fabric = require('../models/Fabric');
const Coupon = require('../models/Coupon');
const CustomOutfit = require('../models/CustomOutfit');
const config = require('../config/env');
const { customJSON } = require('./serialize');
const { makingPrice, forOrder } = require('./garmentDesign');

const MONOGRAM_PRICE = 299;
const STUDIO_TEXT_PRICE = 150;
const STUDIO_GRAPHIC_PRICE = 100;
const MAX_QTY = 10;
const PRINT_SIDE_PRICE = 199;
const TAILORING_MONOGRAM_PRICE = 250;
const TAILORING_COLLAR_PRICE = 150;

/** Number of garment sides (front/back) that carry real artwork. */
const printedSides = layers =>
  new Set((layers || []).filter(l => (l.kind === 'image' ? !!l.image : !!(l.text || '').trim())).map(l => l.side)).size;

/** GST (prices are tax-inclusive): apparel up to ₹2,500 a piece at 5%, above at 18%. */
const taxRate = unit => (unit <= 2500 ? 0.05 : 0.18);

const inr = n => `₹${Math.round(n).toLocaleString('en-IN')}`;

function customUnitPrice(product, custom, fabric, outfit) {
  if (outfit && outfit.source === 'design') {
    return product.price + (fabric ? fabric.priceAdd || 0 : 0) + makingPrice(outfit.garment);
  }
  if (outfit && outfit.source === 'print-studio') {
    return product.price + (fabric ? fabric.priceAdd || 0 : 0) + printedSides(outfit.print?.layers) * PRINT_SIDE_PRICE;
  }
  if (outfit && outfit.source === 'tailoring') {
    return (
      product.price +
      (fabric ? fabric.priceAdd || 0 : 0) +
      (outfit.options?.collar && outfit.options.collar !== 'spread' ? TAILORING_COLLAR_PRICE : 0) +
      (outfit.monogram ? TAILORING_MONOGRAM_PRICE : 0)
    );
  }
  if (outfit && outfit.source === 'design-studio') {
    const t = outfit.design?.text?.length || 0;
    const g = outfit.design?.graphics?.length || 0;
    return product.price + t * STUDIO_TEXT_PRICE + g * STUDIO_GRAPHIC_PRICE;
  }
  const monogram = (outfit ? outfit.monogram : custom?.monogram) || '';
  return product.price + (fabric ? fabric.priceAdd || 0 : 0) + (monogram ? MONOGRAM_PRICE : 0);
}

/**
 * Price raw lines: [{ _id, kind, product, variantId, size, color, qty, custom }].
 * Returns priced lines with availability and any issue that blocks checkout.
 */
async function priceLines(rawLines, userId) {
  const productIds = [...new Set(rawLines.map(l => String(l.product)))];
  const outfitIds = [...new Set(rawLines.map(l => l.custom?.outfitId).filter(Boolean).map(String))];

  const [products, outfits] = await Promise.all([
    Product.find({ _id: { $in: productIds } }).lean(),
    outfitIds.length && userId ? CustomOutfit.find({ _id: { $in: outfitIds }, user: userId }).lean() : []
  ]);
  const fabricIds = [
    ...new Set([...rawLines.map(l => l.custom?.fabricId), ...outfits.map(o => o.fabric)].filter(Boolean).map(String))
  ];
  const fabrics = fabricIds.length ? await Fabric.find({ _id: { $in: fabricIds } }).lean() : [];
  const pMap = new Map(products.map(p => [String(p._id), p]));
  const fMap = new Map(fabrics.map(f => [String(f._id), f]));
  const oMap = new Map(outfits.map(o => [String(o._id), o]));

  return rawLines.map(l => {
    const p = pMap.get(String(l.product));
    const qty = Math.min(MAX_QTY, Math.max(1, parseInt(l.qty, 10) || 1));
    const base = {
      _id: String(l._id),
      kind: l.kind || 'standard',
      variantId: l.variantId ? String(l.variantId) : undefined,
      size: l.size || '',
      color: l.color || '',
      qty,
      custom: l.custom ? customJSON(l.custom) : null
    };
    if (!p || p.status !== 'active') {
      return { ...base, product: p ? brief(p) : null, unitPrice: 0, lineTotal: 0, available: 0, issue: 'This piece is no longer available. Remove it to continue.' };
    }
    if (base.kind === 'custom') {
      const outfit = base.custom?.outfitId ? oMap.get(String(base.custom.outfitId)) : null;
      const fabricId = base.custom?.fabricId || outfit?.fabric;
      const fabric = fabricId ? fMap.get(String(fabricId)) : null;
      let issue = null;
      if (base.custom?.outfitId && !outfit) issue = 'This saved design no longer exists. Remove it to continue.';
      if (fabric && !fabric.inStock) issue = `${fabric.name} is out of stock. Remove this piece or choose another cloth.`;
      const unitPrice = customUnitPrice(p, base.custom, fabric, outfit);
      return { ...base, product: brief(p), outfit: outfit ? outfitBrief(outfit, fabric) : null, unitPrice, lineTotal: unitPrice * qty, available: MAX_QTY, issue };
    }
    const v = (p.variants || []).find(x => String(x._id) === base.variantId);
    if (!v) {
      return { ...base, product: brief(p), unitPrice: p.price, lineTotal: 0, available: 0, issue: 'This size or colour is no longer offered. Remove it to continue.' };
    }
    const available = Math.max(0, v.stock);
    let issue = null;
    if (available === 0) issue = 'Sold out. Remove it to continue.';
    else if (qty > available) issue = `Only ${available} left. Lower the quantity to continue.`;
    return {
      ...base,
      size: v.size,
      color: v.color,
      product: brief(p),
      unitPrice: p.price,
      lineTotal: p.price * qty,
      available,
      issue
    };
  });
}

const outfitBrief = (o, fabric) => ({
  _id: o._id,
  source: o.source,
  title: o.title,
  garmentType: o.garmentType,
  colorName: o.color,
  colorHex: o.colorHex,
  fit: o.fit,
  fabricName: fabric?.name || o.fabricName,
  monogram: o.monogram,
  options: o.options,
  garment: forOrder(o.garment),
  // Small artwork travels with the bag; large pictures stay with the saved design.
  printLayers: (o.print?.layers || []).map(l => ({ id: l.id, kind: l.kind, side: l.side, text: l.text, image: l.image && l.image.length < 40000 ? l.image : undefined }))
});

const brief = p => ({ _id: p._id, name: p.name, slug: p.slug, images: p.images, price: p.price, compareAtPrice: p.compareAtPrice, status: p.status });

/** Look up a coupon for a subtotal. Never throws for a bad code; returns a message instead. */
async function evaluateCoupon(code, subtotal) {
  if (!code) return { coupon: null, discount: 0, message: null };
  const c = await Coupon.findOne({ code: String(code).toUpperCase().trim() }).lean();
  if (!c || !c.isActive) return { coupon: null, discount: 0, message: "This code isn't valid.", invalid: true };
  if (c.expiresAt && c.expiresAt < new Date()) return { coupon: null, discount: 0, message: 'This code has expired.', invalid: true };
  if (c.usageLimit && c.usedCount >= c.usageLimit) return { coupon: null, discount: 0, message: 'This code has been fully used.', invalid: true };
  if (subtotal < (c.minSubtotal || 0)) {
    return { coupon: c, discount: 0, message: `Add ${inr(c.minSubtotal - subtotal)} more to use ${c.code}.` };
  }
  let discount = c.type === 'percent' ? Math.round((subtotal * c.value) / 100) : c.value;
  if (c.maxDiscount) discount = Math.min(discount, c.maxDiscount);
  discount = Math.min(discount, subtotal);
  return { coupon: c, discount, message: c.description || `${c.code} applied.` };
}

async function computeTotals(lines, couponCode) {
  const subtotal = lines.reduce((s, l) => s + (l.lineTotal || 0), 0);
  const ev = await evaluateCoupon(couponCode, subtotal);
  const discount = ev.discount;
  const net = subtotal - discount;
  const { freeShippingThreshold, shippingFee } = config.store;
  const shipping = subtotal === 0 ? 0 : net >= freeShippingThreshold ? 0 : shippingFee;
  const share = subtotal > 0 ? net / subtotal : 0;
  const tax = Math.round(
    lines.reduce((s, l) => {
      const r = taxRate(l.unitPrice || 0);
      const gross = (l.lineTotal || 0) * share;
      return s + gross - gross / (1 + r);
    }, 0)
  );
  return {
    totals: {
      subtotal,
      discount,
      shipping,
      tax,
      total: net + shipping,
      couponCode: ev.coupon ? ev.coupon.code : null,
      couponMessage: ev.message,
      freeShippingThreshold
    },
    coupon: ev.coupon,
    couponInvalid: !!ev.invalid
  };
}

/** Full cart payload from raw lines. */
async function buildCart(rawLines, couponCode, userId) {
  const items = await priceLines(rawLines, userId);
  const { totals, coupon, couponInvalid } = await computeTotals(items, couponCode);
  return {
    cart: {
      items,
      totals,
      itemCount: items.reduce((s, l) => s + l.qty, 0),
      hasIssues: items.some(l => l.issue)
    },
    coupon,
    couponInvalid
  };
}

module.exports = {
  printedSides,
  PRINT_SIDE_PRICE,
  MONOGRAM_PRICE,
  STUDIO_TEXT_PRICE,
  STUDIO_GRAPHIC_PRICE,
  MAX_QTY,
  taxRate,
  inr,
  customUnitPrice,
  priceLines,
  evaluateCoupon,
  computeTotals,
  buildCart
};
