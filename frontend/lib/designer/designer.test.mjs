import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTIONS, PATTERNS, PICKS, PRICES, STARTS, choices, fitting, fromPick, inWords, makingPrice, reopen, startFrom, wornOn } from './parts.ts';
import { BUTTON_COLOURS, ZIP_COLOURS, drawGarment } from './draw.ts';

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

test('finishing goes only where it belongs: buttons on a button front, a zip on a zip, a cord on a hood', () => {
  const tee = startFrom('tshirt', 'men').parts, shirt = startFrom('shirt', 'men').parts, hoodie = startFrom('hoodie', 'men').parts, jacket = startFrom('jacket', 'men').parts;
  assert.deepEqual(choices(tee, 'button'), []);
  assert.ok(choices(shirt, 'button').some(o => o.id === 'pearl'));
  assert.deepEqual(choices(shirt, 'zipper'), []);
  assert.ok(choices(jacket, 'zipper').some(o => o.id === 'silver'));
  assert.ok(choices(hoodie, 'cord').some(o => o.id === 'round'));
  assert.deepEqual(choices(tee, 'cord'), []);
  assert.ok(choices(tee, 'stitch').length >= 3);
  // A finish that no longer has a place goes back to plain, and costs nothing.
  const pearl = { ...shirt, button: 'pearl' };
  assert.equal(makingPrice({ parts: pearl, look: { pattern: 'plain' }, layers: [] }) - makingPrice({ parts: shirt, look: { pattern: 'plain' }, layers: [] }), PRICES.button.pearl);
  assert.equal(fitting({ ...pearl, front: 'closed', cuff: 'plain' }).button, 'matching');
});

test('an old design without finishing opens with plain finishing', () => {
  const old = JSON.parse(JSON.stringify(startFrom('shirt', 'men')));
  for (const k of ['button', 'zipper', 'stitch', 'cord']) delete old.parts[k];
  const d = reopen(old);
  assert.deepEqual([d.parts.button, d.parts.zipper, d.parts.stitch, d.parts.cord], ['matching', 'matching', 'tone', 'flat']);
});

test('the finishing shows in the drawing: button colour, zip colour, no cord', () => {
  const shirt = startFrom('shirt', 'men');
  assert.ok(drawGarment({ ...shirt, parts: { ...shirt.parts, button: 'horn' } }).svg.includes(BUTTON_COLOURS.horn));
  const jacket = startFrom('jacket', 'men');
  assert.ok(drawGarment({ ...jacket, parts: { ...jacket.parts, zipper: 'brass' } }).svg.includes(ZIP_COLOURS.brass));
  const hoodie = startFrom('hoodie', 'men');
  assert.ok(drawGarment({ ...hoodie, parts: fitting({ ...hoodie.parts, cord: 'none' }) }).svg.includes('.co{display:none'));
});

test('designer picks are whole designs for their cut', () => {
  assert.ok(PICKS.filter(p => p.cut === 'men').length >= 6);
  for (const p of PICKS) {
    const d = fromPick(p.id);
    assert.equal(d.parts.cut, p.cut, p.id);
    assert.deepEqual(d.parts, fitting(d.parts), p.id);
    assert.ok(p.note.length > 20, p.id);
  }
});
