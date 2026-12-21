const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { once } = require('node:events');
const localMongo = require('./localMongo');

Object.assign(process.env, {
  NODE_ENV: 'test', STAFF_MFA: 'off', JWT_SECRET: crypto.randomBytes(40).toString('hex'),
  RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', SMTP_HOST: '', LOCAL_AVATAR_URL: 'http://127.0.0.1:1', CLAMD_PORT: ''
});
const app = require('../app');
const User = require('../models/User');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Order = require('../models/Order');
const ReturnRequest = require('../models/ReturnRequest');
const { mobile } = require('../controllers/authController');
const { verifyToken, signPaymentToken, verifyPaymentToken } = require('../utils/jwt');
const { validateImage, validateVideo } = require('../utils/media');
const mail = require('../services/mailService');
const { scanUpload } = require('../services/uploadScan');

test('local scanner accepts only a complete clean reply and fails closed on errors', async t => {
  const net = require('node:net');
  let reply = 'stream: OK\0';
  const server = net.createServer(socket => {
    let frame = Buffer.alloc(0);
    socket.on('data', chunk => {
      frame = Buffer.concat([frame, chunk]);
      if (frame.length >= 22) {
        assert.equal(frame.toString('ascii', 0, 10), 'zINSTREAM\0');
        assert.equal(frame.readUInt32BE(10), 4);
        assert.equal(frame.toString('ascii', 14, 18), 'test');
        assert.equal(frame.readUInt32BE(18), 0);
        socket.end(reply);
      }
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { process.env.CLAMD_PORT = ''; server.close(); });
  process.env.CLAMD_PORT = String(server.address().port);
  const file = Buffer.from('test');
  await scanUpload(file);
  reply = 'stream: rejected FOUND\0';
  await assert.rejects(scanUpload(file), e => e.statusCode === 400);
  reply = 'unexpected result\0';
  await assert.rejects(scanUpload(file), e => e.statusCode === 503);
  await new Promise(resolve => server.close(resolve));
  await assert.rejects(scanUpload(file), e => e.statusCode === 503);
});

test('only supported Indian aliases match the same phone', () => {
  for (const value of ['9876543210', '+91 98765-43210', '09876543210', '919876543210']) assert.equal(mobile(value), '9876543210');
  for (const value of ['1234567890', '12349876543210', 'abc9876543210', {}, ['9876543210'], null, '']) assert.equal(mobile(value), null);
});

test('payment and session tokens have different purposes', () => {
  const token = signPaymentToken({ id: 'a'.repeat(24), v: 0 });
  assert.equal(verifyPaymentToken(token).typ, 'pay');
  assert.equal(verifyToken(token), null);
});

test('signed-in fitting tasks reject other accounts and anonymous polling', async () => {
  const service = require('../services/virtualTryOnService');
  const provider = process.env.VTO_PROVIDER;
  process.env.VTO_PROVIDER = 'off';
  try {
    const { task } = await service.createTryOnTask({
      owner: 'account-a', modelImage: 'data:image/jpeg;base64,AAAA', garmentImage: 'https://example.test/tee.jpg'
    });
    assert.equal(service.getTryOnStatus(task.id), null);
    assert.equal(service.getTryOnStatus(task.id, 'account-b'), null);
    assert.equal(service.getTryOnStatus(task.id, 'account-a').taskId, task.id);
  } finally {
    if (provider === undefined) delete process.env.VTO_PROVIDER;
    else process.env.VTO_PROVIDER = provider;
  }
});

test('invalid media and oversized image headers are refused', () => {
  const buf = Buffer.alloc(32);
  assert.throws(() => validateImage(buf, 'image/jpeg'));
  assert.throws(() => validateVideo(buf, 'video/webm'));
  buf.write('89504e470d0a1a0a', 'hex');
  buf.writeUInt32BE(12000, 16);
  buf.writeUInt32BE(11000, 20);
  assert.throws(() => validateImage(buf, 'image/png'));
});

test('staff workflows over HTTP with a disposable MongoDB', async t => {
  let stop;
  try { stop = await localMongo(); }
  catch (e) {
    if (e.code === 'ENOENT') return t.skip('Install mongod on PATH to run HTTP tests.');
    throw e;
  }
  t.after(stop);
  t.mock.method(require('../services/avatarStore'), 'soon', () => {});
  await User.init();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port + '/api';
  const password = 'Pw9-' + crypto.randomBytes(16).toString('hex');
  async function request(path, { token, body, method = body ? 'POST' : 'GET', headers = {}, status = 200 } = {}) {
    const form = body instanceof FormData;
    const res = await fetch(url + path, {
      method, headers: { ...(!form && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }), ...headers },
      body: form ? body : JSON.stringify(body)
    });
    const json = await res.json();
    assert.equal(res.status, status, method + ' ' + path + ' ' + (json.message || ''));
    return { ...json, cookie: res.headers.get('set-cookie') };
  }
  const admin = new User({ role: 'admin', name: 'Admin', email: 'admin@example.test' });
  await admin.setPassword(password);
  await admin.save();
  const login = (identifier, opts = {}) => request('/auth/login', { body: { identifier, password }, ...opts });
  const owner = (await request('/auth/login', { body: { email: admin.email, password } })).token;
  const signup = { name: 'Team member', email: 'team@example.test', phone: '+91 98765 43210', password, role: 'admin' };
  const customer = await request('/auth/register', { body: signup, status: 201 });
  const id = customer.user.id;
  const rolePath = '/admin/customers/' + id + '/role';
  const role = (role, status = 200, pw = password) => request(rolePath, { method: 'PATCH', token: owner, status, body: { role, password: pw } });
  const web = { 'X-Coded-Fit': 'web' };
  let manager;
  await t.test('signup ignores roles, unique aliases, generic denials, no customer access', async () => {
    assert.equal(customer.user.role, 'customer');
    assert.equal(customer.user.phone, '9876543210');
    await request('/auth/register', { body: { ...signup, email: 'other@example.test' }, status: 409 });
    await request('/auth/register', { body: { ...signup, email: 'no-phone@example.test', phone: '' }, status: 201 });
    assert.equal((await login('TEAM@example.test')).user.id, id);
    const wrong = await request('/auth/login', { body: { identifier: signup.phone, password: 'incorrect' }, status: 401 });
    assert.equal((await login('unknown@example.test', { status: 401 })).message, wrong.message);
    await request('/admin/metrics', { status: 401 });
    await request('/admin/metrics', { token: customer.token, status: 403 });
    await request(rolePath, { token: customer.token, method: 'PATCH', body: { role: 'manager', password }, status: 403 });
    const me = await request('/auth/me', { token: customer.token, method: 'PUT', body: { role: 'admin' } });
    assert.equal(me.user.role, 'customer');
  });
  await t.test('admin reauthentication, role allowlist, session revocation and manager phone login', async () => {
    await role('admin', 400);
    await role('manager', 403, 'wrong');
    await role('manager');
    await request('/auth/me', { token: customer.token, status: 401 });
    const result = await login('+91-9876543210');
    manager = result.token;
    assert.equal(result.user.role, 'manager');
    assert.equal(verifyPaymentToken(manager), null);
  });
  await t.test('web session needs the dedicated header and HttpOnly cookie, logout revokes it', async () => {
    const r = await login(signup.email, { headers: web });
    assert.equal(r.token, undefined);
    assert.match(r.cookie, /HttpOnly/);
    assert.match(r.cookie, /SameSite=Strict/i);
    const Cookie = r.cookie.split(';')[0];
    await request('/auth/me', { headers: { Cookie }, status: 401 });
    await request('/auth/me', { headers: { ...web, Cookie } });
    await request('/auth/logout', { method: 'POST', headers: { ...web, Cookie } });
    await request('/auth/me', { token: manager, status: 401 });
    manager = (await login(signup.phone)).token;
  });
  await t.test('manager has operational metrics and cannot read financial or administrative APIs', async () => {
    const m = await request('/admin/metrics', { token: manager });
    assert.equal(m.metrics.awaitingFulfilment, 0);
    assert.equal(m.metrics.revenue, undefined);
    const a = await request('/admin/metrics', { token: owner });
    assert.equal(a.metrics.customers, 1);
    for (const endpoint of ['products', 'categories', 'coupons', 'customers', 'activity', 'orders?status=refunds']) {
      await request('/admin/' + endpoint, { token: manager, status: 403 });
    }
    for (const endpoint of ['/admin/uploads', '/admin/orders/' + id + '/refund', '/admin/orders/' + id + '/cancel']) {
      await request(endpoint, { token: manager, method: 'POST', status: 403 });
    }
    await request(rolePath, { method: 'PATCH', token: manager, status: 403 });
    await request('/admin/returns/' + id, { token: manager, method: 'PATCH', body: { status: 'refunded' }, status: 403 });
  });
  const cat = await Category.create({ name: 'Tees', slug: 'tees' });
  const p = await Product.create({ name: 'Cobalt tee', slug: 'cobalt-tee', category: cat._id, price: 900, images: ['/images/tee.jpg'],
    variants: [{ color: 'Blue', size: 'M', sku: 'TEE-M', stock: 2 }] });
  const v = p.variants[0];
  await t.test('only admins edit listings and changes preserve variants and stock', async () => {
    const path = '/admin/products/' + p._id;
    const body = { price: 900, status: 'active', featured: true, variants: [] };
    await request(path, { method: 'PATCH', token: manager, body, status: 403 });
    await request(path, { method: 'PATCH', token: owner, body });
    const listing = (await request(path, { token: owner })).product;
    assert.equal(listing.featured, true);
    assert.equal(listing.variants[0]._id, String(v._id));
    assert.equal(listing.variants[0].stock, 2);
  });
  const order = await Order.create({ orderNumber: 'CF-01', user: id, status: 'confirmed', payment: { method: 'cod' },
    shippingAddress: { fullName: 'Test' }, totals: { total: 900, subtotal: 900, discount: 0 },
    items: [{ product: p._id, variantId: v._id, kind: 'standard', qty: 1, name: p.name, unitPrice: 900 }] });
  await t.test('inventory rejects stale and fractional writes, manager fulfils COD orders', async () => {
    const stockPath = '/admin/inventory/' + p._id + '/' + v._id;
    const patch = (path, body, status) => request(path, { method: 'PATCH', token: manager, body, status });
    await patch(stockPath, { stock: 1.2 }, 400);
    await patch(stockPath, { stock: 5, previous: 2 });
    await patch(stockPath, { stock: 7, previous: 2 }, 409);
    const filtered = await request('/admin/inventory?filter=low', { token: manager });
    assert.equal(filtered.rows[0].stock, 5);
    assert.equal(filtered.pages, 1);
    const search = await request('/admin/inventory?filter=all&search=missing', { token: manager });
    assert.equal(search.rows.length, 0);
    const list = await request('/admin/orders?status=dispatch', { token: manager });
    assert.equal(list.items[0].user, undefined);
    assert.equal(list.items[0].shippingAddress.fullName, 'Test');
    const path = '/admin/orders/' + order._id + '/status';
    await patch(path, { status: 'delivered' }, 409);
    await patch(path, { status: 'processing' });
    await patch(path, { status: 'shipped' }, 400);
    await patch(path, { status: 'shipped', tracking: { number: 'CF123' } });
    const delivered = await patch(path, { status: 'delivered' });
    assert.equal(delivered.order.payment.status, 'paid');
  });
  await t.test('best sellers say how long the stock lasts, count placed ready-made orders only', async () => {
    const line = { product: p._id, variantId: v._id, kind: 'standard', name: p.name, unitPrice: 900 };
    const more = [
      { orderNumber: 'CF-02', status: 'cancelled', items: [{ ...line, qty: 40 }] },
      { orderNumber: 'CF-03', status: 'pending_payment', items: [{ ...line, qty: 40 }] },
      { orderNumber: 'CF-04', status: 'confirmed', items: [{ ...line, kind: 'custom', qty: 40 }] },
      { orderNumber: 'CF-05', status: 'confirmed', items: [{ ...line, qty: 9 }] }
    ];
    await Order.create(more.map(o => ({ user: id, payment: { method: 'cod' }, totals: { total: 0 }, ...o })));
    for (const token of [manager, owner]) {
      const { bestSellers } = (await request('/admin/metrics', { token })).metrics;
      assert.deepEqual(bestSellers, [{ _id: String(p._id), name: 'Cobalt tee', image: '/images/tee.jpg', sold: 10, stock: 5, low: ['M'], daysLeft: 15 }]);
    }
    await Order.deleteMany({ orderNumber: { $in: more.map(o => o.orderNumber) } });
  });
  await t.test('coupons are made and switched off by an administrator, in plain words in the activity feed', async () => {
    const body = { code: 'diwali20', type: 'percent', value: 20, maxDiscount: 500, minSubtotal: 999, expiresAt: '2030-11-01T23:59:59+05:30' };
    await request('/admin/coupons', { token: manager, body, status: 403 });
    const { coupon } = await request('/admin/coupons', { token: owner, body, status: 201 });
    assert.equal(coupon.code, 'DIWALI20');
    await request('/admin/coupons', { token: owner, body, status: 409 });
    const off = await request('/admin/coupons/' + coupon._id, { token: owner, method: 'PUT', body: { ...coupon, isActive: false } });
    assert.equal(off.coupon.isActive, false);
    assert.equal(off.coupon.maxDiscount, 500);
    const { items } = await request('/admin/activity', { token: owner });
    const actions = items.map(i => i.action);
    assert.ok(actions.includes('Added coupon DIWALI20'));
    assert.ok(actions.includes('Switched off coupon DIWALI20'));
    assert.ok(!actions.some(x => /^(POST|PUT|PATCH|DELETE) /.test(x)), actions.join(', '));
  });
  await t.test('an administrator can cancel an order that has not shipped', async () => {
    const o = await Order.create({ orderNumber: 'CF-06', user: id, status: 'processing', payment: { method: 'cod' }, totals: { total: 900 },
      items: [{ product: p._id, variantId: v._id, kind: 'standard', qty: 1, name: p.name, unitPrice: 900 }] });
    const list = async token => (await request('/admin/orders?search=CF-06', { token })).items[0];
    assert.equal((await list(owner)).storeCanCancel, true);
    assert.equal((await list(manager)).storeCanCancel, undefined);
    const { order: done } = await request('/admin/orders/' + o._id + '/cancel', { token: owner, body: { reason: 'Out of fabric' } });
    assert.equal(done.status, 'cancelled');
    assert.equal(done.storeCanCancel, false);
    assert.equal((await Product.findById(p._id)).variants[0].stock, 6);
    await Product.updateOne({ _id: p._id, 'variants._id': v._id }, { $inc: { 'variants.$.stock': -1 } });
    const { items } = await request('/admin/activity', { token: owner });
    assert.equal(items.find(i => i.action === 'Cancelled order').target, 'CF-06');
  });
  await t.test('received stock is restored once, only an administrator can issue the refund', async () => {
    const rr = await ReturnRequest.create({ user: id, order: order._id, reason: 'Size', items: [{ orderItem: order.items[0]._id, qty: 1 }] });
    const move = (status, token = manager, code = 200) => request('/admin/returns/' + rr._id, { method: 'PATCH', token, body: { status }, status: code });
    const list = await request('/admin/returns', { token: manager });
    assert.equal(list.returns[0].order.payment, undefined);
    assert.equal(list.returns[0].order.items[0]._id, String(order.items[0]._id));
    await move('approved');
    await move('received');
    await move('received', manager, 409);
    await move('refunded', manager, 403);
    await move('refunded', owner);
    assert.equal((await Order.findById(order._id)).refund.status, 'manual');
    const returnRow = async token => (await request('/admin/returns', { token })).returns[0].order;
    assert.deepEqual((await returnRow(owner)).refund, { status: 'manual' });
    assert.equal((await returnRow(manager)).refund, undefined);
    assert.equal((await Product.findById(p._id)).variants[0].stock, 6);
    const path = '/admin/orders/' + order._id + '/refund/complete';
    const body = { reference: 'fixture-reference' };
    await request(path, { token: manager, body, status: 403 });
    await request(path, { token: owner, body });
    await request(path, { token: owner, body, status: 409 });
    assert.deepEqual((await returnRow(owner)).refund, { status: 'processed' });
    const accounts = await request('/admin/customers?role=manager', { token: owner });
    assert.equal(accounts.items[0].totalSpent, 0);
    assert.equal(accounts.items[0].role, 'manager');
    assert.equal(accounts.items[0].passwordHash, undefined);
  });
  await t.test('reject renamed files before publishing and verify admin activity', async () => {
    const form = new FormData();
    form.append('file', new Blob(['plain text'], { type: 'image/jpeg' }), 'image.jpg');
    await request('/admin/uploads', { token: owner, body: form, status: 400 });
    const feed = await request('/admin/activity', { token: owner });
    assert.ok(feed.items.some(x => x.role === 'manager'));
    const target = action => feed.items.find(i => i.action === action).target;
    assert.equal(target('Set stock to 5'), 'Cobalt tee');
    assert.equal(target('Return approved'), 'CF-01');
    assert.equal(target('Granted manager access'), 'Team member');
    assert.ok(!JSON.stringify(feed.items).includes(password));
  });
  await t.test('demotion, suspension and single-use reset invalidate old sessions', async () => {
    await role('customer');
    await request('/admin/orders', { token: manager, status: 401 });
    const active = isActive => request('/admin/customers/' + id, { token: owner, method: 'PATCH', body: { isActive } });
    await active(false);
    await login(signup.email, { status: 401 });
    await active(true);
    const before = await login(signup.email);
    let code;
    t.mock.method(mail, 'send', async ({ text }) => { code = text.match(/\d{6}/)[0]; return true; });
    await request('/auth/forgot-password', { body: { email: signup.email } });
    const body = { email: signup.email, code, password: password + 'A' };
    await request('/auth/reset-password', { body });
    await request('/auth/reset-password', { body, status: 400 });
    await request('/auth/me', { token: before.token, status: 401 });
  });
});
