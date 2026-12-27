// Group orders: a host shares a link, friends add their own dishes from it, and the
// host alone places the combined order.
//
// The rules that matter live here, not in the pages:
//   - every line belongs to one participant and is checked against THAT person's
//     diet and allergens, so a vegetarian host can order with a friend who eats meat
//   - one kitchen per group order, because one delivery comes from one kitchen
//   - the host previews, then places with the confirmation id the preview signed
//   - the group locks the moment the order is placed and expires after two hours
//   - above ₹2,000 the host is asked a second time, same as a personal order

import { newId } from './auth.js';
import { checkDish, normaliseDiet, normaliseAllergens } from './guardrails.js';
import { previewOrder, placeOrder, cartTotals, cartItems, emptyCart, viewCart } from './commerce.js';
import { dishesById, restaurantsById, locationForProfile, etaMinutes } from './data.js';

export const GROUP_TTL_MINUTES = 120;
export const MAX_PARTICIPANTS = 12;
export const MAX_LINES = 30;

const nowIso = () => new Date().toISOString();

export function newGroup(user, { from_cart = false } = {}) {
  const host = user.profile || {};
  const token = newId('grp');
  const seed = from_cart && user.cart && (user.cart.items || []).length ? user.cart : null;
  const hostParticipant = {
    id: newId('gp'),
    name: (host.name || 'Host').toString().slice(0, 40),
    diet: normaliseDiet(host.diet),
    allergens: normaliseAllergens(host.allergens),
    host: true,
    joined_at: nowIso(),
  };
  return {
    token,
    owner_id: user.id,
    owner_name: hostParticipant.name,
    city: host.city || 'Bengaluru',
    status: 'open',
    created_at: nowIso(),
    expires_at: new Date(Date.now() + GROUP_TTL_MINUTES * 60000).toISOString(),
    restaurant_id: seed ? seed.restaurant_id : null,
    participants: [hostParticipant],
    items: seed ? seed.items.map((i) => ({ participant_id: hostParticipant.id, dish_id: i.dish_id, qty: i.qty })) : [],
    placed_order_id: null,
    locked_at: null,
  };
}

// A group that has run past its two hours is closed to new lines, and says so.
export function groupState(group) {
  if (!group) return 'missing';
  if (group.status === 'placed') return 'placed';
  if (Date.parse(group.expires_at) < Date.now()) return 'expired';
  return 'open';
}

export function joinGroup(group, body = {}) {
  if (groupState(group) === 'placed') {
    return { error: { code: 'group_locked', message: 'This group order has already been placed, so it is closed.' } };
  }
  if (groupState(group) === 'expired') {
    return { error: { code: 'group_expired', message: 'This group order expired. Ask the host to start a new one.' } };
  }
  const name = String(body.name || '').trim().slice(0, 40);
  if (!name) return { error: { code: 'name_required', message: 'Tell the group your name so your dishes carry it.' } };
  if (group.participants.length >= MAX_PARTICIPANTS) {
    return { error: { code: 'group_full', message: `This group already has ${MAX_PARTICIPANTS} people.` } };
  }
  const existing = group.participants.find((p) => p.name.toLowerCase() === name.toLowerCase() && !p.host);
  if (existing) return { participant: existing };
  const participant = {
    id: newId('gp'),
    name,
    diet: normaliseDiet(body.diet),
    allergens: normaliseAllergens(body.allergens),
    host: false,
    joined_at: nowIso(),
  };
  group.participants.push(participant);
  return { participant };
}

