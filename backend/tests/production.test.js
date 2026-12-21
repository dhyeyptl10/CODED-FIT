const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
Object.assign(process.env, {
  NODE_ENV: 'production', STAFF_MFA: 'required', STAFF_MFA_KEY: crypto.randomBytes(32).toString('hex'),
  JWT_SECRET: crypto.randomBytes(48).toString('hex'), SMTP_HOST: '', CLAMD_PORT: '', VTO_PROVIDER: 'off',
  RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: crypto.randomBytes(32).toString('hex')
});
const app = require('../app');
const { TOTP } = require('otpauth');
const User = require('../models/User');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const mail = require('../services/mailService');
const mongo = require('./localMongo');

test('production checks require HTTPS, independent secrets and configured providers', () => {
  const { problems } = require('../utils/production');
  const valid = { NODE_ENV: 'production', VTO_PROVIDER: 'local', LOCAL_TRYON_URL: 'http://127.0.0.1:7861',
    CLIENT_URL: 'https://shop.example.test', MONGODB_URI: 'mongodb://127.0.0.1/test',
    JWT_SECRET: process.env.JWT_SECRET, STAFF_MFA_KEY: process.env.STAFF_MFA_KEY, SMTP_HOST: 'smtp.example.test',
    SMTP_USER: 'test', SMTP_PASS: 'test', MAIL_FROM: 'a@example.test', CLAMD_PORT: '3310' };
  assert.deepEqual(problems(valid), []);
  for (const bad of [{ CLIENT_URL: 'http://shop.example.test' }, { CLAMD_PORT: '0' }, { STAFF_MFA_KEY: '' },
    { RAZORPAY_KEY_ID: 'rzp_test_fixture' }, { TRUSTED_PROXIES: '0.0.0.0/0' }, { SMTP_PASS: '' },
    { NODE_ENV: 'development' }, { SMTP_PORT: '0' }, { NODE_TLS_REJECT_UNAUTHORIZED: '0' },
    { VTO_PROVIDER: 'youcam' }, { LOCAL_TRYON_URL: 'http://127.0.0.1:7860' }, { LOCAL_AVATAR_URL: 'http://other.test' },
    { LOCAL_TRYON_URL: 'http://external.test' }, { MONGODB_URI: 'mongodb+srv://cluster.test/shop?tlsInsecure=true' }]) {
    assert.ok(problems({ ...valid, ...bad }).length);
  }
});

test('Astra recognises a standalone order number without a tracking keyword', async t => {
  t.mock.method(require('axios'), 'post', async () => { throw new Error('Offline'); });
  const { response } = await require('../services/ollamaService').chat({ message: 'CF261218ABC123' });
  assert.match(response, /Sign in and open My account/);
});

