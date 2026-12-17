const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { clean, makingPrice, PRICES, OPTIONS } = require('../services/garmentDesign');
const { customUnitPrice } = require('../services/pricing');

const front = () => import(pathToFileURL(path.join(__dirname, '../../frontend/lib/designer/parts.ts')).href);
const kurta = {
  parts: { kind: 'top', cut: 'men', body: 'straight', length: 'knee', neck: 'band', sleeve: 'long', sleeveShape: 'straight', cuff: 'plain', front: 'placket', hem: 'slits', pocket: 'none', waist: 'none' },
  look: { main: '#E7D3A7', sleeves: '#E7D3A7', trim: '#E7D3A7', detail: '#8A5A2B', pattern: 'plain', second: '#1F2A44', scale: 1 },
  layers: [], notes: ''
};
const text = side => ({ id: side, kind: 'text', side, text: 'HELLO', color: '#111111', font: 'serif', x: 50, y: 20, scale: 60, rotation: 0 });

test('the shop window and the server know the same parts and the same prices', async () => {
  const f = await front();
  assert.deepEqual(JSON.parse(JSON.stringify(PRICES)), JSON.parse(JSON.stringify(f.PRICES)));
  for (const kind of Object.keys(f.OPTIONS)) for (const [part, list] of Object.entries(f.OPTIONS[kind])) assert.deepEqual(OPTIONS[kind][part], list.map(x => x.id), `${kind} ${part}`);
  for (const s of f.STARTS) for (const cut of s.cuts) {
    const d = f.startFrom(s.id, cut), c = clean(d);
    assert.deepEqual(c.parts, d.parts, s.id);
    assert.equal(makingPrice(c), f.makingPrice(d), s.id);
  }
  // Our designer's picks, finishing and all, cost the same on both sides.
  for (const pick of f.PICKS) {
    const d = f.fromPick(pick.id), c = clean(d);
    assert.deepEqual(c.parts, d.parts, pick.id);
    assert.equal(makingPrice(c), f.makingPrice(d), pick.id);
  }
});

test('a kurta costs the plain piece, the cloth and its own work; each printed side once', () => {
  const d = clean(kurta);
  assert.equal(makingPrice(d), 200 + 200 + 150 + 300);
  const outfit = { source: 'design', garment: d };
  assert.equal(customUnitPrice({ price: 1299 }, null, { priceAdd: 800 }, outfit), 1299 + 800 + 850);
  const printed = clean({ ...kurta, layers: [text('front'), { ...text('front'), id: 'b' }, text('back')] });
  assert.equal(makingPrice(printed), 850 + 2 * 199);
});

test('what is not a part, a colour or a picture never reaches the database', () => {
  assert.throws(() => clean({ ...kurta, parts: { ...kurta.parts, kind: 'spaceship' } }), /garment/i);
  const d = clean({ ...kurta, parts: { ...kurta.parts, neck: '<b>', extra: 1 }, look: { ...kurta.look, main: 'red', pattern: 'x', scale: 99 }, notes: 'x'.repeat(900) });
  assert.equal(d.parts.neck, 'round');
  assert.equal('extra' in d.parts, false);
  assert.match(d.look.main, /^#[0-9a-f]{6}$/i);
  assert.equal(d.look.pattern, 'plain');
  assert.equal(d.look.scale, 2);
  assert.equal(d.notes.length, 500);
  assert.throws(() => clean({ ...kurta, layers: [{ ...text('front'), kind: 'image', image: 'https://example.com/a.png' }] }), /picture/i);
  assert.throws(() => clean({ ...kurta, look: { ...kurta.look, pattern: 'own', tile: 'javascript:alert(1)' } }), /picture/i);
  assert.throws(() => clean({ ...kurta, layers: Array.from({ length: 9 }, (_, i) => ({ ...text('front'), id: String(i) })) }), /8/);
});
