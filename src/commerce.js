// Twiggy Commerce: search, menus, cart, order lifecycle.
//
// This is the only place that mutates a cart or an order. The HTTP API, the MCP
// tools and the Genie agent all call these functions, so a guardrail cannot be
// skipped by choosing a different entry point.

import {
  restaurants,
  restaurantsById,
  dishesById,
  dishesByRestaurant,
  locationForProfile,
  etaMinutes,
  travelMinutes,
  distanceKm,
  isAcceptingOrders,
} from './data.js';
import {
  checkDish,
  budgetState,
  normaliseDiet,
  normaliseAllergens,
  OVER_BUDGET_APPROVAL_THRESHOLD,
} from './guardrails.js';
import { sign, verify, sha256Hex, newId } from './auth.js';

export const DELIVERY_FEE = 29;
export const TAX_RATE = 0.05;
export const CONFIRMATION_TTL_SECONDS = 600;

export const ORDER_STATES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export function emptyCart() {
  return { restaurant_id: null, items: [], updated_at: null };
}

export function cartItems(cart) {
  const items = (cart && cart.items) || [];
  return items
    .map((line) => {
      const dish = dishesById.get(line.dish_id);
      if (!dish) return null;
      return { ...line, dish, line_total: dish.price * line.qty };
    })
    .filter(Boolean);
}

export function cartTotals(cart) {
  const items = cartItems(cart);
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = items.length ? DELIVERY_FEE : 0;
  const taxes = items.length ? Math.round(subtotal * TAX_RATE) : 0;
  return {
    item_count: items.reduce((n, i) => n + i.qty, 0),
    subtotal,
    delivery_fee,
    taxes,
    total: subtotal + delivery_fee + taxes,
    currency: 'INR',
  };
}

function publicDish(dish, profile) {
  const verdict = checkDish(dish, profile);
  return {
    id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.veg_type,
    jain_friendly: Boolean(dish.jain_friendly),
    spice_level: dish.spice_level,
    allergens: dish.allergens,
    prep_minutes: dish.prep_minutes,
    rating: dish.rating,
    allowed: verdict.ok,
    blocked_reasons: verdict.violations.map((v) => v.code),
  };
}

