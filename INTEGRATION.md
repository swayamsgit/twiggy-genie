# Integrating a frontend with Twiggy Genie

The backend is a single Cloudflare Worker. There is no cookie anywhere, no session
affinity, and no server-side rendering: any static frontend can drive it.

- **Base URL:** `https://twiggy-genie.swayamsdeep444.workers.dev`
- **Machine contract:** `GET /api/openapi.json` (OpenAPI 3.1, generated from `src/spec.js`)
- **Readable contract:** `GET /api/docs`
- **MCP endpoint:** `POST {base}/mcp` (JSON-RPC 2.0, same bearer token)
- **Tool schemas:** `GET /api/tools`, identical to what `tools/list` returns

## One config point

Point your build at one value and everything else derives from it:

```js
// config.js - the only place the API base appears
export const API_BASE = 'https://twiggy-genie.swayamsdeep444.workers.dev';
```

The worker also serves that value itself at `GET /config.json` (or `/api/config.json`)
if you would rather fetch it at runtime:

```json
{ "api_base": "https://twiggy-genie.swayamsdeep444.workers.dev",
  "mcp_endpoint": "https://twiggy-genie.swayamsdeep444.workers.dev/mcp",
  "docs": ".../api/docs", "openapi": ".../api/openapi.json",
  "token_endpoint": ".../api/token", "auth": "bearer", "cors": "*" }
```

## CORS

Any origin is allowed by default, and the preflight (`OPTIONS`) returns 204 with the
allowed headers, so a browser frontend on any host works. To lock it to your deploys,
set the Worker variable `ALLOWED_ORIGINS` to a comma-separated list
(`https://twiggy.example,http://localhost:5173`); origins outside the list get the first
entry instead of their own, so the browser blocks them.

Allowed request headers: `authorization, content-type, mcp-session-id,
mcp-protocol-version, idempotency-key, x-request-id`. Exposed: `mcp-session-id, retry-after`.

## Auth: a bearer token, no signup

```js
const { token, user_id, profile } = await fetch(`${API_BASE}/api/token`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ name: 'Asha', city: 'Bengaluru', diet: 'veg',
                         allergens: ['peanut'], budget: 400 }),
}).then((r) => r.json());

const api = (path, init = {}) =>
  fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json',
               authorization: `Bearer ${token}`, ...(init.headers || {}) },
  }).then(async (r) => {
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body?.error?.message || r.statusText), {
      code: body?.error?.code, status: r.status, body });
    return body;
  });
```

`POST /api/token` takes no credential and returns a token bound to a fresh anonymous
profile. Tokens are HMAC-signed and stateless, so they survive deploys; store one in
`localStorage` and skip the call next time. `POST /api/auth/signup` and `/api/auth/login`
do the same with email and password if you want accounts. `POST /api/eval/token` is the
same endpoint under the name the round-2 harness uses.

Every profile field is optional. `diet` (`veg`, `nonveg`, `vegan`, `eggitarian`, `jain`),
`allergens` and `budget` are enforced server-side in code, not by the model.

## The flows

### Search

```js
const { results } = await api(`/api/restaurants?city=Bengaluru&cuisine=Biryani&veg=true&max_price=300&max_eta=40&limit=12`);
// each: { id, name, cuisines[], rating, price_for_two, eta_minutes, area, veg, image }
```

No token needed, but send one and the profile rules filter the list. Related:
`GET /api/catalogue?limit=24&offset=0`, `GET /api/dishes?q=paneer`, `GET /api/coverage`,
`GET /api/suggestions`.

### Menu

```js
const menu = await api(`/api/restaurants/${id}/menu`);
// { restaurant, categories[], items[], blocked[] }  blocked carries the reason per dish
```

### Cart

```js
await api('/api/cart', { method: 'POST', body: JSON.stringify({ dish_id, qty: 1 }) });
await api('/api/cart', { method: 'PATCH', body: JSON.stringify({ dish_id, qty: 3 }) }); // qty 0 removes
await api(`/api/cart/${dishId}`, { method: 'DELETE' });
await api('/api/cart', { method: 'DELETE' });                       // empty
const { cart } = await api('/api/cart');
```

