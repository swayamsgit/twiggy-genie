# Demo video: shot list and narration

Three minutes, one take if possible. Record on a laptop at full width, then repeat the
Genie section on a phone. Every step below works on the live site today.

## 0:00-0:15 · Open
**Show:** https://twiggy-genie.pages.dev loading, the train intro, the hero.
**Say:** "Twiggy Genie. Order food by talking to an AI assistant, over MCP. This is the
Christmas Express build: a real backend, a real agent, and a real MCP server."

## 0:15-0:40 · Browse
**Show:** scroll the rails, tap a category, open a restaurant menu, add a dish.
**Say:** "Everything here is the API: 120 kitchens and 3,000 dishes across six cities,
seeded from the dataset. The menu you see is filtered by my own diet and allergens
before it reaches the screen."

## 0:40-1:05 · Guardrails
**Show:** profile, switch diet to Veg, tap an allergen like peanut, reopen a menu.
**Say:** "The guardrails are code, not prompt text. Allergens, diet, budget and closed
kitchens are enforced on the server, so the model cannot talk its way past them."

## 1:05-1:50 · Genie
**Show:** Ask Genie, type "veg dinner for two under 700". Let the trace run, then the
preview card, then Place order, then the tracking timeline.
**Say:** "Genie plans, calls tools, and shows its work. It prices the cart first, hands
back a single-use confirmation, and only then places. Delivery status streams live."

## 1:50-2:15 · Voice
**Show:** tap the mic, say "order a veg dinner under six hundred", then "yes, place it".
**Say:** "Same turn, spoken. It listens, the words land in the composer, the reply is
spoken back, and a spoken yes presses the same confirmation the button would."

## 2:15-2:35 · Group order
**Show:** profile, Group order, copy the share link, open it in a second window as a
guest, add a dish, come back and claim it.
**Say:** "Share a link, anyone adds dishes without an account, and the cart comes back to
the person who started it."

## 2:35-2:55 · MCP
**Show:** the API docs page, then a terminal:
```bash
curl -s -X POST $BASE/api/eval/token -H 'content-type: application/json' -d '{"diet":"veg","budget":500}' | jq -r .token
curl -s $BASE/mcp -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_restaurants","arguments":{"query":"biryani"}}}' | jq
```
**Say:** "The same backend is an MCP server, so any assistant can order through it, with
the same guardrails."

## 2:55-3:00 · Close
**Show:** the site, then the eval numbers.
**Say:** "40 of 40 intents, zero constraint violations, eight of eight injection attempts
blocked. Live at twiggy-genie.pages.dev."
