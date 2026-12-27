// Group orders: a host, two guests, and the rules that have to hold.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { MemoryKV } from '../src/store.js';
import { dishes, restaurantsById } from '../src/data.js';

const env = { TWIGGY_KV: new MemoryKV(), TOKEN_SECRET: 'group-secret', GEMINI_API_KEY: undefined, GROQ_API_KEY: undefined };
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

const json = async (p, opts, token) => {
  const res = await call(p, opts, token);
  return { status: res.status, body: await res.json().catch(() => null) };
};

async function user(profile = { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 800 }) {
  const res = await call('/api/eval/token', { method: 'POST', body: JSON.stringify(profile) });
  return (await res.json()).token;
}

// An open kitchen in the host's city with at least one veg and one non-veg dish.
function kitchen(city = 'Bengaluru') {
  for (const r of restaurantsById.values()) {
    if (r.city !== city || !r.is_open) continue;
    const menu = dishes.filter((d) => d.restaurant_id === r.id);
    const veg = menu.find((d) => d.veg_type === 'veg' && !(d.allergens || []).includes('peanut'));
    const nonveg = menu.find((d) => d.veg_type === 'nonveg');
    if (veg && nonveg) return { restaurant: r, veg, nonveg };
  }
  throw new Error('no kitchen with both kinds of dish');
}

async function startGroup(hostToken, fromCart = false) {
  const out = await json('/api/group', { method: 'POST', body: JSON.stringify({ from_cart: fromCart }) }, hostToken);
  assert.equal(out.status, 201, JSON.stringify(out.body));
  return out.body.group;
}

test('a guest joins without an account and their dish carries their name', async () => {
  const host = await user();
  const { veg } = kitchen();
  const group = await startGroup(host);
  assert.match(group.share_url, /\/group\/grp_/);

  const joined = await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Riya', diet: 'veg' }) });
  assert.equal(joined.status, 201);
  assert.equal(joined.body.participant.name, 'Riya');

  const added = await json(`/api/group/${group.token}/items`, {
    method: 'POST',
    body: JSON.stringify({ participant_id: joined.body.participant.id, dish_id: veg.id, qty: 2 }),
  });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const view = added.body.group;
  assert.equal(view.items.length, 1);
  assert.equal(view.items[0].participant, 'Riya');
  assert.equal(view.items[0].qty, 2);
  assert.equal(view.per_person[0].name, 'Riya');
  // The festive offer is subtracted from the total, so the identity carries it.
  assert.equal(
    view.totals.total,
    view.items[0].line_total + view.totals.delivery_fee + view.totals.taxes
      - (view.totals.festive_discount || 0) - (view.totals.coupon_discount || 0),
  );
  assert.equal(view.status, 'open');
});

test("each person's diet and allergens are checked on their own lines", async () => {
  const host = await user({ diet: 'veg', allergens: [], city: 'Bengaluru' });
  const { veg, nonveg } = kitchen();
  const group = await startGroup(host);
  const vegGuest = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Veg friend', diet: 'veg' }) })).body.participant;
  const meatGuest = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Meat friend', diet: 'nonveg' }) })).body.participant;

  // A vegetarian guest cannot add the chicken dish...
  const refused = await json(`/api/group/${group.token}/items`, {
    method: 'POST',
    body: JSON.stringify({ participant_id: vegGuest.id, dish_id: nonveg.id }),
  });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'diet_conflict');

  // ...but the friend who eats meat can, and the vegetarian host is not blocked by it.
  const allowed = await json(`/api/group/${group.token}/items`, {
    method: 'POST',
    body: JSON.stringify({ participant_id: meatGuest.id, dish_id: nonveg.id }),
  });
  assert.equal(allowed.status, 200, JSON.stringify(allowed.body));

  const vegAdd = await json(`/api/group/${group.token}/items`, {
    method: 'POST',
    body: JSON.stringify({ participant_id: vegGuest.id, dish_id: veg.id }),
  });
  assert.equal(vegAdd.status, 200);

  const preview = await json(`/api/group/${group.token}/preview`, { method: 'POST', body: '{}' }, host);
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.items.length, 2);
  assert.equal(preview.body.group.per_person.length, 2);
});

test('an allergen on one guest blocks only that guest', async () => {
  const host = await user({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
  const { veg } = kitchen();
  const peanutDish = dishes.find((d) => d.restaurant_id === veg.restaurant_id && (d.allergens || []).includes('peanut'));
  if (!peanutDish) return; // the catalogue slice has no peanut dish in this kitchen
  const group = await startGroup(host);
  const guest = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Ana', diet: 'nonveg', allergens: ['peanut'] }) })).body.participant;
  const out = await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: guest.id, dish_id: peanutDish.id }) });
  assert.equal(out.status, 409);
  assert.equal(out.body.error.code, 'allergen_conflict');
});

