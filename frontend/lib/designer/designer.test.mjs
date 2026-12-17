import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, PATTERNS, STARTS, choices, fitting, inWords, makingPrice, reopen, startFrom, wornOn } from './parts.ts';
import { drawGarment } from './draw.ts';

const all = STARTS.flatMap(s => s.cuts.map(cut => startFrom(s.id, cut)));

test('every garment, part and pattern draws, on both sides, without a broken number', () => {
  for (const d of all) for (const part of Object.keys(OPTIONS[d.parts.kind])) for (const o of choices(d.parts, part)) for (const side of ['front', 'back']) {
    const { svg, view } = drawGarment({ ...d, parts: fitting({ ...d.parts, [part]: o.id }) }, { side, fine: false });
    assert.ok(!/NaN|undefined|Infinity/.test(svg), `${d.name} ${part} ${o.id} ${side}`);
    assert.ok(view.every(Number.isFinite) && Math.abs(view[2] / view[3] - 0.8) < 1e-6);
  }
  for (const p of PATTERNS) assert.ok(!/NaN|undefined/.test(drawGarment({ ...all[0], look: { ...all[0].look, pattern: p.id, tile: 'data:image/png;base64,AA==' } }).svg), p.id);
});

test('what a customer writes stays text', () => {
  const d = { ...all[0], layers: [{ id: '"><script>', kind: 'text', side: 'front', text: '<img src=x onerror=alert(1)>', color: '#111111', font: 'serif', x: 50, y: 20, scale: 60, rotation: 0 }] };
  const { svg } = drawGarment(d);
  assert.ok(!svg.includes('<script') && !svg.includes('<img'));
});

test('a part that does not go with another gives way', () => {
  const shirt = startFrom('shirt', 'men').parts;
  assert.equal(fitting({ ...shirt, sleeve: 'none' }).cuff, 'plain');
  assert.equal(fitting({ ...shirt, neck: 'hood', front: 'placket' }).front, 'closed');
  assert.deepEqual(choices({ ...shirt, sleeve: 'cap' }, 'sleeveShape'), []);
});

test('a kept design opens as it was, a broken one does not open', () => {
  for (const d of all) {
    const back = reopen(JSON.parse(JSON.stringify(d)));
    assert.deepEqual(back, d, d.name);
    assert.equal(makingPrice(back), makingPrice(d));
  }
  assert.equal(reopen(null), null);
  assert.equal(reopen({ parts: { kind: 'toString' } }), null);
  assert.equal(reopen({ parts: all[0].parts, look: { main: 'red"/><x' } }).look.main, '#F2EFE8');
});

test('a dress is one piece for the 3D body, and is put into words', () => {
  assert.equal(wornOn('dress'), 'outfit');
  assert.equal(wornOn('skirt'), 'bottom');
  assert.equal(inWords(startFrom('kurta', 'men').parts), 'Band collar, long sleeves, short placket, to the knee');
});
