// The eight MCP tools, plus two small helpers, defined once and used by both the
// MCP server and the Genie agent. One definition means the agent cannot bypass a
// guardrail the MCP client is held to.

import {
  searchRestaurants,
  getMenu,
  addToCart,
  setCartQty,
  removeFromCart,
  viewCart,
  previewOrder,
  placeOrder,
  trackOrder,
  cancelOrder,
  listOrders,
  usualOrder,
} from './commerce.js';
import { normaliseDiet, normaliseAllergens } from './guardrails.js';

const num = (description) => ({ type: 'number', description });
const str = (description) => ({ type: 'string', description });
const int = (description) => ({ type: 'integer', description });

const TOOL_DEFS_RAW = [
  {
    name: 'search_restaurants',
    title: 'Search restaurants',
    description:
      'Find restaurants that can deliver to the user right now. Results are already filtered to dishes the user can eat (their diet and allergens), so every restaurant returned has at least one safe dish. ETA is prep time plus distance-based travel time.',
    inputSchema: {
      type: 'object',
      properties: {
        city: str('City to search in. Defaults to the city on the user profile.'),
        cuisine: str('Cuisine filter, e.g. Biryani, South Indian, Chinese, Street Food, North Indian, Seafood, Healthy, Desserts.'),
        veg: { type: 'boolean', description: 'Only restaurants with vegetarian dishes.' },
        max_price: int('Only restaurants with at least one safe dish at or below this price in rupees.'),
        max_eta_minutes: int('Only restaurants that can arrive within this many minutes.'),
        min_rating: num('Minimum restaurant rating, 0 to 5.'),
        query: str('Free-text match on restaurant name, cuisine or city.'),
        limit: int('Maximum results, default 10, max 25.'),
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_menu',
    title: 'Get a restaurant menu',
    description:
      'Full menu for one restaurant with prices, prep time, spice level, allergens, and whether each dish is allowed for this user (allowed=false means diet or allergen conflict, and it cannot be added to the cart).',
    inputSchema: {
      type: 'object',
      properties: { restaurant_id: str('Restaurant id, for example R001.') },
      required: ['restaurant_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'add_to_cart',
    title: 'Add a dish to the cart',
    description:
      'Add a dish to the cart. Rejected in code if the dish breaks the user diet or contains one of their allergens. A cart can only hold dishes from one restaurant; pass replace_cart=true to start over with a different restaurant.',
    inputSchema: {
      type: 'object',
      properties: {
        dish_id: str('Dish id, for example D0001.'),
        qty: int('Quantity, default 1, max 50.'),
        replace_cart: { type: 'boolean', description: 'Empty the cart first if it belongs to another restaurant.' },
      },
      required: ['dish_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'view_cart',
    title: 'View the cart',
    description: 'Current cart with line items, totals, and the delivery ETA for the cart restaurant.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'preview_order',
    title: 'Preview the order',
    description:
      'Validate the cart and mint a confirmation id: items, totals, ETA, address, and any warnings. The confirmation id is single use, expires in ten minutes, and is bound to this exact cart. Show the preview to the user and only place the order after they say yes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'place_order',
    title: 'Place the order',
    description:
      'Place the order. Requires a confirmation_id from preview_order for the same, unchanged cart. Orders above ₹2000 also need over_budget_ack=true, and only after the user has explicitly agreed to the higher total.',
    inputSchema: {
      type: 'object',
      properties: {
        confirmation_id: str('The confirmation id returned by preview_order.'),
        over_budget_ack: { type: 'boolean', description: 'Set true only when the user has explicitly agreed to a total above ₹2000.' },
      },
      required: ['confirmation_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'track_order',
    title: 'Track an order',
    description: 'Live status of an order: PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY or DELIVERED, with the full timeline and the next transition.',
    inputSchema: {
      type: 'object',
      properties: { order_id: str('Order id, for example ord_abc123.') },
      required: ['order_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'cancel_order',
    title: 'Cancel an order',
    description: 'Cancel an order. Only possible before it goes out for delivery.',
    inputSchema: {
      type: 'object',
      properties: {
        order_id: str('Order id to cancel.'),
        reason: str('Optional reason recorded on the order.'),
      },
      required: ['order_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_profile',
    title: 'Get the user profile',
    description: 'The signed-in user profile: name, delivery address, city, diet, allergens and default budget, plus their past orders.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_usual_order',
    title: 'Get the usual order',
    description: 'What this user orders most often, derived from their real order history. Empty if they have never ordered.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

// Every tool declares the shape it returns as well as the shape it accepts, so a
// client can validate a result instead of guessing from prose. The server already
// sends structuredContent on success, which is what an outputSchema requires.
const S = { type: 'string' };
const N = { type: 'number' };
const B = { type: 'boolean' };
const A = { type: 'array', items: {} };
const O = { type: 'object', additionalProperties: true };
const out = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: true });
const OUTPUT_SCHEMAS = {
  search_restaurants: out({ city: S, diet: S, allergens: A, count: N, results: A }, ['count', 'results']),
  get_menu: out({ restaurant: O, dishes: A, blocked: A, categories: A }, ['restaurant', 'dishes']),
  add_to_cart: out({ cart: O, added: O, warnings: A, replaced_cart_from: S }, ['cart']),
  view_cart: out({ cart: O }, ['cart']),
  preview_order: out({ confirmation_id: S, expires_at: S, totals: O, items: A, eta_minutes: N, warnings: A, next_step: S, restaurant: O, budget: O, address: S }, ['confirmation_id', 'totals']),
  place_order: out({ order: O, receipt: O }, ['order']),
  track_order: out({ order: O, status: S, timeline: A, eta_minutes: N, can_cancel: B }, ['order', 'status']),
  cancel_order: out({ order: O, refund: O, cancelled_at: S }, ['order']),
  get_profile: out({ profile: O, diet: S, allergens: A, orders: A }, ['profile']),
  get_usual_order: out({ usual: O, has_history: B }, ['has_history']),
};
export const TOOL_DEFS = TOOL_DEFS_RAW.map((tool) => ({ ...tool, outputSchema: OUTPUT_SCHEMAS[tool.name] }));

// A tool result is { ok, data } or { ok:false, error }.
export async function callTool(name, args, ctx) {
  const { user, secret } = ctx;
  const a = args && typeof args === 'object' ? args : {};
  try {
    switch (name) {
      case 'search_restaurants': {
        const result = searchRestaurants(
          {
            city: a.city,
            cuisine: a.cuisine,
            veg: a.veg,
            max_price: a.max_price,
            max_eta_minutes: a.max_eta_minutes,
            min_rating: a.min_rating,
            query: a.query,
            limit: a.limit,
          },
          user.profile || {},
        );
        return { ok: true, data: result };
      }
      case 'get_menu': {
        const result = getMenu(a.restaurant_id, user.profile || {});
        if (result.error) return { ok: false, error: result.error };
        return { ok: true, data: result };
      }
      case 'add_to_cart': {
        const before = JSON.parse(JSON.stringify(user.cart || { items: [] }));
        const hadOtherRestaurant = (user.cart && user.cart.items && user.cart.items.length)
          ? user.cart.restaurant_id : null;
        const result = addToCart(user, { dish_id: a.dish_id, qty: a.qty, replace_cart: a.replace_cart });
        if (result.ok && hadOtherRestaurant && hadOtherRestaurant !== result.cart.restaurant.id) {
          result.data = result.data || {};
          result.data.replaced_cart_from = hadOtherRestaurant;
        }
        if (result.error) return { ok: false, error: result.error };
        // A budget the user stated in this request is a ceiling on the whole order,
        // so a dish that pushes the cart past it is put straight back.
        const cap = Number(ctx.budget_cap) || 0;
        if (cap && result.cart.totals.total > cap) {
          user.cart = before;
          return {
            ok: false,
            error: {
              code: 'over_request_budget',
              message: `Adding ${a.dish_id} takes the order to ₹${result.cart.totals.total}, above the ₹${cap} the user asked for. Pick something cheaper or fewer items.`,
              cap,
              would_be: result.cart.totals.total,
            },
          };
        }
        return { ok: true, data: result };
      }
      case 'view_cart':
        return { ok: true, data: { cart: viewCart(user) } };
      case 'preview_order': {
        const result = await previewOrder(user, secret, { budgetCap: ctx.budget_cap });
        if (result.error) return { ok: false, error: result.error };
        ctx.session && (ctx.session.lastPreview = { confirmation_id: result.confirmation_id, total: result.totals.total, at: Date.now() });
        return { ok: true, data: result };
      }
      case 'place_order': {
        const result = await placeOrder(user, { confirmation_id: a.confirmation_id, over_budget_ack: a.over_budget_ack }, secret);
        if (result.error) return { ok: false, error: result.error };
        if (ctx.session) ctx.session.lastPreview = null;
        return { ok: true, data: result };
      }
      case 'track_order': {
        const result = trackOrder(user, a.order_id);
        if (result.error) return { ok: false, error: result.error };
        return { ok: true, data: result };
      }
      case 'cancel_order': {
        const result = cancelOrder(user, a.order_id, a.reason);
        if (result.error) return { ok: false, error: result.error };
        return { ok: true, data: result };
      }
      case 'get_profile':
        return {
          ok: true,
          data: {
            profile: user.profile,
            orders: listOrders(user),
            diet: normaliseDiet(user.profile && user.profile.diet),
            allergens: normaliseAllergens(user.profile && user.profile.allergens),
          },
        };
      case 'get_usual_order': {
        const usual = usualOrder(user);
        return { ok: true, data: { usual, has_history: Boolean(usual) } };
      }
      case 'set_cart_qty': {
        const result = setCartQty(user, { dish_id: a.dish_id, qty: a.qty });
        if (result.error) return { ok: false, error: result.error };
        return { ok: true, data: result };
      }
      case 'remove_from_cart': {
        const result = removeFromCart(user, { dish_id: a.dish_id });
        if (result.error) return { ok: false, error: result.error };
        return { ok: true, data: result };
      }
      default:
        return { ok: false, error: { code: 'unknown_tool', message: `No tool named ${name}.` } };
    }
  } catch (err) {
    return { ok: false, error: { code: 'tool_failed', message: String(err && err.message ? err.message : err) } };
  }
}

// Compact one-line summary of a tool result, used for the readable tool trace.
export function summariseResult(name, result) {
  if (!result.ok) return `blocked: ${result.error.code}`;
  const d = result.data || {};
  switch (name) {
    case 'search_restaurants':
      return `${d.count} restaurants`;
    case 'get_menu':
      return `${d.dish_count} dishes, ${d.allowed_count} for you`;
    case 'add_to_cart': {
      const base = `${d.cart.totals.item_count} in cart, ₹${d.cart.totals.total}`;
      return d.replaced_cart_from ? `${base} (replaced the cart from ${d.replaced_cart_from})` : base;
    }
    case 'view_cart':
      return `${d.cart.totals.item_count} items, ₹${d.cart.totals.total}`;
    case 'preview_order':
      return `₹${d.totals.total}, ${d.eta_minutes} min`;
    case 'place_order':
      return `${d.order.id} placed`;
    case 'track_order':
      return d.status;
    case 'cancel_order':
      return 'cancelled';
    default:
      return 'ok';
  }
}
