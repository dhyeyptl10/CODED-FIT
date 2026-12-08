/** JSON shapes sent to clients. */

const plain = d => (d && typeof d.toObject === 'function' ? d.toObject({ flattenMaps: true }) : d);

function productJSON(doc) {
  if (!doc) return null;
  const o = plain(doc);
  delete o.__v;
  o.variants = (o.variants || []).map(v => ({ _id: v._id, sku: v.sku, size: v.size, color: v.color, stock: Math.max(0, v.stock || 0) }));
  o.totalStock = o.variants.reduce((s, v) => s + v.stock, 0);
  o.videos = o.videos || [];
  if (o.category && typeof o.category === 'object' && o.category.name) {
    o.category = { _id: o.category._id, name: o.category.name, slug: o.category.slug };
  } else if (o.category && typeof o.category !== 'object') {
    o.category = null;
  }
  return o;
}

function customJSON(c) {
  if (!c) return null;
  const o = plain(c);
  if (o.measurements instanceof Map) o.measurements = Object.fromEntries(o.measurements);
  return o;
}

module.exports = { plain, productJSON, customJSON };
