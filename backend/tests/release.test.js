const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { prepare } = require('../scripts/prepare-production');
const { affected } = require('../scripts/check-advisories');
const { problems } = require('../utils/production');

test('first install creates independent keys, never overwrites or writes in the repo', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-production-check-'));
  const file = path.join(dir, 'store.env');
  t.after(() => { if (fs.existsSync(file)) fs.unlinkSync(file); fs.rmdirSync(dir); });
  const site = 'https://shop.example.test';
  assert.throws(() => prepare('http://localhost:3000', file));
  assert.throws(() => prepare(site, path.resolve(__dirname, 'forbidden.env')));
  prepare(site, file);
  const values = require('dotenv').parse(fs.readFileSync(file));
  assert.equal(values.JWT_SECRET.length, 96);
  assert.equal(values.STAFF_MFA_KEY.length, 64);
  assert.notEqual(values.JWT_SECRET.slice(0, 64), values.STAFF_MFA_KEY);
  assert.throws(() => prepare(site, file), { code: 'EEXIST' });
  assert.equal(problems(values).length, 2);
  assert.deepEqual(problems({ ...values, MONGODB_URI: 'mongodb://127.0.0.1/test', SMTP_HOST: 'mail.example.test',
    SMTP_USER: 'shop', SMTP_PASS: 'fixture', MAIL_FROM: 'shop@example.test' }), []);
});

test('offline advisory comparison includes exact versions and separate fixed ranges', () => {
  const record = { versions: ['7.0.1'], ranges: [{ type: 'SEMVER', events: [
    { introduced: '0' }, { fixed: '1.0.1' }, { introduced: '2.0.0' }, { last_affected: '2.1.0' }
  ] }] };
  for (const version of ['0.8.0', '1.0.0', '2.0.0', '2.1.0', '7.0.1']) assert.ok(affected(version, record));
  for (const version of ['1.0.1', '1.8.0', '2.1.1', '7.0.0']) assert.equal(affected(version, record), false);
});

test('the production GPU client requires our engine identity and never follows redirects', async t => {
  process.env.NODE_ENV = 'production';
  const engine = require('../services/localTryOnService');
  const expected = { ready: true, gpu: 'test', engine: 'cfvton', baseModel: 'fashn-vton-1.5', model: 'base:fashn-vton-1.5' };
  let reply;
  t.mock.method(global, 'fetch', async (_url, options) => {
    assert.equal(options.redirect, 'error');
    return Response.json(reply);
  });
  for (const changed of [{ gpu: null }, { engine: 'other' }, { baseModel: 'other' }, { model: 'catvton' }]) {
    reply = { ...expected, ...changed };
    assert.equal((await engine.health()).ready, false);
  }
  reply = expected;
  assert.equal((await engine.health()).ready, true);
});

test('liveness works without MongoDB and readiness fails closed', async t => {
  process.env.NODE_ENV = 'production';
  process.env.JWT_SECRET = require('node:crypto').randomBytes(48).toString('hex');
  const server = require('../app').listen(0, '127.0.0.1');
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const live = await fetch(base + '/api/health');
  assert.equal(live.status, 200);
  assert.match(live.headers.get('cache-control'), /no-store/);
  assert.equal((await fetch(base + '/api/ready')).status, 503);
});
