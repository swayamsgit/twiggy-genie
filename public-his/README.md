# Twiggy Christmas Express

Extract the ZIP, keep the assets folder alongside index.html, and open index.html in a modern browser. The page runs without a build step or internet connection.

For local development, run `python3 -m http.server 8000` in this folder and open http://localhost:8000/ in your browser.

## Files

- index.html contains the page structure.
- style.css and app.js control the main app, menus, cart and Genie demo.
- holiday.css and holiday.js control the Christmas theme, animated train intro, snowfall and reindeer cursor.
- catalog.js contains the local menu data from the Twiggy dataset. The additional sample menus are in app.js.
- assets contains the artwork, fonts and font licences.

## Trying the demo

The intro opens the homepage automatically. Select Replay intro to watch it again. The reindeer pointer appears with a mouse. Reduced-motion settings skip automatic playback.

Try Ask Genie with “Spicy veg under ₹300” or choose Surprise me below the top restaurants. Preferences and cart contents are saved locally when browser storage is available.

This build is wired to the live Twiggy Genie backend. Menus, prices, delivery times and
guardrails come from the API, the cart and orders are the server's, and Genie is the real
agent streamed over SSE. `live.js` holds the wiring; `app.js`, `style.css` and `holiday.css`
hold the design. There is no payment step: orders are placed and tracked, nothing is charged.
