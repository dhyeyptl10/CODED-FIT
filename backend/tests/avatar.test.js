const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const engine = require('../services/avatarEngine');
const { kindOf } = require('../services/avatarStore');
const { present, suits, cutFor } = require('../controllers/avatarController');

const p = (name, slug) => ({ name, category: { slug } });

test('each product goes to the right part of the body', () => {
  assert.equal(kindOf(p('Heavy cotton tee', 't-shirts')), 'top');
  assert.equal(kindOf(p('Boxy short-sleeve shirt', 'shirts')), 'top');
  assert.equal(kindOf(p('Wide jeans', 'trousers-denim')), 'bottom');
  assert.equal(kindOf(p('Studio blank cap', 'accessories')), 'cap');
  assert.equal(kindOf(p('Canvas sneakers', 'accessories')), 'shoes');
  assert.equal(kindOf(p('Leather belt', 'accessories')), '');
  assert.equal(kindOf(p('Cape-back jacket', 'jackets')), 'top');
  assert.equal(kindOf(p('Indigo Trucker', 'denim-jackets')), 'top');
});

test('a 3D body wears only its own cut: unisex pieces suit both, women\'s never go on a man\'s body', () => {
  assert.equal(suits('men', 'men'), true);
  assert.equal(suits('men', 'unisex'), true);
  assert.equal(suits('men', 'women'), false);
  assert.equal(suits('women', 'women'), true);
  assert.equal(suits('women', 'unisex'), true);
  assert.equal(suits('women', 'men'), false);
  assert.equal(suits('men', 'kids'), false);
  assert.equal(suits(undefined, 'women'), false); // bodies made before the choice are men's
  assert.equal(suits('women', ''), true); // an own picture with no cut given
});

test('the cut of a new body: the one chosen, else the account\'s, else men', () => {
  assert.equal(cutFor('women', { gender: 'men' }), 'women');
  assert.equal(cutFor('', { gender: 'women' }), 'women');
  assert.equal(cutFor('other', { gender: 'other' }), 'men');
  assert.equal(cutFor(undefined, undefined), 'men');
});

test('a store piece shows the product as it is sold now, an own piece keeps its own name', () => {
  const id = 'a'.repeat(24);
  const avatar = { wearing: {}, photoHeightCm: 170 };
  const status = { state: 'done', photo: true, files: {}, pieces: [
    { key: `p-${id}`, title: 'Old name', store: true, state: 'done' },
    { key: 'own-1', title: 'My shirt', store: false, state: 'waiting' }
  ] };
  const out = present(avatar, status, [{ _id: id, name: 'New name', slug: 'new-name', images: ['/a.jpg', '/b.jpg'] }]);
  assert.equal(out.cut, 'men');
  assert.deepEqual(out.pieces.map(p => [p.title, p.image, p.productId, p.slug]), [['New name', '/a.jpg', id, 'new-name'], ['My shirt', '', '', '']]);
});

async function withEngine(handler, run) {
  const server = http.createServer(handler);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.LOCAL_AVATAR_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    await run();
  } finally {
    server.closeAllConnections();
    await new Promise(r => server.close(r));
  }
}
const json = (res, code, body) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));

test('the engine’s own message reaches the customer, its validation report does not', async () => {
  await withEngine((req, res) => json(res, 422, { detail: 'Stand up straight for the photo.' }), () =>
    assert.rejects(engine.create('x'), e => e.statusCode === 422 && e.message === 'Stand up straight for the photo.'));
  await withEngine((req, res) => json(res, 422, { detail: [{ loc: ['body', 'photo'], msg: 'field required' }] }), () =>
    assert.rejects(engine.create('x'), e => e.message === 'The 3D studio could not use that.'));
});

test('a body the engine no longer has is told apart from an engine that is off', async () => {
  await withEngine((req, res) => json(res, 404, { detail: 'Not found.' }), async () => {
    await assert.rejects(engine.status('a'), e => e.statusCode === 404 && e.extra.gone);
    await engine.remove('a'); // deleting what is gone is fine
  });
  await assert.rejects(engine.status('a'), e => e.statusCode === 503 && e.extra.unavailable);
  await assert.rejects(engine.remove('a'), e => e.statusCode === 503);
});

test('only 3D files and pictures can be asked for', async () => {
  let asked = 0;
  await withEngine((req, res) => { asked += 1; res.writeHead(200, { 'content-length': '3' }).end('glb'); }, async () => {
    for (const name of ['avatar.json', '../x.glb', 'a/b.glb', 'first.pkl', 'person.png']) assert.equal(await engine.file('a', name), null);
    assert.equal(asked, 0);
    const f = await engine.file('a', 'own-1-top.glb');
    assert.equal(f.type, 'model/gltf-binary');
    let got = '';
    for await (const c of f.stream) got += c;
    assert.equal(got, 'glb');
  });
});
