// Party orders: one order, several kitchens.
//
// The single-kitchen rule stays exactly as it is for a normal order. A party is
// a separate thing: lines are attributed to their own kitchen, each kitchen
// keeps its own delivery fee and ETA, and placement creates one linked order per
// kitchen under a single party id.
//
// What the server owns, as everywhere else: the guardrails per line, the closed
// kitchen check, the confirmation id, the Rs 2,000 second yes, and the festive
// cap across the whole party (not per kitchen).

import { restaurantsById, dishesById, locationForProfile, etaMinutes, isAcceptingOrders } from './data.js';
import {
  cartTotals,
  festiveDiscount,
  FESTIVE_CAP,
  CONFIRMATION_TTL_SECONDS,
  statusAt,
} from './commerce.js';
import { checkDish, OVER_BUDGET_APPROVAL_THRESHOLD } from './guardrails.js';
import { sign, verify, sha256Hex, newId } from './auth.js';

export const MAX_PARTY_KITCHENS = 4;
const MAX_QTY = 20;

export function emptyParty(city = 'Bengaluru') {
  return { id: null, city, lines: [], created_at: null, status: 'open', order_ids: [], confirmation: null };
}

function lineKey(party) {
  return (party.lines || []).map((l) => `${l.dish_id}:${l.qty}`).sort().join(',');
}

async function partyFingerprint(party) {
  return sha256Hex(`${party.id}|${lineKey(party)}`);
}

// Group the lines by kitchen, with each kitchen's own bill.
export function partyKitchens(party) {
  const byKitchen = new Map();
  for (const line of party.lines || []) {
    const dish = dishesById.get(line.dish_id);
    if (!dish) continue;
    if (!byKitchen.has(dish.restaurant_id)) byKitchen.set(dish.restaurant_id, []);
    byKitchen.get(dish.restaurant_id).push({ dish_id: line.dish_id, qty: line.qty });
  }
  const location = locationForProfile({ city: party.city });
  return [...byKitchen.entries()].map(([id, items]) => {
    const kitchen = restaurantsById.get(id);
    const cart = { restaurant_id: id, items };
    const totals = cartTotals(cart);
    const dishes = items.map((i) => dishesById.get(i.dish_id)).filter(Boolean);
    const prep = dishes.length ? Math.max(...dishes.map((d) => d.prep_minutes)) : 20;
    return {
      id,
      name: kitchen ? kitchen.name : id,
      cuisine: kitchen ? kitchen.cuisine : '',
      lat: kitchen ? kitchen.lat : null,
      lng: kitchen ? kitchen.lng : null,
      open: kitchen ? isAcceptingOrders(kitchen) : false,
      eta_minutes: kitchen ? etaMinutes(kitchen, prep, location) : null,
      items: items.map((i) => {
        const d = dishesById.get(i.dish_id);
        return { dish_id: i.dish_id, name: d.name, qty: i.qty, unit_price: d.price, line_total: d.price * i.qty };
      }),
      totals,
    };
  });
}

// The combined bill: each kitchen's delivery and taxes, one festive saving for
// the whole party, capped once.
export function partyTotals(kitchens) {
  const subtotal = kitchens.reduce((sum, k) => sum + k.totals.subtotal, 0);
  const delivery = kitchens.reduce((sum, k) => sum + k.totals.delivery_fee, 0);
  const rawFestive = kitchens.reduce((sum, k) => sum + (k.totals.festive_raw || 0), 0);
  const eligible = subtotal >= 299;
  const festive = eligible ? Math.min(rawFestive, FESTIVE_CAP) : 0;
  const taxable = subtotal - festive;
  const taxes = Math.round(taxable * 0.05);
  return {
    item_count: kitchens.reduce((n, k) => n + k.totals.item_count, 0),
    kitchen_count: kitchens.length,
    subtotal,
    festive_discount: festive,
    festive_raw: rawFestive,
    festive_capped: rawFestive > FESTIVE_CAP,
    delivery_fee: delivery,
    taxes,
    total: taxable + delivery + taxes,
    currency: 'INR',
  };
}

export function partyView(party) {
  const kitchens = partyKitchens(party);
  const totals = partyTotals(kitchens);
  return {
    party_id: party.id,
    city: party.city,
    status: party.status,
    created_at: party.created_at,
    placed_at: party.placed_at || null,
    order_ids: party.order_ids || [],
    kitchens,
    totals,
    // A kitchen that cannot take its own lines is named, and its lines are
    // reported as dropped rather than silently kept in the bill.
    closed_kitchens: kitchens.filter((k) => !k.open).map((k) => k.name),
  };
}