One cart holds one restaurant. Adding from another returns `cart_restaurant_mismatch`
unless you send `replace_cart: true`. Diet and allergen violations return
`allergen_conflict` / `diet_conflict` / `guardrail_violation` with the rule in the message.

### Preview, then place

Placement is two calls by design. The preview prices the cart and mints a single-use
confirmation bound to this user, this cart and this total.

```js
const preview = await api('/api/orders/preview', { method: 'POST' });
// { confirmation_id, expires_at, lines[], subtotal, fees, total, eta_minutes, warnings[], over_budget }

const { order } = await api('/api/orders', {
  method: 'POST',
  headers: { 'idempotency-key': crypto.randomUUID() },
  body: JSON.stringify({ confirmation_id: preview.confirmation_id }),
});
```

- Any cart edit after the preview invalidates the confirmation (`cart_changed`).
- The confirmation is single use (`confirmation_used`) and expires (`confirmation_expired`).
- Over budget: the preview succeeds with `over_budget: true`; placing needs
  `over_budget_ack: true` in the body, otherwise `over_budget_approval_required`.
- A retry with the same `idempotency-key` returns the original order with
  `idempotent_replay: true` instead of placing a second one. Keys live 24 hours.
- Closed kitchens return `restaurant_closed` at preview time, before anything is committed.

### Track and cancel

```js
const { order, status, timeline } = await api(`/api/orders/${orderId}`);
await api(`/api/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({ reason: 'changed my mind' }) });
const { orders } = await api('/api/orders');
```

`status` moves `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`.
Cancel is allowed until `OUT_FOR_DELIVERY` (`too_late_to_cancel`).

### Live status over SSE

```js
const source = new EventSource(`${API_BASE}/api/orders/${orderId}/stream?token=${token}`);
source.onmessage = (event) => {
  const frame = JSON.parse(event.data);       // { type: 'status', status, ... }
  if (frame.type === 'status') render(frame);
  if (frame.type === 'done' || frame.type === 'error') source.close();
};
```

`EventSource` cannot set headers, so **this route only** accepts the token in the query
string. It closes itself after `DELIVERED` or `CANCELLED`.

### Profile

```js
const me = await api('/api/me');   // { profile, user_id, cart, orders[], usual }
await api('/api/me', { method: 'PATCH', body: JSON.stringify({ budget: 500, allergens: ['peanut', 'dairy'] }) });
```

### Group orders

```js
const { group, share_url } = await api('/api/group', { method: 'POST', body: JSON.stringify({ from_cart: true }) });
// share_url is what guests open; the group token is the capability, no auth needed to read or add