test('production workflows on a private single-member replica set', async t => {
  let stop;
  try { stop = await mongo(true); }
  catch (e) { if (e.code === 'ENOENT') return t.skip('Requires mongod'); throw e; }
  t.after(stop);
  await Promise.all(Object.values(require('mongoose').models).map(model => model.init()));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  async function call(path, status, body, token, headers = {}, method = body ? 'POST' : 'GET') {
    const res = await fetch(base + '/api' + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }), ...headers },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    assert.equal(res.status, status, path + ' ' + (data.message || ''));
    return data;
  }
  const password = '7At-' + crypto.randomBytes(20).toString('hex');
  const admin = new User({ name: 'Admin', role: 'admin', email: 'admin@example.test' });
  await admin.setPassword(password);
  await admin.save();
  const login = identifier => call('/auth/login', 202, { identifier, password });
  const verify = (step, code, status = 200) => call('/auth/staff-verify', status, { challenge: step.challenge, code });
  let otp;
  t.mock.method(mail, 'send', async ({ text }) => { otp = text.match(/\d{6}/)[0]; return true; });
  let owner;
  const customer = await call('/auth/register', 201, { name: 'Customer', email: 'test@example.test', password });
  const user = customer.user.id;
  const path = '/admin/customers/' + user + '/role';

  await t.test('fabric reservations and saved measurements still recalculate on save', async () => {
    const fabric = await require('../models/Fabric').create({ fabricId: 'cotton', name: 'Cotton', origin: 'Test',
      gsm: '220', previewColor: '#ffffff', stockMeters: 10, reservedMeters: 2 });
    assert.equal(fabric.availableMeters, 8);
    fabric.reservedMeters = 10;
    await fabric.save();
    assert.equal(fabric.inStock, false);
    const profile = await require('../models/FitProfile').create({ userId: user, chestIn: 40 });
    assert.equal(profile.recommendedSize, 'M');
    profile.chestIn = 44;
    await profile.save();
    assert.equal(profile.recommendedSize, 'L');
  });

  await t.test('staff enrollment, replay denial and one-time recovery', async () => {
    const email = await login(admin.email);
    assert.equal(email.stage, 'email');
    assert.equal(email.token, undefined);
    await verify(email, '000000', 400);
    const setup = await verify(email, otp, 202);
    await verify(email, otp, 400);
    const code = new TOTP({ secret: setup.secret }).generate();
    owner = (await verify(setup, code)).token;
    await verify(setup, code, 400);
    await call('/admin/metrics', 200, undefined, owner);
    const invalid = require('../utils/jwt').generateToken(await User.findById(admin._id));
    await call('/admin/metrics', 401, undefined, invalid);
    const next = await login(admin.email);
    assert.equal(next.stage, 'verify');
    await verify(next, code, 400);
    const webHeaders = { 'X-Coded-Fit': 'web', 'Content-Type': 'application/json' };
    const recovered = await fetch(base + '/api/auth/staff-verify', {
      method: 'POST', headers: webHeaders, body: JSON.stringify({ challenge: next.challenge, code: setup.recovery[0] })
    });
    assert.equal(recovered.status, 200);
    const response = await recovered.json();
    assert.equal(response.user.role, 'admin');
    assert.equal(response.token, undefined);
    const cookie = recovered.headers.get('set-cookie');
    for (const attribute of ['__Host-cf_session=', 'HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(cookie.includes(attribute));
    await call('/admin/metrics', 200, undefined, null, { ...webHeaders, Cookie: cookie.split(';')[0] });
    await verify(await login(admin.email), setup.recovery[0], 400);
    const stored = await User.findById(admin._id).select('+staffSecret +recovery');
    assert.ok(!stored.staffSecret.includes(setup.secret));
    assert.equal(stored.recovery.length, 5);
    assert.equal(stored.recovery.includes(setup.recovery[1]), false);
  });

  await t.test('cancelled invitations stop enrollment, accepted invitations require both factors', async () => {
    const grant = (role, status) => call(path, status, { role, password }, owner, {}, 'PATCH');
    await grant('manager', 202);
    assert.equal((await User.findById(user)).role, 'customer');
    const first = await login(customer.user.email);
    assert.equal(first.stage, 'invite');
    await grant('customer', 200);
    await verify(first, otp, 400);
    await grant('manager', 202);
    const step = await login(customer.user.email);
    const setup = await verify(step, otp, 202);
    assert.equal((await User.findById(user)).role, 'customer');
    const access = await verify(setup, new TOTP({ secret: setup.secret }).generate());
    assert.equal(access.user.role, 'manager');
    await call('/admin/metrics', 200, undefined, access.token);
    await call('/admin/customers', 403, undefined, access.token);
    await grant('customer', 200);
    await call('/admin/metrics', 401, undefined, access.token);
  });

  await t.test('rate limits share counters across workers and isolate scopes', async () => {
    const { sharedStore } = require('../middleware/rateLimiter');
    const a = sharedStore('auth', 60000);
    const b = sharedStore('auth', 60000);
    const c = sharedStore('global', 60000);
    assert.equal((await a.increment('test')).totalHits, 1);
    assert.equal((await b.increment('test')).totalHits, 2);
    assert.equal((await c.increment('test')).totalHits, 1);
  });

  await t.test('production uploads and readiness fail closed without antivirus', async () => {
    await assert.rejects(require('../services/uploadScan').scanUpload(Buffer.from('sample')), err => err.statusCode === 503);
    assert.equal((await call('/ready', 503)).ready, false);
  });

  await t.test('private previews require an unexpired signature bound to one file', async () => {
    const { previewUrl } = require('../services/previewLinks');
    const fs = require('node:fs/promises');
    const name = crypto.randomBytes(16).toString('hex') + '.jpg';
    const file = require('node:path').join(__dirname, '../uploads/tryon', name);
    await fs.writeFile(file, 'sample', { flag: 'wx' });
    try {
      const path = '/uploads/tryon/' + name;
      const signed = previewUrl(path);
      for (const bad of [path, signed + '0', previewUrl(path, Date.now() - 310000), signed.replace(name, 'b'.repeat(32) + '.jpg')]) {
        assert.equal((await fetch(base + bad)).status, 404);
      }
      const good = await fetch(base + signed);
      assert.equal(await good.text(), 'sample');
      assert.match(good.headers.get('cache-control'), /no-store/);
    } finally { await fs.unlink(file); }
  });

  const cat = await Category.create({ name: 'Tees', slug: 't-shirts' });
  await t.test('catalogue pages reach past 60, multiword search excludes drafts', async () => {
    await Product.insertMany(Array.from({ length: 74 }, (_, i) => ({
      name: 'Street tee ' + i, slug: 'tee-' + i, images: ['/images/test.jpg'], category: cat._id,
      price: 100 + i, colors: [{ name: i >= 72 ? 'Cobalt' : 'Black' }], status: i === 73 ? 'draft' : 'active'
    })));
    const page = await call('/products?limit=36&page=3&sort=price-asc', 200);
    assert.equal(page.total, 73);
    assert.equal(page.items[0].slug, 'tee-72');
    const search = await call('/products?category=t-shirts&search=cobalt%20street', 200);
    assert.deepEqual(search.items.map(p => p.slug), ['tee-72']);
  });

  const buyer = await call('/auth/register', 201, { name: 'Buyer', email: 'buyer@example.test', password });
  await t.test('stock and customer bag roll back together, tailored and printed work reaches staff', async () => {
    const Cart = require('../models/Cart');
    const Outfit = require('../models/CustomOutfit');
    const customerId = buyer.user.id;
    const address = await require('../models/Address').create({
      user: customerId, fullName: 'Fixture', phone: '9876543201', line1: 'Test', city: 'Test', state: 'Test', postalCode: '123456'
    });
    const product = await Product.create({
      name: 'Workshop sample', slug: 'sample', images: ['/images/tee.jpg'], category: cat._id, price: 900,
      variants: [{ size: 'L', color: 'Blue', sku: 'L-blue', stock: 3 }]
    });
    const base = { user: customerId, baseProduct: product.id, title: 'Sample' };
    const print = await Outfit.create({ ...base, source: 'print-studio', print: { layers: [{ side: 'front', kind: 'text', text: 'Team' }] } });
    const tailoring = await Outfit.create({ ...base, source: 'tailoring', monogram: 'DP', options: { collar: 'mandarin' } });
    await Cart.create({ user: customerId, items: [
      { product: product.id, variantId: product.variants[0]._id, kind: 'standard', qty: 1 },
      { product: product.id, kind: 'custom', qty: 1, custom: { outfitId: print.id } },
      { product: product.id, kind: 'custom', qty: 1, custom: { outfitId: tailoring.id, monogram: 'DP', measurements: { chestIn: 40 } } }
    ] });
    const data = { paymentMethod: 'cod', addressId: address.id };
    const failure = t.mock.method(Cart.prototype, 'save', async () => { throw new Error('fixture interruption'); });
    await call('/orders', 500, data, buyer.token);
    failure.mock.restore();
    assert.equal((await Product.findById(product.id)).variants[0].stock, 3);
    assert.equal((await Cart.findOne({ user: customerId })).items.length, 3);
    assert.equal(await Order.countDocuments({ user: customerId }), 0);
    const placed = (await call('/orders', 201, data, buyer.token)).order;
    assert.equal((await Product.findById(product.id)).variants[0].stock, 2);
    assert.equal((await Cart.findOne({ user: customerId })).items.length, 0);
    const work = (await call('/admin/orders/' + placed._id, 200, undefined, owner)).order;
    assert.deepEqual(work.items.map(i => i.unitPrice), [900, 1099, 1300]);
    assert.equal(work.items[2].custom.measurements.chestIn, 40);
    const design = (await call('/admin/designs/' + print.id, 200, undefined, owner)).outfit;
    assert.equal(design.print.layers[0].text, 'Team');
    const cancelled = await call('/orders/' + placed._id + '/cancel', 200, { reason: 'Test' }, buyer.token);
    assert.equal(cancelled.order.status, 'cancelled');
    assert.equal((await Product.findById(product.id)).variants[0].stock, 3);
  });

  const gateway = require('../services/razorpayService');
  const orders = require('../services/orderService');
  const PaymentEvent = require('../models/PaymentEvent');
  const order = await Order.create({ orderNumber: 'CF261218ABC123', user: buyer.user.id, totals: { total: 800 },
    payment: { method: 'razorpay', razorpayOrderId: 'order_fixture' } });
  const pay = { id: 'pay_Fixture', order_id: 'order_fixture', amount: 80000, currency: 'INR', status: 'captured' };
  const event = { event: 'payment.captured', payload: { payment: { entity: pay } } };
  const hook = (id, body, expected = 200) => call('/payments/razorpay/webhook', expected, body, null, {
    'x-razorpay-signature': crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(JSON.stringify(body)).digest('hex'),
    'x-razorpay-event-id': id
  });

  await t.test('authorization cannot release an order, captured webhook can', async () => {
    t.mock.method(gateway, 'verifyCheckoutSignature', () => true);
    t.mock.method(gateway, 'fetchPayment', async () => ({ ...pay, status: 'authorized' }));
    await call('/payments/razorpay/verify', 202, { orderId: order.id, razorpay_order_id: pay.order_id,
      razorpay_payment_id: pay.id, razorpay_signature: 'a'.repeat(64) }, buyer.token);
    assert.equal((await Order.findById(order.id)).status, 'pending_payment');
    await call('/payments/razorpay/webhook', 400, event);
    const fail = t.mock.method(PaymentEvent, 'create', async () => { throw new Error('fixture failure'); });
    await hook('retry', event, 500);
    fail.mock.restore();
    assert.equal((await Order.findById(order.id)).payment.status, 'pending');
    assert.equal(await PaymentEvent.countDocuments(), 0);
    await hook('retry', event);
    assert.ok((await hook('retry', event)).duplicate);
    await hook('same-payment', event);
    await hook('late-failure', { ...event, event: 'payment.failed' });
    const current = await Order.findById(order.id);
    assert.equal(current.status, 'confirmed');
    assert.equal(current.timeline.length, 1);
    assert.equal(current.payment.awaitingCapture, false);
  });

  await t.test('expiry reconciliation waits for delayed capture and verifies amount and currency', async () => {
    const pending = await Order.create({ orderNumber: 'CF261218ABC124', user: buyer.user.id, totals: { total: 600 },
      expiresAt: new Date(Date.now() - 10000),
      payment: { method: 'razorpay', razorpayOrderId: 'order_delay', awaitingCapture: true } });
    const record = { ...pay, order_id: 'order_delay', amount: 60000, id: 'pay_delay', status: 'authorized' };
    const configured = t.mock.method(gateway, 'isConfigured', () => true);
    t.mock.method(gateway, 'fetchOrderPayments', async () => [record]);
    await orders.expireUnpaidOrders();
    assert.equal((await Order.findById(pending.id)).status, 'pending_payment');
    record.status = 'captured';
    record.currency = 'USD';
    await orders.expireUnpaidOrders();
    assert.equal((await Order.findById(pending.id)).payment.status, 'pending');
    record.currency = 'INR';
    await orders.expireUnpaidOrders();
    assert.equal((await Order.findById(pending.id)).status, 'confirmed');
    configured.mock.restore();
  });

  await t.test('cancellation commits refund intent, interrupted request reuses the same key', async () => {
    t.mock.method(gateway, 'isConfigured', () => true);
    const keys = [];
    t.mock.method(gateway, 'refund', async (payment_id, amount, notes, key) => {
      keys.push(key);
      if (keys.length === 1) throw new Error('lost reply');
      return { id: 'rfnd_fixture', payment_id, amount, currency: 'INR', status: 'processed' };
    });
    const cancelled = await orders.cancelOrder(order, { by: 'admin', reason: 'Sample' });
    assert.equal(cancelled.refund.status, 'pending');
    await Order.updateOne({ _id: order.id }, { $set: { 'refund.nextCheck': new Date(0) } });
    await Promise.all([orders.processRefund(order.id), orders.processRefund(order.id)]);
    assert.equal(keys.length, 2);
    assert.equal(keys[0], keys[1]);
    await hook('late-capture', event);
    const current = await Order.findById(order.id);
    assert.equal(current.payment.status, 'refunded');
    assert.equal(current.timeline.filter(t => t.status === 'refunded').length, 1);
  });
});
