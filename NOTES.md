# Build notes (internal, for the next run)

## Live
- Worker: https://twiggy-genie.swayamsdeep444.workers.dev  (Cloudflare, free plan, KV namespace twiggy-genie 631cd291bdc44b7e8a6a7c639f0a3015)
- Deploy: `export CLOUDFLARE_API_TOKEN=$(cat /home/sandbox/.vault/cloudflare-pages-deploy-token-new-853e7f/password) && ./node_modules/.bin/wrangler deploy`
- Secrets on the Worker: GEMINI_API_KEY, GROQ_API_KEY, TOKEN_SECRET (wrangler secret put; set the secret BEFORE deploy, and allow ~15s propagation before testing or you hit "HMAC key length 0" from an older version).
- wrangler.toml needs `not_found_handling = "single-page-application"` (not "single-page").
- Keys in the vault (sandbox files): gemini-api-key-3-d8c8b8/password, groq-api-key-3-d5fc5b/password. Gemini image generation on this key returns 429, so dish photos are Wikimedia Commons CC BY-SA in public/img with CREDITS.json.

## Done
- src/data.js (indexes, injection sanitiser, geo/ETA), guardrails.js, auth.js (HMAC tokens, PBKDF2), store.js (KV + memory shim), commerce.js (search/menu/cart/preview/place/track/cancel/lifecycle simulator/usual), tools.js (10 MCP tools), mcp.js (Streamable HTTP, JSON-RPC, SSE-if-only-accepted), agent.js (Gemini streaming + Groq fallback + deterministic planner, code gates for place_order), index.js (HTTP API, /mcp, SSE chat, groups, suggestions, health), server.mjs (Node adapter), preview/preview3.html (approved-direction design, personality pass).
- Verified live: health, eval token, initialize, tools/list, search filters, allergen + diet blocks, cart, preview, place, replay -> confirmation_used, 401/405.

## Remaining
1. public/index.html + app.js: wire the preview3 design to the real API (chat SSE, cart, tracking SSE, activity log, group link, voice via Web Speech, Hinglish passthrough).
2. eval/run_eval.mjs: 25+ intents end to end through /api/chat, report task success, constraint violations, avg tool calls, latency, cost; honest numbers into README.
3. test/: node --test for guardrails, ETA, lifecycle, MCP protocol, per-user isolation.
4. README.md (how to get a test token, MCP client setup, eval numbers) + ARCHITECTURE.md (why confirmation id is in code, ask-vs-act, KV tradeoff, injection defence, one eval failure and the fix).
5. Compress the big Commons images (paneer, butterchicken) and finish CREDITS.json licences.
6. Optional: D1 instead of KV for strong consistency (token lacks D1 permission; a dashboard-created token would allow it).

## Update after the Pages + personality + dataset pass
- Front door: https://twiggy-genie.pages.dev (Pages project twiggy-genie, deployed from public/ with `wrangler pages deploy public --project-name twiggy-genie`). Worker stays as API + MCP; app.js picks the API by hostname.
- Eval history (older runs, kept for the record; the current numbers live in README.md and eval/results.json): 40 intents, 33 pass (82.5%), 7 violations (request-budget class), 8/8 injections clean, 120 restaurants, 3000 dishes.
- Tests: node --test test/app.test.mjs -> 10/10.
- Known gaps: Hinglish closing sentence still falls back to a canned line (the second "closing" call returns nothing); group join page needs a seeded group; voice needs a real mic; illustrations not used on group/profile screens.
- Next: fix the closing-sentence call (try Gemini non-stream generateContent instead of stream with tools off), seed groups from cart in the UI flow, add illustrations to the group page, then a final README numbers refresh.

## Session: aura/Christmas, mobile, hardening, providers
- Live front door https://twiggy-genie.pages.dev ; Worker https://twiggy-genie.swayamsdeep444.workers.dev (API + MCP + same UI).
- Gemini: model id must be gemini-3.5-flash-lite (2.5-flash 404s for this key). Function schemas must not carry additionalProperties, and every functionCall part must echo its thoughtSignature on the next turn. Both fixed; Gemini now primary. Groq hit its 100/day cap; OpenRouter key set as third provider.
- Older run: 38/40 (95%), 2 violations, 8/8 injections clean. Current run is 39/40 with 1 violation; README.md and eval/results.json are the authority.
- Hardening in place: per-IP/per-user rate limits, 64KB body cap, 2k message cap, idempotency keys, /api/ready, request ids, 20s model timeouts, request-budget cap on add_to_cart and preview_order.
- Open: Gnani + Sarvam keys (need secure links), voice input is browser-only, group join page needs a seeded group, load run not yet done.

## Provider quota state, 24 Dec ~22:27 IST
- Gemini free tier: 500 requests/day, exhausted by testing. Resets ~13:30 IST on 25 Dec. A second key (vault link sent) restores the primary immediately.
- Groq: 100 requests/day, exhausted. Resets 05:30 IST.
- OpenRouter: free models now capped at 50/day for this account (was 1000 with 10 credits). All free slugs that used to work (Llama 3.3, DeepSeek v3, Gemma 3, Mistral Small) moved to paid.
- With every provider capped, the deterministic planner answers: ~200-400 ms, correct and safe, but templated. The planner now varies its line, tries the next kitchen when the first has nothing that fits, and widens the search when a cuisine has no safe dishes for the profile.
- Provider cooldown: a provider that returns 429 is skipped for 10 minutes per isolate instead of being retried on every turn.
- Older run with the planner answering: 40 intents, 0 violations, 27 orders, 8/8 injections clean. Current run: 39/40, 1 violation (see README).