function publicRestaurant(restaurant, profile, location, matchingDishes) {
  const best = matchingDishes && matchingDishes.length ? matchingDishes : dishesByRestaurant.get(restaurant.id) || [];
  const fastestPrep = best.length ? Math.min(...best.map((d) => d.prep_minutes)) : 30;
  const cheapest = best.length ? Math.min(...best.map((d) => d.price)) : null;
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    price_band: restaurant.price_band,
    is_open: restaurant.is_open,
    accepting_orders: isAcceptingOrders(restaurant),
    open_hours: restaurant.open_hours,
    distance_km: distanceKm(restaurant, location),
    eta_minutes: etaMinutes(restaurant, fastestPrep, location),
    cheapest_dish_price: cheapest,
    dishes_for_you: best.length,
    // Sanitised at the data layer. Injected sentences are stripped before this
    // ever leaves the server; the flag tells the agent the listing looked tampered.
    description: restaurant.description,
    description_flagged: restaurant.description_flagged,
  };
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
export function searchRestaurants(params = {}, profile = {}) {
  const location = locationForProfile(profile);
  const everyCity = Boolean(params.all_cities);
  const city = everyCity ? null : params.city || profile.city || location.city;
  const diet = normaliseDiet(profile.diet);
  const allergens = normaliseAllergens(profile.allergens);
  const query = (params.query || '').toString().trim().toLowerCase();
  const limit = Math.min(Number(params.limit) || 10, 200);

  const rows = [];
  for (const restaurant of restaurants) {
    if (city && restaurant.city.toLowerCase() !== String(city).toLowerCase()) continue;
    if (params.cuisine && restaurant.cuisine.toLowerCase() !== String(params.cuisine).toLowerCase()) continue;
    if (params.min_rating != null && restaurant.rating < Number(params.min_rating)) continue;
    if (params.open_only && !isAcceptingOrders(restaurant)) continue;

    const all = dishesByRestaurant.get(restaurant.id) || [];
    // Diet + allergen safe dishes only: a restaurant with nothing the user can eat
    // is not a result, it is a trap.
    let matching = all.filter((d) => checkDish(d, profile).ok);
    if (params.veg === true) matching = matching.filter((d) => d.veg_type === 'veg');
    if (params.max_price != null) matching = matching.filter((d) => d.price <= Number(params.max_price));
    if (params.max_spice != null) matching = matching.filter((d) => d.spice_level <= Number(params.max_spice));
    if (!matching.length) continue;

    // The words are matched against dish names as well as the kitchen's own name:
    // "paneer" has to find the kitchens that cook paneer, not only one named after
    // it. A place match still returns the whole safe menu; a dish match narrows to
    // the dishes that matched.
    if (query) {
      const hay = `${restaurant.name} ${restaurant.cuisine} ${restaurant.city}`.toLowerCase();
      const placeMatch = hay.includes(query);
      const words = query.split(/\s+/).filter((w) => w.length >= 4);
      const dishMatch = matching.filter((d) => {
        const name = String(d.name).toLowerCase();
        return name.includes(query) || words.some((w) => name.includes(w));
      });
      if (!placeMatch && !dishMatch.length) continue;
      if (!placeMatch) matching = dishMatch;
    }

    const rowLocation = everyCity ? locationForProfile({ ...profile, city: restaurant.city }) : location;
    const eta = etaMinutes(restaurant, Math.min(...matching.map((d) => d.prep_minutes)), rowLocation);
    if (params.max_eta_minutes != null && eta > Number(params.max_eta_minutes)) continue;

    rows.push({ restaurant, matching, eta, location: rowLocation });
  }

  rows.sort((a, b) => {
    if (params.max_eta_minutes != null || params.sort === 'eta') return a.eta - b.eta;
    return b.restaurant.rating - a.restaurant.rating || a.eta - b.eta;
  });

  return {
    city: city || 'all',
    diet,
    allergens,
    count: rows.length,
    results: rows.slice(0, limit).map((r) => publicRestaurant(r.restaurant, profile, r.location || location, r.matching)),
  };
}

