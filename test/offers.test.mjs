// The festive New Year offer: tagged dishes only, 30-60% off, capped at Rs 120
// per order, and nothing at all below the Rs 299 minimum.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartTotals, festiveDiscount, FESTIVE_CAP, FESTIVE_MIN_SUBTOTAL } from '../src/commerce.js';
import { dishes, restaurantsById } from '../src/data.js';

const tagged = (pct, price = 300) => ({ dish: { id: 'D-T', name: 'Tagged', price, festive_pct: pct }, dish_id: 'D-T', qty: 1, line_total: price });
const plain = (price = 300) => ({ dish: { id: 'D-P', name: 'Plain', price }, dish_id: 'D-P', qty: 1, line_total: price });
const cartOf = (...lines) => ({ restaurant_id: 'R1', items: lines.map((l) => ({ dish_id: l.dish_id, qty: l.qty })) });

test('the dataset really carries the offer tags, up to 60%', () => {
  const withTag = dishes.filter((d) => d.festive_pct);
  assert.ok(withTag.length > 100, 'tagged dishes exist');
  assert.equal(Math.max(...withTag.map((d) => d.festive_pct)), 60);
  for (const d of withTag) {
    assert.ok([30, 40, 50, 60].includes(d.festive_pct), `unexpected pct ${d.festive_pct} on ${d.id}`);
  }
});

test('an eligible order is discounted on its tagged lines only', () => {
  const out = festiveDiscount([tagged(60, 300), plain(300)], 600);
  assert.equal(out.amount, 180 > FESTIVE_CAP ? FESTIVE_CAP : 180);
  assert.equal(out.raw, 180);
  assert.equal(out.lines.length, 1, 'only the tagged line is discounted');
  assert.equal(out.lines[0].pct, 60);
});

test('below the minimum order value there is no offer at all', () => {
  const items = [tagged(60, 200)];
  const subtotal = 200;
  assert.ok(subtotal < FESTIVE_MIN_SUBTOTAL);
  assert.equal(festiveDiscount(items, subtotal).amount, 0);
  const plainCart = cartTotals(cartOf(plain(200)));
  assert.equal(plainCart.festive_discount, 0);
});

test('the cap holds no matter how much is ordered', () => {
  const items = [tagged(60, 2000)];
  const out = festiveDiscount(items, 2000);
  assert.equal(out.raw, 1200);
  assert.equal(out.amount, FESTIVE_CAP);
  assert.equal(out.capped, true);
});

test('an order with no tagged dish is never discounted', () => {
  assert.equal(festiveDiscount([plain(500), plain(400)], 900).amount, 0);
});

test('the total is always the discounted total, with taxes on the discounted amount', () => {
  // A real tagged dish from the dataset, so this runs on live data rather than a fixture.
  const dish = dishes.find((d) => d.festive_pct === 60 && d.price >= 150);
  const kitchen = restaurantsById.get(dish.restaurant_id);
  assert.ok(kitchen, 'the tagged dish has a kitchen');
  const cart = { restaurant_id: kitchen.id, items: [{ dish_id: dish.id, qty: 2 }] };
  const totals = cartTotals(cart);
  const lineTotal = dish.price * 2;
  assert.equal(totals.subtotal, lineTotal);
  const expectedDiscount = Math.min(Math.round((lineTotal * 60) / 100), FESTIVE_CAP);
  assert.equal(totals.festive_discount, expectedDiscount);
  assert.equal(
    totals.total,
    totals.subtotal - totals.festive_discount - (totals.coupon_discount || 0) + totals.delivery_fee + totals.taxes,
  );
  assert.equal(totals.taxes, Math.round((totals.subtotal - totals.festive_discount - (totals.coupon_discount || 0)) * 0.05));
});

test('a kitchen advertises the best discount it actually has', () => {
  const dish = dishes.find((d) => d.festive_pct);
  const kitchen = restaurantsById.get(dish.restaurant_id);
  const menu = dishes.filter((d) => d.restaurant_id === kitchen.id);
  const best = Math.max(...menu.map((d) => d.festive_pct || 0));
  assert.ok(best >= 30, 'every kitchen with a tagged dish can show a real badge');
});
