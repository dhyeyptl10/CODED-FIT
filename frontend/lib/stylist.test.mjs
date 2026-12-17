import test from 'node:test';
import assert from 'node:assert/strict';
import { forYourBody } from './stylist.ts';

const P = (slug, categorySlug, hex, fit = 'A relaxed straight cut.', sizes = ['S', 'M', 'L', 'XL']) => ({ id: slug, slug, name: slug.replace(/-/g, ' '), categorySlug, category: categorySlug, colors: [{ name: 'c', hex }], fit, sizes, price: 999, images: [`/${slug}.jpg`], tags: [] });
const shop = [
  P('black-tank', 'tank-tops', '#36383c'), P('white-tank', 'tank-tops', '#ffffff'),
  P('breton-tee', 't-shirts', '#efe7d6'), P('sage-tee', 't-shirts', '#9caf88'),
  P('ink-zip-hoodie', 'zip-hoodies', '#2b2b2d'), P('ash-zip-hoodie', 'zip-hoodies', '#a7a7a7'),
  P('green-cardigan', 'cardigans', '#244a33'), P('navy-hoodie', 'hoodies', '#1f2a44', 'A roomy cut with a dropped shoulder.'),
  P('pine-hoodie', 'hoodies', '#1f4b3c', 'A roomy cut with a dropped shoulder.'), P('black-hoodie', 'hoodies', '#111111', 'A roomy cut with a dropped shoulder.'),
  P('stripe-crew', 'sweatshirts', '#e8dfcc'), P('indigo-denim', 'denim-jackets', '#2e3a6e'),
  P('small-only', 'hoodies', '#111111', 'A roomy cut.', ['XS', 'S'])
];
const slugs = picks => picks.map(p => p.product.slug);

test('a fuller build gets open fronts and deep colours first, never a tank or stripes across', () => {
  const picks = forYourBody(shop, { heightCm: 172, weightKg: 92, recommendedSize: 'XL' });
  assert.ok(picks.length >= 3);
  assert.ok(['ink-zip-hoodie', 'green-cardigan', 'indigo-denim'].includes(picks[0].product.slug), slugs(picks).join());
  assert.ok(!slugs(picks).some(s => s.includes('tank') || s.includes('breton') || s.includes('stripe')));
  assert.ok(picks.every(p => p.reason.length > 10));
});

test('a slim build gets heavier cloth and stripes across', () => {
  const picks = forYourBody(shop, { heightCm: 180, weightKg: 58, recommendedSize: 'M' });
  const top = slugs(picks).slice(0, 4);
  assert.ok(top.some(s => s.includes('hoodie') || s.includes('crew')), top.join());
  assert.ok(slugs(picks).some(s => s.includes('breton') || s.includes('stripe')));
});

test('only sizes that are made in the person\'s size, and no more than two of a kind', () => {
  const picks = forYourBody(shop, { heightCm: 175, weightKg: 70, recommendedSize: 'L' });
  assert.ok(!slugs(picks).includes('small-only'));
  const kinds = picks.map(p => p.product.categorySlug);
  for (const k of new Set(kinds)) assert.ok(kinds.filter(x => x === k).length <= 2, k);
  assert.deepEqual(forYourBody(shop, {}), []);
});