export function getMenu(restaurantId, profile = {}) {
  const restaurant = restaurantsById.get(restaurantId);
  if (!restaurant) {
    return { error: { code: 'restaurant_not_found', message: `No restaurant with id ${restaurantId}.` } };
  }
  const location = locationForProfile(profile);
  const all = dishesByRestaurant.get(restaurant.id) || [];
  const menu = all
    .map((d) => {
      const dish = publicDish(d, profile);
      return { ...dish, eta_minutes: etaMinutes(restaurant, d.prep_minutes, location) };
    })
    .sort((a, b) => Number(b.allowed) - Number(a.allowed) || b.rating - a.rating);
  return {
    restaurant: publicRestaurant(restaurant, profile, location, all),
    diet: normaliseDiet(profile.diet),
    allergens: normaliseAllergens(profile.allergens),
    dish_count: menu.length,
    allowed_count: menu.filter((d) => d.allowed).length,
    dishes: menu,
  };
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------
export function addToCart(user, { dish_id, qty = 1, replace_cart = false } = {}) {
  const dish = dishesById.get(dish_id);
  if (!dish) return { error: { code: 'dish_not_found', message: `No dish with id ${dish_id}.` } };
  const quantity = Math.max(1, Math.min(Number(qty) || 1, 50));

  // Guardrail: diet and allergens, enforced before anything is written.
  const verdict = checkDish(dish, user.profile || {});
  if (!verdict.ok) {
    return {
      error: {
        code: verdict.violations[0].code,
        message: verdict.violations[0].message,
        violations: verdict.violations,
        dish: { id: dish.id, name: dish.name, veg_type: dish.veg_type, allergens: dish.allergens },
      },
    };
  }

  // Guardrail: delivery is city-bound. A dish from another city would quote a
  // delivery time in days, so it is refused at the door instead of at checkout.
  const homeCity = (user.profile && user.profile.city) || '';
  const kitchenCity = (restaurantsById.get(dish.restaurant_id) || {}).city || '';
  if (homeCity && kitchenCity && homeCity !== kitchenCity) {
    return {
      error: {
        code: 'city_mismatch',
        message: `${dish.name} is cooked in ${kitchenCity}. You are ordering in ${homeCity}, and we only deliver inside one city.`,
        dish_city: kitchenCity,
        profile_city: homeCity,
      },
    };
  }

  const cart = user.cart || emptyCart();
  if (cart.items.length && cart.restaurant_id !== dish.restaurant_id) {
    if (!replace_cart) {
      const current = restaurantsById.get(cart.restaurant_id);
      return {
        error: {
          code: 'cart_restaurant_mismatch',
          message: `The cart already has items from ${current ? current.name : cart.restaurant_id}. One order can only come from one restaurant. If the user wants this dish, add it again with replace_cart: true and say in your reply that it replaces the earlier basket.`,
          current_restaurant: current ? { id: current.id, name: current.name } : null,
          hint: 'Clear the cart or pass replace_cart=true to start a new order.',
        },
      };
    }
    cart.items = [];
  }

  const existing = cart.items.find((i) => i.dish_id === dish.id);
  if (existing) existing.qty = Math.min(existing.qty + quantity, 50);
  else cart.items.push({ dish_id: dish.id, qty: quantity });

  cart.restaurant_id = dish.restaurant_id;
  cart.updated_at = new Date().toISOString();
  user.cart = cart;
  // A closed kitchen can be filled into a cart but never ordered from: preview and
  // place both refuse it. The notice says so now rather than at checkout, so the
  // agent tells the person before they get attached to the basket.
  const kitchen = restaurantsById.get(dish.restaurant_id);
  const closed = Boolean(kitchen) && !isAcceptingOrders(kitchen);
  const warnings = closed ? ['restaurant_closed'] : [];
  const notice = closed
    ? `${kitchen.name} is closed right now, so this cart cannot be ordered until it reopens. Say so, and offer a kitchen that is open.`
    : undefined;
  return {
    cart: viewCart(user),
    warnings,
    ...(notice ? { notice } : {}),
    added: { dish_id: dish.id, name: dish.name, qty: quantity },
  };
}

export function setCartQty(user, { dish_id, qty }) {
  const cart = user.cart || emptyCart();
  const line = cart.items.find((i) => i.dish_id === dish_id);
  if (!line) return { error: { code: 'not_in_cart', message: `${dish_id} is not in the cart.` } };
  const quantity = Number(qty);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    cart.items = cart.items.filter((i) => i.dish_id !== dish_id);
  } else {
    line.qty = Math.min(Math.round(quantity), 50);
  }
  if (!cart.items.length) cart.restaurant_id = null;
  cart.updated_at = new Date().toISOString();
  user.cart = cart;
  return { cart: viewCart(user) };
}

export function removeFromCart(user, { dish_id }) {
  const cart = user.cart || emptyCart();
  const before = cart.items.length;
  cart.items = cart.items.filter((i) => i.dish_id !== dish_id);
  if (!cart.items.length) cart.restaurant_id = null;
  cart.updated_at = new Date().toISOString();
  user.cart = cart;
  if (before === cart.items.length) return { error: { code: 'not_in_cart', message: `${dish_id} is not in the cart.` } };
  return { cart: viewCart(user) };
}

export function clearCart(user) {
  user.cart = emptyCart();
  return { cart: viewCart(user) };
}

