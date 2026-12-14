import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameCamera } from './frame.ts';

const view = (distance, fovDeg, aspect) => {
  const h = 2 * distance * Math.tan((fovDeg * Math.PI) / 360);
  return { h, w: h * aspect };
};

test('one figure fits with room for the controls', () => {
  const { distance, targetY } = frameCamera({ stature: 1.78, width: 0.8, aspect: 0.62, fovDeg: 30 });
  const { h, w } = view(distance, 30, 0.62);
  assert.ok(1.78 <= 0.64 * h + 1e-9, `figure ${1.78} m takes more than 64% of ${h} m`);
  assert.ok(0.8 <= 0.9 * w + 1e-9, `figure ${0.8} m takes more than 90% of ${w} m`);
  // Feet sit above the bottom 24% of the frame (the control bar, up to three rows), the head below the top 12%.
  const bottom = targetY - h / 2, top = targetY + h / 2;
  assert.ok((0 - bottom) / h >= 0.24 - 1e-9, `feet at ${(0 - bottom) / h} of the height`);
  assert.ok((top - 1.78) / h >= 0.12 - 1e-9, `head at ${(top - 1.78) / h} from the top`);
});

test('two figures side by side need more room on a narrow stage', () => {
  const one = frameCamera({ stature: 1.78, width: 0.8, aspect: 0.62, fovDeg: 30 });
  const two = frameCamera({ stature: 1.78, width: 1.7, aspect: 0.62, fovDeg: 30 });
  assert.ok(two.distance > one.distance);
  assert.ok(1.7 <= 0.9 * view(two.distance, 30, 0.62).w + 1e-9);
});

test('a bad aspect does not break the frame', () => {
  for (const aspect of [0, NaN, Infinity]) {
    const { distance, targetY } = frameCamera({ stature: 1.78, width: 0.8, aspect, fovDeg: 30 });
    assert.ok(Number.isFinite(distance) && distance > 0);
    assert.ok(Number.isFinite(targetY));
  }
});
