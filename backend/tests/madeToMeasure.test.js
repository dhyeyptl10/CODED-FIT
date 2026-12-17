const test = require('node:test');
const assert = require('node:assert/strict');
const { tailorable, measuresOf } = require('../services/madeToMeasure');

test('marked pieces and the studio’s own blanks are cut to measure, the rest is not', () => {
  assert.equal(tailorable({ customizable: true }), true);
  assert.equal(tailorable({ studioType: 'hoodie' }), true);
  assert.equal(tailorable({ studioType: 'jogger' }), true);
  assert.equal(tailorable({ studioType: 'cap' }), false);
  assert.equal(tailorable({ name: 'Washed Tee', customizable: false }), false);
});

test('an order carries the body and the best shirt of the customer, and nothing else', () => {
  const profile = {
    heightCm: 180, weightKg: 76, chestIn: 40, waistIn: 33, hipIn: 39, shoulderIn: 18, sleeveIn: 25, inseamIn: 31, neckIn: 15.5,
    bmi: 23.5, photo: { width: 900 }, referenceGarment: { chestIn: 43, lengthIn: 28, measuredAt: new Date() }
  };
  assert.deepEqual(measuresOf(profile), {
    heightCm: 180, weightKg: 76, chestIn: 40, waistIn: 33, hipIn: 39, shoulderIn: 18, sleeveIn: 25, inseamIn: 31, neckIn: 15.5,
    shirtChestIn: 43, shirtLengthIn: 28
  });
  assert.equal(measuresOf(null), null);
});
