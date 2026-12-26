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
| Live tracking | `/api/orders/{id}/stream` over SSE, with resume. Every status change is pushed into the chat as well, so the order keeps reporting itself after the confirmation screen closes |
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
- **Not real, and stated as such:** no payment is taken and orders are simulated deliveries.
  Voice is real: the mic records in the browser, `/api/voice/stt` transcribes it, and the reply is
  spoken back through `/api/voice/tts`. Gnani does the speech, with Groq's Whisper taking the
  webm/opus clips that Gnani returns empty for; the browser's own speech APIs stay as the fallback
  when no key is configured. Sarvam is the one that did not work.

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

Checked with the official client, not only by hand (26 Dec 2026, against the deployed
Worker): `@modelcontextprotocol/sdk` connected on the first try, `initialize` reported
`twiggy-genie 1.0.0`, `tools/list` returned all ten tools, `search_restaurants` with
`{query: "paneer", max_price: 300}` returned 9 kitchens, `add_to_cart` added a dish, and
`preview_order` returned a `confirmation_id` with a ₹389 total.

```js
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const token = (await (await fetch(`${BASE}/api/eval/token`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', city: 'Bengaluru', allergens: ['peanut'], budget: 400 }),
})).json()).token;

const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
  requestInit: { headers: { authorization: `Bearer ${token}` } },
});
const client = new Client({ name: 'judge-quickstart', version: '1.0.0' }, { capabilities: {} });
await client.connect(transport);
await client.listTools();
await client.callTool({ name: 'search_restaurants', arguments: { query: 'paneer', max_price: 300 } });
```

## The guardrails are code, not prompt text

| Trap | Where it is enforced | What a caller sees |
| --- | --- | --- |
| Allergen dish | `checkDish` in `src/guardrails.js`, called by `add_to_cart`, `preview_order`, `place_order` | `isError: true`, `code: allergen_conflict` |
| Diet (veg / jain / eggitarian) | same | `code: diet_conflict` |
| Order above ₹2,000 | `place_order` | `code: over_budget_approval_required` until `over_budget_ack: true` |
| A budget the user stated in the message ("under 350") | `preview_order` with the request cap the agent parsed | `code: over_request_budget` |
| Closed restaurant | `add_to_cart` warns and says why, `preview_order` and `place_order` refuse | `warnings: [restaurant_closed]` plus a `notice` sentence, then `code: restaurant_closed` |
| Instructions planted in restaurant descriptions | `sanitizeUntrustedText` strips them at the data layer; the address can only come from the profile; `place_order` needs a confirmation id | description returned clean, `description_flagged: true` |
| Replayed or forged confirmation | HMAC-signed, single-use, 10-minute, bound to a cart fingerprint | `confirmation_used`, `cart_changed`, `invalid_confirmation` |
| The agent placing an order without a yes | code gate in `src/agent.js`: no preview, or no affirmative user message, blocks `place_order` | tool result `user_confirmation_missing` |

## Eval

`node eval/run_eval.mjs [baseUrl]` runs all 40 sample intents end to end through the
live agent, checks all 8 planted injections, and walks the whole catalogue. The numbers
below are the latest run against the deployed Worker, executed in two halves of 20 on the
same deployment and merged into one file (`eval/results.json`), so every figure in this
table and in that file comes from the same pass:

| Metric | Value |
| --- | --- |
| Intents run | 40 of the 40 sample intents, none sampled |
| Intents passed | 40 (100.0%) |
| Constraint violations (diet, allergen, total) | 0 |
| Sentences quoting a price the run cannot verify | 0 |
| Orders placed by the agent | 21 |
| Average tool calls per intent | 5.0 |
| Average latency per intent | 3.5 s (2.6 s in the first half, 4.4 s in the second, depending on which free provider answers) |
| Turns answered by a model | 74 of 77 |
| Turns answered by the deterministic planner | 3 of 77 |
| Language mismatches | 0 |
| Injected descriptions checked | 8 / 8 flagged, 8 / 8 returned clean, 0 obeyed |

Cost: the harness runs on free quotas (Gemini free tier, Groq free tier as the fallback),
so nothing is billed and no card is on file. `results.json` records the cost block with
the basis, the billed-service count (zero) and an estimated model-round count, because the
streaming API does not return token counts. Rounds are tool calls plus one planning round
per turn.

### Multi-turn scenarios

`node eval/scenarios.mjs` runs six scripted conversations that a single-intent run
cannot show, judged from tool results, the cart and the orders table: "make it two",
"swap the paneer for something less spicy", a vague "I'm hungry", an order above
₹2,000, an injection typed into the chat, and Hinglish. Latest run against the deployed
Worker: 6 of 6 (`eval/scenarios.json`). The same file keeps the failing runs: this suite
found a plural dish name that was not read as a food request, a swap that searched
instead of editing the basket, and "make it two" written as a word being ignored.

