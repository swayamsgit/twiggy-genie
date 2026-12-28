// Public API contract. One manifest drives the OpenAPI document at
// /api/openapi.json and the human page at /api/docs, so the two cannot drift
// from each other. A test (test/app.test.mjs, "contract covers every route")
// parses the router in src/index.js and fails if a live route is missing here,
// or if this manifest names a route the router does not serve.
//
// Field shorthands keep the manifest readable:
//   'str' | 'str!' (required) | 'int' | 'num' | 'bool' | 'obj' | 'arr' | 'str[]'

export const ERROR_CODES = {
  unauthorized: [401, 'No bearer token, or the token is invalid or expired. Mint one at POST /api/token.'],
  invalid_token: [401, 'The token signature did not verify. Mint a new one.'],
  invalid_credentials: [401, 'Email or password is wrong.'],
  method_not_allowed: [405, 'That path exists but not for this method.'],
  already_account: [409, 'That session is already an email account, so there is nothing to convert.'],
  email_taken: [409, 'That email already has an account. Sign in instead.'],
  invalid_email: [400, 'Email is missing or malformed.'],
  weak_password: [400, 'Password is shorter than 6 characters.'],
  bad_request: [400, 'Body is not JSON, or a required field is missing.'],
  payload_too_large: [413, 'Body over 64 KB, or over 4 MB on the speech upload path.'],
  message_too_long: [400, 'Chat message over 2000 characters.'],
  rate_limited: [429, 'Too many requests. Honour the retry-after header and back off.'],
  not_found: [404, 'No route for that method and path.'],
  restaurant_not_found: [404, 'Unknown restaurant id.'],
  dish_not_found: [404, 'Unknown dish id.'],
  voice_provider_unavailable: [503, 'Gnani speech is not configured on this deployment; use the browser speech APIs.'],
  voice_provider_failed: [502, 'Gnani speech returned an error or timed out.'],
  city_mismatch: [409, 'That kitchen is in another city. We deliver inside one city only.'],
  not_in_cart: [404, 'That dish is not in the cart.'],
  empty_cart: [409, 'Nothing to preview or order.'],
  restaurant_closed: [409, 'The kitchen is outside its delivery hours right now.'],
  cart_restaurant_mismatch: [409, 'One cart holds one restaurant. Clear or replace the cart first.'],
  cart_changed: [409, 'Cart changed since the preview. Preview again.'],
  total_changed: [409, 'Total moved since the preview. Preview again.'],
  guardrail_violation: [409, 'A diet or allergen rule blocked that dish. The message names the rule.'],
  allergen_conflict: [409, 'Dish contains a declared allergen.'],
  diet_conflict: [409, 'Dish is not compatible with the declared diet.'],
  over_budget_approval_required: [409, 'Total is over the profile budget. Re-send with over_budget_ack: true.'],
  insufficient_wallet: [409, 'The wallet balance is below this order total. Top up or pay another way.'],
  confirmation_required: [409, 'Place needs a confirmation_id from /api/orders/preview.'],
  confirmation_expired: [409, 'The confirmation is older than its window. Preview again.'],
  confirmation_used: [409, 'That confirmation already placed an order.'],
  confirmation_user_mismatch: [403, 'The confirmation belongs to another user.'],
  invalid_confirmation: [409, 'The confirmation token did not verify.'],
  user_confirmation_missing: [409, 'The agent needs the user to say yes before placing.'],
  order_not_found: [404, 'Unknown order id for this user.'],
  too_late_to_cancel: [409, 'The order is already out for delivery.'],
  already_cancelled: [409, 'The order was already cancelled.'],
  group_not_found: [404, 'Unknown group token, or it is not yours.'],
  group_locked: [409, 'The host has placed this group order, so it is closed to new dishes and to a second placement.'],
  group_expired: [409, 'The group order passed its two-hour window. Ask the host to start a new one.'],
  group_full: [409, 'The group already has the maximum number of people, or too many lines.'],
  participant_unknown: [409, 'That person has not joined this group order yet.'],
  not_in_group: [409, 'That dish is not in this group order.'],
  empty_group: [409, 'Nobody has added a dish to the group order yet.'],
  name_required: [400, 'A guest must give a name so their dishes carry it.'],
  dish_required: [400, 'Name a dish to compare, for example paneer or biryani.'],
  cart_empty: [409, 'Add at least one dish before asking for a price.'],
  one_restaurant: [409, 'One order comes from one kitchen; use a group order to span kitchens.'],
  blocked_items: [409, 'A diet or allergen rule blocks one of these dishes for this profile.'],

  vote_limit: [409, 'Three votes each is the limit.'],
  no_votes: [409, 'Nobody has voted in this group yet.'],
  group_restaurant_mismatch: [409, 'One group order comes from one kitchen; a dish from another kitchen is refused.'],
  session_conflict: [403, 'That chat session belongs to another user.'],
  over_request_budget: [429, 'This request would exceed the per-user request budget.'],
  agent_failed: [500, 'The model or planner failed. The turn is safe to retry.'],
  output_scrubbed: [500, 'Model output failed the safety scrub and was withheld.'],
  reply_regrounded: [200, 'The model stated a price, ETA or count its tools never returned, so the reply was replaced with a line built from the tool results.'],
  cart_cleared_for_diet: [200, 'A diet stated in this message conflicts with the standing cart, so the cart was emptied rather than answered with something the user cannot eat.'],
  reply_relanguaged: [200, 'The reply drifted out of the language the user wrote in, so it was rewritten in that language before it was shown.'],
  no_food_request: [409, 'The message does not ask for food, so adding to the cart was refused.'],
  duplicate_line: [409, 'That dish is already in the cart from this turn; change the quantity instead of adding it again.'],
  basket_locked_for_confirmation: [409, 'The user is confirming the basket they were shown, so a tool that would change it was refused.'],
  order_already_placed: [409, 'This turn already placed an order, so a tool that would start a new basket was refused.'],
  order_total_added: [200, 'The confirmation did not state the total that was charged, so the reply was rebuilt with it.'],
  server_misconfigured: [500, 'A required secret is missing on the server.'],
  tool_failed: [500, 'An MCP tool call failed.'],
  unknown_tool: [400, 'No MCP tool by that name.'],
  internal_error: [500, 'Unexpected failure. Retry, then report the request_id.'],
};