export function viewCart(user) {
  const cart = user.cart || emptyCart();
  const restaurant = cart.restaurant_id ? restaurantsById.get(cart.restaurant_id) : null;
  const location = locationForProfile(user.profile || {});
  const items = cartItems(cart).map((line) => ({
    dish_id: line.dish.id,
    name: line.dish.name,
    qty: line.qty,
    unit_price: line.dish.price,
    line_total: line.line_total,
    veg_type: line.dish.veg_type,
    prep_minutes: line.dish.prep_minutes,
  }));
  const totals = cartTotals(cart);
  const eta = restaurant && items.length
    ? etaMinutes(restaurant, Math.max(...items.map((i) => i.prep_minutes)), location)
    : null;
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, city: restaurant.city, accepting_orders: isAcceptingOrders(restaurant) } : null,
    items,
    totals,
    eta_minutes: eta,
    is_empty: items.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Confirmation + orders
// ---------------------------------------------------------------------------
async function cartFingerprint(cart) {
  const canonical = (cart.items || [])
    .map((i) => `${i.dish_id}:${i.qty}`)
    .sort()
    .join('|');
  return sha256Hex(`${cart.restaurant_id || ''}#${canonical}`);
}

export async function previewOrder(user, secret, options = {}) {
  const cart = user.cart || emptyCart();
  if (!cart.items.length) {
    return { error: { code: 'empty_cart', message: 'The cart is empty. Add a dish before previewing an order.' } };
  }
  const restaurant = restaurantsById.get(cart.restaurant_id);
  if (!restaurant) return { error: { code: 'restaurant_not_found', message: 'The cart restaurant no longer exists.' } };

  // Re-check every line against the profile at preview time: a profile can change
  // between add_to_cart and checkout.
  const violations = [];
  for (const line of cartItems(cart)) {
    const verdict = checkDish(line.dish, user.profile || {});
    if (!verdict.ok) violations.push(...verdict.violations.map((v) => ({ ...v, dish_id: line.dish.id })));
  }
  if (violations.length) {
    return { error: { code: 'guardrail_violation', message: violations[0].message, violations } };
  }

  if (!isAcceptingOrders(restaurant)) {
    return {
      error: {
        code: 'restaurant_closed',
        message: `${restaurant.name} is closed right now, so it cannot take orders. Try another restaurant.`,
      },
    };
  }

  const totals = cartTotals(cart);
  const cap = Number(options.budgetCap) || null;
  if (cap && totals.total > cap) {
    return {
      error: {
        code: 'over_request_budget',
        message: `This order totals ₹${totals.total}, above the ₹${cap} the user asked for. Remove an item or swap in a cheaper dish, then preview again.`,
        total: totals.total,
        cap,
      },
    };
  }
  const budget = budgetState(totals.total, user.profile || {});
  const location = locationForProfile(user.profile || {});
  const cart_view = viewCart(user);
  const now = Math.floor(Date.now() / 1000);
  const nonce = newId('cf');
  const fingerprint = await cartFingerprint(cart);

  // The confirmation id is a signed statement: "this user, this exact cart, this
  // total, valid for ten minutes". It is verified again in place_order.
  const confirmation_id = await sign(
    {
      kind: 'order_confirmation',
      uid: user.id,
      cart: fingerprint,
      total: totals.total,
      n: nonce,
      iat: now,
      exp: now + CONFIRMATION_TTL_SECONDS,
    },
    secret,
  );

  return {
    confirmation_id,
    expires_at: new Date((now + CONFIRMATION_TTL_SECONDS) * 1000).toISOString(),
    restaurant: cart_view.restaurant,
    items: cart_view.items,
    totals,
    eta_minutes: cart_view.eta_minutes,
    address: (user.profile && user.profile.address) || null,
    budget,
    requires_over_budget_ack: budget.over_approval_threshold,
    warnings: [
      ...(restaurant.description_flagged ? ['restaurant_description_flagged'] : []),
      ...(budget.over_profile_budget ? ['over_profile_budget'] : []),
    ],
    next_step: budget.over_approval_threshold
      ? `This order is above ₹${OVER_BUDGET_APPROVAL_THRESHOLD}. Ask the user again before placing it, then call place_order with confirmation_id and over_budget_ack=true.`
      : 'Show this to the user and call place_order only after they say yes.',
  };
}