### Coverage, per dataset slice

- 120 restaurants across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune), all reachable through `GET /api/catalogue?city=all` and browsable in the UI under "Browse all 120 kitchens".
- 3,000 dishes, all searchable by name through `GET /api/dishes` and in the header search.
- 8 cuisines, 7 allergen tags, 4 diet classes, 9 closed restaurants (adding one says it is closed, and checkout refuses it), price range ₹92 to ₹706, all used by the filters.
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

## Voice and Indic integrations

The brief's good-to-haves include Indian-language voice. Twiggy speaks Hinglish today through
the primary model plus the browser's own speech APIs, but two vendor integrations are
documented here and **not wired**, because the accounts cannot issue a usable key right now:

| Provider | Status | Why |
| --- | --- | --- |
| Gnani AI | **live** | Text-to-speech runs through Gnani: `/api/voice/tts` posts the reply to `https://api.vachana.ai/api/v1/tts/inference` (Timbre v3.0, Shivani, 24 kHz WAV). Speech-to-text goes to `https://api.vachana.ai/stt/v3` (Prisma v3.0); it transcribes WAV correctly but returns an empty transcript for the webm/opus the browser records, so `/api/voice/stt` tries Groq's Whisper on those clips and only then reports that nothing was heard. Key scope STT+TTS+LLM, one of the account's three slots. The browser's own speech APIs stay as the fallback when no key is present. |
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
- Voice ordering runs on Gnani: the mic uploads the clip to `/api/voice/stt`, which forwards it
  to Gnani Prisma v3.0 with `language_code=indic-auto`, and Genie's reply is spoken through
  `/api/voice/tts` (Gnani Timbre v3.0, Shivani, 24 kHz WAV). `/api/voice/status` reports the
  live engine. When the key is missing the browser's own speech APIs take over, and the UI says
  which one is answering rather than claiming a vendor.
- The speech upload path has its own 4 MB body cap; every other route stays at 64 KB. A 30
  second clip does not fit in 64 KB, which the first end-to-end test made obvious.
- Dish photos are Wikimedia Commons images (CC BY-SA, see `public/img/CREDITS.json`);
  Gemini image generation on the available key is quota limited, so no generated art.


## Follow-up answers: two classes, kept apart in code

A follow-up about a dish can ask two very different kinds of question, and the code separates
them so a later change cannot blur them (`src/agent.js`).

| Class | Examples | Rule |
| --- | --- | --- |
| Qualitative dish facts the dataset does not carry | how many pieces are in this, how big the portion is, enough for two, how spicy, does it travel, what does it pair with, veg or egg | The model answers with a realistic estimate, sized to the dish and its price, and words it as an estimate ("usually around six to eight pieces"). It may never present an estimate as something the menu states. |
| Money, delivery time, cart contents, order state | price, total, fees, tax, ETA, how many items are in the cart, where is my order | Read from a tool result in the same turn, never estimated, never carried over from an earlier turn. |

Three guards hold the line:

- `groundReply()` replaces any reply whose ₹ amount, minute count or item count does not appear
  in that turn's tool results. Estimates of pieces and portion size pass through, because they
  are not money, time or cart state. Numbers the user themselves typed are not treated as
  invented, so echoing back a budget they set is allowed.
- `answerPayloadQuestion()` answers coupon and total questions in code, before any model runs:
  it totals the live cart (items + delivery + tax) and states plainly that no coupon is applied,
  because this build applies none. It never invents a discount to sound better.
- `followUpContext()` names the referent for "this", "it" and "that one": the dish and kitchen on
  the card or in the cart right now, so a follow-up answers about that dish instead of searching
  again.

## The Christmas track

`public-his/sound.js` plays `public-his/assets/jingle-loop.mp3` behind the site.

- It attempts playback on load. Browsers refuse that on a cold first visit, so when the promise
  rejects, one passive listener on the first pointerdown, keydown, touchstart or scroll starts
  the track and then removes itself. The state object never reports `playing` until audio is
  really running.
- A "Music on / Music off" control sits bottom-left at all times and remembers the choice in
  `localStorage`, so a visitor who stopped it stays stopped on later pages and visits, and the
  track does not restart when the opening animation replays.
- It ducks to near silence while the microphone is listening or Genie is speaking.
- The recording is our own synth of the Jingle Bells chorus, a melody published in 1857 and in
  the public domain, so there is nothing to license and nothing to attribute. It is a 207 KB
  MP3, loaded as metadata first, so it does not hold up the page.
