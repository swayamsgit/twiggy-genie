// The extras: safe swap, closing-kitchen guard, landed-cost comparison, group votes,
// and the flat signup profile. Each one is checked against real data, not a stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';
import { compareLandedCost, closesBeforeArrival, addToCart, DELIVERY_FEE, TAX_RATE } from '../src/commerce.js';
import { restaurants, restaurantsById, dishes, dishesByRestaurant } from '../src/data.js';

const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'feat-secret', GEMINI_API_KEY: undefined, GROQ_API_KEY: undefined };
let ipSeq = 0;
const call = (path, opts = {}, token) =>
  worker.fetch(
    new Request(`http://local${path}`, {
      ...opts,
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': `10.2.${Math.floor(ipSeq / 250)}.${++ipSeq % 250}`,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    }),
    env,
    { waitUntil() {} },
  );
const json = async (p, opts, token) => {
  const res = await call(p, opts, token);
  return { status: res.status, body: await res.json().catch(() => null) };
};
const user = async (profile) => (await (await call('/api/eval/token', { method: 'POST', body: JSON.stringify(profile) })).json()).token;

test('signup honours profile fields sent flat, not only nested', async () => {
  const email = `flat${Date.now()}@example.in`;
  const out = await json('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'secret123', name: 'Asha', city: 'Pune', diet: 'jain', allergens: ['peanut'], budget: 450, address: '12 MG Road' }),
  });
  assert.equal(out.status, 201);
  assert.equal(out.body.profile.diet, 'jain');
  assert.deepEqual(out.body.profile.allergens, ['peanut']);
  assert.equal(out.body.profile.budget, 450);
  assert.equal(out.body.profile.address, '12 MG Road');
  assert.equal(out.body.profile.name, 'Asha');
});

test('a refused dish carries compliant alternatives from the same kitchen', () => {
  // A peanut-allergic vegetarian, and a dish in an open kitchen that has peanuts.
  const profile = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' };
  let found = null;
  for (const restaurant of restaurants) {
    if (restaurant.city !== 'Bengaluru' || !restaurant.is_open) continue;
    const menu = dishesByRestaurant.get(restaurant.id) || [];
    const bad = menu.find((d) => (d.allergens || []).includes('peanut') || d.veg_type === 'nonveg');
    if (bad) { found = { restaurant, bad }; break; }
  }
  assert.ok(found, 'a dish the profile must refuse');
  const out = addToCart({ id: 'u1', profile, cart: { restaurant_id: null, items: [] } }, { dish_id: found.bad.id });
  assert.ok(out.error, 'the dish is refused');
  assert.ok(Array.isArray(out.error.alternatives), 'alternatives are present');
  assert.ok(out.error.alternatives.length > 0, 'at least one alternative is offered');
  for (const alt of out.error.alternatives) {
    const dish = dishes.find((d) => d.id === alt.id);
    assert.equal(dish.restaurant_id, found.bad.restaurant_id, 'same kitchen');
    assert.equal(dish.veg_type === 'veg', true, 'still vegetarian');
    assert.equal((dish.allergens || []).includes('peanut'), false, 'no peanut');
  }
});

test('landed cost is price plus delivery plus tax, cheapest first', () => {
  const out = compareLandedCost({ dish: 'paneer', city: 'Bengaluru', profile: { diet: 'veg', city: 'Bengaluru' } });
  assert.ok(out.count > 0);
  for (const row of out.results) {
    assert.equal(row.landed_cost, row.price + DELIVERY_FEE + Math.round(row.price * TAX_RATE));
  }
  const costs = out.results.map((r) => r.landed_cost);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
  assert.equal(out.cheapest.landed_cost, Math.min(...costs));
});

test('the closing guard either stays quiet or names a real closing time', () => {
  for (const restaurant of restaurants.slice(0, 60)) {
    const out = closesBeforeArrival(restaurant, {}, { city: restaurant.city });
    if (!out) continue;
    assert.match(out.closes_at, /^\d{1,2}:\d{2}$/);
    assert.ok(out.eta_minutes > 0);
    assert.ok(Array.isArray(out.open_alternatives));
    for (const alt of out.open_alternatives) {
      assert.notEqual(alt.id, restaurant.id);
      const other = restaurantsById.get(alt.id);
      assert.equal(other.city, restaurant.city, 'an alternative is in the same city');
      assert.equal(other.is_open, true, 'an alternative is open');
    }
  }
});

test('group voting: tally is public, unsafe votes are refused, resolve builds the cart per voter', async () => {
  const host = await user({ name: 'Host', diet: 'veg', allergens: [], city: 'Bengaluru', budget: 900 });
  const group = (await json('/api/group', { method: 'POST', body: '{}' }, host)).body.group;
  const a = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Riya', diet: 'veg' }) })).body.participant;
  const b = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Dev', diet: 'nonveg' }) })).body.participant;

  const open = [...restaurantsById.values()].filter((r) => r.city === 'Bengaluru' && r.is_open);
  let veg = null;
  let nonveg = null;
  for (const r of open) {
    const menu = dishesByRestaurant.get(r.id) || [];
    if (!veg) veg = menu.find((d) => d.veg_type === 'veg') || null;
    if (!nonveg) nonveg = menu.find((d) => d.veg_type === 'nonveg') || null;
    if (veg && nonveg) break;
  }
  assert.ok(veg && nonveg);

  // Riya cannot vote for a meat dish, but she can vote for the veg one.
  const unsafe = await json(`/api/group/${group.token}/votes`, { method: 'POST', body: JSON.stringify({ participant_id: a.id, dish_id: nonveg.id }) });
  assert.equal(unsafe.status, 409);
  assert.equal(unsafe.body.error.code, 'diet_conflict');
  const vote = await json(`/api/group/${group.token}/votes`, { method: 'POST', body: JSON.stringify({ participant_id: a.id, dish_id: veg.id }) });
  assert.equal(vote.status, 200);
  assert.equal(vote.body.voted, true);

  const view = (await json(`/api/group/${group.token}`)).body.group;
  assert.equal(view.votes.length, 1);
  assert.equal(view.votes[0].votes, 1);
  assert.deepEqual(view.votes[0].voters, ['Riya']);

  // Only the host resolves, and the cart then holds one line per voter.
  const notHost = await json(`/api/group/${group.token}/votes/resolve`, { method: 'POST', body: '{}' }, await user({ diet: 'veg', city: 'Bengaluru' }));
  assert.equal(notHost.status, 404);
  const resolved = await json(`/api/group/${group.token}/votes/resolve`, { method: 'POST', body: '{}' }, host);
  assert.equal(resolved.status, 200, JSON.stringify(resolved.body));
  const after = resolved.body.group;
  assert.equal(after.items.length, 1);
  assert.equal(after.items[0].participant, 'Riya');
  assert.equal(after.items[0].qty, 1);
  assert.equal(after.votes.length, 0, 'the tally clears once it is in the cart');

  // A vote can also be taken back.
  const second = await json(`/api/group/${group.token}/votes`, { method: 'POST', body: JSON.stringify({ participant_id: b.id, dish_id: nonveg.id }) });
  assert.equal(second.status, 200);
  const toggle = await json(`/api/group/${group.token}/votes`, { method: 'POST', body: JSON.stringify({ participant_id: b.id, dish_id: nonveg.id }) });
  assert.equal(toggle.body.voted, false);
});
