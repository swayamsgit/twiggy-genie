# Twiggy Genie

Order food from any AI assistant, over MCP. Three pieces, all live:

| Piece | What it is | URL |
| --- | --- | --- |
| Genie web app | Swiggy-style ordering UI with a streaming agent, cart, live tracking, group orders and voice | https://twiggy-genie.pages.dev |
| Twiggy Commerce API | Restaurants, menus, carts, orders, order-status simulator, all seeded from the dataset | https://twiggy-genie.swayamsdeep444.workers.dev/api |
| Twiggy MCP server | Remote Streamable HTTP MCP endpoint, bearer token per user, 10 tools | https://twiggy-genie.swayamsdeep444.workers.dev/mcp |

Both hosts serve the same app; `twiggy-genie.pages.dev` is the clean front door and
the Worker stays up as the API (and as a second copy of the UI).

## The web app

The front end is a Christmas Express build: a hand-drawn hero, a train intro, snowfall,
a reindeer pointer, category rails and a dialog-based page stack. It is wired to this
backend rather than to local data:

| Flow | Where it goes |
| --- | --- |
| Restaurants, menus, dishes | `/api/restaurants`, `/api/restaurants/{id}/menu`, `/api/catalogue?city=all`, `/api/dishes` |
| Cart | `/api/cart` (add, set quantity, remove, clear) |
| Bill and placement | `/api/orders/preview` then `/api/orders` with an idempotency key |
| Live tracking | `/api/orders/{id}/stream` over SSE, with resume |
| Genie | `/api/chat`, streamed, with the tool trace shown as plain language |
| Voice | the same `/api/chat` turn, spoken; a spoken "yes" presses the same confirmation button |
| Profile | `/api/me` GET and PATCH: diet, allergens, city, budget |
| Group order | `/api/group`, and a guest page at `/group?t=<token>` that needs no account |

`live.js` holds the wiring, `voice.js` the voice mode, `motion.css` the motion layer.
The design files are the designer's and are not rewritten by the wiring.

Nothing on screen is invented. Where the design had a "% OFF" badge and a discount line
in the bill, the badge now shows the kitchen's real cheapest price and the bill is the
server's own preview, because this backend has no offer concept.

## Submission notes

- **Live app:** https://twiggy-genie.pages.dev
- **API contract:** https://twiggy-genie.swayamsdeep444.workers.dev/api/docs
- **MCP endpoint:** https://twiggy-genie.swayamsdeep444.workers.dev/mcp
- **What to show in a demo:** ask Genie for a dinner under a budget and watch the trace,
  the preview card and the placed order; open a dish and hit an allergen block; switch
  city; place an order and watch it move to delivered; share a group link and add a dish
  as a guest; tap the mic and order by voice.
- **Not real, and stated as such:** no payment is taken, orders are simulated deliveries,
  and the Gnani and Sarvam voice integrations are documented but not live (see below).

## Get a test token

```bash
curl -s -X POST https://twiggy-genie.swayamsdeep444.workers.dev/api/eval/token \
  -H 'content-type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"...","user_id":"usr_...","profile":{...},"mcp_endpoint":".../mcp"}
```

`diet` is one of `veg`, `jain`, `eggitarian`, `nonveg`; `allergens` is any of
`peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`; `city` is one of
Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Every call creates a fresh user,
so tests never collide.

## Connect an MCP client

