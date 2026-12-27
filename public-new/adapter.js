'use strict';
/* Real adapter: reads come from the Twiggy Worker, writes go to it.
 *
 * app.js renders synchronously, so this file keeps a client cache: the city
 * catalogue, the current quote and the order list. Network work happens in the
 * bootstrap and in the mutation helpers, which app.js awaits before redrawing.
 * Nothing here invents a number: totals, fees, ETAs and warnings come from the
 * server's own preview, and the confirmation id is the server's.
 */
const api = (() => {
  const BASE = 'https://twiggy-genie.swayamsdeep444.workers.dev';
  const CATEGORIES = ['Biryani','Cakes','Pizza','Chinese','South Indian','Burgers','North Indian','Momos','Healthy','Street Food','Seafood','Desserts'];
  const DIET_OUT = { All: 'nonveg', Veg: 'veg', 'Non-veg': 'nonveg', Jain: 'jain' };
  const DIET_IN = { veg: 'Veg', nonveg: 'All', jain: 'Jain', eggitarian: 'All' };
  const STAGES = ['placed','accepted','preparing','out_for_delivery','delivered'];

  let token = null;
  const cats = {};                 // city -> {list, menus}
  const quotes = new Map();        // cart key -> quote
  let ordersCache = [];
  let previewCache = null;         // last server preview, with its cart key
  let redrawHook = function () {};
  let rooms = {};                  // group id -> room payload
  let sessionId = null;            // chat session, kept for the conversation

  const state = { user: '', email: null, city: 'Mumbai', name: '', address: '', budget: 0, diet: 'All', avoid: [], saved: [], cart: {}, rooms: {} };

  function readLS(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
  function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  async function call(path, opts) {
    opts = opts || {};
    const res = await fetch(BASE + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error((body && body.error && body.error.message) || 'Request failed');
      err.code = body && body.error && body.error.code;
      err.status = res.status;
      throw err;
    }
    return body;
  }

  // --- view-model mapping --------------------------------------------------
  function mapKitchen(r) {
    return {
      id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
      cat: Math.max(0, CATEGORIES.indexOf(r.cuisine)),
      rating: r.rating, open: Boolean(r.is_open && r.accepting_orders),
      hours: r.open_hours || '', band: r.price_band || 2,
      eta: r.eta_minutes, deal: r.best_festive_pct || 0, menu: [],
      lat: r.lat == null ? null : r.lat, lng: r.lng == null ? null : r.lng,
      description: r.description || '', coupons: r.coupons || [],
    };
  }
  function mapDish(d, kitchen) {
    return {
      id: d.id, name: d.name, price: d.price, veg: d.veg_type,
      jain: Boolean(d.jain_friendly), spice: d.spice_level,
      allergens: d.allergens || [], prep: d.prep_minutes, rating: d.rating, r: kitchen,
      description: d.description || '',
    };
  }
  function buildCity(city, kitchens, menusByKitchen) {
    const list = kitchens.map(mapKitchen);
    const byId = new Map(list.map((k) => [k.id, k]));
    const menus = [];
    for (const k of list) {
      for (const d of menusByKitchen[k.id] || []) menus.push(mapDish(d, byId.get(k.id)));
    }
    for (const k of list) k.menu = menus.filter((d) => d.r === k).map((d) => d.id);
    cats[city] = { list, menus };
    return cats[city];
  }

  async function loadCity(city) {
    const cat = await call('/api/catalogue?city=' + encodeURIComponent(city) + '&limit=60');
    // Every kitchen the city has, not a first page of them: the browse and search
    // screens can only find what is in this list, and the API already returns the
    // whole city, so cutting it here hid a third of the catalogue from the UI.
    const kitchens = cat.results || [];
    const menusByKitchen = {};
    const queue = kitchens.slice();
    const workers = Array.from({ length: 6 }, async () => {
      while (queue.length) {
        const k = queue.shift();
        try {
          const menu = await call('/api/restaurants/' + k.id + '/menu');
          menusByKitchen[k.id] = menu.dishes || [];
        } catch { menusByKitchen[k.id] = []; }
      }
    });
    await Promise.all(workers);
    return buildCity(city, kitchens, menusByKitchen);
  }

  // --- session -------------------------------------------------------------
  async function bootstrap() {
    const saved = readLS('twiggy27:token', null);
    let profile = null;
    if (saved) {
      token = saved;
      try { profile = (await call('/api/me')).profile; } catch { token = null; }
    }
    if (!token) {
      const minted = await call('/api/token', { method: 'POST', body: { name: readLS('twiggy27:name', '') || undefined, city: readLS('twiggy27:city', undefined) } });
      token = minted.token;
      writeLS('twiggy27:token', token);
      profile = minted.profile;
    }
    applyProfile(profile);
    state.user = readLS('twiggy27:user', '') || profile.name || 'you';
    try { const me = await call('/api/me'); state.user = me.user_id || state.user; state.email = me.email || null; writeLS('twiggy27:user', state.user); applyProfile(me.profile); } catch {}
    try {
      const cart = await call('/api/cart');
      state.cart = {};
      for (const it of (cart.cart && cart.cart.items) || []) state.cart[it.dish_id] = it.qty;
    } catch {}
    try { ordersCache = mapOrders((await call('/api/orders')).orders || []); } catch { ordersCache = []; }
    // Give a fresh account the area its own city implies, so quotes and the
    // delivery line are never blank. Only when the server has no address.
    if (!state.address) {
      state.address = (window.cities && window.cities[state.city]) || '';
      if (state.address) call('/api/me', { method: 'PATCH', body: { address: state.address } }).catch(() => {});
    }
    await loadCity(state.city);
  }

  function applyProfile(profile) {
    if (!profile) return;
    state.name = profile.name && profile.name !== 'Guest' ? profile.name : (state.name || '');
    state.city = profile.city || state.city;
    // A fresh account has no address; the app's own city area is the honest default,
    // and the server preview needs an address to quote against.
    state.address = profile.address || state.address || (window.cities && window.cities[profile.city]) || '';
    state.budget = profile.budget == null ? 0 : profile.budget;
    state.diet = DIET_IN[profile.diet] || 'All';
    state.avoid = (profile.allergens || []).slice();
  }

  function session() { return state; }

  let saveTimer = null, lastProfile = '';
  function save(next) {
    Object.assign(state, next);
    const patch = { name: state.name, city: state.city, address: state.address, budget: state.budget || null, diet: DIET_OUT[state.diet] || 'nonveg', allergens: state.avoid };
    const key = JSON.stringify(patch);
    if (key === lastProfile) return;
    lastProfile = key;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { call('/api/me', { method: 'PATCH', body: patch }).catch(() => {}); }, 300);
  }

  // --- catalogue -----------------------------------------------------------
  function catalogue(city) {
    if (!cats[city]) {
      cats[city] = { list: [], menus: [] };
      loadCity(city).then(() => redrawHook()).catch(() => {});
    }
    return cats[city];
  }

  // --- quote ---------------------------------------------------------------
  const cartKey = (cart) => JSON.stringify(Object.keys(cart).sort().map((k) => [k, cart[k]]));
  function quoteFrom(preview, cart, dishes) {
    const ds = Object.keys(cart).map((id) => dishes.find((d) => d.id === id)).filter(Boolean);
    const n = Object.values(cart).reduce((a, b) => a + b, 0);
    const t = (preview && preview.totals) || {};
    const kitchen = preview && preview.restaurant ? (cats[state.city].list.find((k) => k.id === preview.restaurant.id) || ds[0]?.r) : ds[0]?.r;
    return {
      ds, n, r: kitchen,
      sub: t.subtotal || 0, off: t.festive_discount || 0, coupon: t.coupon_discount || 0, couponLabel: t.coupon ? t.coupon.label : '',
      coupons: t.coupons || [], delivery: t.delivery_fee || 0, tax: t.taxes || 0, total: t.total || 0,
      festive_min: t.festive_min_subtotal || 0, festive_capped: Boolean(t.festive_capped),
      closing: Boolean((preview && (preview.warnings || []).some((w) => /clos/i.test(w.code || w.message || '')))),
      pending: !preview,
    };
  }
  function quote(cart) {
    const key = cartKey(cart);
    if (quotes.has(key)) return quotes.get(key);
    const dishes = cats[state.city] ? cats[state.city].menus : [];
    const provisional = quoteFrom(null, cart, dishes);
    refreshQuote(key).catch(() => {});
    return provisional;
  }
  // A cart that is not the live cart: the party planner prices its own combo
  // through the server, so the figure on screen is the kitchen's own bill.
  async function previewCart(items) {
    const out = await call('/api/quote', { method: 'POST', body: { items, city: state.city } });
    const dishes = cats[state.city] ? cats[state.city].menus : [];
    const cart = {};
    for (const i of items) cart[i.dish_id] = i.qty;
    return quoteFrom({ totals: out.totals, restaurant: out.restaurant }, cart, dishes);
  }
  async function refreshQuote(key) {
    const preview = await call('/api/orders/preview', { method: 'POST', body: {} });
    const dishes = cats[state.city] ? cats[state.city].menus : [];
    const q = quoteFrom(preview, state.cart, dishes);
    quotes.set(cartKey(state.cart), q);
    previewCache = { key: cartKey(state.cart), preview };
    redrawHook();
    return q;
  }

  // --- cart mutations ------------------------------------------------------
  async function setCart(cart) {
    const wanted = Object.keys(cart).filter((id) => cart[id] > 0);
    const server = await call('/api/cart');
    const current = ((server.cart && server.cart.items) || []).reduce((m, it) => (m[it.dish_id] = it.qty, m), {});
    if (!wanted.length) { if (Object.keys(current).length) await call('/api/cart', { method: 'DELETE' }); }
    else {
      const first = wanted[0];
      if (Object.keys(current).length && !current[first]) await call('/api/cart', { method: 'DELETE' });
      for (const id of wanted) {
        if (current[id] === cart[id]) continue;
        await call('/api/cart', { method: 'POST', body: { dish_id: id, qty: cart[id], replace_cart: id === first } });
      }
    }
    state.cart = Object.fromEntries(wanted.map((id) => [id, cart[id]]));
    const q = await refreshQuote(cartKey(state.cart));
    return q;
  }

  // --- orders --------------------------------------------------------------
  // The list endpoint returns {order_id, restaurant, status, total, placed_at, items};
  // the place endpoint returns a richer object. Accept both shapes.
  function mapOrder(o) {
    const restaurant = o.restaurant && typeof o.restaurant === 'object' ? o.restaurant.name : (o.restaurant || o.restaurant_name || '');
    const total = o.totals && o.totals.total != null ? o.totals.total : (o.total || 0);
    return {
      id: o.order_id || o.id, start: Date.parse(o.placed_at || o.created_at || Date.now()), eta: o.eta_minutes || 30,
      due: o.estimated_delivery_at ? Date.parse(o.estimated_delivery_at) : null,
      name: restaurant, city: state.city,
      address: o.address || state.address, total,
      groupId: o.group_id || null,
      paidWith: o.paid_with || null,
      walletAfter: o.wallet_balance_after == null ? null : o.wallet_balance_after,
      restaurantId: o.restaurant_id || null,
      lat: o.lat == null ? null : o.lat,
      lng: o.lng == null ? null : o.lng,
      stage: String(o.status || o.stage || 'placed').toLowerCase(),
      cancelled: Boolean(o.cancelled || String(o.status || '').toLowerCase() === 'cancelled'),
      lines: (o.items || []).map((it) => {
        if (typeof it === 'string') {
          const m = it.match(/^(\d+)\s*x\s*(.+)$/);
          return { qty: m ? Number(m[1]) : 1, name: m ? m[2] : it, price: 0 };
        }
        return { qty: it.qty, name: it.label || it.name, price: it.line_total != null ? it.line_total : (it.price || 0) };
      }),
    };
  }
  const mapOrders = (rows) => rows.map(mapOrder);
  function orders() { return ordersCache; }
  function stage(o) {
    const idx = STAGES.indexOf(o.stage);
    const step = o.cancelled ? -1 : (idx < 0 ? 0 : idx);
    // Count down to the promised time the server recorded, not to a guess. A
    // promise already in the past reads as arriving now, never as "0 min left".
    const due = o.due || (o.start + (o.eta || 30) * 60000);
    const mins = Math.max(0, Math.ceil((due - Date.now()) / 60000));
    return { step, mins, late: due - Date.now() < 0 };
  }
  async function place(quoteObj, cart, address, groupId, ack, payWith) {
    if (!previewCache || previewCache.key !== cartKey(cart)) await refreshQuote(cartKey(cart));
    const body = { confirmation_id: previewCache.preview.confirmation_id, address };
    if (groupId) body.group_id = groupId;
    // The sheet's own second tap is the user's yes above Rs 2,000.
    if (ack) body.over_budget_ack = true;
    if (payWith) body.pay_with = payWith;
    let placed;
    try {
      placed = await call('/api/orders', { method: 'POST', body });
    } catch (err) {
      // A confirmation is single use. If it was already spent, or went stale, drop it
      // so the next attempt prices the cart again instead of reusing a dead id.
      if (err && ['confirmation_used', 'confirmation_expired', 'invalid_confirmation', 'cart_changed', 'total_changed'].includes(err.code)) {
        previewCache = null;
        quotes.delete(cartKey(cart));
      }
      throw err;
    }
    previewCache = null;
    quotes.delete(cartKey(cart));
    const order = mapOrder(placed.order || placed);
    ordersCache = [order, ...ordersCache];
    return order;
  }
  async function cancel(id) {
    try { await call('/api/orders/' + id + '/cancel', { method: 'POST', body: {} }); } catch { return false; }
    const o = ordersCache.find((x) => x.id === id);
    if (o) o.cancelled = true;
    return true;
  }
  async function refreshOrders() { ordersCache = mapOrders((await call('/api/orders')).orders || []); return ordersCache; }

  // --- accounts ------------------------------------------------------------
  // A guest session is a real account with no email. Signing in swaps the token
  // and re-hydrates everything; converting keeps the guest's cart and orders.
  function account() {
    return { email: state.email || null, name: state.name || '' };
  }
  async function adoptSession(token) {
    token = token || null;
    if (token) writeLS('twiggy27:token', token);
    const me = await call('/api/me');
    state.user = me.user_id || state.user;
    state.email = me.email || null;
    applyProfile(me.profile);
    state.cart = {};
    for (const it of (me.cart && me.cart.items) || []) state.cart[it.dish_id] = it.qty;
    ordersCache = mapOrders((me.orders || []));
    return state;
  }
  async function signIn(email, password) {
    const out = await call('/api/auth/login', { method: 'POST', body: { email: String(email).trim(), password } });
    token = out.token;
    return adoptSession(out.token);
  }
  async function signUp(email, password, name) {
    const body = { email: String(email).trim(), password, name };
    const out = await call(token ? '/api/auth/convert' : '/api/auth/signup', { method: 'POST', body });
    token = out.token;
    return adoptSession(out.token);
  }
  async function signOut() {
    try { localStorage.removeItem('twiggy27:token'); } catch {}
    const minted = await call('/api/token', { method: 'POST', body: { name: state.name || undefined, city: state.city } });
    token = minted.token;
    writeLS('twiggy27:token', token);
    return adoptSession(token);
  }

  // --- genie ---------------------------------------------------------------
  // The server streams the turn: tool calls, tool results, guard verdicts, a
  // preview or a placed order, then the final line. Every trace line and the
  // reply text come from those frames, never from a local guess.
  const PLAIN = {
    search_restaurants: 'Looking for kitchens', get_menu: 'Reading the menu', add_to_cart: 'Adding to your cart',
    view_cart: 'Checking your cart', preview_order: 'Working out the bill', place_order: 'Placing the order',
    track_order: 'Checking on the order', update_profile: 'Saving your preferences', compare_landed_cost: 'Comparing landed cost',
    suggest_dishes: 'Picking a few dishes', set_eat_time: 'Setting your eat time',
  };
  const PLAIN_ERROR = {
    over_request_budget: 'That comes to more than your budget', allergen_conflict: 'That dish has an allergen you asked me to avoid',
    diet_conflict: 'That dish does not match your diet', guardrail_violation: 'That dish breaks one of your food rules',
    empty_cart: 'Your cart is empty', restaurant_closed: 'That kitchen is closed right now', cart_restaurant_mismatch: 'One cart, one kitchen',
    reply_regrounded: 'I re-checked the numbers against the kitchen', reply_relanguaged: 'I re-checked the wording',
  };

  async function reply(q, ctx, hooks) {
    hooks = hooks || {};
    const traces = [];
    const emitTrace = () => { if (hooks.trace) hooks.trace(traces.slice()); };
    const res = await fetch(BASE + '/api/chat', {
      method: 'POST',
      headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
      body: JSON.stringify({ message: q, session_id: sessionId || undefined }),
    });
    if (!res.ok) {
      const bad = await res.json().catch(() => null);
      throw new Error((bad && bad.error && bad.error.message) || 'Genie is unavailable right now.');
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '', streamed = '', finalText = '', preview = null, order = null, trackId = null;
    const upsert = (tool, text) => {
      const at = traces.findIndex((t) => t.tool === tool);
      if (at >= 0) traces[at] = { tool, text }; else traces.push({ tool, text });
      emitTrace();
    };
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (const part of parts) {
        const line = part.split('\n').find((l) => l.indexOf('data: ') === 0);
        if (!line) continue;
        let frame;
        try { frame = JSON.parse(line.slice(6)); } catch { continue; }
        if (frame.type === 'session') sessionId = frame.session_id;
        if (frame.type === 'tool_call') { streamed = ''; upsert(frame.name, (PLAIN[frame.name] || frame.name.replace(/_/g, ' ')) + '…'); }
        if (frame.type === 'tool_result') {
          const label = PLAIN[frame.name] || frame.name.replace(/_/g, ' ');
          upsert(frame.name, (frame.ok ? '✓ ' : '⚠ ') + label + (frame.ok ? (frame.summary ? ' · ' + frame.summary : '') : ' · ' + (PLAIN_ERROR[(frame.error && frame.error.code) || ''] || 'not possible')));
        }
        if (frame.type === 'guard') upsert('guard', (frame.code && /^reply_/.test(frame.code) ? '✓ ' : '⚠ ') + (PLAIN_ERROR[frame.code] || 'a food rule applied'));
        if (frame.type === 'token' || frame.type === 'delta') { streamed += frame.text || ''; if (hooks.text) hooks.text(streamed); }
        if (frame.type === 'preview') { preview = frame.data; }
        if (frame.type === 'order') { order = frame.data; trackId = frame.data && frame.data.id; }
        if (frame.type === 'done') { finalText = (typeof frame.text === 'string' && frame.text.trim()) ? frame.text : streamed; }
      }
    }
    await syncCartFromServer();
    if (order) await refreshOrders();
    const msg = { q, text: finalText || streamed, traces: traces.map((t) => t.text) };
    if (preview || state.cart && Object.keys(state.cart).length) {
      await refreshQuote(cartKey(state.cart));
      msg.preview = Boolean(preview);
    }
    if (trackId) msg.track = trackId;
    return msg;
  }

  async function syncCartFromServer() {
    try {
      const out = await call('/api/cart');
      const items = (out.cart && out.cart.items) || [];
      state.cart = Object.fromEntries(items.map((it) => [it.dish_id, it.qty]));
    } catch {}
  }

  // --- party order: several kitchens in one order ---------------------------
  // The server owns the party: which kitchens are in it, the combined bill, the
  // single confirmation and the split placement. Nothing here adds up money.
  async function partyLoad() {
    const out = await call('/api/party');
    return out.party;
  }
  async function partyAdd(dish_id, qty = 1) {
    const out = await call('/api/party/items', { method: 'POST', body: { dish_id, qty } });
    return out.party;
  }
  async function partySetQty(dish_id, qty) {
    const out = await call('/api/party/items', { method: 'PATCH', body: { dish_id, qty } });
    return out.party;
  }
  async function partyPreview() {
    return call('/api/party/preview', { method: 'POST', body: {} });
  }
  async function partyPlace(confirmation_id, over_budget_ack) {
    return call('/api/party/place', { method: 'POST', body: { confirmation_id, over_budget_ack } });
  }
  async function partyStatus() {
    return call('/api/party/status');
  }
  async function partyClear() {
    await call('/api/party', { method: 'DELETE' });
    return null;
  }

  // --- group room ----------------------------------------------------------
  // The server owns the room: participants, votes, the one-kitchen rule, who may
  // place, and the group's own preview and confirmation id. This layer only maps
  // its view onto the shape his screens render.
  function signature(view) {
    return [view.status, view.restaurant_id || '', view.items.map((i) => i.dish_id + ':' + i.qty + ':' + i.participant_id).join(','), view.participants.length, view.votes.map((v) => v.dish_id + ':' + v.votes).join(',')].join('|');
  }
  function roomFromView(view) {
    const votesByPerson = {};
    for (const row of view.votes || []) {
      for (const voter of row.voters || []) {
        const person = view.participants.find((p) => p.name === voter);
        if (person) (votesByPerson[person.id] = votesByPerson[person.id] || []).push(row.dish_id);
      }
    }
    const people = view.participants.map((p) => ({
      id: p.id, name: p.name, diet: DIET_IN[p.diet] || 'All', avoid: p.allergens || [], host: Boolean(p.host),
      cart: view.items.filter((i) => i.participant_id === p.id).reduce((bag, i) => { bag[i.dish_id] = (bag[i.dish_id] || 0) + i.qty; return bag; }, {}),
      votes: votesByPerson[p.id] || [],
    }));
    const host = view.participants.find((p) => p.host);
    return {
      id: view.token, city: view.city, host: host ? host.id : null, people,
      version: signature(view), kitchen: view.restaurant_id || null,
      order: view.status === 'placed' ? { id: view.placed_order_id } : null,
      status: view.status, per_person: view.per_person || [], totals: view.totals, serverView: view,
    };
  }
  async function loadGroup(token) {
    const out = await call('/api/group/' + token);
    const room = roomFromView(out.group);
    rooms[token] = room;
    return room;
  }
  async function createRoom(host) {
    const out = await call('/api/group', { method: 'POST', body: { name: host.name, diet: DIET_OUT[host.diet] || 'nonveg', allergens: host.avoid || [], city: state.city } });
    const token = out.group.token;
    return loadGroup(token);
  }
  function room(id) { return rooms[id] || null; }
  function saveRoom(g) { rooms[g.id] = g; return g; }
  async function joinRoom(token, person) {
    const out = await call('/api/group/' + token + '/join', { method: 'POST', body: { name: person.name, diet: DIET_OUT[person.diet] || 'nonveg', allergens: person.avoid || [] } });
    return out.participant;
  }
  async function groupItems(token, participantId, dishId, qty) {
    const out = await call('/api/group/' + token + '/items', { method: qty > 0 ? 'POST' : 'PATCH', body: { participant_id: participantId, dish_id: dishId, qty } });
    return roomFromView(out.group);
  }
  async function groupVote(token, participantId, dishId) {
    const out = await call('/api/group/' + token + '/votes', { method: 'POST', body: { participant_id: participantId, dish_id: dishId } });
    return roomFromView(out.group);
  }
  async function groupConvert(token) {
    const out = await call('/api/group/' + token + '/votes/resolve', { method: 'POST', body: {} });
    return roomFromView(out.group);
  }
  async function groupPreview(token) {
    const out = await call('/api/group/' + token + '/preview', { method: 'POST', body: {} });
    return out.preview || out;
  }
  async function groupPlace(token, confirmationId) {
    const out = await call('/api/group/' + token + '/place', { method: 'POST', body: { confirmation_id: confirmationId } });
    return out.order || out;
  }
  function groupQuote(r) {
    if (!r || !r.totals) return null;
    const dishes = cats[r.city] ? cats[r.city].menus : [];
    const cart = r.people.reduce((bag, p) => { for (const [id, n] of Object.entries(p.cart)) bag[id] = (bag[id] || 0) + n; return bag; }, {});
    const t = r.totals;
    const kitchen = r.kitchen && cats[r.city] ? cats[r.city].list.find((k) => k.id === r.kitchen) : null;
    return {
      ds: Object.keys(cart).map((id) => dishes.find((d) => d.id === id)).filter(Boolean),
      n: Object.keys(cart).reduce((sum, id) => sum + cart[id], 0), r: kitchen,
      sub: t.subtotal || 0, off: t.festive_discount || 0, coupon: t.coupon_discount || 0, couponLabel: t.coupon ? t.coupon.label : '',
      coupons: t.coupons || [], delivery: t.delivery_fee || 0, tax: t.taxes || 0, total: t.total || 0,
      closing: false, pending: false,
    };
  }

  // --- Twiggy Wallet -------------------------------------------------------
  let walletCache = null;
  async function wallet(force) {
    if (walletCache && !force) return walletCache;
    const out = await call('/api/wallet');
    walletCache = out.wallet;
    return walletCache;
  }
  function walletSync() { return walletCache; }
  async function topUp(amount) {
    const out = await call('/api/wallet/topup', { method: 'POST', body: { amount } });
    walletCache = out.wallet;
    if (redrawHook) redrawHook();
    return walletCache;
  }
  // Five dishes for a stated constraint, priced by the server after its own coupon.
  async function suggest(text, extra) {
    return call('/api/suggest', { method: 'POST', body: Object.assign({ text, city: state.city }, extra || {}) });
  }
  // Per-dish order counts from the server: the same numbers the home page ranks on.
  let popularCache = null;
  function popular() { return popularCache || {}; }
  function loadPopular() {
    call('/api/popular')
      .then((out) => { popularCache = (out && out.counts) || {}; if (redrawHook) redrawHook(); })
      .catch(() => { popularCache = popularCache || {}; });
  }
  const weatherCache = new Map();
  function weather(city) {
    if (weatherCache.has(city)) return weatherCache.get(city);
    call('/api/weather?city=' + encodeURIComponent(city))
      .then((out) => {
        const w = out && out.weather;
        weatherCache.set(city, w ? w.temp_c + '° · ' + w.label : '');
        if (redrawHook) redrawHook();
      })
      .catch(() => weatherCache.set(city, ''));
    return '';
  }
  const uid = () => Math.random().toString(36).slice(2, 10);

  const ready = bootstrap().catch((err) => { console.error('adapter bootstrap failed', err); });

  return { ready, session, save, catalogue, quote, previewCart, setCart, popular, loadPopular, suggest, wallet, walletSync, topUp,
    partyLoad, partyAdd, partySetQty, partyPreview, partyPlace, partyStatus, partyClear, reply, orders, stage, place, cancel, refreshOrders, syncCartFromServer,
    room, saveRoom, createRoom, loadGroup, joinRoom, groupItems, groupVote, groupConvert, groupPreview, groupPlace, groupQuote,
    account, signIn, signUp, signOut, uid, weather,
    onRedraw: (fn) => { redrawHook = fn; } };
})();

// app.js reads these as globals, exactly as the demo adapter provided them.
window.categories = ['Biryani','Cakes','Pizza','Chinese','South Indian','Burgers','North Indian','Momos','Healthy','Street Food','Seafood','Desserts'];
window.cities = { Bengaluru: 'Koramangala', Mumbai: 'Bandra West', Delhi: 'Hauz Khas', Hyderabad: 'Banjara Hills', Pune: 'Koregaon Park', Chennai: 'Adyar' };