export function addGroupItem(group, body = {}) {
  const state = groupState(group);
  if (state === 'placed') {
    return { error: { code: 'group_locked', message: 'The host has placed this order, so nobody can add to it now.' } };
  }
  if (state === 'expired') {
    return { error: { code: 'group_expired', message: 'This group order expired. Ask the host to start a new one.' } };
  }
  const participant = group.participants.find((p) => p.id === body.participant_id);
  if (!participant) {
    return { error: { code: 'participant_unknown', message: 'Join the group first, then add your dishes.' } };
  }
  const dish = dishesById.get(body.dish_id);
  if (!dish) return { error: { code: 'dish_not_found', message: `No dish with id ${body.dish_id}.` } };

  // Every line is judged against the person adding it, not the host.
  const verdict = checkDish(dish, { diet: participant.diet, allergens: participant.allergens });
  if (!verdict.ok) {
    return {
      error: {
        ...verdict.violations[0],
        for_participant: participant.name,
        message: `${dish.name} breaks a rule on ${participant.name}'s profile: ${verdict.violations[0].message}`,
      },
    };
  }
  const restaurant = restaurantsById.get(dish.restaurant_id);
  if (!restaurant) return { error: { code: 'restaurant_not_found', message: 'That kitchen no longer exists.' } };
  if (restaurant.city !== group.city) {
    return {
      error: {
        code: 'city_mismatch',
        message: `${dish.name} is cooked in ${restaurant.city}, and this group is ordering in ${group.city}.`,
      },
    };
  }
  if (group.restaurant_id && group.restaurant_id !== dish.restaurant_id) {
    const current = restaurantsById.get(group.restaurant_id);
    return {
      error: {
        code: 'group_restaurant_mismatch',
        message: `This group is already ordering from ${current ? current.name : group.restaurant_id}. One order comes from one kitchen, so pick something from there or ask the host to start a new group.`,
      },
    };
  }
  const qty = Math.max(1, Math.min(Number(body.qty) || 1, 20));
  const line = group.items.find((i) => i.participant_id === participant.id && i.dish_id === dish.id);
  if (line) line.qty = Math.min(line.qty + qty, 20);
  else group.items.push({ participant_id: participant.id, dish_id: dish.id, qty });
  if (group.items.length > MAX_LINES) {
    group.items.pop();
    return { error: { code: 'group_full', message: 'This group order has too many lines. Place it and start another.' } };
  }
  group.restaurant_id = dish.restaurant_id;
  return { added: { dish_id: dish.id, name: dish.name, qty, participant: participant.name } };
}

export function setGroupItemQty(group, body = {}) {
  const state = groupState(group);
  if (state !== 'open') {
    return { error: { code: state === 'placed' ? 'group_locked' : 'group_expired', message: 'This group order is closed.' } };
  }
  const participant = group.participants.find((p) => p.id === body.participant_id);
  if (!participant) return { error: { code: 'participant_unknown', message: 'Join the group first.' } };
  const qty = Math.max(0, Math.min(Number(body.qty) || 0, 20));
  const index = group.items.findIndex((i) => i.participant_id === participant.id && i.dish_id === body.dish_id);
  if (index === -1) return { error: { code: 'not_in_group', message: 'That dish is not in this group order.' } };
  if (qty === 0) group.items.splice(index, 1);
  else group.items[index].qty = qty;
  if (!group.items.length) group.restaurant_id = null;
  return { changed: true };
}

// Voting: while the host has not placed the order, anybody in the group can put a
// vote on a dish they can eat. Votes are per person and per dish, capped so one
// person cannot flood the tally, and the tally is visible to everyone.
export function voteGroupDish(group, body = {}) {
  const state = groupState(group);
  if (state !== 'open') {
    return { error: { code: state === 'placed' ? 'group_locked' : 'group_expired', message: 'This group order is closed to votes.' } };
  }
  const participant = group.participants.find((p) => p.id === body.participant_id);
  if (!participant) return { error: { code: 'participant_unknown', message: 'Join the group first, then vote.' } };
  const dish = dishesById.get(body.dish_id);
  if (!dish) return { error: { code: 'dish_not_found', message: `No dish with id ${body.dish_id}.` } };
  const verdict = checkDish(dish, { diet: participant.diet, allergens: participant.allergens });
  if (!verdict.ok) {
    return { error: { ...verdict.violations[0], message: `You cannot vote for ${dish.name}: ${verdict.violations[0].message}` } };
  }
  group.votes = group.votes || [];
  const already = group.votes.find((v) => v.participant_id === participant.id && v.dish_id === dish.id);
  if (already) {
    group.votes = group.votes.filter((v) => v !== already);
    return { voted: false, dish_id: dish.id, name: dish.name };
  }
  const mine = group.votes.filter((v) => v.participant_id === participant.id);
  if (mine.length >= 3) {
    return { error: { code: 'vote_limit', message: 'Three votes each is the limit. Take one off before adding another.' } };
  }
  group.votes.push({ participant_id: participant.id, dish_id: dish.id, at: nowIso() });
  return { voted: true, dish_id: dish.id, name: dish.name };
}

