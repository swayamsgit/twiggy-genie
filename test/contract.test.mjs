// The contract tests: the documented response shape of every route is compared
// against what the running worker actually returns, in one canonical session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES, buildOpenApi, ERROR_CODES } from '../src/spec.js';
import { runProbe } from './probe.mjs';

// Routes that are not JSON bodies: an event stream and an HTML page.
const NOT_JSON = new Set(['POST /api/chat', 'GET /api/orders/{id}/stream', 'GET /api/docs', 'DELETE /mcp', 'GET /group/{token}', 'POST /api/voice/stt', 'POST /api/voice/tts']);
// Documented non-2xx answers that are the correct result, not a failure.
const EXPECTED_STATUS = { 'GET /mcp': 405, 'GET /api/party/items': 405 };

const keysOf = (body) =>
  body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).sort() : ['(non-json)'];

test('contract: every documented response shape matches the running code', async () => {
  const { bodies } = await runProbe();
  const problems = [];
  for (const route of ROUTES) {
    const key = `${route.method} ${route.path}`;
    if (route.shape_verified === false) {
      assert.ok(NOT_JSON.has(key), `${key} documents no shape but is not a stream or HTML route`);
      continue;
    }
    assert.ok(Array.isArray(route.shape) && route.shape.length, `${key} has no documented shape`);
    const probe = bodies[key];
    assert.ok(probe, `${key} is documented but the probe never exercises it`);
    const expectedStatus = EXPECTED_STATUS[key] || 200;
    assert.ok(probe.status === expectedStatus || (expectedStatus === 200 && probe.status === 201), `${key} answered ${probe.status}, documented ${expectedStatus}`);
    const actual = keysOf(probe.body);
    const optional = route.shape.filter((k) => k.endsWith('?')).map((k) => k.slice(0, -1));
    const documented = route.shape.map((k) => k.replace(/\?$/, ''));
    const undocumented = actual.filter((k) => !documented.includes(k));
    const absent = documented.filter((k) => !actual.includes(k) && !optional.includes(k));
    if (undocumented.length || absent.length) {
      problems.push(`${key}: returned-but-undocumented=${JSON.stringify(undocumented)} documented-but-missing=${JSON.stringify(absent)}`);
    }
  }
  assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
});

test('contract: the OpenAPI document carries the verified shapes', async () => {
  const doc = buildOpenApi('https://example.test');
  const orders = doc.paths['/api/orders'].post;
  assert.deepEqual(orders.responses['200'].content['application/json'].schema['x-shape'].sort(), ['idempotent_replay', 'order', 'receipt']);
  assert.deepEqual(orders.responses['200'].content['application/json'].schema['x-optional'], ['idempotent_replay']);
  const menu = doc.paths['/api/restaurants/{id}/menu'].get;
  assert.ok(menu.responses['200'].content['application/json'].schema['x-shape'].includes('dishes'));
  assert.ok(doc.paths['/api/docs'].get.responses['200'].content['text/html']);
});

test('contract: every error path returns the documented code and shape', async () => {
  const { call, token } = await runProbe();
  const cases = [
    ['GET /api/me', 'GET', '/api/me', null, 'unauthorized', false],
    ['POST /api/cart missing dish_id', 'POST', '/api/cart', {}, 'bad_request'],
    ['POST /api/cart unknown dish', 'POST', '/api/cart', { dish_id: 'NOPE' }, 'dish_not_found'],
    ['DELETE /api/cart unknown line', 'DELETE', '/api/cart/NOPE', null, 'not_in_cart'],
    ['POST /api/orders without confirmation', 'POST', '/api/orders', {}, 'confirmation_required'],
    ['GET /api/orders unknown id', 'GET', '/api/orders/ord_nope', null, 'order_not_found'],
    ['GET /api/group unknown token', 'GET', '/api/group/grp_nope', null, 'group_not_found', false],
    ['GET /api/restaurants unknown menu', 'GET', '/api/restaurants/NOPE/menu', null, 'restaurant_not_found'],
    ['POST /api/chat without message', 'POST', '/api/chat', {}, 'bad_request'],
    ['GET no route', 'GET', '/api/nothing-here', null, 'not_found'],
    ['POST /api/auth/login bad password', 'POST', '/api/auth/login', { email: 'nobody@example.in', password: 'wrong123' }, 'invalid_credentials'],
  ];
  const problems = [];
  for (const [label, method, path, body, expected, useToken = true] of cases) {
    const res = await call(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }, useToken ? token : undefined);
    const json = await res.json().catch(() => null);
    if (!json || !json.error || json.error.code !== expected) {
      problems.push(`${label}: expected ${expected}, got ${JSON.stringify(json && json.error)} (status ${res.status})`);
      continue;
    }
    if (typeof json.error.message !== 'string' || !json.error.message.length) problems.push(`${label}: error has no message`);
    if (!ERROR_CODES[json.error.code]) problems.push(`${label}: ${json.error.code} is not in the documented table`);
    if (ERROR_CODES[json.error.code] && ERROR_CODES[json.error.code][0] !== res.status) {
      problems.push(`${label}: ${json.error.code} documented as ${ERROR_CODES[json.error.code][0]} but returned ${res.status}`);
    }
    if (res.headers.get('content-type') !== 'application/json; charset=utf-8') problems.push(`${label}: error is not JSON`);
  }
  assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);
});

test('contract: the token endpoint cannot be used to mint tokens in a loop', async () => {
  const { call } = await runProbe();
  const statuses = [];
  for (let i = 0; i < 130; i += 1) {
    const res = await call('/api/token', { method: 'POST', body: JSON.stringify({ name: `spam${i}` }), headers: { 'cf-connecting-ip': '10.9.9.9' } });
    statuses.push(res.status);
    if (res.status === 429) {
      assert.ok(Number(res.headers.get('retry-after')) > 0, 'a throttled mint must carry retry-after');
      assert.equal((await res.json()).error.code, 'rate_limited');
    }
  }
  assert.ok(statuses.includes(429), `130 rapid mints were never throttled: ${statuses.join(',')}`);
  assert.ok(statuses.filter((s) => s === 200).length <= 120, `too many mints allowed: ${statuses.filter((s) => s === 200).length}`);
});

test('contract: the two mint windows advance in one round trip', async () => {
  const { Store, MemoryKV } = await import('../src/store.js');
  const store = new Store(new MemoryKV());
  const first = await store.bumpMany([
    { key: 'rl:token:m:test:1', ttlSeconds: 120 },
    { key: 'rl:token:h:test:1', ttlSeconds: 7200 },
  ]);
  const second = await store.bumpMany([
    { key: 'rl:token:m:test:1', ttlSeconds: 120 },
    { key: 'rl:token:h:test:1', ttlSeconds: 7200 },
  ]);
  assert.deepEqual(first, [1, 1]);
  assert.deepEqual(second, [2, 2]);
  // A different minute does not disturb the hour window.
  const nextMinute = await store.bumpMany([
    { key: 'rl:token:m:test:2', ttlSeconds: 120 },
    { key: 'rl:token:h:test:1', ttlSeconds: 7200 },
  ]);
  assert.deepEqual(nextMinute, [1, 3]);
});
