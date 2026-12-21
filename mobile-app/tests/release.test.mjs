import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRelease } from '../release.cjs';
import { destination } from '../lib/navigation.ts';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const site = 'https://shop.example.test';
const release = { EXPO_PUBLIC_WEB_BASE: site };

test('release builds require an explicit HTTPS site and keep server keys out', () => {
  checkRelease(release);
  checkRelease({ ...release, EXPO_PUBLIC_API_BASE: site + '/api' });
  for (const value of ['', 'http://localhost:3000', site + '/shop', 'https://user@shop.example.test', 'https://127.0.0.1']) {
    assert.throws(() => checkRelease({ EXPO_PUBLIC_WEB_BASE: value }));
  }
  assert.throws(() => checkRelease({ ...release, EXPO_PUBLIC_API_BASE: 'http://example.test/api' }));
  assert.throws(() => checkRelease({ ...release, EXPO_PUBLIC_YOUCAM_API_KEY: 'not-a-key' }));
});

test('store, checkout, 3DS frames and local preview links remain reachable', () => {
  for (const url of [site, site + '/manager', 'https://checkout.razorpay.com/v1/', 'blob:' + site + '/asset', 'about:blank']) {
    assert.equal(destination(url, site), 'internal');
  }
  assert.equal(destination('https://bank.example.test/3ds', site, false), 'internal');
  assert.equal(destination('http://localhost:3000/shop', 'http://localhost:3000'), 'internal');
});

test('external destinations leave the app, disallowed schemes never reach the OS', () => {
  for (const url of ['https://shop.example.test.other.test', 'https://razorpay.com.other.test', 'tel:+910000000000',
    'upi://pay?pa=example', 'mailto:shop@example.test', 'https://wa.me/12345']) {
    assert.equal(destination(url, site), 'external');
  }
  for (const url of ['file:///tmp/test', 'http://shop.example.test', 'intent://other', 'custom:abc', 'data:text/plain,a',
    'blob:https://other.test/x', 'https://name@shop.example.test/', 'javascript:void(0)']) {
    assert.equal(destination(url, site), 'block');
    assert.equal(destination(url, site, false), 'block');
  }
});

test('Expo can compute fingerprints for both platforms with the security override', async () => {
  const { createFingerprintAsync } = require('@expo/fingerprint');
  const result = await createFingerprintAsync(process.cwd(), { platforms: ['android', 'ios'] });
  assert.ok(result.hash && result.sources.length > 0);
});