// The host turns the tally into the cart: every dish with votes gets one line per
// person who voted for it, under that person's name. The top three dishes only, so a
// wide vote cannot turn into a thirty-line order.
export function resolveVotes(group) {
  const state = groupState(group);
  if (state !== 'open') {
    return { error: { code: state === 'placed' ? 'group_locked' : 'group_expired', message: 'This group order is closed.' } };
  }
  const votes = group.votes || [];
  if (!votes.length) return { error: { code: 'no_votes', message: 'Nobody has voted yet.' } };
  const tally = new Map();
  for (const vote of votes) {
    const row = tally.get(vote.dish_id) || { dish_id: vote.dish_id, voters: [] };
    row.voters.push(vote.participant_id);
    tally.set(vote.dish_id, row);
  }
  const winners = [...tally.values()].sort((a, b) => b.voters.length - a.voters.length).slice(0, 3);
  for (const winner of winners) {
    const dish = dishesById.get(winner.dish_id);
    if (!dish) continue;
    for (const participantId of winner.voters) {
      const line = group.items.find((i) => i.participant_id === participantId && i.dish_id === dish.id);
      if (line) line.qty = Math.min(line.qty + 1, 20);
      else group.items.push({ participant_id: participantId, dish_id: dish.id, qty: 1 });
    }
    group.restaurant_id = dish.restaurant_id;
  }
  // One kitchen per order: keep the lines that belong to the winning kitchen.
  if (group.restaurant_id) {
    group.items = group.items.filter((line) => {
      const dish = dishesById.get(line.dish_id);
      return dish && dish.restaurant_id === group.restaurant_id;
    });
  }
  group.votes = [];
  return { resolved: winners.map((w) => ({ dish_id: w.dish_id, votes: w.voters.length })) };
}

// What everybody sees: every line with the name of the person who added it, the
// running total, and the split per person.
export function groupView(group) {
  const restaurant = group.restaurant_id ? restaurantsById.get(group.restaurant_id) : null;
  const participants = group.participants.map((p) => ({
    id: p.id,
    name: p.name,
    diet: p.diet,
    allergens: p.allergens,
    host: Boolean(p.host),
    item_count: group.items.filter((i) => i.participant_id === p.id).reduce((n, i) => n + i.qty, 0),
  }));
  const byId = new Map(participants.map((p) => [p.id, p]));
  const items = group.items.map((line) => {
    const dish = dishesById.get(line.dish_id);
    const who = byId.get(line.participant_id);
    return {
      dish_id: line.dish_id,
      name: dish ? dish.name : line.dish_id,
      qty: line.qty,
      unit_price: dish ? dish.price : 0,
      line_total: dish ? dish.price * line.qty : 0,
      participant_id: line.participant_id,
      participant: who ? who.name : 'Someone',
    };
  });
  const cart = { restaurant_id: group.restaurant_id, items: group.items.map((i) => ({ dish_id: i.dish_id, qty: i.qty })) };
  const totals = group.items.length ? cartTotals(cart) : { item_count: 0, subtotal: 0, delivery_fee: 0, taxes: 0, total: 0 };
  const location = locationForProfile({ city: group.city });
  const eta = restaurant && items.length
    ? etaMinutes(restaurant, Math.max(...items.map((i) => (dishesById.get(i.dish_id) || { prep_minutes: 20 }).prep_minutes)), location)
    : null;
  const perPerson = participants
    .map((p) => ({
      participant_id: p.id,
      name: p.name,
      items: items.filter((i) => i.participant_id === p.id).map((i) => `${i.qty}x ${i.name}`),
      subtotal: items.filter((i) => i.participant_id === p.id).reduce((n, i) => n + i.line_total, 0),
    }))
    .filter((p) => p.items.length);

  const votes = group.votes || [];
  const tally = [...votes.reduce((map, vote) => {
    const row = map.get(vote.dish_id) || { dish_id: vote.dish_id, votes: 0, voters: [] };
    row.votes += 1;
    const who = byId.get(vote.participant_id);
    if (who) row.voters.push(who.name);
    map.set(vote.dish_id, row);
    return map;
  }, new Map()).values()]
    .map((row) => ({ ...row, name: (dishesById.get(row.dish_id) || {}).name || row.dish_id }))
    .sort((a, b) => b.votes - a.votes);

  return {
    token: group.token,
    status: groupState(group),
    votes: tally,
    city: group.city,
    host_name: group.owner_name,
    created_at: group.created_at,
    expires_at: group.expires_at,
    locked_at: group.locked_at || null,
    placed_order_id: group.placed_order_id || null,
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, eta_minutes: eta } : null,
    // The client needs the id itself: the object alone made a guest think no kitchen
    // had been picked yet, so it offered a kitchen picker that could only be refused.
    restaurant_id: group.restaurant_id || null,
    participants,
    items,
    per_person: perPerson,
    totals,
    eta_minutes: eta,
    max_participants: MAX_PARTICIPANTS,
  };
}