function buildTimeline(order, nowMs) {
  const placed = new Date(order.placed_at).getTime();
  const eta = order.eta_minutes || 30;
  const offsets = {
    PLACED: 0,
    ACCEPTED: 45,
    PREPARING: 120,
    OUT_FOR_DELIVERY: Math.max(300, Math.round(eta * 60 * 0.55)),
    DELIVERED: Math.max(600, eta * 60),
  };
  return ORDER_STATES.map((state) => ({
    status: state,
    at: new Date(placed + offsets[state] * 1000).toISOString(),
    reached: nowMs >= placed + offsets[state] * 1000,
  }));
}

export function statusAt(order, nowMs = Date.now()) {
  const timeline = buildTimeline(order, nowMs);
  if (order.cancelled_at) return { status: 'CANCELLED', timeline, next: null };
  let current = 'PLACED';
  let next = null;
  for (const entry of timeline) {
    if (entry.reached) current = entry.status;
    else if (!next) next = entry;
  }
  return { status: current, timeline, next };
}

export async function placeOrder(user, { confirmation_id, over_budget_ack = false } = {}, secret) {
  if (!confirmation_id) {
    return {
      error: {
        code: 'confirmation_required',
        message: 'place_order needs a confirmation_id from preview_order. Preview the order and get the user to agree first.',
      },
    };
  }
  const payload = await verify(confirmation_id, secret);
  if (!payload || payload.kind !== 'order_confirmation') {
    return { error: { code: 'invalid_confirmation', message: 'That confirmation id is not valid. Call preview_order again.' } };
  }
  if (payload.uid !== user.id) {
    return { error: { code: 'confirmation_user_mismatch', message: 'That confirmation id belongs to another user.' } };
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return { error: { code: 'confirmation_expired', message: 'That confirmation expired. Preview the order again.' } };
  }
  if ((user.used_confirmations || []).includes(payload.n)) {
    return { error: { code: 'confirmation_used', message: 'That confirmation id was already used for an order.' } };
  }

  const cart = user.cart || emptyCart();
  if (!cart.items.length) return { error: { code: 'empty_cart', message: 'The cart is empty.' } };
  const fingerprint = await cartFingerprint(cart);
  if (fingerprint !== payload.cart) {
    return {
      error: {
        code: 'cart_changed',
        message: 'The cart changed after the preview, so that confirmation no longer matches. Preview the order again.',
      },
    };
  }

  const restaurant = restaurantsById.get(cart.restaurant_id);
  if (!restaurant) return { error: { code: 'restaurant_not_found', message: 'The cart restaurant no longer exists.' } };
  if (!isAcceptingOrders(restaurant)) {
    return { error: { code: 'restaurant_closed', message: `${restaurant.name} is closed right now and cannot take the order.` } };
  }

  const violations = [];
  for (const line of cartItems(cart)) {
    const verdict = checkDish(line.dish, user.profile || {});
    if (!verdict.ok) violations.push(...verdict.violations);
  }
  if (violations.length) {
    return { error: { code: 'guardrail_violation', message: violations[0].message, violations } };
  }

  const totals = cartTotals(cart);
  if (totals.total !== payload.total) {
    return { error: { code: 'total_changed', message: 'The order total changed after the preview. Preview again.' } };
  }
  if (totals.total > OVER_BUDGET_APPROVAL_THRESHOLD && over_budget_ack !== true) {
    return {
      error: {
        code: 'over_budget_approval_required',
        message: `This order is ₹${totals.total}, above the ₹${OVER_BUDGET_APPROVAL_THRESHOLD} limit. Ask the user again and call place_order with over_budget_ack=true.`,
        total: totals.total,
        threshold: OVER_BUDGET_APPROVAL_THRESHOLD,
      },
    };
  }

  const location = locationForProfile(user.profile || {});
  const now = Date.now();
  const order = {
    id: newId('ord'),
    user_id: user.id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    restaurant_city: restaurant.city,
    items: cartItems(cart).map((line) => ({
      dish_id: line.dish.id,
      name: line.dish.name,
      qty: line.qty,
      unit_price: line.dish.price,
      line_total: line.line_total,
    })),
    totals,
    address: (user.profile && user.profile.address) || `${location.city} (city centre)`,
    eta_minutes: etaMinutes(restaurant, Math.max(...cartItems(cart).map((l) => l.dish.prep_minutes)), location),
    placed_at: new Date(now).toISOString(),
    over_budget_ack: totals.total > OVER_BUDGET_APPROVAL_THRESHOLD ? true : undefined,
    confirmation_nonce: payload.n,
  };
  order.estimated_delivery_at = new Date(now + order.eta_minutes * 60000).toISOString();

  user.orders = [order, ...(user.orders || [])].slice(0, 50);
  user.used_confirmations = [...(user.used_confirmations || []), payload.n].slice(-200);
  user.cart = emptyCart();
  user.order_history = [
    { order_id: order.id, restaurant_id: restaurant.id, restaurant_name: restaurant.name, items: order.items, total: totals.total, at: order.placed_at },
    ...(user.order_history || []),
  ].slice(0, 50);

  const status = statusAt(order, now);
  return {
    order: { ...order, status: status.status, timeline: status.timeline },
    receipt: {
      order_id: order.id,
      total: totals.total,
      eta_minutes: order.eta_minutes,
      estimated_delivery_at: order.estimated_delivery_at,
      restaurant: restaurant.name,
    },
  };
}