export function addPartyItem(user, { dish_id, qty = 1 } = {}) {
  const dish = dishesById.get(dish_id);
  if (!dish) return { error: { code: 'dish_not_found', message: 'No dish with that id.' } };
  const kitchen = restaurantsById.get(dish.restaurant_id);
  if (!kitchen) return { error: { code: 'restaurant_not_found', message: 'That kitchen no longer exists.' } };
  if (!isAcceptingOrders(kitchen)) {
    return {
      error: {
        code: 'restaurant_closed',
        message: `${kitchen.name} is closed right now, so nothing from it can go in the party. Pick another kitchen for that dish.`,
        restaurant: kitchen.name,
      },
    };
  }
  const verdict = checkDish(dish, user.profile || {});
  if (!verdict.ok) {
    return { error: { code: verdict.violations[0].code, message: verdict.violations[0].message, violations: verdict.violations } };
  }
  const party = user.party && user.party.status === 'open' ? user.party : { ...emptyParty((user.profile || {}).city), id: newId('prt'), created_at: new Date().toISOString() };
  const kitchens = new Set(party.lines.map((l) => (dishesById.get(l.dish_id) || {}).restaurant_id));
  if (!kitchens.has(dish.restaurant_id) && kitchens.size >= MAX_PARTY_KITCHENS) {
    return {
      error: {
        code: 'party_full',
        message: `A party order takes up to ${MAX_PARTY_KITCHENS} kitchens. Place this one, or start a new party.`,
      },
    };
  }
  const existing = party.lines.find((l) => l.dish_id === dish_id);
  const nextQty = Math.min(MAX_QTY, (existing ? existing.qty : 0) + Math.max(1, Number(qty) || 1));
  if (existing) existing.qty = nextQty;
  else party.lines.push({ dish_id, qty: nextQty });
  user.party = party;
  return { party: partyView(party), warnings: [] };
}

export function setPartyQty(user, { dish_id, qty } = {}) {
  const party = user.party;
  if (!party || party.status !== 'open') return { error: { code: 'no_party', message: 'There is no open party order.' } };
  const line = party.lines.find((l) => l.dish_id === dish_id);
  if (!line) return { error: { code: 'not_in_party', message: 'That dish is not in the party.' } };
  const n = Math.max(0, Math.min(MAX_QTY, Number(qty) || 0));
  if (n === 0) party.lines = party.lines.filter((l) => l.dish_id !== dish_id);
  else line.qty = n;
  if (!party.lines.length) party.status = 'open';
  return { party: partyView(party) };
}

export function clearParty(user) {
  user.party = { ...emptyParty((user.profile || {}).city), id: newId('prt'), created_at: new Date().toISOString() };
  return { party: partyView(user.party) };
}

export async function partyPreview(user, secret) {
  const party = user.party;
  if (!party || party.status !== 'open') return { error: { code: 'no_party', message: 'There is no open party order to preview.' } };
  if (!party.lines.length) return { error: { code: 'empty_party', message: 'The party order is empty.' } };
  const view = partyView(party);
  const closed = view.kitchens.filter((k) => !k.open);
  if (closed.length) {
    return {
      error: {
        code: 'restaurant_closed',
        message: `${closed.map((k) => k.name).join(', ')} cannot take orders right now, so the party cannot be placed as it stands. Remove those lines or try again when they open.`,
        restaurants: closed.map((k) => k.name),
      },
    };
  }
  const violations = [];
  for (const line of party.lines) {
    const dish = dishesById.get(line.dish_id);
    const verdict = checkDish(dish, user.profile || {});
    if (!verdict.ok) violations.push(...verdict.violations.map((v) => ({ ...v, dish_id: line.dish_id })));
  }
  if (violations.length) return { error: { code: 'guardrail_violation', message: violations[0].message, violations } };

  const fingerprint = await partyFingerprint(party);
  const nonce = newId('cf');
  const confirmation_id = await sign(
    {
      kind: 'party_confirmation',
      uid: user.id,
      party: party.id,
      cart: fingerprint,
      total: view.totals.total,
      n: nonce,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + CONFIRMATION_TTL_SECONDS,
    },
    secret,
  );
  party.confirmation = { nonce, fingerprint, total: view.totals.total };
  return {
    party: view,
    confirmation_id,
    requires_over_budget_ack: view.totals.total > OVER_BUDGET_APPROVAL_THRESHOLD,
    next_step: 'Show the combined bill with the per-kitchen breakdown, and place only after the user says yes.',
  };
}