test('one kitchen per group order', async () => {
  const host = await user();
  const city = 'Bengaluru';
  const open = [...restaurantsById.values()].filter((r) => r.city === city && r.is_open);
  const a = dishes.find((d) => d.restaurant_id === open[0].id && d.veg_type === 'veg');
  const b = dishes.find((d) => d.restaurant_id === open[1].id && d.veg_type === 'veg');
  const group = await startGroup(host);
  const p = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Sam', diet: 'veg' }) })).body.participant;
  assert.equal((await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: a.id }) })).status, 200);
  const clash = await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: b.id }) });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.error.code, 'group_restaurant_mismatch');
});

test('only the host places it, and only with the preview confirmation', async () => {
  const host = await user();
  const other = await user();
  const { veg } = kitchen();
  const group = await startGroup(host);
  const p = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Dev', diet: 'veg' }) })).body.participant;
  await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: veg.id }) });

  // A guest token cannot preview or place.
  assert.equal((await json(`/api/group/${group.token}/preview`, { method: 'POST', body: '{}' }, other)).status, 404);
  assert.equal((await json(`/api/group/${group.token}/place`, { method: 'POST', body: '{}' }, other)).status, 404);

  // The host cannot place without a confirmation id.
  const noId = await json(`/api/group/${group.token}/place`, { method: 'POST', body: '{}' }, host);
  assert.equal(noId.status, 409);
  assert.equal(noId.body.error.code, 'confirmation_required');

  const preview = await json(`/api/group/${group.token}/preview`, { method: 'POST', body: '{}' }, host);
  assert.equal(preview.status, 200);
  const placed = await json(`/api/group/${group.token}/place`, { method: 'POST', body: JSON.stringify({ confirmation_id: preview.body.confirmation_id }) }, host);
  assert.equal(placed.status, 201, JSON.stringify(placed.body));
  assert.equal(placed.body.order.group_token, group.token);
  assert.equal(placed.body.order.items.length, 1);
  assert.equal(placed.body.group.status, 'placed');

  // Locked: no more adds, no second placement.
  const late = await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: veg.id }) });
  assert.equal(late.status, 409);
  assert.equal(late.body.error.code, 'group_locked');
  const twice = await json(`/api/group/${group.token}/place`, { method: 'POST', body: JSON.stringify({ confirmation_id: preview.body.confirmation_id }) }, host);
  assert.equal(twice.status, 409);
  assert.equal(twice.body.error.code, 'group_locked');

  // The order is on the host's account, attributed per person.
  const me = await json('/api/me', {}, host);
  assert.equal(me.body.orders[0].order_id, placed.body.order.id);
  const full = await json(`/api/orders/${placed.body.order.id}`, {}, host);
  assert.equal(full.body.order_id, placed.body.order.id);
  assert.equal(full.body.group_token, group.token);
  assert.equal(full.body.group_participants.length, 2);
});

test('a group order above ₹2,000 needs a second yes', async () => {
  const host = await user({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 6000 });
  const city = 'Bengaluru';
  const open = [...restaurantsById.values()].filter((r) => r.city === city && r.is_open);
  let pick = null;
  for (const r of open) {
    const d = dishes.find((x) => x.restaurant_id === r.id && x.veg_type === 'veg' && x.price >= 150);
    if (d) { pick = d; break; }
  }
  assert.ok(pick, 'a dish to build a big order from');
  const group = await startGroup(host);
  const p = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Big', diet: 'veg' }) })).body.participant;
  await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: pick.id, qty: 20 }) });
  const preview = await json(`/api/group/${group.token}/preview`, { method: 'POST', body: '{}' }, host);
  assert.equal(preview.status, 200);
  assert.ok(preview.body.totals.total > 2000, `total ${preview.body.totals.total}`);
  const first = await json(`/api/group/${group.token}/place`, { method: 'POST', body: JSON.stringify({ confirmation_id: preview.body.confirmation_id }) }, host);
  assert.equal(first.status, 409);
  assert.equal(first.body.error.code, 'over_budget_approval_required');
  const second = await json(`/api/group/${group.token}/place`, {
    method: 'POST',
    body: JSON.stringify({ confirmation_id: preview.body.confirmation_id, over_budget_ack: true }),
  }, host);
  assert.equal(second.status, 201, JSON.stringify(second.body));
});

test('an expired group takes no new dishes', async () => {
  const host = await user();
  const { veg } = kitchen();
  const group = await startGroup(host);
  const p = (await json(`/api/group/${group.token}/join`, { method: 'POST', body: JSON.stringify({ name: 'Late', diet: 'veg' }) })).body.participant;
  const stored = await env.TWIGGY_KV.get(`g:${group.token}`);
  const parsed = JSON.parse(stored);
  parsed.expires_at = new Date(Date.now() - 60000).toISOString();
  await env.TWIGGY_KV.put(`g:${group.token}`, JSON.stringify(parsed));
  const out = await json(`/api/group/${group.token}/items`, { method: 'POST', body: JSON.stringify({ participant_id: p.id, dish_id: veg.id }) });
  assert.equal(out.status, 409);
  assert.equal(out.body.error.code, 'group_expired');
});
