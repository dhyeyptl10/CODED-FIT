import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseFor, detailsFor, measureLabel, offered, tailoringPrice } from './tailoring.ts';

const blank = (studioType, price) => ({ id: studioType, studioType, price, customizable: false, category: 'X' });
const store = [blank('tee', 1299), blank('hoodie', 2499), blank('jacket', 3499), blank('jogger', 1999)];

test('only garments the store can make are offered', () => {
  assert.deepEqual(offered(store).map(g => g.id), ['tshirt', 'hoodie', 'jacket', 'pants']);
  assert.deepEqual(offered([]).map(g => g.id), []);
  const shirt = { id: 's', price: 1999, customizable: true, category: 'Shirts' };
  assert.deepEqual(offered([...store, shirt]).map(g => g.id), ['shirt', 'tshirt', 'hoodie', 'jacket', 'pants']);
});

test('the studio’s plain garment is the base, a marked shop piece fills in where there is none', () => {
  const tee = { id: 'm', price: 999, customizable: true, category: 'T-Shirts' };
  assert.equal(baseFor('tshirt', [tee, ...store]).id, 'tee');
  assert.equal(baseFor('tshirt', [tee]).id, 'm');
  assert.equal(baseFor('shirt', store), undefined);
});

test('collar, cuff and buttons are only asked, and only charged, where the garment has them', () => {
  assert.deepEqual(detailsFor('shirt'), ['collar', 'cuff', 'button']);
  assert.deepEqual(detailsFor('hoodie'), []);
  assert.equal(tailoringPrice({ garment: 'shirt', base: 1999, fabric: 800, collar: 'band', monogram: 'CF' }), 1999 + 800 + 150 + 250);
  assert.equal(tailoringPrice({ garment: 'hoodie', base: 2499, fabric: 0, collar: 'band', monogram: '' }), 2499);
  assert.equal(tailoringPrice({ garment: 'shirt', base: 1999, fabric: 0, collar: 'spread', monogram: '  ' }), 1999);
});

test('measurement names read like words', () => {
  assert.equal(measureLabel('chestIn'), 'Chest (in)');
  assert.equal(measureLabel('heightCm'), 'Height (cm)');
  assert.equal(measureLabel('shirtLengthIn'), 'Best shirt, length (in)');
});