export async function partyPlace(user, { confirmation_id, over_budget_ack = false } = {}, secret) {
  if (!confirmation_id) {
    return { error: { code: 'confirmation_required', message: 'A party order needs a confirmation_id from the party preview.' } };
  }
  const payload = await verify(confirmation_id, secret);
  if (!payload || payload.kind !== 'party_confirmation') {
    return { error: { code: 'invalid_confirmation', message: 'That confirmation id is not valid. Preview the party again.' } };
  }
  if (payload.uid !== user.id) return { error: { code: 'confirmation_user_mismatch', message: 'That confirmation belongs to another user.' } };
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return { error: { code: 'confirmation_expired', message: 'That confirmation expired. Preview the party again.' } };
  }
  if ((user.used_confirmations || []).includes(payload.n)) {
    return { error: { code: 'confirmation_used', message: 'That confirmation was already used.' } };
  }
  const party = user.party;
  if (!party || party.id !== payload.party) return { error: { code: 'party_changed', message: 'That party is no longer the open one. Preview again.' } };
  if ((await partyFingerprint(party)) !== payload.cart) {
    return { error: { code: 'cart_changed', message: 'The party changed after the preview. Preview it again.' } };
  }
  const view = partyView(party);
  if (view.totals.total !== payload.total) {
    return { error: { code: 'total_changed', message: 'The party total changed after the preview. Preview again.' } };
  }
  if (view.totals.total > OVER_BUDGET_APPROVAL_THRESHOLD && over_budget_ack !== true) {
    return {
      error: {
        code: 'over_budget_approval_required',
        message: `This party comes to ₹${view.totals.total}, above the ₹${OVER_BUDGET_APPROVAL_THRESHOLD} limit. Ask the user again.`,
        total: view.totals.total,
        threshold: OVER_BUDGET_APPROVAL_THRESHOLD,
      },
    };
  }

  const now = Date.now();
  const address = (user.profile && user.profile.address) || `${view.city} (city centre)`;
  const orders = [];
  for (const kitchen of view.kitchens) {
    const order = {
      id: newId('ord'),
      user_id: user.id,
      party_id: party.id,
      restaurant_id: kitchen.id,
      restaurant_name: kitchen.name,
      restaurant_city: view.city,
      restaurant_lat: kitchen.lat,
      restaurant_lng: kitchen.lng,
      items: kitchen.items.map((i) => ({ dish_id: i.dish_id, name: i.name, qty: i.qty, unit_price: i.unit_price, line_total: i.line_total })),
      totals: kitchen.totals,
      address,
      eta_minutes: kitchen.eta_minutes,
      placed_at: new Date(now).toISOString(),
      confirmation_nonce: payload.n,
    };
    order.estimated_delivery_at = new Date(now + (order.eta_minutes || 30) * 60000).toISOString();
    orders.push(order);
  }
  user.orders = [...orders, ...(user.orders || [])].slice(0, 50);
  user.used_confirmations = [...(user.used_confirmations || []), payload.n].slice(-200);
  user.order_history = [
    ...orders.map((o) => ({ order_id: o.id, party_id: party.id, restaurant_id: o.restaurant_id, restaurant_name: o.restaurant_name, items: o.items, total: o.totals.total, at: o.placed_at })),
    ...(user.order_history || []),
  ].slice(0, 50);
  party.status = 'placed';
  party.placed_at = new Date(now).toISOString();
  party.order_ids = orders.map((o) => o.id);
  party.confirmation = null;

  return {
    party: {
      ...partyView(party),
      orders: orders.map((o) => ({ ...o, status: statusAt(o, now).status })),
    },
    receipt: {
      party_id: party.id,
      order_ids: party.order_ids,
      kitchens: orders.length,
      total: view.totals.total,
      slowest_eta_minutes: Math.max(...orders.map((o) => o.eta_minutes || 0)),
    },
  };
}

// Per-kitchen stages and the overall state of the party.
export function partyStatus(user) {
  const party = user.party;
  if (!party) return { error: { code: 'no_party', message: 'There is no party order.' } };
  const view = partyView(party);
  const orders = (user.orders || []).filter((o) => o.party_id === party.id);
  const rows = orders.map((o) => {
    const status = statusAt(o, Date.now());
    return { order_id: o.id, kitchen: o.restaurant_name, status: status.status, eta_minutes: o.eta_minutes, next_status_at: status.next_status_at };
  });
  const done = rows.length > 0 && rows.every((r) => r.status === 'DELIVERED');
  return {
    party_id: party.id,
    status: party.status,
    overall: done ? 'DELIVERED' : rows.length ? 'IN_PROGRESS' : party.status.toUpperCase(),
    kitchens: rows,
    totals: view.totals,
  };
}
