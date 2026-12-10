/** The storefront's collections, in menu order. Keys are category slugs in the API. */
export const COLLECTIONS: [string, string][] = [
  ['all', 'All clothing'],
  ['t-shirts', 'T-shirts'],
  ['hoodies', 'Hoodies'],
  ['zip-hoodies', 'Zip Hoodies'],
  ['sweatshirts', 'Sweatshirts'],
  ['jackets', 'Jackets'],
  ['windbreakers', 'Windbreakers'],
  ['tank-tops', 'Tank Tops'],
  ['long-sleeve', 'Long Sleeve'],
  ['polo-shirts', 'Polo Shirts'],
  ['cardigans', 'Cardigans'],
  ['denim-jackets', 'Denim Jackets'],
  ['puffer-jackets', 'Puffer Jackets']
];
export const collectionName = (slug: string) => COLLECTIONS.find(([s]) => s === slug)?.[1] || 'All clothing';
export const shopHref = (slug: string) => (slug === 'all' ? '/shop' : `/shop?category=${slug}`);

/** True when a product belongs to the collection (accepts a slug or an older display name). */
export function inCollection(p: { categories?: string[]; categorySlug?: string; category?: string }, key: string) {
  if (!key || key === 'all') return true;
  const k = key.toLowerCase();
  return (p.categories || []).includes(k) || p.categorySlug === k || (p.category || '').toLowerCase() === k;
}

export const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
