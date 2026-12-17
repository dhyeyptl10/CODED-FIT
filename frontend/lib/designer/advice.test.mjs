import test from 'node:test';
import assert from 'node:assert/strict';
import { advice, applyTip, fitting, startFrom } from './parts.ts';

const ids = (d, body) => advice(d, body).map(t => t.id);

test('a dark shirt with plain buttons gets pearl buttons suggested, and the tip can be applied', () => {
  const shirt = startFrom('shirt', 'men');
  const dark = { ...shirt, look: { ...shirt.look, main: '#1F2A44', sleeves: '#1F2A44', trim: '#1F2A44' } };
  const tip = advice(dark).find(t => t.id === 'pearl-buttons');
  assert.ok(tip);
  const after = applyTip(dark, tip);
  assert.equal(after.parts.button, 'pearl');
  assert.deepEqual(after.parts, fitting(after.parts));
  assert.ok(!ids(after).includes('pearl-buttons'));
});

test('advice follows the body: short and long tops, fit through the middle', () => {
  const long = { ...startFrom('tshirt', 'men'), parts: fitting({ ...startFrom('tshirt', 'men').parts, length: 'thigh' }) };
  assert.ok(ids(long, { heightCm: 162, weightKg: 60 }).includes('length-for-height'));
  assert.ok(!ids(long, { heightCm: 185, weightKg: 75 }).includes('length-for-height'));
  const fitted = { ...startFrom('tshirt', 'men'), parts: fitting({ ...startFrom('tshirt', 'men').parts, body: 'fitted' }) };
  assert.ok(ids(fitted, { heightCm: 172, weightKg: 92 }).includes('easy-fit'));
  assert.ok(!ids(fitted, { heightCm: 172, weightKg: 66 }).includes('easy-fit'));
});

test('no more than three tips, and none without a body when the tip is about the body', () => {
  for (const id of ['tshirt', 'shirt', 'kurta', 'hoodie', 'jacket', 'polo', 'trousers', 'joggers']) {
    const d = startFrom(id, 'men');
    assert.ok(advice(d).length <= 3, id);
    assert.ok(advice(d).every(t => !t.body), id);
  }
});