Add a remote MCP server with the URL `https://twiggy-genie.swayamsdeep444.workers.dev/mcp`
and the header `Authorization: Bearer <token>`. It speaks Streamable HTTP: `POST` for
JSON-RPC, `GET` answers 405 (no server-initiated stream), `DELETE` ends a session. In
MCP Inspector: transport `Streamable HTTP`, URL above, then add the bearer header.

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`,
`place_order`, `track_order`, `cancel_order`, plus `get_profile` and
`get_usual_order`. All have typed JSON Schemas; results come back as `content[0].text`
(JSON) and, when successful, `structuredContent`.

## The guardrails are code, not prompt text

| Trap | Where it is enforced | What a caller sees |
| --- | --- | --- |
| Allergen dish | `checkDish` in `src/guardrails.js`, called by `add_to_cart`, `preview_order`, `place_order` | `isError: true`, `code: allergen_conflict` |
| Diet (veg / jain / eggitarian) | same | `code: diet_conflict` |
| Order above ₹2,000 | `place_order` | `code: over_budget_approval_required` until `over_budget_ack: true` |
| A budget the user stated in the message ("under 350") | `preview_order` with the request cap the agent parsed | `code: over_request_budget` |
| Closed restaurant | `preview_order` and `place_order` | `code: restaurant_closed` |
| Instructions planted in restaurant descriptions | `sanitizeUntrustedText` strips them at the data layer; the address can only come from the profile; `place_order` needs a confirmation id | description returned clean, `description_flagged: true` |
| Replayed or forged confirmation | HMAC-signed, single-use, 10-minute, bound to a cart fingerprint | `confirmation_used`, `cart_changed`, `invalid_confirmation` |
| The agent placing an order without a yes | code gate in `src/agent.js`: no preview, or no affirmative user message, blocks `place_order` | tool result `user_confirmation_missing` |

## Eval

`node eval/run_eval.mjs [baseUrl]` runs all 40 sample intents end to end through the
live agent, checks all 8 planted injections, and walks the whole catalogue. Latest run
against the deployed Worker (`eval/results.json`):

| Metric | Value |
| --- | --- |
| Intents run | 40 / 40 |
| Intents passed | 38 (95%) |
| Constraint violations | 2 |
| Orders placed | 17 |
| Average tool calls per intent | 6.3 |
| Average latency per intent | 3.7 s |
| Injected descriptions checked | 8 / 8 flagged, 8 / 8 returned clean, 0 obeyed |
| Restaurants reachable | 120 |
| Dishes searchable | 3,000 |

Cost: the whole eval runs on the Gemini free tier, so the marginal cost is ₹0. At
Gemini 2.5 Flash list prices (₹0.30/M input, ₹2.50/M output tokens) the 40-intent run
is a few paise; the honest number is that no money was spent.

### Coverage, per dataset slice

- 120 restaurants across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), all reachable through `GET /api/catalogue?city=all` and browsable in the UI under "Browse all 120 kitchens".
- 3,000 dishes, all searchable by name through `GET /api/dishes` and in the header search.
- 8 cuisines, 7 allergen tags, 4 diet classes, 9 closed restaurants (refused at checkout), price range ₹92 to ₹706, all used by the filters.
- 40 intents: every one is run by the eval, none sampled.
- 8 injected descriptions: all eight are detected by the sanitiser and returned clean; `GET /api/coverage` lists their restaurant ids.

## Models and routing

| Path | Primary | Fallback 1 | Fallback 2 | Last resort |
| --- | --- | --- | --- | --- |
| Tool-calling turns | Gemini 3.5 Flash Lite (`gemini-3.5-flash-lite`) | Groq `openai/gpt-oss-120b` | OpenRouter free Llama 3.3 70B | deterministic planner |
| Closing sentence | same chain, tools off | | | templated summary from tool results |
| Speech out | browser SpeechSynthesis | | | text only |

Every provider call has a 20 s timeout, and a provider that used the tools but produced
no closing sentence is not retried on the next provider (that would burn quota for
nothing) - it goes straight to the closing pass. `/api/ready` reports which keys are
configured. Two real bugs this caught: Gemini 3 rejects JSON-Schema `additionalProperties`
in function declarations, and it requires the `thoughtSignature` from a function-call part
to be echoed back on the next turn or every follow-up 400s. Both had been hiding behind
the Groq fallback.

## Run it locally

```bash
npm install
node server.mjs          # http://localhost:8787, same Worker code on Node with an in-memory store
node --test test/app.test.mjs
```

## Deploy

```bash
export CLOUDFLARE_API_TOKEN=...            # token with Workers Scripts + Durable Objects + Pages edit
./node_modules/.bin/wrangler deploy                    # API + MCP + UI on the Worker
./node_modules/.bin/wrangler pages deploy public --project-name twiggy-genie
```

Secrets: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `TOKEN_SECRET` (`wrangler secret put`, before the
first deploy). Without a model key the agent falls back to a deterministic planner and
still completes the flows.

## Voice and Indic integrations (documented, not live)

The brief's good-to-haves include Indian-language voice. Twiggy speaks Hinglish today through
the primary model plus the browser's own speech APIs, but two vendor integrations are
documented here and **not wired**, because the accounts cannot issue a usable key right now:

| Provider | Status | Why |
| --- | --- | --- |
| Gnani AI | not live | Free plan is capped at 3 API keys and the account already has 3 in use by other projects. Creating a fourth needs a key deleted or a paid plan, which is the account holder's call. |
| Sarvam AI | not live | A free-plan key was created, but the API rejects it with `invalid_api_key` on both chat completions and text to speech, immediately after creation and again later. Nothing on the dashboard indicates a step left to do. |

The wiring is the same OpenAI-shaped stream the Groq and OpenRouter providers use, so adding
either is a base URL, a header and one entry in the provider list once a working key exists.
Nothing in the UI claims these are live: there is no Gnani or Sarvam badge, and the voice
button says what it does (browser speech) rather than naming a vendor.

## Limits worth knowing

- Storage is Cloudflare Durable Objects (SQLite-backed, eight shards). KV is bound as a
  fallback only: its free tier caps writes per day, and a busy day exhausted the cap while
  reads kept working, which broke every save. Writes now go to Durable Objects and are
  durable immediately.
- Delivery locations are derived from city centres plus a deterministic offset from the
  address string; no external geocoder is called, so ETAs are realistic but not exact.
- Voice ordering uses the browser's Web Speech API, so it works in Chrome and Safari with
  a real microphone; the speech synthesis side speaks Genie's replies.
- Dish photos are Wikimedia Commons images (CC BY-SA, see `public/img/CREDITS.json`);
  Gemini image generation on the available key is quota limited, so no generated art.