const auth = { none: 'none', bearer: 'bearer', optional: 'optional' };

export const ROUTES = [
  { method: 'GET', path: '/api/health', auth: auth.none, summary: 'Liveness plus dataset and tool counts.', returns: '{ ok, token_secret_configured, service, restaurants, dishes, tools[], mcp, time }', shape: ['dishes', 'mcp', 'ok', 'restaurants', 'service', 'time', 'token_secret_configured', 'tools'] },
  { method: 'GET', path: '/api/ready', auth: auth.none, summary: 'Readiness with per-dependency status. 503 when not ready.', returns: '{ ready, dependencies{store,kv,write_probe,token_secret,model_primary,model_fallback,dataset}, request_id }', shape: ['dependencies', 'ready', 'request_id'] },
  { method: 'POST', path: '/api/token', auth: auth.none, summary: 'Mint a bearer token for a fresh anonymous user. The public entry point for a static frontend.', body: { name: 'str', city: 'str', diet: 'str', allergens: 'str[]', budget: 'int', address: 'obj' }, returns: '{ token, user_id, profile, mcp_endpoint, expires_in }', errors: ['bad_request', 'rate_limited'], shape: ['expires_in', 'mcp_endpoint', 'note', 'profile', 'token', 'user_id'] },
  { method: 'POST', path: '/api/eval/token', auth: auth.none, summary: 'Same as /api/token, kept for the round-2 evaluation harness.', body: { name: 'str', city: 'str', diet: 'str', allergens: 'str[]', budget: 'int', address: 'obj' }, returns: '{ token, user_id, profile, mcp_endpoint, note }', errors: ['bad_request', 'rate_limited'], shape: ['mcp_endpoint', 'note', 'profile', 'token', 'user_id'] },
  { method: 'POST', path: '/api/auth/signup', auth: auth.none, summary: 'Create an account and return a token.', body: { email: 'str!', password: 'str!', profile: 'obj' }, returns: '201 { token, user_id, profile }', errors: ['invalid_email', 'weak_password', 'bad_request'], shape: ['profile', 'token', 'user_id'] },
  { method: 'POST', path: '/api/auth/login', auth: auth.none, summary: 'Sign in and return a token.', body: { email: 'str!', password: 'str!' }, returns: '{ token, user_id, profile }', errors: ['invalid_credentials', 'bad_request'], shape: ['profile', 'token', 'user_id'] },
  { method: 'GET', path: '/api/me', auth: auth.bearer, summary: 'Profile, cart, orders and usual order in one call.', returns: '{ profile, user_id, email, cart, orders[], usual }', errors: ['unauthorized'], shape: ['cart', 'email', 'orders', 'profile', 'user_id', 'usual'] },
  { method: 'PATCH', path: '/api/me', auth: auth.bearer, summary: 'Merge profile fields. Diet, allergens and budget are re-normalised and re-enforced.', body: { name: 'str', city: 'str', diet: 'str', allergens: 'str[]', budget: 'int', address: 'obj' }, returns: '{ profile }', errors: ['unauthorized', 'bad_request'], shape: ['profile'] },
  { method: 'GET', path: '/api/restaurants', auth: auth.optional, summary: 'Search restaurants. Profile rules apply when a token is sent.', query: { city: 'str', cuisine: 'str', veg: 'bool', max_price: 'int', max_eta: 'int', min_rating: 'num', q: 'str', limit: 'int' }, returns: '{ results[], count, filters }', shape: ['allergens', 'city', 'count', 'diet', 'results'] },
  { method: 'GET', path: '/api/restaurants/{id}/menu', auth: auth.optional, summary: 'Menu for one restaurant, with blocked dishes marked and reasons given.', returns: '{ restaurant, categories[], items[], blocked[] }', errors: ['restaurant_not_found'], shape: ['allergens', 'allowed_count', 'diet', 'dish_count', 'dishes', 'restaurant'] },
  { method: 'GET', path: '/api/catalogue', auth: auth.optional, summary: 'Paged whole-catalogue browse.', query: { limit: 'int', offset: 'int', cuisine: 'str', city: 'str' }, returns: '{ results[], total, limit, offset }', shape: ['cuisines', 'limit', 'offset', 'results', 'total'] },
  { method: 'GET', path: '/api/dishes', auth: auth.optional, summary: 'Search dishes across every restaurant.', query: { q: 'str', veg: 'bool', max_price: 'int', limit: 'int' }, returns: '{ results[], count }', shape: ['limit', 'offset', 'results', 'total'] },
  { method: 'GET', path: '/api/compare', auth: auth.optional, summary: 'Landed-cost comparison for one dish across kitchens: dish price plus delivery plus tax, cheapest first, with the ETA that goes with each.', returns: '{ dish, city, count, cheapest, results }', errors: ['bad_request', 'dish_required'], shape: ['dish', 'city', 'count', 'cheapest', 'results'] },
  { method: 'GET', path: '/api/coverage', auth: auth.none, summary: 'Which cities and cuisines the dataset covers.', returns: '{ cities[], cuisines[], counts }', shape: ['allergen_tags', 'cities', 'closed_restaurants', 'cuisines', 'dishes', 'flagged_descriptions', 'jain_friendly_dishes', 'price_range', 'restaurants', 'tools', 'veg_types'] },
  { method: 'POST', path: '/api/auth/convert', auth: auth.bearer, summary: 'Turn the guest session into an email account, keeping its profile, cart and orders.', body: { email: 'str!', password: 'str!', name: 'str' }, returns: '201 { token, user_id, profile, orders_moved, cart_moved }', errors: ['unauthorized', 'rate_limited', 'bad_request', 'invalid_email', 'weak_password', 'already_account', 'email_taken'], shape: ['cart_moved', 'orders_moved', 'profile', 'token', 'user_id'] },
  { method: 'GET', path: '/api/party/items', auth: auth.bearer, summary: 'Party line changes need POST or PATCH; a GET is refused with 405.', returns: '{ error }', errors: ['method_not_allowed'], shape: ['error'] },
  { method: 'GET', path: '/api/party', auth: auth.bearer, summary: 'The open party order, grouped by kitchen with a combined bill.', returns: '{ party }', errors: ['unauthorized'], shape: ['party'] },
  { method: 'POST', path: '/api/party', auth: auth.bearer, summary: 'Start a fresh party order.', returns: '201 { party }', errors: ['unauthorized'], shape: ['party'] },
  { method: 'DELETE', path: '/api/party', auth: auth.bearer, summary: 'Empty the party order.', returns: '{ party }', errors: ['unauthorized'], shape: ['party'] },
  { method: 'POST', path: '/api/party/items', auth: auth.bearer, summary: 'Add a dish from any kitchen to the party.', body: { dish_id: 'str!', qty: 'int' }, returns: '{ party, warnings }', errors: ['unauthorized', 'bad_request', 'dish_not_found', 'restaurant_not_found', 'restaurant_closed', 'party_full', 'allergen_conflict', 'diet_conflict'], shape: ['party', 'warnings'] },
  { method: 'PATCH', path: '/api/party/items', auth: auth.bearer, summary: 'Set a party line quantity. 0 removes it.', body: { dish_id: 'str!', qty: 'int!' }, returns: '{ party }', errors: ['unauthorized', 'bad_request', 'no_party', 'not_in_party'], shape: ['party'] },
  { method: 'POST', path: '/api/party/preview', auth: auth.bearer, summary: 'Price the party per kitchen and mint one confirmation id for the whole party.', returns: '{ party, confirmation_id, requires_over_budget_ack, next_step }', errors: ['unauthorized', 'no_party', 'empty_party', 'restaurant_closed', 'guardrail_violation'], shape: ['confirmation_id', 'next_step', 'party', 'requires_over_budget_ack'] },
  { method: 'POST', path: '/api/party/place', auth: auth.bearer, summary: 'Place the party: one linked order per kitchen under a single party id.', body: { confirmation_id: 'str!', over_budget_ack: 'bool' }, returns: '201 { party, receipt }', errors: ['unauthorized', 'rate_limited', 'confirmation_required', 'invalid_confirmation', 'confirmation_user_mismatch', 'confirmation_expired', 'confirmation_used', 'party_changed', 'cart_changed', 'total_changed', 'over_budget_approval_required'], shape: ['party', 'receipt'] },
  { method: 'GET', path: '/api/party/status', auth: auth.bearer, summary: 'Per-kitchen stages and the overall party state.', returns: '{ party_id, status, overall, kitchens[], totals }', errors: ['unauthorized', 'no_party'], shape: ['kitchens', 'overall', 'party_id', 'status', 'totals'] },
  { method: 'GET', path: '/api/weather', auth: auth.optional, summary: 'Current weather for a city from Open-Meteo, cached 15 minutes. weather is null when the provider fails.', returns: '{ city, weather{temp_c,precipitation_cm,code,label,at,source} | null }', shape: ['city', 'weather'] },
  { method: 'GET', path: '/api/suggestions', auth: auth.optional, summary: 'Time-of-day picks (IST) with optional weather.', returns: '{ slot, hour_ist, cuisine, weather, rainy, picks[] }', shape: ['cuisine', 'hour_ist', 'picks', 'rainy', 'slot', 'weather'] },
  { method: 'GET', path: '/api/cart', auth: auth.bearer, summary: 'Current cart with line totals and guardrail state.', returns: '{ cart{restaurant_id,items[],subtotal,fees,total} }', errors: ['unauthorized'], shape: ['cart'] },
  { method: 'POST', path: '/api/cart', auth: auth.bearer, summary: 'Add a dish. Adding from another restaurant needs replace_cart.', body: { dish_id: 'str!', qty: 'int', replace_cart: 'bool' }, returns: '{ cart, added }', errors: ['unauthorized', 'bad_request', 'dish_not_found', 'cart_restaurant_mismatch', 'guardrail_violation', 'allergen_conflict', 'diet_conflict', 'restaurant_closed'], shape: ['added', 'cart', 'warnings'] },
  { method: 'PATCH', path: '/api/cart', auth: auth.bearer, summary: 'Set the quantity of a line. qty 0 removes it.', body: { dish_id: 'str!', qty: 'int!' }, returns: '{ cart }', errors: ['unauthorized', 'bad_request', 'not_in_cart'], shape: ['cart'] },
  { method: 'DELETE', path: '/api/cart', auth: auth.bearer, summary: 'Empty the cart.', returns: '{ cart }', errors: ['unauthorized'], shape: ['cart'] },
  { method: 'DELETE', path: '/api/cart/{dish_id}', auth: auth.bearer, summary: 'Remove one line.', returns: '{ cart }', errors: ['unauthorized', 'not_in_cart'], shape: ['cart'] },
  { method: 'GET', path: '/api/wallet', auth: auth.bearer, summary: 'Twiggy Wallet balance and its last entries. New accounts start with Rs 500.', returns: '{ wallet{balance,entries[]} }', errors: ['unauthorized'], shape: ['wallet'] },
  { method: 'POST', path: '/api/wallet/topup', auth: auth.bearer, summary: 'Add money to the wallet. Capped at Rs 5,000 per top-up in this demo.', body: { amount: 'num!' }, returns: '{ wallet{balance,entries[]} }', errors: ['unauthorized', 'bad_request'], shape: ['wallet'] },
  { method: 'POST', path: '/api/suggest', auth: auth.optional, summary: 'Five dishes matching a stated constraint, each with the price after the kitchen\'s coupon and the saving shown.', body: { text: 'str', max_price: 'num', spicy: 'bool', cuisine: 'str', city: 'str', limit: 'int' }, returns: '{ query, count, results[] }', errors: [], shape: ['query', 'count', 'results', 'note'] },
  { method: 'GET', path: '/api/popular', auth: auth.none, summary: 'Per-dish order counts, measured from every placed order on this deployment. The home page uses it for Genie\'s picks.', returns: '{ counts, dishes_tracked }', errors: [], shape: ['counts', 'dishes_tracked'] },
  { method: 'POST', path: '/api/quote', auth: auth.optional, summary: 'Price a cart you have not built yet: the same totals engine as checkout, coupons and festive cap included. Nothing is written.', body: { items: 'arr!', city: 'str', profile: 'obj' }, returns: '{ restaurant, items[], totals }', errors: ['bad_request', 'cart_empty', 'one_restaurant', 'blocked_items', 'restaurant_not_found'], shape: ['restaurant', 'items', 'totals'] },
  { method: 'POST', path: '/api/orders/preview', auth: auth.bearer, summary: 'Price the cart and mint a single-use confirmation_id. Always call this before place.', returns: '{ confirmation_id, expires_at, lines[], subtotal, fees, total, eta_minutes, warnings[], over_budget }', errors: ['unauthorized', 'empty_cart', 'restaurant_closed', 'guardrail_violation', 'over_budget_approval_required'], shape: ['address', 'budget', 'closes_before_arrival?', 'confirmation_id', 'eta_minutes', 'expires_at', 'items', 'next_step', 'requires_over_budget_ack', 'restaurant', 'totals', 'warnings'] },
  { method: 'POST', path: '/api/orders', auth: auth.bearer, summary: 'Place the previewed order. Send the confirmation_id, and an idempotency-key header to make retries safe.', body: { confirmation_id: 'str!', over_budget_ack: 'bool' }, returns: '201 { order, receipt, idempotent_replay? }', errors: ['unauthorized', 'rate_limited', 'confirmation_required', 'confirmation_expired', 'confirmation_used', 'confirmation_user_mismatch', 'invalid_confirmation', 'cart_changed', 'total_changed', 'guardrail_violation', 'over_budget_approval_required'], shape: ['order', 'receipt', 'idempotent_replay?'] },
  { method: 'GET', path: '/api/orders', auth: auth.bearer, summary: 'Order history, newest first.', returns: '{ orders[] }', errors: ['unauthorized'], shape: ['orders'] },
  { method: 'GET', path: '/api/orders/{id}', auth: auth.bearer, summary: 'Track one order.', returns: '{ order, status, timeline[] }', errors: ['unauthorized', 'order_not_found'], shape: ['can_cancel', 'cancelled_at', 'estimated_delivery_at', 'eta_minutes', 'items', 'next_status', 'next_status_at', 'order_id', 'placed_at', 'restaurant', 'status', 'timeline', 'totals'] },
  { method: 'POST', path: '/api/orders/{id}', auth: auth.bearer, summary: 'Cancel one order (alias of /cancel).', returns: '{ order }', errors: ['unauthorized', 'too_late_to_cancel', 'already_cancelled'], shape: ['cancelled_at', 'order_id', 'refund', 'status'] },
  { method: 'DELETE', path: '/api/orders/{id}', auth: auth.bearer, summary: 'Cancel one order.', returns: '{ order }', errors: ['unauthorized', 'too_late_to_cancel', 'already_cancelled'], shape: ['cancelled_at', 'order_id', 'refund', 'status'] },
  { method: 'POST', path: '/api/orders/{id}/cancel', auth: auth.bearer, summary: 'Cancel with a reason.', body: { reason: 'str' }, returns: '{ order }', errors: ['unauthorized', 'too_late_to_cancel', 'already_cancelled'], shape: ['cancelled_at', 'order_id', 'refund', 'status'] },
  { method: 'GET', path: '/api/orders/{id}/stream', auth: auth.bearer, sse: true, summary: 'Live order status over SSE. EventSource cannot set headers, so ?token= is accepted on this route only.', returns: 'text/event-stream: status, done, error', errors: ['unauthorized', 'order_not_found'], shape_verified: false },
  { method: 'POST', path: '/api/chat', auth: auth.bearer, sse: true, summary: 'Genie turn over SSE: plan, tool calls, text deltas, preview card.', body: { message: 'str!', session_id: 'str' }, returns: 'text/event-stream: session, step, tool, delta, card, done, error', errors: ['unauthorized', 'rate_limited', 'bad_request', 'message_too_long', 'session_conflict', 'agent_failed', 'output_scrubbed'], shape_verified: false },
  { method: 'POST', path: '/api/group', auth: auth.bearer, summary: 'Open a shared group order, optionally seeded from your cart.', body: { from_cart: 'bool' }, returns: '201 { group, share_url }', errors: ['unauthorized'], shape: ['group', 'share_url'] },
  { method: 'GET', path: '/api/group/{token}', auth: auth.none, summary: 'Read a group order. No token needed: the group token is the capability.', returns: '{ group }', errors: ['group_not_found'], shape: ['group'] },
  { method: 'POST', path: '/api/group/{token}/join', auth: auth.none, summary: 'A guest joins a shared group order with their name and their own diet and allergens. No account needed.', body: { name: 'str!', diet: 'str', allergens: 'str[]' }, returns: '201 { participant, group }', errors: ['group_not_found', 'name_required', 'group_locked', 'group_expired', 'group_full'], shape: ['participant', 'group'] },
  { method: 'POST', path: '/api/group/{token}/items', auth: auth.none, summary: "A guest adds a dish to the group order. The line is checked against that guest's diet and allergens, and the group stays on one kitchen.", body: { participant_id: 'str!', dish_id: 'str!', qty: 'int' }, returns: '{ group, added }', errors: ['group_not_found', 'bad_request', 'guardrail_violation', 'allergen_conflict', 'diet_conflict', 'participant_unknown', 'group_restaurant_mismatch', 'group_locked', 'group_expired'], shape: ['added', 'group'] },
  { method: 'PATCH', path: '/api/group/{token}/items', auth: auth.none, summary: "Change or remove one guest's line (qty 0 removes it).", body: { participant_id: 'str!', dish_id: 'str!', qty: 'int!' }, returns: '{ group }', errors: ['group_not_found', 'participant_unknown', 'not_in_group', 'group_locked', 'group_expired'], shape: ['group'] },
  { method: 'POST', path: '/api/group/{token}/votes', auth: auth.none, summary: 'A guest votes for a dish they can eat, or takes the vote back. Three votes each, and the tally is public.', body: { participant_id: 'str!', dish_id: 'str!' }, returns: '{ voted, dish_id, name, group }', errors: ['group_not_found', 'participant_unknown', 'dish_not_found', 'allergen_conflict', 'diet_conflict', 'vote_limit', 'group_locked', 'group_expired'], shape: ['voted', 'dish_id', 'name', 'group'] },
  { method: 'POST', path: '/api/group/{token}/votes/resolve', auth: auth.bearer, summary: 'Host only: turn the winning dishes into cart lines, one per person who voted for them.', returns: '{ resolved, group }', errors: ['unauthorized', 'group_not_found', 'no_votes', 'group_locked', 'group_expired'], shape: ['resolved', 'group'] },
  { method: 'POST', path: '/api/group/{token}/preview', auth: auth.bearer, summary: 'Host only: preview the combined order. Every line is re-checked against the person who added it, and the reply carries a confirmation id.', returns: '{ confirmation_id, items, totals, eta_minutes, group, ... }', errors: ['unauthorized', 'group_not_found', 'empty_group', 'group_locked', 'group_expired', 'guardrail_violation'], shape: ['closes_before_arrival?', 'confirmation_id', 'totals', 'items', 'eta_minutes', 'group', 'restaurant', 'expires_at', 'requires_over_budget_ack', 'warnings', 'next_step', 'budget', 'address'] },
  { method: 'POST', path: '/api/group/{token}/place', auth: auth.bearer, summary: 'Host only: place the combined order with the confirmation id from the preview. Above ₹2,000 it needs over_budget_ack. The group locks once placed.', body: { confirmation_id: 'str!', over_budget_ack: 'bool' }, returns: '201 { order, receipt, group }', errors: ['unauthorized', 'group_not_found', 'confirmation_required', 'confirmation_expired', 'cart_changed', 'over_budget_approval_required', 'group_locked', 'group_expired'], shape: ['order', 'receipt', 'group'] },
  { method: 'POST', path: '/api/group/{token}/claim', auth: auth.bearer, summary: 'Owner pulls the finished group order into their cart.', returns: '{ cart }', errors: ['unauthorized', 'group_not_found'], shape: ['cart'] },
  { method: 'GET', path: '/api/config.json', auth: auth.none, summary: 'Single config point for a static frontend: API base, MCP endpoint, docs and token URLs.', returns: '{ api_base, mcp_endpoint, docs, openapi, token_endpoint, auth, cors }', shape: ['api_base', 'auth', 'cors', 'docs', 'mcp_endpoint', 'openapi', 'token_endpoint'] },
  { method: 'GET', path: '/api/tools', auth: auth.none, summary: 'The MCP tool schemas, same objects tools/list returns.', returns: '{ tools[] }', shape: ['tools'] },
  { method: 'POST', path: '/mcp', auth: auth.bearer, summary: 'MCP over HTTP (JSON-RPC 2.0): initialize, tools/list, tools/call.', returns: 'JSON-RPC 2.0 response', errors: ['unauthorized', 'unknown_tool', 'tool_failed'], shape: ['id', 'jsonrpc', 'result'] },
  { method: 'GET', path: '/mcp', auth: auth.none, summary: 'MCP SSE transport is not offered; use POST. Returns 405 with Allow: POST.', returns: '405', shape: ['error'] },
  { method: 'DELETE', path: '/mcp', auth: auth.none, summary: 'MCP session teardown. Always 204, sessions are stateless.', returns: '204', shape_verified: false },
  { method: 'GET', path: '/api/voice/status', auth: auth.none, summary: 'Which speech provider is live: Gnani when configured, the browser otherwise.', returns: '{ stt, tts, languages, provider, fallback }', shape: ['fallback', 'languages', 'provider', 'stt', 'tts'] },
  { method: 'POST', path: '/api/voice/stt', auth: auth.none, summary: 'Speech to text through Gnani. 503 when Gnani is not configured, so the client falls back to browser speech.', returns: 'Gnani transcript JSON', errors: ['voice_provider_unavailable', 'voice_provider_failed'], shape_verified: false },
  { method: 'POST', path: '/api/voice/tts', auth: auth.none, summary: 'Text to speech through Gnani. 503 when Gnani is not configured.', returns: 'Gnani audio', errors: ['voice_provider_unavailable', 'voice_provider_failed'], shape_verified: false },
  { method: 'GET', path: '/api/openapi.json', auth: auth.none, summary: 'This document, generated from the same manifest that serves the routes.', returns: 'OpenAPI 3.1 document', shape: ['components', 'info', 'openapi', 'paths', 'servers', 'tags', 'x-error-codes'] },
  { method: 'GET', path: '/group/{token}', auth: auth.none, summary: 'The guest page for a shared group link: read the cart, add dishes, no account needed.', returns: 'text/html', shape_verified: false },
  { method: 'GET', path: '/api/docs', auth: auth.none, summary: 'Readable HTML rendering of the same contract.', returns: 'text/html', shape_verified: false },
];

