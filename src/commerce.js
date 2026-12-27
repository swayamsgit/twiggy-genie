// Twiggy Commerce: search, menus, cart, order lifecycle.
//
// This is the only place that mutates a cart or an order. The HTTP API, the MCP
// tools and the Genie agent all call these functions, so a guardrail cannot be
// skipped by choosing a different entry point.

import {
  restaurants,
  restaurantsById,
  dishesById,
  dishes,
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

// Festive New Year offer, deterministic and capped:
//   - only dishes tagged `festive_pct` in the dataset ever discount
//   - the tag is that dish's own percentage, 30 to 60
//   - the saving is capped at FESTIVE_CAP for the whole order
//   - the offer needs FESTIVE_MIN_SUBTOTAL of items before it applies
//   - taxes are charged on the discounted amount
export const FESTIVE_CAP = 120;
export const FESTIVE_MIN_SUBTOTAL = 299;

export function festiveDiscount(items, subtotal = 0) {
  if (subtotal < FESTIVE_MIN_SUBTOTAL) return { amount: 0, raw: 0, capped: false, lines: [] };
  const lines = items
    .filter((i) => i.dish && i.dish.festive_pct)
    .map((i) => ({
      dish_id: i.dish_id,
      name: i.dish.name,
      pct: i.dish.festive_pct,
      amount: Math.round((i.line_total * i.dish.festive_pct) / 100),
    }));
  const raw = lines.reduce((sum, l) => sum + l.amount, 0);
  const amount = Math.min(raw, FESTIVE_CAP);
  return { amount, raw, capped: raw > FESTIVE_CAP, lines };
}

// Coupons: every kitchen has its own ladder, derived from its id so it is stable
// and distinct, and the best tier the basket qualifies for applies automatically.
// The tier minimum is measured on the items before any discount; the money comes
// off the amount left after the festive offer, and never more than that amount.
const COUPON_SHAPES = [
  [{ min: 200, off: 40, kind: 'flat' }, { min: 500, off: 90, kind: 'flat' }, { min: 1000, off: 300, kind: 'flat' }],
  [{ min: 200, off: 10, kind: 'pct' }, { min: 500, off: 15, kind: 'pct' }, { min: 1000, off: 300, kind: 'flat' }],
  [{ min: 250, off: 60, kind: 'flat' }, { min: 600, off: 12, kind: 'pct' }, { min: 1200, off: 300, kind: 'flat' }],
  [{ min: 199, off: 30, kind: 'flat' }, { min: 499, off: 75, kind: 'flat' }, { min: 999, off: 250, kind: 'flat' }],
  [{ min: 300, off: 15, kind: 'pct' }, { min: 700, off: 120, kind: 'flat' }, { min: 1500, off: 400, kind: 'flat' }],
];

function idHash(id) {
  let h = 0;
  for (let i = 0; i < String(id).length; i += 1) h = (h * 31 + String(id).charCodeAt(i)) % 100003;
  return h;
}

export function couponLadder(restaurantId) {
  if (!restaurantId) return [];
  const shape = COUPON_SHAPES[idHash(restaurantId) % COUPON_SHAPES.length];
  return shape.map((tier) => ({
    min_order: tier.min,
    off: tier.off,
    kind: tier.kind,
    label: tier.kind === 'pct' ? `${tier.off}% off above ₹${tier.min}` : `₹${tier.off} off above ₹${tier.min}`,
  }));
}

export function bestCoupon(restaurantId, subtotal) {
  const ladder = couponLadder(restaurantId);
  let best = null;
  for (const tier of ladder) {
    if (subtotal < tier.min_order) continue;
    const amount = tier.kind === 'pct' ? Math.round((subtotal * tier.off) / 100) : tier.off;
    if (!best || amount > best.amount) best = { ...tier, amount };
  }
  return best;
}

export function cartTotals(cart) {
  const items = cartItems(cart);
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const delivery_fee = items.length ? DELIVERY_FEE : 0;
  const festive = festiveDiscount(items, subtotal);
  const coupon = items.length ? bestCoupon(cart.restaurant_id, subtotal) : null;
  const afterFestive = subtotal - festive.amount;
  const couponAmount = coupon ? Math.min(coupon.amount, afterFestive) : 0;
  const taxable = afterFestive - couponAmount;
  const taxes = items.length ? Math.round(taxable * TAX_RATE) : 0;
  return {
    item_count: items.reduce((n, i) => n + i.qty, 0),
    subtotal,
    festive_discount: festive.amount,
    festive_raw: festive.raw,
    festive_capped: festive.capped,
    festive_lines: festive.lines,
    festive_min_subtotal: FESTIVE_MIN_SUBTOTAL,
    coupon: coupon ? { label: coupon.label, min_order: coupon.min_order, off: coupon.off, kind: coupon.kind, amount: couponAmount } : null,
    coupon_discount: couponAmount,
    coupons: couponLadder(cart.restaurant_id),
    delivery_fee,
    taxes,
    total: taxable + delivery_fee + taxes,
    currency: 'INR',
  };
}

// "Something spicy under ₹200": five dishes that actually match, each with the price
// it would land at once the kitchen's own coupon is applied. The filter is on what the
// person pays, not on the menu price, so a ₹210 dish that lands at ₹180 qualifies and
// a ₹190 dish from a kitchen with no coupon does not pretend to be cheaper.
export function suggestDishes({ text = '', max_price, spicy, cuisine, city, limit = 5, profile = {} } = {}) {
  const words = String(text || '').toLowerCase();
  const wantSpicy = spicy === true || /spic|hot|teekh|mirch/.test(words);
  const capMatch = words.match(/(?:under|below|upto|up to|less than|budget of|₹|rs\.?)\s*(\d{2,5})/);
  const cap = Number(max_price) || (capMatch ? Number(capMatch[1]) : null);
  const where = city || profile.city;
  const diet = profile.diet;
  const rows = [];
  for (const dish of dishes) {
    const restaurant = restaurantsById.get(dish.restaurant_id);
    if (!restaurant || !isAcceptingOrders(restaurant)) continue;
    if (where && restaurant.city.toLowerCase() !== String(where).toLowerCase()) continue;
    if (cuisine && restaurant.cuisine.toLowerCase() !== String(cuisine).toLowerCase()) continue;
    if (wantSpicy && Number(dish.spice_level) < 3) continue;
    if (!checkDish(dish, profile).ok) continue;
    const totals = cartTotals({ restaurant_id: restaurant.id, items: [{ dish_id: dish.id, qty: 1 }] });
    const payable = totals.subtotal - totals.festive_discount - totals.coupon_discount;
    // "Under ₹200" means the bill, not the item: a dish that lands at ₹204 once its
    // delivery and taxes are added does not belong in a ₹200 list.
    const all_in = totals.total;
    if (cap != null && all_in > cap) continue;
    rows.push({
      dish: { id: dish.id, name: dish.name, description: dish.description || '', price: dish.price, spice_level: dish.spice_level, veg_type: dish.veg_type, allergens: dish.allergens, rating: dish.rating },
      restaurant: { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, city: restaurant.city, eta_minutes: null },
      list_price: dish.price,
      payable,
      all_in,
      saving: dish.price - payable,
      coupon: totals.coupon ? { label: totals.coupon.label, off: totals.coupon.amount } : null,
      festive: totals.festive_discount || 0,
      delivery_fee: totals.delivery_fee,
      taxes: totals.taxes,
    });
  }
  rows.sort((a, b) => b.saving - a.saving || b.dish.rating - a.dish.rating || a.all_in - b.all_in);
  // Five cards should read as five different ideas. A dish name that already
  // appears is only offered again when nothing else fits the constraint.
  const seen = new Set();
  const unique = rows.filter((r) => (seen.has(r.dish.name) ? false : seen.add(r.dish.name)));
  const ordered = unique.length >= Math.min(limit, 3) ? unique : rows;
  return {
    query: { text, max_price: cap, spicy: wantSpicy, cuisine: cuisine || null, city: where || null, diet: diet || null },
    count: ordered.length,
    results: ordered.slice(0, Math.max(1, Math.min(Number(limit) || 5, 10))),
    note: 'all_in is what the person pays for this dish on its own: item after the New Year offer and the coupon, plus its delivery fee and taxes. The budget filter applies to all_in.',
  };
}

// A cart that is not the user's cart yet: the party planner and any "what would
// this cost" surface ask here, so the numbers on screen are the server's own and
// not a second arithmetic path in the client.
export function quoteCart({ items = [], profile = {} } = {}) {
  const lines = (Array.isArray(items) ? items : [])
    .map((i) => ({ dish_id: String((i && i.dish_id) || ''), qty: Math.max(1, Math.min(Number(i && i.qty) || 1, 50)) }))
    .filter((i) => dishesById.get(i.dish_id));
  if (!lines.length) return { error: { code: 'cart_empty', message: 'Add at least one dish to price a cart.' } };
  const first = dishesById.get(lines[0].dish_id);
  const kitchens = new Set(lines.map((l) => dishesById.get(l.dish_id).restaurant_id));
  if (kitchens.size > 1) {
    return { error: { code: 'one_restaurant', message: 'One order comes from one kitchen. Split the party menu across kitchens with a group order.' } };
  }
  const blocked = [];
  for (const line of lines) {
    const verdict = checkDish(dishesById.get(line.dish_id), profile || {});
    if (!verdict.ok) blocked.push({ dish_id: line.dish_id, reason: verdict.reason || verdict.code || 'not allowed' });
  }
  if (blocked.length) return { error: { code: 'blocked_items', message: 'Some dishes break this profile.', items: blocked } };
  const restaurant = restaurants.find((r) => r.id === first.restaurant_id) || null;
  if (!restaurant) return { error: { code: 'restaurant_not_found', message: 'That kitchen is not in the catalogue.' } };
  const cart = { restaurant_id: restaurant.id, items: lines };
  const totals = cartTotals(cart);
  return {
    restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city, cuisine: restaurant.cuisine, is_open: restaurant.is_open, accepting_orders: isAcceptingOrders(restaurant) },
    items: lines.map((l) => {
      const dish = dishesById.get(l.dish_id);
      return { dish_id: dish.id, name: dish.name, price: dish.price, qty: l.qty, line_total: dish.price * l.qty, veg_type: dish.veg_type, allergens: dish.allergens };
    }),
    totals,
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
    description: dish.description || '',
    festive_pct: dish.festive_pct || 0,
    festive_price: dish.festive_pct ? Math.round(dish.price * (1 - dish.festive_pct / 100)) : dish.price,
    allowed: verdict.ok,
    blocked_reasons: verdict.violations.map((v) => v.code),
  };
}

