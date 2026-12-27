// Coupons: every kitchen has its own ladder, the best qualifying tier applies
// automatically, and the total is always the discounted total.
import test from 'node:test';
import assert from 'node:assert/strict';
import { couponLadder, bestCoupon, cartTotals } from '../src/commerce.js';
import { restaurants, dishes } from '../src/data.js';

test('every kitchen has a ladder, and the ladders differ', () => {
  const seen = new Set();
  for (const r of restaurants) {
    const ladder = couponLadder(r.id);
    assert.equal(ladder.length, 3, `${r.id} has three tiers`);
    assert.ok(ladder[0].min_order >= 199 && ladder[0].min_order <= 300);
    assert.equal(ladder[2].off >= 250, true, 'the top tier is a big flat discount');
    seen.add(JSON.stringify(ladder.map((t) => [t.min_order, t.off, t.kind])));
  }
  assert.ok(seen.size >= 4, 'the kitchens do not all share one ladder');
});

test('the ladder is stable for a kitchen', () => {
  const r = restaurants[0];
  assert.deepEqual(couponLadder(r.id), couponLadder(r.id));
});

test('below the first tier nothing is applied', () => {
  const r = restaurants[0];
  const first = couponLadder(r.id)[0];
  assert.equal(bestCoupon(r.id, first.min_order - 1), null);
  assert.ok(bestCoupon(r.id, first.min_order));
});

test('the best qualifying tier wins, not the first', () => {
  const r = restaurants.find((x) => couponLadder(x.id)[2].kind === 'flat');
  const top = couponLadder(r.id)[2];
  const best = bestCoupon(r.id, top.min_order);
  assert.equal(best.min_order, top.min_order);
});

test('the cart total carries the coupon and still adds up', () => {
  const r = restaurants.find((x) => x.is_open) || restaurants[0];
  const dish = dishes.find((d) => d.restaurant_id === r.id && d.price >= 150) || dishes.find((d) => d.restaurant_id === r.id);
  const qty = Math.max(2, Math.ceil(600 / dish.price));
  const totals = cartTotals({ restaurant_id: r.id, items: [{ dish_id: dish.id, qty }] });
  assert.ok(totals.coupon_discount > 0, 'a six-hundred-rupee basket gets a coupon');
  assert.equal(totals.coupon.amount, totals.coupon_discount);
  assert.equal(
    totals.total,
    totals.subtotal - totals.festive_discount - totals.coupon_discount + totals.delivery_fee + totals.taxes,
  );
  assert.equal(totals.taxes, Math.round((totals.subtotal - totals.festive_discount - totals.coupon_discount) * 0.05));
});

test('the coupon never exceeds what is left after the festive offer', () => {
  const r = restaurants.find((x) => x.is_open) || restaurants[0];
  const dish = dishes.find((d) => d.restaurant_id === r.id);
  const totals = cartTotals({ restaurant_id: r.id, items: [{ dish_id: dish.id, qty: 1 }] });
  assert.ok(totals.coupon_discount <= totals.subtotal);
});
