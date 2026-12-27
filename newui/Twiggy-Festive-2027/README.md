# Twiggy — New Year 2027

A responsive frontend built with HTML, CSS and browser JavaScript. No build, dependency install, credentials or sign-in needed. All assets are bundled.

## Run locally

Open index.html for a quick look. For group tabs, clipboard access and browser voice features, serve this folder on localhost.

```sh
python3 -m http.server 8080
```

Open http://localhost:8080/ in a modern browser. The optional music starts only when tapped. The countdown skips automatically if reduced motion is enabled. Press / to search.

## Try the flows

- Choose a city in the header. Browse by category or scroll to Restaurants near you and select Browse all kitchens or All dishes. Switching cities resets the personal cart.
- Select a diet and allergens in Profile, then Save profile. Menus keep incompatible items visible. Ingredient, price, availability and delivery data are illustrative.
- Ask Genie for “Pizza in 30 mins”, then “add first” and “make it two”. The composer supports speech recognition where the browser permits it. The language toggle changes the prompts and the recognition locale. The local responder understands a limited set of English and Hindi requests.
- Add several portions until the **final bill** exceeds ₹2,000. The first placement attempt only arms a second confirmation. The order tracker compresses five stages into one minute, allowing cancellation for the first 30 seconds. Check Your orders or Ask Genie for updates.
- Open Profile → Group order, pick one kitchen, then choose Open guest view. Join with a different name in the new tab. Try adding an item and voting for another. In the host tab convert votes, then review and place. Voted items are credited to the voter. The personal cart remains separate.
- Group changes sync through browser storage on the same origin and browser profile. Opening a link on another device needs your group API. Copy and WhatsApp prepare the invite, and sending stays with the user. Use sample names and addresses only.

## Integrating your backend

The bundle contains no server or API secrets. The demo adapter is synchronous and returns local snapshots. It makes no requests to your REST or MCP services. Start in **adapter.js**. The table names the current adapter methods and their consumers. These are local names, not proposed endpoints.

| Feature | Adapter methods | UI in app.js |
| --- | --- | --- |
| Anonymous session, profile and personal cart | session, save | state, sync, changeCity, saveProfile, changeCart |
| City catalogue and menus | catalogue | init, results, searchBody, line |
| Price, fees, discounts and warnings | quote | amount, bill, preview, chatPreview |
| Placement, tracking and history | place, stage, orders, cancel | placeOrder, tracking, updateOrders |
| Genie messages and sample weather | reply, weather | ask, chatView, messages |
| Shared room and participants | room, createRoom, saveRoom | enterGroup, visit, join, groupAction, pollGroup |

For network calls, hydrate the guest and city catalogue before init. Keep synchronous reads from a client cache for rendering, including quote and order status. Await server mutations in the action handlers before updating the cache and redrawing. The current sync function also runs during renders, so keep it local and send profile and cart changes only on actual edits. Show pending and error states while waiting for responses.

Map your response fields to the view model below, or change the adapter and consumers together.

- Profile uses name, city, address, budget, diet and avoid. The cart is a mapping of dish ID to integer quantity.
- Each kitchen uses id, name, city, cuisine, cat (category index), rating, open, hours, band (1–3), eta in minutes and deal as a percentage. Each dish uses id, name, price in rupees, veg (veg, egg or nonveg), jain, spice, allergens, prep, rating and r pointing to its kitchen object. Keep one shared kitchen object per ID. catalog.js contains 120 kitchens and 3,000 dishes. The demo adds sample menus to fill missing categories.
- Replace the sample totals with a backend preview and keep its confirmation ID bound to the exact cart and address. Invalidate it after edits. Require explicit confirmation before placement and a second confirmation above ₹2,000. Enforce authorisation, order idempotency, budget, kitchen availability, diet and allergen checks on your server.
- Map order events to the zero-based stages in app.js. The demo uses step −1 for cancelled orders. Replace polling with your events or WebSocket updates if available. Route changes to both tracking and Genie.
- Chat messages support q, text, traces (an array of short descriptions), matches (resolved dishes), preview and track (order ID). Pass real trace lines and streamed text to updateMessages. Never put secret credentials or raw tool output in the UI.
- For shared rooms replace browser storage with authenticated host and scoped guest operations. Use server-issued invitations, validated mutations and server versions for concurrent changes. Only the host can place. Keep the group query parameter when serving the frontend.
- Render remote values as text or escape them with esc before inserting them into HTML. Use trusted identifiers and validate all media and links. Remove demo-only notices and fixture fallbacks once connected.

## Files

- index.html contains the shell, home page, drawer and audio player.
- style.css and midnight.css define responsive layout, components and the cherry and champagne theme.
- midnight.js handles the intro, replay, fireworks, pointer trail and reduced motion.
- app.js handles screen rendering, actions and browser-only interactions.
- adapter.js and catalog.js contain the sample service behaviour and data.
- assets contains fonts and their licences, food artwork, mascot, cursor, SVGs and an original music loop.
