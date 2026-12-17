const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { garmentOf, syncGarments } = require('../services/avatarStore');

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const id = n => String(n).repeat(24);
const product = (n, more = {}) => ({ _id: id(n), name: `Piece ${n}`, status: 'active', images: [PIXEL], category: { slug: 't-shirts' }, ...more });

/** A stand-in engine that remembers what it was asked. */
async function withEngine(here, run) {
  const asked = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    if (req.method !== 'GET') asked.push({ what: `${req.method} ${req.url}`, body: body ? JSON.parse(body) : null });
    if (req.method === 'PUT') here[req.url.split('/').pop()] = JSON.parse(body).mark;
    if (req.method === 'DELETE') delete here[req.url.split('/').pop()];
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(here));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.LOCAL_AVATAR_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(asked);
  } finally {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  }
}

test('only pieces that are sold and can be worn become 3D clothes', () => {
  assert.equal(garmentOf(product(1)).key, `p-${id(1)}`);
  assert.equal(garmentOf(product(1)).area, 'upper');
  assert.equal(garmentOf(product(1, { name: 'Wide jeans', category: { slug: 'trousers-denim' } })).area, 'lower');
  assert.equal(garmentOf(product(1, { status: 'draft' })), null);
  assert.equal(garmentOf(product(1, { studioType: 'tshirt' })), null);
  assert.equal(garmentOf(product(1, { images: [] })), null);
  assert.equal(garmentOf(product(1, { name: 'Leather belt', category: { slug: 'accessories' } })), null);
});

test('a new picture gives a new mark, a new name or price does not', () => {
  const mark = garmentOf(product(1)).mark;
  assert.equal(garmentOf(product(1, { name: 'Better name', price: 5 })).mark, mark);
  assert.notEqual(garmentOf(product(1, { images: ['/images/other.jpg'] })).mark, mark);
});

test('new and changed products go to the engine, sold-out ranges leave it, the rest is left alone', async () => {
  const same = garmentOf(product(3));
  await withEngine({ [`p-${id(1)}`]: 'old picture', [same.key]: same.mark, [`p-${id(9)}`]: 'gone' }, async asked => {
    const products = [product(1), product(2), product(3)];
    await syncGarments(products);
    assert.deepEqual(asked.map(a => a.what).sort(), [`DELETE /garments/p-${id(9)}`, `PUT /garments/p-${id(1)}`, `PUT /garments/p-${id(2)}`]);
    const sent = asked.find(a => a.what.endsWith(id(2))).body;
    assert.deepEqual({ ...sent, mark: undefined }, { garment: PIXEL, area: 'upper', title: 'Piece 2', place: 1, mark: undefined });
    asked.length = 0;
    await syncGarments(products);
    assert.deepEqual(asked, []);
  });
});

test('one picture that can not be read does not stop the others, and keeps its old 3D', async () => {
  const here = { [`p-${id(1)}`]: 'old picture' };
  await withEngine(here, async asked => {
    const r = await syncGarments([product(1, { images: ['/images/not-there.jpg'] }), product(2)]);
    assert.deepEqual(asked.map(a => a.what), [`PUT /garments/p-${id(2)}`]);
    assert.deepEqual(r, { sent: 1, removed: 0, failed: ['Piece 1'] });
  });
});

test('an engine that is off is no error for the store', async () => {
  process.env.LOCAL_AVATAR_URL = 'http://127.0.0.1:9';
  assert.equal(await syncGarments([product(1)]), null);
});
