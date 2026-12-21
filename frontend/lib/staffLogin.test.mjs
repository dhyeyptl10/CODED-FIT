import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../services/api.ts';

test('staff verification accepts a new session cookie before any local sign-in marker exists', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, ...options });
    return Response.json({ success: true });
  });
  await api.login('staff@example.test', 'local-test-only');
  await api.verifyStaff('fixture', '000000');
  assert.equal(requests.length, 2);
  assert.ok(requests[1].url.endsWith('/auth/staff-verify'));
  for (const request of requests) {
    assert.equal(request.credentials, 'include');
    assert.equal(request.headers['X-Coded-Fit'], 'web');
    assert.equal(request.cache, 'no-store');
  }
});