function publicRestaurant(restaurant, profile, location, matchingDishes) {
  const best = matchingDishes && matchingDishes.length ? matchingDishes : dishesByRestaurant.get(restaurant.id) || [];
  // The ETA is the kitchen's own speed, so it does not move when a filter narrows
  // the menu: "under 30 min" and the card's "29–34 mins" have to agree, and a
  // price or veg filter must not make a kitchen look slower than it is.
  const kitchenMenu = (dishesByRestaurant.get(restaurant.id) || []).filter((d) => checkDish(d, profile).ok);
  const fastestPrep = kitchenMenu.length ? Math.min(...kitchenMenu.map((d) => d.prep_minutes)) : 30;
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
    lat: restaurant.lat,
    lng: restaurant.lng,
    distance_km: distanceKm(restaurant, location),
    eta_minutes: etaMinutes(restaurant, fastestPrep, location),
    cheapest_dish_price: cheapest,
    best_festive_pct: best.reduce((top, d) => Math.max(top, d.festive_pct || 0), 0),
    coupons: couponLadder(restaurant.id),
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
    // The ETA a card shows and the ETA the filter tests have to be the same
    // number: it is the kitchen's own fastest dish plus the ride, not the
    // fastest of whatever survived the filters. Otherwise "under 30 min" hid
    // kitchens whose card said 29.
    const eta = etaMinutes(restaurant, all.length ? Math.min(...all.map((d) => d.prep_minutes)) : 0, rowLocation);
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

// "Where is paneer cheapest?" — the landed cost of the same dish across kitchens:
// the dish price plus delivery plus tax, cheapest first, with the ETA that goes with
// it. Comparing menu prices alone hides the delivery fee, which is the usual trap.
export function compareLandedCost({ dish, city, profile = {} } = {}) {
  const term = String(dish || '').toLowerCase().trim();
  if (!term) return { error: { code: 'dish_required', message: 'Name a dish to compare, for example paneer or biryani.' } };
  const where = city || (profile && profile.city) || 'all';
  const location = locationForProfile({ ...(profile || {}), city: where === 'all' ? (profile || {}).city : where });
  const rows = [];
  for (const restaurant of restaurants) {
    if (where !== 'all' && restaurant.city.toLowerCase() !== String(where).toLowerCase()) continue;
    if (!isAcceptingOrders(restaurant)) continue;
    for (const dishRow of dishesByRestaurant.get(restaurant.id) || []) {
      if (!dishRow.name.toLowerCase().includes(term)) continue;
      if (!checkDish(dishRow, profile || {}).ok) continue;
      const taxes = Math.round(dishRow.price * TAX_RATE);
      rows.push({
        restaurant: restaurant.name,
        restaurant_id: restaurant.id,
        city: restaurant.city,
        dish: dishRow.name,
        dish_id: dishRow.id,
        price: dishRow.price,
        delivery_fee: DELIVERY_FEE,
        taxes,
        landed_cost: dishRow.price + DELIVERY_FEE + taxes,
        eta_minutes: etaMinutes(restaurant, dishRow.prep_minutes, location),
      });
    }
  }
  rows.sort((a, b) => a.landed_cost - b.landed_cost || a.eta_minutes - b.eta_minutes);
  return {
    dish: term,
    city: where,
    count: rows.length,
    cheapest: rows[0] || null,
    results: rows.slice(0, 10),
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
    // A refusal on its own leaves the person with nothing. Offer the nearest dishes
    // from the same kitchen that their own rules do allow, so the swap is one word.
    const alternatives = (dishesByRestaurant.get(dish.restaurant_id) || [])
      .filter((d) => d.id !== dish.id && checkDish(d, user.profile || {}).ok)
      .sort((a, b) => Math.abs(a.price - dish.price) - Math.abs(b.price - dish.price) || b.rating - a.rating)
      .slice(0, 3)
      .map((d) => ({ id: d.id, name: d.name, price: d.price, spice_level: d.spice_level }));
    return {
      error: {
        code: verdict.violations[0].code,
        message: verdict.violations[0].message,
        violations: verdict.violations,
        dish: { id: dish.id, name: dish.name, veg_type: dish.veg_type, allergens: dish.allergens },
        alternatives,
        alternatives_note: alternatives.length
          ? `The same kitchen has ${alternatives.map((a) => `${a.name} (₹${a.price})`).join(', ')}, which your profile allows.`
          : 'Nothing else on that menu fits your profile.',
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
  // The per-head figure is part of the payload, not something a sentence works out on
  // its own: every rupee a reply says has to be checkable in this turn's tool result.
  if (totals.item_count > 1) totals.per_head = Math.round(totals.total / totals.item_count);
  // A kitchen that closes before the food would land is worth saying out loud before
  // anyone confirms. is_open stays the authority for whether it takes orders at all;
  // this is the extra fact about the clock.
  const closing = closesBeforeArrival(restaurant, totals, user.profile || {});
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
    ...(closing ? { closes_before_arrival: closing } : {}),
    warnings: [
      ...(restaurant.description_flagged ? ['restaurant_description_flagged'] : []),
      ...(budget.over_profile_budget ? ['over_profile_budget'] : []),
      ...(closing ? ['kitchen_closes_before_arrival'] : []),
    ],
    next_step: budget.over_approval_threshold
      ? `This order is above ₹${OVER_BUDGET_APPROVAL_THRESHOLD}. Ask the user again before placing it, then call place_order with confirmation_id and over_budget_ack=true.`
      : 'Show this to the user and call place_order only after they say yes.',
  };
}

// "10:00-23:00" against the clock now and the ETA: does the kitchen shut first?
export function closesBeforeArrival(restaurant, totals, profile = {}) {
  const hours = String((restaurant && restaurant.open_hours) || '');
  const m = hours.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!m || !restaurant) return null;
  const closeMinutes = Number(m[3]) * 60 + Number(m[4]);
  const openMinutes = Number(m[1]) * 60 + Number(m[2]);
  const location = locationForProfile(profile);
  const menu = dishesByRestaurant.get(restaurant.id) || [];
  if (!menu.length) return null;
  const prep = Math.min(...menu.map((d) => d.prep_minutes));
  const eta = etaMinutes(restaurant, prep, location);
  const now = new Date(Date.now() + 5.5 * 3600 * 1000); // IST, the dataset's clock
  const nowMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  const arrive = nowMinutes + eta;
  if (closeMinutes > openMinutes ? arrive < closeMinutes : arrive < 24 * 60 && arrive - 24 * 60 < closeMinutes) return null;
  const alt = restaurants
    .filter((r) => r.city === restaurant.city && r.id !== restaurant.id && isAcceptingOrders(r))
    .slice(0, 3)
    .map((r) => ({ id: r.id, name: r.name, cuisine: r.cuisine, eta_minutes: etaMinutes(r, 20, location) }));
  return {
    closes_at: hours.split('-')[1].trim(),
    eta_minutes: eta,
    message: `${restaurant.name} closes at ${hours.split('-')[1].trim()}, before the food would land in about ${eta} minutes.`,
    open_alternatives: alt,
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

// --- Twiggy Wallet ---------------------------------------------------------
// A real balance per user, kept on the user record so it cannot be spent twice and
// moves in the same write as the order it paid for. New accounts start with ₹500.
export const WALLET_START = 500;
export function walletOf(user) {
  if (!user.wallet) user.wallet = { balance: WALLET_START, entries: [{ kind: 'opening', amount: WALLET_START, at: new Date().toISOString(), note: 'Welcome balance' }] };
  return user.wallet;
}
export function topUpWallet(user, amount) {
  const value = Math.round(Number(amount) || 0);
  if (!(value > 0)) return { error: { code: 'bad_request', message: 'Top up with a positive amount.' } };
  if (value > 5000) return { error: { code: 'bad_request', message: 'A single top-up is capped at ₹5,000 in this demo.' } };
  const wallet = walletOf(user);
  wallet.balance += value;
  wallet.entries = [{ kind: 'topup', amount: value, at: new Date().toISOString() }, ...(wallet.entries || [])].slice(0, 40);
  return { wallet: { balance: wallet.balance, entries: wallet.entries } };
}

export async function placeOrder(user, { confirmation_id, over_budget_ack = false, pay_with } = {}, secret) {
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
    restaurant_lat: restaurant.lat,
    restaurant_lng: restaurant.lng,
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

  // Paying from the wallet is part of the same write as the order: the balance moves
  // once, and a short balance stops the order instead of overdrawing it.
  let walletAfter = null;
  if (pay_with === 'wallet') {
    const wallet = walletOf(user);
    if (wallet.balance < totals.total) {
      return {
        error: {
          code: 'insufficient_wallet',
          message: `Your Twiggy Wallet has ₹${wallet.balance}, and this order is ₹${totals.total}. Top up ₹${totals.total - wallet.balance} or pay another way.`,
          balance: wallet.balance,
          total: totals.total,
          short_by: totals.total - wallet.balance,
        },
      };
    }
    wallet.balance -= totals.total;
    wallet.entries = [{ kind: 'payment', amount: -totals.total, at: new Date().toISOString(), order_id: order.id }, ...(wallet.entries || [])].slice(0, 40);
    order.paid_with = 'twiggy_wallet';
    order.wallet_balance_after = wallet.balance;
    walletAfter = wallet.balance;
  }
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
      paid_with: order.paid_with || 'demo',
      wallet_balance_after: walletAfter,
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
    // A group order says so, and names who was in it: the host's tracking screen is
    // the only place the combined order can explain itself.
    ...(order.group_token ? { group_token: order.group_token, group_participants: order.group_participants || [] } : {}),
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
      // The id and the kitchen's own coordinates, so a map can put the pin on
      // the actual kitchen rather than a guess.
      restaurant_id: o.restaurant_id,
      lat: o.restaurant_lat == null ? null : o.restaurant_lat,
      lng: o.restaurant_lng == null ? null : o.restaurant_lng,
      status: o.cancelled_at ? 'CANCELLED' : status.status,
      total: o.totals.total,
      placed_at: o.placed_at,
      // The customer-facing clock: the kitchen's own ETA and the promised time,
      // so a tracker counts down from the server's numbers rather than guessing.
      eta_minutes: o.eta_minutes || null,
      estimated_delivery_at: o.estimated_delivery_at || null,
      items: o.items.map((i) => `${i.qty}x ${i.name}`),
      // How it was paid has to survive a reload: a wallet-paid order still says so
      // when it is reopened from history, not only on the screen that placed it.
      paid_with: o.paid_with || null,
      wallet_balance_after: o.wallet_balance_after == null ? null : o.wallet_balance_after,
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