const TYPE = { str: ['string'], int: ['integer'], num: ['number'], bool: ['boolean'], obj: ['object'], arr: ['array'] };

function schemaFor(shorthand) {
  const required = shorthand.endsWith('!');
  const base = required ? shorthand.slice(0, -1) : shorthand;
  const list = base.endsWith('[]');
  const name = list ? base.slice(0, -2) : base;
  const [type] = TYPE[name] || ['string'];
  const schema = list ? { type: 'array', items: { type } } : { type };
  return { schema, required };
}

function objectSchema(fields) {
  if (!fields) return null;
  const properties = {};
  const required = [];
  for (const [key, shorthand] of Object.entries(fields)) {
    const { schema, required: isRequired } = schemaFor(shorthand);
    properties[key] = schema;
    if (isRequired) required.push(key);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

const ERROR_SCHEMA = {
  type: 'object',
  required: ['error'],
  properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' }, details: { type: 'object' } } } },
};

function errorResponses(codes = []) {
  const out = {};
  for (const code of codes) {
    const [status, description] = ERROR_CODES[code] || [400, code];
    out[String(status)] = out[String(status)] || {
      description: `${status} error`,
      content: { 'application/json': { schema: ERROR_SCHEMA, examples: { [code]: { value: { error: { code, message: description } } } } } },
    };
  }
  return out;
}

export function buildOpenApi(origin = '') {
  const paths = {};
  for (const route of ROUTES) {
    const params = [];
    for (const segment of route.path.split('/')) {
      if (segment.startsWith('{')) params.push({ name: segment.slice(1, -1), in: 'path', required: true, schema: { type: 'string' } });
    }
    if (route.query) {
      for (const [name, shorthand] of Object.entries(route.query)) {
        const { schema, required } = schemaFor(shorthand);
        params.push({ name, in: 'query', required, schema });
      }
    }
    const jsonSchema = route.shape
      ? { type: 'object', 'x-shape': route.shape.map((k) => k.replace(/\?$/, '')), 'x-optional': route.shape.filter((k) => k.endsWith('?')).map((k) => k.slice(0, -1)) }
      : null;
    const responses = {
      200: { description: route.returns, ...(jsonSchema && !route.sse ? { content: { 'application/json': { schema: jsonSchema } } } : {}) },
      ...errorResponses(route.errors),
    };
    if (route.auth === auth.bearer || route.auth === auth.optional) {
      responses[401] = responses[401] || errorResponses(['unauthorized'])[401];
    }
    const operation = {
      summary: route.summary,
      description: [
        route.summary,
        route.auth === auth.bearer ? 'Requires `Authorization: Bearer <token>`.' : '',
        route.auth === auth.optional ? 'Token optional: send one and the profile rules (diet, allergens, budget, city) apply.' : '',
        route.sse ? 'Server-sent events. Each frame is `data: <json>\\n\\n`; the last frame is `done` or `error`.' : '',
        route.path === '/api/orders' && route.method === 'POST' ? 'Send an `idempotency-key` header (any UUID) so a retry returns the original order instead of placing a second one.' : '',
      ].filter(Boolean).join('\n\n'),
      operationId: `${route.method.toLowerCase()}_${route.path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '')}`,
      tags: [route.path.startsWith('/mcp') ? 'mcp' : route.path.startsWith('/api/auth') || route.path.startsWith('/api/token') || route.path === '/api/eval/token' ? 'auth' : route.path.startsWith('/api/orders') ? 'orders' : route.path.startsWith('/api/cart') ? 'cart' : route.path.startsWith('/api/group') ? 'group' : route.path.startsWith('/api/restaurants') || ['/api/catalogue', '/api/dishes', '/api/coverage', '/api/suggestions'].includes(route.path) ? 'discovery' : route.path.startsWith('/api/chat') ? 'chat' : 'platform'],
      security: route.auth === auth.none ? [] : [{ bearerAuth: [] }],
      parameters: params,
      responses,
    };
    if (route.body) {
      operation.requestBody = { required: true, content: { 'application/json': { schema: objectSchema(route.body) } } };
    }
    if (route.sse) responses['200'] = { description: route.returns, content: { 'text/event-stream': { schema: { type: 'string' } } } };
    if (route.path === '/api/docs') responses['200'] = { description: route.returns, content: { 'text/html': { schema: { type: 'string' } } } };
    paths[route.path] = paths[route.path] || {};
    paths[route.path][route.method.toLowerCase()] = operation;
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Twiggy Genie API',
      version: '1.0.0',
      summary: 'Conversational food ordering: search, cart, preview, confirm, place, track, group orders, and an MCP endpoint over the same backend.',
      description: [
        'Every route below is served by the same Worker that serves `/mcp`. This document is generated from the route manifest in `src/spec.js`, and a test fails if the manifest and the router disagree.',
        'Auth: `POST /api/token` mints a bearer token with no signup. Send it as `Authorization: Bearer <token>` on every route marked as requiring auth. Tokens are HMAC-signed and stateless.',
        'Errors: every failure is `{ "error": { "code": "...", "message": "..." } }`. The code table is in `ERROR_CODES` and on `/api/docs`.',
        'Confirmation: `POST /api/orders/preview` returns a single-use `confirmation_id` bound to the user, the exact cart and the total. `POST /api/orders` consumes it. A changed cart or total invalidates it.',
        'Idempotency: `POST /api/orders` honours an `idempotency-key` header for 24 hours.',
      ].join('\n\n'),
    },
    servers: [{ url: origin || 'https://twiggy-genie.swayamsdeep444.workers.dev', description: 'Live deployment' }],
    tags: [
      { name: 'auth', description: 'Tokens and accounts.' },
      { name: 'discovery', description: 'Restaurants, menus, catalogue, suggestions.' },
      { name: 'cart', description: 'Cart mutation and guardrails.' },
      { name: 'orders', description: 'Preview, confirm, place, track, cancel.' },
      { name: 'chat', description: 'Genie conversational turns over SSE.' },
      { name: 'group', description: 'Shared group orders.' },
      { name: 'mcp', description: 'Model Context Protocol over HTTP.' },
      { name: 'platform', description: 'Health, readiness and this contract.' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', description: 'Token from POST /api/token, /api/eval/token, /api/auth/signup or /api/auth/login.' },
      },
      schemas: { Error: ERROR_SCHEMA },
    },
    paths,
    'x-error-codes': Object.fromEntries(Object.entries(ERROR_CODES).map(([code, [status, description]]) => [code, { status, description }])),
  };
}

export function renderDocs() {
  const rows = ROUTES.map((route) => {
    const badge = route.auth === auth.none ? 'public' : route.auth === auth.optional ? 'token optional' : 'bearer';
    const body = route.body ? `<pre>${escapeHtml(JSON.stringify(route.body, null, 2))}</pre>` : '';
    const errors = (route.errors || []).map((code) => `<code>${code}</code>`).join(' ');
    return `<section class="route"><h3><span class="m ${route.method.toLowerCase()}">${route.method}</span> <code>${escapeHtml(route.path)}</code></h3>
<p class="sum">${escapeHtml(route.summary)}</p>
<p class="meta"><span class="badge">${badge}</span>${route.sse ? ' <span class="badge sse">SSE</span>' : ''}</p>
${body}
<p class="ret"><strong>Returns</strong> <code>${escapeHtml(route.returns)}</code></p>
${errors ? `<p class="err"><strong>Errors</strong> ${errors}</p>` : ''}</section>`;
  }).join('\n');
  const codes = Object.entries(ERROR_CODES).map(([code, [status, description]]) => `<tr><td><code>${code}</code></td><td>${status}</td><td>${escapeHtml(description)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Twiggy Genie API</title><style>
:root{--ink:#20130c;--muted:#7a6559;--line:#f0dcd1;--accent:#FF5200;--bg:#fffaf7}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:940px;margin:0 auto;padding:48px 20px 96px}
h1{font-size:34px;margin:0 0 8px;letter-spacing:-.02em}h2{font-size:21px;margin:48px 0 12px;letter-spacing:-.01em}
p{margin:0 0 12px}.lead{color:var(--muted);max-width:64ch}
code{font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;background:#fff;border:1px solid var(--line);border-radius:6px;padding:1px 5px}
pre{background:#fff;border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto;font-size:13px;margin:8px 0}
.route{border-top:1px solid var(--line);padding:18px 0 6px}
.route h3{margin:0 0 6px;font-size:15px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.m{font:600 11px/1 ui-monospace,monospace;letter-spacing:.06em;padding:5px 7px;border-radius:5px;background:#eee;color:#444}
.m.get{background:#e7f5ec;color:#166534}.m.post{background:#fff0e6;color:#b3400a}.m.patch{background:#eef0ff;color:#3730a3}.m.delete{background:#fdeaea;color:#991b1b}
.sum{margin:0 0 6px}.meta{margin:0 0 8px;display:flex;gap:6px}
.badge{font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);border:1px solid var(--line);border-radius:99px;padding:2px 8px;background:#fff}
.badge.sse{color:#b3400a;border-color:#ffd9c2}
.ret,.err{font-size:14px;color:var(--muted)}
table{border-collapse:collapse;width:100%;font-size:14px;background:#fff;border:1px solid var(--line);border-radius:10px;overflow:hidden}
td,th{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
a{color:var(--accent)}
</style></head><body><main>
<h1>Twiggy Genie API</h1>
<p class="lead">The whole backend: food discovery, a guardrailed cart, a preview-then-place confirmation flow, order tracking, group orders, a chat stream, and an MCP endpoint. Generated from <code>src/spec.js</code>; the router is tested against it.</p>
<p><a href="/api/openapi.json">/api/openapi.json</a> &middot; <a href="/mcp">/mcp</a> &middot; <a href="/api/tools">/api/tools</a></p>
<h2>Get a token</h2>
<pre>curl -sX POST ${'{'}BASE{'}'}/api/token -H 'content-type: application/json' \\
  -d '{"name":"Asha","city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":400}'</pre>
<p class="lead">Send the returned <code>token</code> as <code>Authorization: Bearer ...</code> on every route marked bearer. No cookie is used anywhere, so a static frontend on another origin works.</p>
<h2>Routes</h2>
${rows}
<h2>Error codes</h2>
<table><thead><tr><th>Code</th><th>Status</th><th>What to do</th></tr></thead><tbody>${codes}</tbody></table>
</main></body></html>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
