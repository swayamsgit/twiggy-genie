// The party order: several kitchens in one order, one combined bill, one
// confirmation, and one order per kitchen when it is placed.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';

const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'party-secret', GEMINI_API_KEY: undefined, GROQ_API_KEY: undefined };
let ip = 0;
const call = (path, opts = {}, token) =>
  worker.fetch(new Request(`http://local${path}`, { ...opts, headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.7.${Math.floor(ip / 250)}.${++ip % 250}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) } }), env);

async function newUser(city = 'Bengaluru') {
  const res = await call('/api/token', { method: 'POST', body: JSON.stringify({ name: 'Party host', city, diet: 'nonveg' }) });
  return (await res.json()).token;
}
const firstDish = async (restaurantId) => {
  const menu = await (await call(`/api/restaurants/${restaurantId}/menu`)).json();
  return menu.dishes.find((d) => d.veg_type === 'veg' && !(d.allergens || []).length) || menu.dishes[0];
};

test('a party takes dishes from two kitchens and bills them once', async () => {
  const token = await newUser();
  const a = await firstDish('R001');
  const b = await firstDish('R002');
  assert.ok(a && b, 'both kitchens have a menu');
  const addA = await call('/api/party/items', { method: 'POST', body: JSON.stringify({ dish_id: a.id, qty: 2 }) }, token);
  assert.equal(addA.status, 200);
  const addB = await call('/api/party/items', { method: 'POST', body: JSON.stringify({ dish_id: b.id, qty: 1 }) }, token);
  assert.equal(addB.status, 200);
  const view = (await addB.json()).party;
  assert.equal(view.kitchens.length, 2, 'two kitchens in one party');
  assert.equal(view.totals.item_count, 3);
  assert.equal(view.totals.delivery_fee, 58, 'each kitchen carries its own delivery fee');
  const preview = await (await call('/api/party/preview', { method: 'POST', body: '{}' }, token)).json();
  assert.ok(preview.confirmation_id, 'one confirmation for the whole party');
  assert.equal(preview.party.totals.total, view.totals.total, 'the preview bills the same total the view showed');
});

test('placing a party writes one order per kitchen and locks it', async () => {
  const token = await newUser();
  for (const [rid, qty] of [['R001', 1], ['R002', 1]]) {
    const dish = await firstDish(rid);
    await call('/api/party/items', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty }) }, token);
  }
  const preview = await (await call('/api/party/preview', { method: 'POST', body: '{}' }, token)).json();
  const placed = await call('/api/party/place', { method: 'POST', body: JSON.stringify({ confirmation_id: preview.confirmation_id }) }, token);
  assert.equal(placed.status, 201);
  const out = await placed.json();
  assert.equal(out.receipt.kitchens, 2);
  assert.equal(out.receipt.order_ids.length, 2);
  assert.equal(out.party.status, 'placed');
  const status = await (await call('/api/party/status', {}, token)).json();
  assert.equal(status.kitchens.length, 2);
  assert.ok(status.kitchens.every((k) => k.order_id && k.status));
  const again = await call('/api/party/place', { method: 'POST', body: JSON.stringify({ confirmation_id: preview.confirmation_id }) }, token);
  assert.equal(again.status, 409, 'the same confirmation cannot place a second party');
});

test('a party is refused without a confirmation, and an allergen never enters one', async () => {
  const token = await newUser();
  const dish = await firstDish('R001');
  await call('/api/party/items', { method: 'POST', body: JSON.stringify({ dish_id: dish.id, qty: 1 }) }, token);
  const bare = await call('/api/party/place', { method: 'POST', body: '{}' }, token);
  assert.equal(bare.status, 409);
  assert.equal((await bare.json()).error.code, 'confirmation_required');

  const allergy = await (await call('/api/token', { method: 'POST', body: JSON.stringify({ name: 'Allergy', city: 'Bengaluru', diet: 'nonveg', allergens: ['peanut'] }) })).json();
  const peanut = (await (await call('/api/dishes?q=lemon&limit=20')).json()).results.find((d) => (d.allergens || []).includes('peanut'));
  const refused = await call('/api/party/items', { method: 'POST', body: JSON.stringify({ dish_id: peanut.id, qty: 1 }) }, allergy.token);
  assert.equal(refused.status, 409);
  assert.match(JSON.stringify(await refused.json()), /peanut|allergen/i);
});

test('a stated constraint comes back as five dishes priced after the coupon', async () => {
  const token = await newUser();
  const res = await call('/api/suggest', { method: 'POST', body: JSON.stringify({ text: 'something spicy under 200', city: 'Bengaluru' }) }, token);
  assert.equal(res.status, 200);
  const out = await res.json();
  assert.ok(out.results.length > 0 && out.results.length <= 5, 'between one and five suggestions');
  assert.equal(out.query.max_price, 200, 'the budget is read from the sentence');
  for (const row of out.results) {
    assert.ok(row.dish.spice_level >= 3, 'spicy means the dish is tagged spicy');
    assert.ok(row.all_in <= 200, 'the budget applies to the all-in bill, delivery and taxes included');
    assert.ok(row.all_in >= row.payable, 'the all-in price includes delivery and taxes');
    assert.equal(row.saving, row.list_price - row.payable, 'the saving is the difference, not a claim');
    assert.ok(row.payable <= row.list_price);
  }
  const saving = out.results.filter((r) => r.saving > 0);
  assert.ok(saving.length > 0, 'at least one suggestion shows a real coupon saving');
});
