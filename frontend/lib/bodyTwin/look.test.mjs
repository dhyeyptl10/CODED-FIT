import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysePhoto } from './look.ts';

/** A w×h RGBA picture on a white background with the given filled rectangles [x0, y0, x1, y1, rgb]. */
function picture(w, h, rects) {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x0, y0, x1, y1, [r, g, b]] of rects) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data.set([r, g, b, 255], (y * w + x) * 4);
  }
  return data;
}

const NAVY = [30, 40, 90];
const SKIN = [190, 140, 110];

test('a flat-lay is used as the print', () => {
  // A tee lying flat: sleeves make the top as wide as the garment.
  const data = picture(100, 100, [[10, 20, 89, 40, NAVY], [30, 20, 69, 90, NAVY]]);
  const result = analysePhoto(data, 100, 100);
  assert.equal(result.onModel, false);
  assert.deepEqual([result.x0, result.y0, result.x1, result.y1], [10, 20, 89, 90]);
  assert.equal(result.color, '#1e285a');
});

// Someone wearing the piece: a head on top, a navy top, skin-coloured arms, near-black trousers.
const worn = () => picture(100, 100, [[44, 4, 56, 18, SKIN], [28, 20, 72, 50, NAVY], [18, 20, 26, 55, SKIN], [74, 20, 82, 55, SKIN], [34, 51, 66, 97, [20, 20, 20]]]);

test('a photo of someone wearing a top gives only the top colour', () => {
  const result = analysePhoto(worn(), 100, 100, 'top');
  assert.equal(result.onModel, true);
  assert.equal(result.color, '#1e285a');
});

test('a photo of someone wearing trousers gives the trousers colour', () => {
  const result = analysePhoto(worn(), 100, 100, 'bottom');
  assert.equal(result.onModel, true);
  assert.equal(result.color, '#141414');
});

test('a blank photo has no garment', () => {
  assert.equal(analysePhoto(picture(50, 50, []), 50, 50), null);
});

test('a studio shot cut off by the frame gives only the colour', () => {
  // A grey backdrop that brightens left to right, and someone cut off at the bottom of the frame.
  const data = picture(100, 100, [[44, 10, 56, 28, SKIN], [20, 30, 72, 99, NAVY]]);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const i = (y * 100 + x) * 4;
      if (data[i] === 255) data.fill(156 + Math.round((24 * x) / 99), i, i + 3);
    }
  }
  const result = analysePhoto(data, 100, 100);
  assert.equal(result.onModel, true);
  assert.equal(result.color, '#1e285a');
});

test("the product's declared colour wins over a sampled one", async () => {
  const { garmentColor } = await import('./look.ts');
  assert.equal(garmentColor('#112233', '#ffffff'), '#112233');
  assert.equal(garmentColor('#abc', null), '#abc');
  assert.equal(garmentColor(undefined, '#ffffff'), '#ffffff');
  assert.equal(garmentColor('not a colour', null), '#777777');
});
