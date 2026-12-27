// Accounts: signup, duplicate email, wrong password, session restore, and a
// guest converting without losing the cart or the order in flight.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';
import { dishes } from '../src/data.js';

const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'auth-secret', GEMINI_API_KEY: undefined, GROQ_API_KEY: undefined };
let ipSeq = 0;
const call = (path, opts = {}, token) =>
  worker.fetch(
    new Request(`http://local${path}`, {
      ...opts,
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': `10.9.${Math.floor(ipSeq / 250)}.${++ipSeq % 250}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    }),
    env,
    { waitUntil() {} },
  );
const json = async (path, opts, token) => {
  const res = await call(path, opts, token);
  return { status: res.status, body: await res.json().catch(() => null) };
};
const email = () => `person${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;

async function guest(profile = { name: 'Asha', city: 'Bengaluru', diet: 'veg', allergens: [], budget: 800 }) {
  return (await json('/api/token', { method: 'POST', body: JSON.stringify(profile) })).body.token;
}

test('signing up returns a working session and keeps the name', async () => {
  const mail = email();
  const out = await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123', name: 'Meera' }) });
  assert.equal(out.status, 201);
  assert.ok(out.body.token);
  assert.equal(out.body.profile.name, 'Meera');
  const me = await json('/api/me', {}, out.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.profile.name, 'Meera');
});

test('the same email cannot sign up twice', async () => {
  const mail = email();
  assert.equal((await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) })).status, 201);
  const again = await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) });
  assert.equal(again.status, 409);
  assert.equal(again.body.error.code, 'email_taken');
});

test('a wrong password is refused, the right one signs in', async () => {
  const mail = email();
  await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) });
  const bad = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: mail, password: 'wrong-one' }) });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error.code, 'invalid_credentials');
  const good = await json('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) });
  assert.equal(good.status, 200);
  assert.ok(good.body.token);
});

test('a token still identifies the same account later (session restore)', async () => {
  const mail = email();
  const signup = await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123', name: 'Ravi' }) });
  const later = await json('/api/me', {}, signup.body.token);
  assert.equal(later.body.profile.name, 'Ravi');
  assert.equal(later.body.user_id, signup.body.user_id);
});

test('a guest becomes an account without losing the cart or the order in flight', async () => {
  const guestToken = await guest();
  const dish = dishes.find((d) => d.veg_type === 'veg');
  const added = await json('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 2 }) }, guestToken);
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const preview = await json('/api/orders/preview', { method: 'POST', body: '{}' }, guestToken);
  const placed = await json('/api/orders', { method: 'POST', body: JSON.stringify({ confirmation_id: preview.body.confirmation_id }) }, guestToken);
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  // Placing empties the cart, so put something back: the conversion must carry
  // both an order in history and a live cart.
  const again = await json('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, guestToken);
  assert.equal(again.status, 200, JSON.stringify(again.body));

  const converted = await json('/api/auth/convert', { method: 'POST', body: JSON.stringify({ email: email(), password: 'secret123' }) }, guestToken);
  assert.equal(converted.status, 201, JSON.stringify(converted.body));
  assert.ok(converted.body.token);
  assert.equal(converted.body.orders_moved, 1);
  assert.equal(converted.body.cart_moved, 1);

  const history = await json('/api/orders', {}, converted.body.token);
  assert.equal(history.body.orders.length, 1, 'the order follows the person into the account');

  const twice = await json('/api/auth/convert', { method: 'POST', body: JSON.stringify({ email: email(), password: 'secret123' }) }, converted.body.token);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error.code, 'already_account');
});

test('converting to an email that already exists is refused', async () => {
  const mail = email();
  await json('/api/auth/signup', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) });
  const guestToken = await guest();
  const out = await json('/api/auth/convert', { method: 'POST', body: JSON.stringify({ email: mail, password: 'secret123' }) }, guestToken);
  assert.equal(out.status, 409);
  assert.equal(out.body.error.code, 'email_taken');
});