// The host's preview. It goes through the same preview_order path as a personal
// order, on a stand-in profile that only carries the combined basket: each line was
// already checked against the person who added it, so the host's own diet must not
// veto a guest's dish.
export async function groupPreview(group, hostUser, secret) {
  const state = groupState(group);
  if (state === 'placed') return { error: { code: 'group_locked', message: 'This group order was already placed.' } };
  if (state === 'expired') return { error: { code: 'group_expired', message: 'This group order expired before it was placed.' } };
  if (!group.items.length) return { error: { code: 'empty_group', message: 'Nobody has added a dish yet.' } };
  const violations = [];
  for (const line of group.items) {
    const dish = dishesById.get(line.dish_id);
    const participant = group.participants.find((p) => p.id === line.participant_id);
    if (!dish || !participant) {
      violations.push({ code: 'dish_not_found', dish_id: line.dish_id, message: 'A dish in this group no longer exists.' });
      continue;
    }
    const verdict = checkDish(dish, { diet: participant.diet, allergens: participant.allergens });
    if (!verdict.ok) violations.push({ ...verdict.violations[0], participant: participant.name, dish_id: dish.id });
  }
  if (violations.length) {
    return { error: { code: 'guardrail_violation', message: violations[0].message, violations } };
  }
  const stand = {
    id: hostUser.id,
    profile: { ...(hostUser.profile || {}), diet: 'nonveg', allergens: [] },
    cart: { restaurant_id: group.restaurant_id, items: group.items.map((i) => ({ dish_id: i.dish_id, qty: i.qty })) },
    orders: [],
    order_history: [],
  };
  const preview = await previewOrder(stand, secret, {});
  if (preview.error) return { error: preview.error };
  return { preview: { ...preview, group: groupView(group) } };
}

// The host's yes. The confirmation id from groupPreview is the only thing that can
// place it, and the order lands on the host's account.
export async function groupPlace(group, hostUser, secret, body = {}) {
  const state = groupState(group);
  if (state === 'placed') return { error: { code: 'group_locked', message: 'This group order was already placed.' } };
  if (state === 'expired') return { error: { code: 'group_expired', message: 'This group order expired before it was placed.' } };
  if (!body.confirmation_id) {
    return {
      error: {
        code: 'confirmation_required',
        message: 'Preview the group order first, then place it with the confirmation_id the preview returned.',
      },
    };
  }
  const stand = {
    id: hostUser.id,
    profile: { ...(hostUser.profile || {}), diet: 'nonveg', allergens: [] },
    cart: { restaurant_id: group.restaurant_id, items: group.items.map((i) => ({ dish_id: i.dish_id, qty: i.qty })) },
    orders: [],
    order_history: [],
  };
  const placed = await placeOrder(stand, { confirmation_id: body.confirmation_id, over_budget_ack: body.over_budget_ack === true }, secret);
  if (placed.error) return { error: placed.error };
  const order = { ...placed.order, group_token: group.token, group_participants: group.participants.map((p) => ({ name: p.name, diet: p.diet, allergens: p.allergens })) };
  hostUser.orders = [order, ...(hostUser.orders || [])].slice(0, 50);
  hostUser.order_history = [
    { order_id: order.id, restaurant_id: order.restaurant_id, restaurant_name: order.restaurant_name, items: order.items, total: order.totals.total, at: order.placed_at, group_token: group.token },
    ...(hostUser.order_history || []),
  ].slice(0, 50);
  group.status = 'placed';
  group.locked_at = nowIso();
  group.placed_order_id = order.id;
  return { order, receipt: placed.receipt };
}

export function groupKitchen(group) {
  const restaurant = group.restaurant_id ? restaurantsById.get(group.restaurant_id) : null;
  if (!restaurant) return null;
  return { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, is_open: restaurant.is_open };
}

export { emptyCart, viewCart, cartItems };
