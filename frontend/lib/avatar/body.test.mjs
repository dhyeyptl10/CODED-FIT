import { test } from 'node:test';
import assert from 'node:assert/strict';
import { girthChange, kindOfProduct, roomChange, waitText } from './body.ts';

const photo = { heightCm: 178, weightKg: 75 };
const near = (a, b, d = 0.005) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);

test('the photo’s own numbers change nothing', () => near(girthChange(photo, photo), 0));
test('heavier is wider, lighter is slimmer', () => {
  near(girthChange(photo, { heightCm: 178, weightKg: 90 }), Math.sqrt(1.2) - 1);
  assert.ok(girthChange(photo, { heightCm: 178, weightKg: 60 }) < -0.1);
});
test('taller at the same weight is slimmer', () => assert.ok(girthChange(photo, { heightCm: 190, weightKg: 75 }) < -0.08));
test('extreme numbers never turn the body inside out', () => {
  assert.equal(girthChange({ heightCm: 200, weightKg: 60 }, { heightCm: 150, weightKg: 200 }), 0.42);
  assert.equal(girthChange({ heightCm: 150, weightKg: 120 }, { heightCm: 210, weightKg: 35 }), -0.24);
});
test('a bigger size has more room than the one that fits', () => {
  const size = garment => [{ area: 'Chest', garment }];
  near(roomChange(size(47.5), size(44.5)), 3 / 44.5);
  assert.ok(roomChange(size(41.5), size(44.5)) < 0);
  assert.equal(roomChange(null, size(44)), 0);
  assert.equal(roomChange(size(44), [{ area: 'Waist', garment: 33 }]), 0);
});
test('products go to the right part of the body', () => {
  assert.equal(kindOfProduct({ name: 'Studio blank cap', categorySlug: 'accessories' }), 'cap');
  assert.equal(kindOfProduct({ name: 'Wide jeans', categorySlug: 'trousers-denim' }), 'bottom');
  assert.equal(kindOfProduct({ name: 'Leather belt', categorySlug: 'accessories' }), null);
  assert.equal(kindOfProduct({ name: 'Cape-back jacket', categorySlug: 'jackets' }), 'top');
  assert.equal(kindOfProduct({ name: 'Indigo Trucker', categorySlug: 'denim-jackets' }), 'top');
});
test('waiting times read like a person says them', () => {
  assert.equal(waitText(14), 'about 14 min');
  assert.equal(waitText(72), 'about 1 h 10 min');
  assert.equal(waitText(119), 'about 2 h');
  assert.equal(waitText(0), 'almost ready');
});