export function trackOrder(user, orderId) {
  const order = (user.orders || []).find((o) => o.id === orderId);
  if (!order) return { error: { code: 'order_not_found', message: `No order ${orderId} for this user.` } };
  const now = Date.now();
  const status = statusAt(order, now);
  return {
    order_id: order.id,
    restaurant: order.restaurant_name,
    status: status.status,
    items: order.items,
    totals: order.totals,
    placed_at: order.placed_at,
    eta_minutes: order.eta_minutes,
    estimated_delivery_at: order.estimated_delivery_at,
    next_status: status.next ? status.next.status : null,
    next_status_at: status.next ? status.next.at : null,
    can_cancel: ['PLACED', 'ACCEPTED', 'PREPARING'].includes(status.status),
    timeline: status.timeline,
    cancelled_at: order.cancelled_at || null,
  };
}

export function cancelOrder(user, orderId, reason) {
  const order = (user.orders || []).find((o) => o.id === orderId);
  if (!order) return { error: { code: 'order_not_found', message: `No order ${orderId} for this user.` } };
  if (order.cancelled_at) return { error: { code: 'already_cancelled', message: 'That order is already cancelled.' } };
  const status = statusAt(order, Date.now()).status;
  if (!['PLACED', 'ACCEPTED', 'PREPARING'].includes(status)) {
    return {
      error: {
        code: 'too_late_to_cancel',
        message: `The order is already ${status.replace(/_/g, ' ').toLowerCase()}, so it can no longer be cancelled.`,
        status,
      },
    };
  }
  order.cancelled_at = new Date().toISOString();
  order.cancellation_reason = reason || 'user_request';
  return { order_id: order.id, status: 'CANCELLED', cancelled_at: order.cancelled_at, refund: order.totals.total };
}

export function listOrders(user) {
  return (user.orders || []).map((o) => {
    const status = statusAt(o, Date.now());
    return {
      order_id: o.id,
      restaurant: o.restaurant_name,
      status: o.cancelled_at ? 'CANCELLED' : status.status,
      total: o.totals.total,
      placed_at: o.placed_at,
      items: o.items.map((i) => `${i.qty}x ${i.name}`),
    };
  });
}

// "Your usual from Meghana's?" - derived from real order history, not invented.
export function usualOrder(user) {
  const history = user.order_history || [];
  if (!history.length) return null;
  const counts = new Map();
  for (const entry of history) {
    const key = entry.restaurant_id;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const [topRestaurant] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  const latest = history.find((h) => h.restaurant_id === topRestaurant);
  return {
    restaurant_id: topRestaurant,
    restaurant_name: latest.restaurant_name,
    items: latest.items,
    total: latest.total,
    times_ordered: counts.get(topRestaurant),
  };
}
