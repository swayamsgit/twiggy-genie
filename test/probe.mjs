// Canonical contract probe: drives the worker through one full session and
// returns the body each documented route produced. The contract test compares
// these keys against the shapes declared in src/spec.js, so a shape that drifts
// from the running code fails the suite instead of surprising a client.
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';

export async function runProbe() {
  const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'probe-secret' };
  let ipSeq = 0;
  const call = (path, opts = {}, token) =>
    worker.fetch(
      new Request(`http://local${path}`, {
        ...opts,
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': `10.1.${Math.floor(ipSeq / 250)}.${++ipSeq % 250}`,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(opts.headers || {}),
        },
      }),
      env,
      { waitUntil() {} },
    );
  const bodies = {};
  const hit = async (key, path, opts, token) => {
    const res = await call(path, opts, token);
    const body = await res.json().catch(() => null);
    bodies[key] = { status: res.status, body };
    return body;
  };

  const tok = (await (await call('/api/token', { method: 'POST', body: JSON.stringify({ name: 'Asha', city: 'Bengaluru', diet: 'veg', allergens: ['peanut'], budget: 600 }) })).json()).token;

  await hit('GET /api/health', '/api/health');
  await hit('GET /api/ready', '/api/ready');
  await hit('POST /api/token', '/api/token', { method: 'POST', body: JSON.stringify({ name: 'B', city: 'Bengaluru' }) });
  await hit('POST /api/eval/token', '/api/eval/token', { method: 'POST', body: JSON.stringify({ name: 'C' }) });
  const email = `probe${Date.now()}@example.in`;
  await hit('POST /api/auth/signup', '/api/auth/signup', { method: 'POST', body: JSON.stringify({ email, password: 'secret123' }) });
  await hit('POST /api/auth/login', '/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'secret123' }) });
  await hit('GET /api/me', '/api/me', {}, tok);
  await hit('PATCH /api/me', '/api/me', { method: 'PATCH', body: JSON.stringify({ budget: 600 }) }, tok);
  await hit('GET /api/restaurants', '/api/restaurants?limit=2', {}, tok);
  const rid = (await (await call('/api/restaurants?limit=1', {}, tok)).json()).results[0].id;
  const menu = await hit('GET /api/restaurants/{id}/menu', `/api/restaurants/${rid}/menu`, {}, tok);
  const dish = menu.dishes.find((d) => d.allowed !== false) || menu.dishes[0];
  await hit('GET /api/catalogue', '/api/catalogue?limit=2');
  await hit('GET /api/dishes', '/api/dishes?q=paneer');
  await hit('GET /api/coverage', '/api/coverage');
  await hit('GET /api/suggestions', '/api/suggestions');
  await hit('POST /api/cart', '/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, tok);
  await hit('GET /api/cart', '/api/cart', {}, tok);
  await hit('PATCH /api/cart', '/api/cart', { method: 'PATCH', body: JSON.stringify({ dish_id: dish.id, qty: 2 }) }, tok);
  await hit('POST /api/orders/preview', '/api/orders/preview', { method: 'POST' }, tok);
  await hit('DELETE /api/cart/{dish_id}', `/api/cart/${dish.id}`, { method: 'DELETE' }, tok);
  await call('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, tok);
  // Three orders so each cancel path (POST alias, DELETE alias, /cancel) can be
  // probed on its success path rather than on an already-cancelled error.
  const place = async () => {
    await call('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, tok);
    const p = await (await call('/api/orders/preview', { method: 'POST' }, tok)).json();
    const res = await call('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id: p.confirmation_id }) }, tok);
    return res.json();
  };
  const first = await place();
  const second = await place();
  const third = await place();
  bodies['POST /api/orders'] = { status: 201, body: first };
  await hit('GET /api/orders', '/api/orders', {}, tok);
  if (first.order) await hit('GET /api/orders/{id}', `/api/orders/${first.order.id}`, {}, tok);
  if (first.order) await hit('POST /api/orders/{id}', `/api/orders/${first.order.id}`, { method: 'POST', body: '{}' }, tok);
  if (second.order) await hit('DELETE /api/orders/{id}', `/api/orders/${second.order.id}`, { method: 'DELETE' }, tok);
  if (third.order) await hit('POST /api/orders/{id}/cancel', `/api/orders/${third.order.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'probe' }) }, tok);
  const g = await (await call('/api/group', { method: 'POST', body: JSON.stringify({ from_cart: false }) }, tok)).json();
  await hit('POST /api/group', '/api/group', { method: 'POST', body: JSON.stringify({ from_cart: false }) }, tok);
  await hit('GET /api/group/{token}', `/api/group/${g.group.token}`);
  await hit('POST /api/group/{token}/items', `/api/group/${g.group.token}/items`, { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1, name: 'Rahul' }) });
  await hit('POST /api/group/{token}/claim', `/api/group/${g.group.token}/claim`, { method: 'POST' }, tok);
  await hit('GET /api/tools', '/api/tools');
  await hit('GET /api/voice/status', '/api/voice/status');
  await hit('GET /api/config.json', '/api/config.json');
  await hit('DELETE /api/cart', '/api/cart', { method: 'DELETE' }, tok);
  await hit('GET /api/openapi.json', '/api/openapi.json');
  await hit('POST /mcp', '/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }, tok);
  const getMcp = await call('/mcp', { method: 'GET' }, tok);
  bodies['GET /mcp'] = { status: getMcp.status, body: await getMcp.json().catch(() => null) };
  const delMcp = await call('/mcp', { method: 'DELETE' }, tok);
  bodies['DELETE /mcp'] = { status: delMcp.status, body: null };
  return { bodies, env, call, token: tok, dish, rid };
}