await fetch(`${API_BASE}/api/group/${group.token}/items`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ dish_id, qty: 1, name: 'Rahul' }),
});
const { cart } = await api(`/api/group/${group.token}/claim`, { method: 'POST' });  // owner pulls it in
```

### Genie, the conversational agent

```js
const res = await fetch(`${API_BASE}/api/chat`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({ message: 'dinner under 400 for two, no peanuts', session_id }),
});
const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
let buffer = '';
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += value;
  const frames = buffer.split('\n\n');
  buffer = frames.pop();
  for (const frame of frames) {
    const line = frame.split('\n').find((l) => l.startsWith('data: '));
    if (line) handle(JSON.parse(line.slice(6)));
  }
}
```

## The SSE stream format

Both streams are `text/event-stream`, one JSON object per `data:` line, frames separated
by a blank line. Send `session_id` back on the next turn to keep the conversation.

| Frame | When | Payload |
| --- | --- | --- |
| `session` | first frame of a chat turn | `{ session_id }` |
| `step` | planner thinking out loud | `{ text }` |
| `tool` | a tool is called or returns | `{ name, args?, result? }` |
| `delta` | text as it streams | `{ text }` |
| `card` | a preview or order card to render | `{ kind, ... }` |
| `status` | order stream only | `{ status, eta_minutes, ... }` |
| `done` | last frame, success | `{ ...turn summary }` |
| `error` | last frame, failure | `{ error: { code, message } }` |

Render `delta` as it arrives, then replace it with the final text from `done` so a
truncated stream never leaves half a sentence on screen.

## Reconnecting a dropped stream

Both streams start with `retry: 3000`, so an `EventSource` that drops reconnects on
its own. Order frames also carry an `id:`, and the order stream honours
`Last-Event-ID` (which the browser sends for you) or `?last_event_id=` on a manual
reconnect: it skips every status the client already has instead of replaying it, so a
reconnect never duplicates a status card. The stream also sends a `: keep-alive`
comment every five seconds, which is what keeps proxies and mobile radios from
dropping a long delivery, and it closes itself on `DELIVERED` or `CANCELLED`.

If you would rather not rely on `EventSource`, `fetch` with a `ReadableStream` works
the same way and lets you set the `Authorization` header instead of using `?token=`.

## Rate limits

| Route | Limit |
| --- | --- |
| `POST /api/token`, `POST /api/eval/token` | 120 mints per minute and 600 per hour, per address. A 429 carries `retry-after`. |
| any route | 180 requests per minute per address. |
| `POST /api/chat` | 30 turns per minute per user. |
| `POST /api/orders` | 20 placements per minute per user. |
| request bodies | 64 KB. |

The token limits are counted in the Durable Object, not in worker memory, so they hold
across Cloudflare's isolates: a loop is stopped, not just slowed.

## Errors

Every failure is `{ "error": { "code": "...", "message": "..." } }` with a matching HTTP
status. The full table with what to do about each code is on `/api/docs` under "Error
codes" and in `x-error-codes` in the OpenAPI document. The ones a client must handle:

| Code | Status | Client behaviour |
| --- | --- | --- |
| `unauthorized` | 401 | Token missing or expired: mint a new one at `/api/token`. |
| `rate_limited` | 429 | Wait for `retry-after` seconds, then retry. |
| `empty_cart` | 409 | Nothing to preview. Show the empty state. |
| `restaurant_closed` | 409 | Tell the user the kitchen is closed now; offer another. |
| `cart_restaurant_mismatch` | 409 | Ask before clearing: resend with `replace_cart: true`. |
| `allergen_conflict` / `diet_conflict` / `guardrail_violation` | 409 | Show the message verbatim. Never offer an override. |
| `cart_changed` / `total_changed` | 409 | Preview again, then place with the new confirmation. |
| `confirmation_expired` / `confirmation_used` | 409 | Preview again. |
| `over_budget_approval_required` | 409 | Ask the user, then resend with `over_budget_ack: true`. |
| `too_late_to_cancel` / `already_cancelled` | 409 | Reflect the real state; no retry. |
| `group_not_found` | 404 | The share link is dead. |
| `order_not_found` | 404 | Wrong id or another user's order. |
| `payload_too_large` | 413 | Bodies cap at 64 KB. |
| `agent_failed` | 500 | Safe to retry once; then show a plain error. |

## MCP

The same backend over the Model Context Protocol, for any MCP client:

```js
const call = (method, params) =>
  fetch(`${API_BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`,
               'mcp-protocol-version': '2024-11-05' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }).then((r) => r.json());

await call('initialize', { protocolVersion: '2024-11-05', clientInfo: { name: 'my-ui' } });
const { result } = await call('tools/list', {});
const out = await call('tools/call', { name: 'search_restaurants', arguments: { query: 'biryani', city: 'Bengaluru' } });
```

The eight tools mirror the REST routes one-for-one, so anything the UI does through REST
an agent can do through MCP, with the same guardrails. Schemas: `GET /api/tools`.

## Running it locally

```bash
npm install
npm test          # unit + contract tests, including the spec/router drift check
npm run eval      # the 40-case round-2 evaluation
npm run dev       # local worker on http://localhost:8787
```

`npm test` fails if a route is added to the router without a matching entry in
`src/spec.js`, if the spec names a route the router does not serve, or if the code emits
an error code with no documented meaning. It also drives one canonical session through
the worker (`test/probe.mjs`) and compares the documented top-level keys of every route
against what the running code actually returned, so a shape cannot drift from the
document without failing the build. Routes that are not JSON (the two streams and the
docs page) are marked `shape_verified: false` rather than guessed at.

The OpenAPI document carries each verified shape as `x-shape` (and `x-optional` for keys
that appear only sometimes), so a client generator sees the same list the tests enforce.
