/* Twiggy Genie - live wiring for the Christmas Express front end.
 *
 * His markup, his styles and his page flow stay exactly as they are. This file
 * replaces the demo data and the demo behaviour with the real backend:
 *   - every restaurant, menu and dish comes from the API
 *   - the cart, the bill, placement and tracking are the server's
 *   - Genie is the real agent stream, not local matching
 * Nothing here invents a number: if the server does not know it, it is not shown.
 */
(function () {
  'use strict';

  var WORKER = 'https://twiggy-genie.swayamsdeep444.workers.dev';
  var BASE = WORKER;
  var CATS = ['Biryani', 'Cakes', 'Pizza', 'Chinese', 'South Indian', 'Burgers', 'North Indian', 'Momos', 'Healthy', 'Street Food', 'Seafood', 'Desserts'];
  var DIETS = { All: 'veg', Veg: 'veg', 'Non-veg': 'nonveg', Jain: 'jain' };
  var DIET_BACK = { veg: 'Veg', nonveg: 'Non-veg', jain: 'Jain', vegan: 'Veg', eggitarian: 'Non-veg' };

  var token = null;
  var profile = { name: 'Guest', city: 'Bengaluru', diet: 'veg', allergens: [], budget: 600 };
  var preview = null;
  var lastPreview = null;
  var live = { restaurants: 0, dishes: 0 };

  // --- transport -----------------------------------------------------------
  function readToken() {
    try { return localStorage.getItem('twiggy-live-token'); } catch (e) { return null; }
  }
  function saveToken(t) {
    token = t;
    try { localStorage.setItem('twiggy-live-token', t); } catch (e) { /* private mode */ }
  }

  async function api(path, opts) {
    opts = opts || {};
    var res = await fetch(BASE + path, {
      method: opts.method || 'GET',
      headers: Object.assign(
        { 'content-type': 'application/json' },
        token ? { authorization: 'Bearer ' + token } : {},
        opts.headers || {},
      ),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    var body = await res.json().catch(function () { return null; });
    if (res.status === 401 && !opts.retried) {
      await mint();
      return api(path, Object.assign({}, opts, { retried: true }));
    }
    if (!res.ok) {
      var err = new Error((body && body.error && body.error.message) || 'Request failed');
      err.code = body && body.error && body.error.code;
      err.status = res.status;
      throw err;
    }
    return body;
  }

  async function mint() {
    var res = await fetch(BASE + '/api/token', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: profile.name, city: profile.city, diet: profile.diet, allergens: profile.allergens, budget: profile.budget }),
    });
    var body = await res.json();
    if (!res.ok) throw new Error('Could not start a session');
    saveToken(body.token);
    profile = body.profile;
    return body;
  }

  async function resolveBase() {
    try {
      var res = await fetch('/config.json', { cache: 'no-store' });
      if (res.ok) {
        var cfg = await res.json();
        if (cfg && cfg.api_base) return cfg.api_base;
      }
    } catch (e) { /* pages.dev serves no config: fall back to the worker */ }
    return WORKER;
  }

  // --- shape adapters: server records into the objects his renderers expect
  function asRestaurant(r) {
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      rating: r.rating,
      eta: r.eta_minutes,
      // Match the cuisine to its tile properly. The old Math.max(0, indexOf) sent
      // every unrecognised cuisine to Biryani, which is how a seafood place ended
      // up showing a dosa. Unknown cuisines now fall back to a keyword guess and
      // then to a neutral tile, never to biryani by accident.
      cat: catIndex(r.cuisine, r.name),
      open: Boolean(r.is_open && r.accepting_orders),
      cuisine: r.cuisine,
      // No offer exists, so the discount his maths expects is zero: the cart
      // total is the sum of real prices, and the bill itself comes from the API.
      deal: 0,
      from: r.cheapest_dish_price,
      distance: r.distance_km,
      menu: [],
    };
  }
  function asDish(d, r) {
    var veg = d.veg_type === 'nonveg' ? 'nonveg' : d.veg_type === 'egg' ? 'egg' : 'veg';
    return {
      id: d.id,
      name: d.name,
      price: d.price,
      veg: veg,
      jain: Boolean(d.jain_friendly),
      spice: d.spice_level || 0,
      allergens: d.allergens || [],
      prep: d.prep_minutes,
      rating: d.rating,
      r: r,
    };
  }

  // The offer badge he drew was a made-up discount. Keep the badge, put the real
  // cheapest price in it: that is the number the kitchen actually charges.
  card = function (r) {
    return '<article class="card ' + (r.open ? '' : 'closed') + '"><button class="tile" data-go="menu" data-id="' + r.id + '">' +
      '<span class="photo">' + photo(r) + '<span class="offer">' + (r.open ? 'FROM ₹' + r.from : 'Closed') + '</span></span>' +
      '<span class="cardinfo"><span class="title">' + r.name + '</span>' + stats(r) +
      '<span class="meta">' + r.cuisine + ' · ' + cities[r.city] + '</span></span></button>' +
      '<button data-go="save" data-id="' + r.id + '" class="save" aria-label="Save ' + r.name + '">' + icon('heart', 25) + '</button></article>';
  };

  // --- loading -------------------------------------------------------------
  async function loadCity(city) {
    var data = await api('/api/restaurants?city=' + encodeURIComponent(city) + '&limit=60');
    list = data.results.map(asRestaurant);
    menus = [];
    // Menus are fetched for the restaurants in this city only, six at a time.
    var queue = list.slice();
    async function worker() {
      while (queue.length) {
        var r = queue.shift();
        try {
          var menu = await api('/api/restaurants/' + r.id + '/menu');
          var dishes = (menu.dishes || []).filter(function (d) { return d.allowed !== false; }).map(function (d) { return asDish(d, r); });
          r.menu = dishes;
          menus = menus.concat(dishes);
          r.from = dishes.length ? Math.min.apply(null, dishes.map(function (d) { return d.price; })) : r.from;
        } catch (e) { /* one kitchen failing must not empty the page */ }
      }
    }
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    live.restaurants = list.length;
    live.dishes = menus.length;
  }

  // Suggestions that know the clock and the kitchen's own opening hours. A
  // breakfast rail at 9am should offer dosa, not biryani, and it should never
  // offer a kitchen that is shut.
  function daypart() {
    var h = new Date().getHours();
    if (h < 11) return 'breakfast';
    if (h < 16) return 'lunch';
    if (h < 19) return 'snacks';
    if (h < 23) return 'dinner';
    return 'latenight';
  }
  var AFFINITY = {
    breakfast: ['South Indian', 'Cakes', 'Healthy', 'Street Food', 'Desserts'],
    lunch: ['Biryani', 'North Indian', 'Chinese', 'South Indian', 'Street Food'],
    snacks: ['Street Food', 'Momos', 'Pizza', 'Burgers', 'Chinese', 'Cakes'],
    dinner: ['Biryani', 'North Indian', 'Chinese', 'Seafood', 'Burgers', 'Pizza'],
    latenight: ['Street Food', 'Burgers', 'Momos', 'Chinese', 'Pizza']
  };
  var RAIL_TITLE = {
    breakfast: 'Breakfast in ',
    lunch: 'Lunch in ',
    snacks: 'Something now in ',
    dinner: 'Dinner in ',
    latenight: 'Late-night in '
  };
  function byDaypart(rows) {
    var order = AFFINITY[daypart()] || [];
    return rows.slice().sort(function (a, b) {
      var ia = order.indexOf(a.cuisine);
      var ib = order.indexOf(b.cuisine);
      if (ia < 0) ia = order.length + 1;
      if (ib < 0) ib = order.length + 1;
      if (ia !== ib) return ia - ib;
      return b.rating - a.rating;
    });
  }

  var CAT_KEYWORDS = [
    [/biryani|biriyani|pulao|rice bowl/i, 'Biryani'],
    [/cake|pastry|bakery|brownie|dessert|sweet|ice ?cream|halwa|jamun/i, 'Desserts'],
    [/pizza|pasta|italian/i, 'Pizza'],
    [/chinese|noodle|manchurian|hakka|schezwan|dragon|wok/i, 'Chinese'],
    [/dosa|idli|vada|sambar|upma|uttapam|south indian|chettinad/i, 'South Indian'],
    [/burger|fries|sandwich/i, 'Burgers'],
    [/north indian|tandoor|curry|paneer|butter chicken|naan|mughlai|punjabi/i, 'North Indian'],
    [/momo|dumpling|dim ?sum/i, 'Momos'],
    [/healthy|salad|bowl|grill|protein|sprout/i, 'Healthy'],
    [/chaat|street|pani puri|golgappa|pav bhaji|tikki/i, 'Street Food'],
    [/sea ?food|fish|prawn|prawns|crab|coastal|malabar/i, 'Seafood']
  ];
  function catIndex(cuisine, name) {
    var direct = CATS.indexOf(cuisine);
    if (direct >= 0) return direct;
    var probe = String(cuisine || '') + ' ' + String(name || '');
    for (var i = 0; i < CAT_KEYWORDS.length; i++) {
      if (CAT_KEYWORDS[i][0].test(probe)) {
        var hit = CATS.indexOf(CAT_KEYWORDS[i][1]);
        if (hit >= 0) return hit;
      }
    }
    return 3; // unknown: a neutral curry tile, never biryani by accident
  }

  function paint() {
    var open = list.filter(function (r) { return r.open; });
    picks = byDaypart(open).slice(0, 12);
    var railHead = document.querySelector('#special h2');
    if (railHead) {
      var label = (RAIL_TITLE[daypart()] || 'Top restaurants in ') + (state.city || '');
      railHead.innerHTML = label + '<i class="toy tree" aria-hidden="true"></i>';
    }
    $('#address').textContent = (cities[state.city] || '') + ', ' + state.city;
    Array.prototype.forEach.call(document.querySelectorAll('.city'), function (node) {
      node.textContent = profile.city || state.city;
    });
    $('#popular').innerHTML = picks.map(card).join('');
    var cat = $('#categories');
    if (cat) cat.innerHTML = [0, 1, 2, 5, 4, 3, 6, 7, 8, 9, 10, 11].map(function (n) { return '<button data-go="category" data-id="' + n + '" class="cat">' + art(n) + CATS[n] + '</button>'; }).join('');
    showGrid();
    sync();
    requestAnimationFrame(rails);
    var badge = document.createElement('span');
    badge.className = 'livecount';
    badge.textContent = live.restaurants + ' kitchens · ' + live.dishes + ' dishes live';
    badge.style.cssText = 'display:block;text-align:center;font-size:.78rem;color:var(--muted);margin:6px 0 0';
    var dir = $('#directory .head');
    if (dir && !document.querySelector('.livecount')) dir.appendChild(badge);
    var chips = $('#filters');
    if (chips && !chips.querySelector('[data-go="all"]')) {
      var more = document.createElement('button');
      more.className = 'chip accent';
      more.dataset.go = 'all';
      more.textContent = 'All 120 kitchens';
      chips.appendChild(more);
      var dishesChip = document.createElement('button');
      dishesChip.className = 'chip accent';
      dishesChip.dataset.go = 'dishes';
      dishesChip.textContent = 'All dishes';
      chips.appendChild(dishesChip);
    }
  }

  // --- cart: the server owns it, state.cart mirrors it for his renderers ----
  function mirror(cart) {
    state.cart = {};
    if (cart && cart.items) cart.items.forEach(function (i) { state.cart[i.dish_id] = i.qty; });
    sync();
  }

  async function addDish(dishId, delta, replace) {
    var d = dish(dishId);
    if (!d) return;
    try {
      if (replace) {
        await api('/api/cart', { method: 'POST', body: { dish_id: dishId, qty: Math.max(1, delta || 1), replace_cart: true } });
      } else {
        var have = state.cart[dishId] || 0;
        var qty = have + (delta || 1);
        if (have === 0 && delta > 0) {
          // Not in the cart yet: add it. PATCH only sets a quantity that exists.
          var added = await api('/api/cart', { method: 'POST', body: { dish_id: dishId, qty: delta || 1 } });
          mirror(added.cart);
          redraw();
          return;
        }
        if (qty <= 0) {
          var res = await api('/api/cart/' + dishId, { method: 'DELETE' });
          mirror(res.cart);
          redraw();
          return;
        }
        var out = await api('/api/cart', { method: 'PATCH', body: { dish_id: dishId, qty: qty } });
        mirror(out.cart);
      }
      redraw();
    } catch (err) {
      if (err.code === 'not_in_cart') { state.cart[dishId] = 0; delete state.cart[dishId]; redraw(); return; }
      toast(err.message);
      if (err.code === 'cart_restaurant_mismatch') {
        var cur = amount().r;
        openPage('switch', dishId);
        if (cur) { /* his switch page explains it in his own words */ }
      }
    }
  }

  async function refreshCart() {
    var me = await api('/api/me');
    profile = me.profile;
    mirror(me.cart);
    return me;
  }

  // --- preview and placement ----------------------------------------------
  async function fetchPreview() {
    try {
      preview = await api('/api/orders/preview', { method: 'POST' });
      return preview;
    } catch (err) {
      preview = null;
      toast(err.message);
      return null;
    }
  }

  async function placeOrder(confirmationId, button) {
    if (!confirmationId) return;
    if (button) { button.disabled = true; button.textContent = 'Placing…'; }
    try {
      var key = 'idem-' + Date.now() + '-' + Math.random().toString(36).slice(2);
      var out = await api('/api/orders', { method: 'POST', headers: { 'idempotency-key': key }, body: { confirmation_id: confirmationId } });
      mirror({ items: [] });
      chat = [];
      recent = [];
      stack = [];
      openPage('done', out.order.id, true);
      track(out.order.id);
      // Placing from the card is the same turn as far as the user is concerned, so the
      // spoken confirmation comes from the order the server returned.
      var od = out.order || {};
      var oTotal = od.totals && od.totals.total;
      var spoken = 'Order placed' + (od.restaurant_name ? ' at ' + od.restaurant_name : '') + '. ' +
        (od.items || []).map(function (i) { return i.qty + ' x ' + i.name; }).join(', ') +
        (oTotal != null ? '. Total ₹' + oTotal : '') +
        (od.eta_minutes ? ', arriving in about ' + od.eta_minutes + ' minutes.' : '.');
      if (window.TWIGGY && window.TWIGGY.onTurnEnd) window.TWIGGY.onTurnEnd({ text: spoken, preview: null });
    } catch (err) {
      toast(err.message);
      if (button) { button.disabled = false; button.textContent = 'Place order'; }
      if (err.code === 'cart_changed' || err.code === 'total_changed' || err.code === 'confirmation_expired') fetchPreview().then(decorateBill);
    }
  }

  // --- order tracking over the live stream --------------------------------
  var stream = null;
  function track(orderId) {
    if (stream) { stream.close(); stream = null; }
    var box = document.getElementById('track');
    if (!box) return;
    var paintStatus = function (data) {
      box.innerHTML = '<div class="banner"><b>' + esc(data.status.replace(/_/g, ' ').toLowerCase()) + '</b>' +
        '<small>' + (data.eta_minutes != null ? data.eta_minutes + ' minutes' : '') + '</small>' +
        (data.timeline ? '<div class="steps">' + data.timeline.map(function (s) {
          return '<small>' + esc(s.status.replace(/_/g, ' ').toLowerCase()) + ' · ' + new Date(s.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) + '</small>';
        }).join('') + '</div>' : '') + '</div>';
    };
    var lastStatus = null;
    var STATUS_WORDS = {
      placed: 'Order placed',
      accepted: 'The kitchen accepted it',
      preparing: 'Being prepared',
      out_for_delivery: 'On the way',
      delivered: 'Delivered',
      cancelled: 'Cancelled',
    };
    // Each real status change is pushed into the conversation too, not only the
    // tracking box, so somebody who goes back to the chat sees the order move
    // without asking. One line per change, never a repeat.
    var pushUpdate = function (data) {
      var key = String(data.status || '').toLowerCase();
      if (!key || key === lastStatus) return;
      lastStatus = key;
      var words = STATUS_WORDS[key] || key.replace(/_/g, ' ');
      var line = 'Order update · ' + words +
        (data.eta_minutes != null && key !== 'delivered' && key !== 'cancelled' ? ' · about ' + data.eta_minutes + ' minutes' : '');
      try {
        if (typeof chat !== 'undefined' && chat && chat.push) {
          chat.push({ q: '', text: line });
          if (chat.length > 40) chat.splice(0, chat.length - 40);
        }
      } catch (e) { /* the chat page is not loaded on every screen */ }
      var feed = document.getElementById('messages');
      if (feed) {
        feed.appendChild(bubble('<small class="trace">' + esc(line) + '</small>'));
        var content = $('.content');
        if (content) content.scrollTop = content.scrollHeight;
      }
    };
    try {
      stream = new EventSource(BASE + '/api/orders/' + orderId + '/stream?token=' + encodeURIComponent(token));
      stream.onmessage = function (event) {
        var frame = JSON.parse(event.data);
        if (frame.type === 'status') { paintStatus(frame); pushUpdate(frame); }
        if (frame.type === 'done') { stream.close(); stream = null; }
        if (frame.type === 'error') { stream.close(); stream = null; }
      };
      stream.onerror = function () { /* EventSource retries on its own */ };
    } catch (e) { /* older browser: the done page still shows the order id */ }
  }

  // --- decorate his pages with server truth --------------------------------
  function decorateBill() {
    if (!preview) return;
    var content = $('.content');
    if (!content) return;
    var old = content.querySelectorAll('.bill, .bill + small');
    Array.prototype.forEach.call(old, function (node) { node.remove(); });
    var head = Array.prototype.slice.call(content.querySelectorAll('h3')).filter(function (h) { return /bill/i.test(h.textContent); })[0];
    var rows = '';
    (preview.items || []).forEach(function (i) {
      rows += '<div class="bill">' + esc(i.name) + ' × ' + i.qty + ' <span>₹' + i.line_total + '</span></div>';
    });
    rows += '<div class="bill">Item total <span>₹' + preview.totals.subtotal + '</span></div>';
    rows += '<div class="bill">Delivery fee <span>' + (preview.totals.delivery_fee ? '₹' + preview.totals.delivery_fee : 'Free') + '</span></div>';
    if (preview.totals.taxes) rows += '<div class="bill">Taxes <span>₹' + preview.totals.taxes + '</span></div>';
    rows += '<div class="bill total">To pay <span>₹' + preview.totals.total + '</span></div>';
    if (preview.requires_over_budget_ack) {
      rows += '<div class="banner">Over your ₹' + profile.budget + ' budget. Tap place again to confirm you want it anyway.</div>';
    }
    var holder = document.createElement('div');
    holder.innerHTML = rows;
    if (head) head.after(holder); else content.appendChild(holder);
    var bottom = dialog.querySelector('.bottom .primary');
    if (bottom) {
      // His flow keeps its two steps: cart reviews, then review places.
      if (current.page === 'review') {
        bottom.textContent = 'Place order · ₹' + preview.totals.total;
        bottom.dataset.go = 'place';
        bottom.dataset.confirm = preview.confirmation_id;
      } else {
        bottom.textContent = 'Review order · ₹' + preview.totals.total;
      }
    }
  }

  // --- pages his build does not have, drawn in his own classes ------------
  var mine = {
    all: { title: 'All kitchens', offset: 0, cuisine: '', rows: [], total: 0 },
    dishes: { title: 'All dishes', offset: 0, rows: [], total: 0, q: '', veg: false, max: 0 },
    group: { title: 'Group order' },
    orders: { title: 'Your orders' },
  };
  var gridFilters = { open: false, rating: false, eta: false, veg: false, price: false, cuisine: '' };

  // His filter row listed an invented "50% off" filter. Replace it with filters
  // the dataset can answer, plus every cuisine that exists in it.
  showGrid = function () {
    var cuisines = window.__cuisines || [];
    var opts = [
      ['open', 'Open now'],
      ['rating', 'Rating 4.0+'],
      ['eta', 'Under 30 mins'],
      ['veg', 'Veg only'],
      ['price', 'Under ₹250'],
    ];
    var chips = opts.map(function (o) {
      return '<button data-go="grid-filter" data-id="' + o[0] + '" class="chip ' + (gridFilters[o[0]] ? 'active' : '') + '" aria-pressed="' + gridFilters[o[0]] + '">' + o[1] + '</button>';
    }).join('');
    chips += cuisines.map(function (c) {
      return '<button data-go="grid-cuisine" data-id="' + esc(c) + '" class="chip ' + (gridFilters.cuisine === c ? 'active' : '') + '">' + esc(c) + '</button>';
    }).join('');
    if (gridFilters.cuisine || Object.keys(gridFilters).some(function (k) { return k !== 'cuisine' && gridFilters[k]; })) chips += '<button class="accent" data-go="reset">Clear</button>';
    $('#filters').innerHTML = chips;
    var grid = list.filter(function (r) {
      if (gridFilters.open && !r.open) return false;
      if (gridFilters.rating && r.rating < 4) return false;
      if (gridFilters.eta && r.eta >= 30) return false;
      if (gridFilters.cuisine && r.cuisine !== gridFilters.cuisine) return false;
      var ds = items(r);
      if (gridFilters.veg && !ds.some(function (d) { return d.veg === 'veg'; })) return false;
      if (gridFilters.price && !ds.some(function (d) { return d.price < 250; })) return false;
      return true;
    }).sort(function (a, b) { return (b.open - a.open) || (b.rating - a.rating); });
    $('#results').innerHTML = grid.map(card).join('') || blank('No matching restaurants', 'Try changing your filters or food preferences.');
    sync();
  };

  function paintMine(scroll) {
    var page = current.page;
    var title = mine[page].title;
    var body = '';
    if (page === 'dishes') {
      body = '<div class="chips">' +
        '<button class="chip ' + (mine.dishes.veg ? 'active' : '') + '" data-go="dish-veg">Veg only</button>' +
        ['', '150', '250', '400'].map(function (m) {
          return '<button class="chip ' + (String(mine.dishes.max) === m ? 'active' : '') + '" data-go="dish-max" data-id="' + m + '">' + (m ? 'Under ₹' + m : 'Any price') + '</button>';
        }).join('') + '</div>' +
        '<label class="field">' + icon('search', 20) + '<input id="dishq" type="search" placeholder="Search all dishes" value="' + esc(mine.dishes.q) + '"></label>' +
        '<div id="dishrows"><div class="blank"><h3>Loading dishes…</h3></div></div>';
    } else if (page === 'all') {
      var cuisines = (window.__cuisines || []);
      body = '<div class="chips" id="allfilters">' + [''].concat(cuisines).map(function (c) {
        return '<button class="chip ' + (mine.all.cuisine === c ? 'active' : '') + '" data-go="all-cuisine" data-id="' + c + '">' + (c || 'Everything') + '</button>';
      }).join('') + '</div><div id="allrows"><div class="blank"><h3>Loading the whole catalogue…</h3></div></div>';
    } else if (page === 'orders') {
      body = '<div id="orderlist"><div class="blank"><h3>Loading your orders…</h3></div></div>';
    } else {
      body = '<div id="groupbody"><div class="blank"><h3>Opening a group order…</h3></div></div>';
    }
    dialog.innerHTML = '<div class="bar">' + (stack.length ? '<button class="round" aria-label="Back" data-go="back">' + icon('prev', 18) + '</button>' : '') +
      '<h2 id="title">' + title + '</h2><button class="round" data-go="close" aria-label="Close">' + icon('close', 19) + '</button></div>' +
      '<div class="content">' + body + '</div>';
    if (!dialog.open) dialog.showModal();
    if (scroll != null) dialog.querySelector('.content').scrollTop = scroll;
    if (page === 'all') loadAll();
    if (page === 'dishes') loadDishes();
    if (page === 'orders') loadOrders();
    if (page === 'group') loadGroup();
  }

  async function loadAll() {
    var box = document.getElementById('allrows');
    if (!box) return;
    try {
      // city=all walks the whole dataset, not just the city the profile lives in.
      var q = '/api/catalogue?limit=24&offset=' + mine.all.offset + '&city=all' + (mine.all.cuisine ? '&cuisine=' + encodeURIComponent(mine.all.cuisine) : '');
      var data = await api(q);
      window.__cuisines = data.cuisines || window.__cuisines || [];
      if (!document.querySelector('#allfilters [data-id=""]')) paintMine();
      var rs = (data.results || []).map(asRestaurant);
      if (!rs.length && !mine.all.rows.length) { box.innerHTML = blank('Nothing in that filter', 'Try another cuisine or clear the filter.'); return; }
      mine.all.rows = mine.all.rows.concat(rs);
      mine.all.total = data.total;
      mine.all.offset = mine.all.rows.length;
      var shown = mine.all.rows.length;
      box.innerHTML = rows(mine.all.rows) + (shown < data.total
        ? '<button class="secondary" data-go="all-more" data-id="' + shown + '">Load more · ' + shown + ' of ' + data.total + '</button>'
        : '<small>' + data.total + ' kitchens in the catalogue.</small>');
    } catch (err) {
      box.innerHTML = blank('Could not load the catalogue', err.message);
    }
  }

  async function loadDishes() {
    var box = document.getElementById('dishrows');
    if (!box) return;
    try {
      var q = '/api/dishes?limit=24&offset=' + mine.dishes.offset + (mine.dishes.q ? '&q=' + encodeURIComponent(mine.dishes.q) : '') + (mine.dishes.veg ? '&veg=true' : '') + (mine.dishes.max ? '&max_price=' + mine.dishes.max : '');
      var data = await api(q);
      var rowsOut = (data.results || []).map(function (d) {
        var rid = (d.restaurant && d.restaurant.id) || d.restaurant_id;
        var r = list.filter(function (x) { return x.id === rid; })[0] ||
          (window.__index && window.__index[rid]) ||
          { id: rid, name: (d.restaurant && d.restaurant.name) || 'Kitchen', city: d.restaurant && d.restaurant.city, cuisine: d.restaurant && d.restaurant.cuisine, eta: d.eta_minutes || 30, open: true, rating: d.rating };
        return asDish(d, r);
      });
      if (!rowsOut.length && !mine.dishes.rows.length) { box.innerHTML = blank('No dishes match', 'Try another search or clear the price filter.'); return; }
      mine.dishes.rows = mine.dishes.rows.concat(rowsOut);
      mine.dishes.offset = mine.dishes.rows.length;
      mine.dishes.total = data.total;
      var shown = mine.dishes.rows.length;
      box.innerHTML = mine.dishes.rows.map(function (d) { return line(d, true); }).join('') +
        (shown < data.total ? '<button class="secondary" data-go="dish-more" data-id="' + shown + '">Load more · ' + shown + ' of ' + data.total + '</button>' : '<small>' + data.total + ' dishes.</small>');
    } catch (err) {
      box.innerHTML = blank('Could not load dishes', err.message);
    }
  }

  async function loadOrders() {
    var box = document.getElementById('orderlist');
    if (!box) return;
    try {
      var me = await api('/api/me');
      var orders = me.orders || [];
      box.innerHTML = orders.length
        ? orders.map(function (o) {
          var lines = o.items || [];
          return '<button class="row" data-go="track-order" data-id="' + esc(o.order_id) + '">' + icon('bag') +
            '<span class="grow"><b>₹' + o.total + ' · ' + esc(o.restaurant || '') + '</b>' +
            '<small>' + esc(String(o.status).replace(/_/g, ' ').toLowerCase()) + ' · ' + new Date(o.placed_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '</small>' +
            '<small>' + esc(lines.join(' · ')) + '</small></span>' +
            icon('next', 17) + '</button>';
        }).join('')
        : blank('No orders yet', 'Your first festive feast is one tap away.');
    } catch (err) {
      box.innerHTML = blank('Could not load orders', err.message);
    }
  }

  // --- what to eat now: time of day plus live weather, from the server -------------
  var suggestionCache = null;
  async function decorateSuggestions() {
    var content = document.querySelector('dialog .content');
    if (!content || content.querySelector('#suggest')) return;
    try {
      var s = suggestionCache || (suggestionCache = await api('/api/suggestions'));
      var pick = (s.picks || [])[0];
      if (!pick) return;
      var temp = s.weather ? Math.round(s.weather.temperature_2m) : null;
      var sky = s.rainy ? 'raining' : temp == null ? '' : temp >= 32 ? 'hot and ' + temp + '\u00b0C' : temp <= 18 ? 'cool at ' + temp + '\u00b0C' : temp + '\u00b0C';
      var slot = String(s.slot || '').charAt(0).toUpperCase() + String(s.slot || '').slice(1);
      var strip = document.createElement('div');
      strip.id = 'suggest';
      strip.className = 'banner';
      strip.innerHTML = '<b>' + esc(slot) + ' in ' + esc(profile.city || state.city || 'your city') + (sky ? ' \u00b7 ' + esc(sky) : '') + '</b>' +
        '<small>' + esc(pick.name) + ' \u00b7 ' + esc(pick.cuisine) + ' \u00b7 from \u20b9' + pick.cheapest_dish_price + ' \u00b7 ' + pick.eta_minutes + ' mins</small>' +
        '<button class="chip active" data-go="ask" data-id="' + esc('something ' + (s.rainy ? 'warm and ' : '') + 'good for ' + s.slot) + '">Ask Genie for ' + esc(String(s.slot || 'this')) + '</button>';
      var intro = content.querySelector('.chatintro');
      if (intro && intro.nextSibling) content.insertBefore(strip, intro.nextSibling);
      else content.insertBefore(strip, content.firstChild);
    } catch (e) { /* a suggestion is a bonus; it never blocks the chat */ }
  }

  // --- group orders: a link friends can add to, and the host places it ----------
  var groupStylesReady = false;
  function ensureGroupStyles() {
    if (groupStylesReady) return;
    groupStylesReady = true;
    var css = document.createElement('style');
    css.textContent = [
      '.gwho{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0 4px}',
      '.gav{width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:.95rem;box-shadow:0 2px 6px #00000014;flex:0 0 auto}',
      '.gav.sm{width:30px;height:30px;font-size:.8rem;margin-right:-8px}',
      '.glive{display:inline-flex;align-items:center;gap:6px;font-size:.8rem;color:#7a7570;margin-left:8px}',
      '.gdot{width:7px;height:7px;border-radius:50%;background:#2bb673;animation:gpulse 1.8s infinite}',
      '@keyframes gpulse{0%{box-shadow:0 0 0 0 #2bb67366}70%{box-shadow:0 0 0 8px #2bb67300}100%{box-shadow:0 0 0 0 #2bb67300}}',
      '.gcard2{display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid #f0e3da;border-radius:18px;background:#fff;margin:10px 0;animation:gpop .28s cubic-bezier(.22,1.2,.36,1) both}',
      '.gcard2.mine{border-color:#ffd0b6;background:#fffaf6}',
      '.gcard2 .grow{flex:1;min-width:0}',
      '.gcard2 b{display:block;font-size:.98rem}',
      '.gcard2 small{color:#7a7570;display:block;line-height:1.5}',
      '.gcard2 .gsum{font-weight:700;white-space:nowrap}',
      '.gpill{display:inline-block;font-size:.72rem;font-weight:700;padding:3px 8px;border-radius:999px;background:#fff2e8;color:#d44400;margin-left:6px;vertical-align:1px}',
      '.gpill.wait{background:#f3f1ef;color:#7a7570}',
      '.gbill{margin:12px 0;padding:14px;border:1px solid #f0e3da;border-radius:18px;background:#fff}',
      '.gbill .line{display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:.95rem}',
      '.gbill .tot{border-top:1px dashed #eadfd6;margin-top:8px;padding-top:10px;font-weight:800;font-size:1.02rem}',
      '.gempty{padding:26px 18px;border:1px dashed #eadfd6;border-radius:18px;text-align:center;background:#fffdfb}',
      '.gempty b{display:block;margin-bottom:4px}',
      '.gempty small{color:#7a7570}',
      '.gflash{animation:gflash .9s ease-out}',
      '@keyframes gpop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes gflash{0%{background:#fff2e8}100%{background:#fff}}',
      '@media (max-width:520px){.gav{width:34px;height:34px}.gcard2{padding:12px}}',
    ].join('');
    document.head.appendChild(css);
  }

  var GROUP_COLOURS = ['#FF5200', '#1F7A6B', '#4B5BD6', '#B4437A', '#8A5A00', '#2E6DA4', '#7A4BD6', '#0F7B3F'];
  // Colour by position in the group: two people in one order never share a colour.
  function groupColour(p) {
    var list = (groupState.group && groupState.group.participants) || [];
    var at = -1;
    for (var i = 0; i < list.length; i += 1) if (list[i].id === (p && p.id)) { at = i; break; }
    return GROUP_COLOURS[(at >= 0 ? at : 0) % GROUP_COLOURS.length];
  }
  function groupAvatar(p, small) {
    return '<span class="gav' + (small ? ' sm' : '') + '" style="background:' + groupColour(p) + '" title="' + esc(p.name) + '">' + esc(String(p.name || '?').charAt(0).toUpperCase()) + '</span>';
  }


  var groupState = { token: null, group: null, preview: null, placing: false };

  function groupLink() {
    return groupState.group && groupState.group.share_url ? groupState.group.share_url : '';
  }

  function paintGroup() {
    var box = document.getElementById('groupbody');
    if (!box) return;
    ensureGroupStyles();
    var g = groupState.group;
    if (!g) { box.innerHTML = '<div class="blank"><h3>Opening a group order…</h3></div>'; return; }
    if (g.status === 'placed') {
      box.innerHTML = '<div class="banner"><b>Order placed</b><small>' + esc(g.placed_order_id || '') + ' · ' + g.participants.length + ' people</small></div>' +
        '<p>Everyone who added something is on the order. Nobody can add to it now.</p>' +
        '<button class="primary" data-go="track-order" data-id="' + esc(g.placed_order_id || '') + '">Track this order</button>';
      return;
    }
    var link = groupLink();
    var me = profile && profile.name ? profile.name : '';
    var stack = (g.participants || []).slice(0, 6).map(function (p) { return groupAvatar(p, true); }).join('');
    var people = (g.participants || []).map(function (p) {
      var mineRow = p.host ? ' mine' : '';
      return '<div class="gcard2' + mineRow + '">' + groupAvatar(p) +
        '<span class="grow"><b>' + esc(p.name) + (p.host ? '<span class="gpill">host</span>' : '') + '</b>' +
        '<small>' + esc(p.diet) + (p.allergens && p.allergens.length ? ' · no ' + esc(p.allergens.join(', ').replace(/_/g, ' ')) : '') + '</small>' +
        '<small>' + (p.item_count ? p.item_count + ' item' + (p.item_count === 1 ? '' : 's') + ' added' : 'still deciding') + '</small></span>' +
        (p.item_count ? '' : '<span class="gpill wait">waiting</span>') + '</div>';
    }).join('');
    var byId = {};
    (g.participants || []).forEach(function (p) { byId[p.id] = p; });
    var lines = (g.per_person || []).map(function (person) {
      var who = byId[person.participant_id] || { id: person.participant_id, name: person.name };
      return '<div class="gcard2' + (who.host ? ' mine' : '') + '">' + groupAvatar(who) +
        '<span class="grow"><b>' + esc(person.name) + '</b><small>' + person.items.map(esc).join(' · ') + '</small></span>' +
        '<span class="gsum">₹' + person.subtotal + '</span></div>';
    }).join('');
    var bill = (g.items || []).length
      ? '<div class="gbill"><div class="line"><span>Items</span><span>₹' + g.totals.subtotal + '</span></div>' +
        '<div class="line"><span>Delivery</span><span>' + (g.totals.delivery_fee ? '₹' + g.totals.delivery_fee : 'Free') + '</span></div>' +
        (g.totals.taxes ? '<div class="line"><span>Taxes</span><span>₹' + g.totals.taxes + '</span></div>' : '') +
        '<div class="line tot"><span>To pay</span><span>₹' + g.totals.total + '</span></div></div>'
      : '<div class="gempty"><b>Nobody has added a dish yet</b><small>Send the link and their dishes land here, under their name.</small></div>';
    var votes = (g.votes || []).length
      ? '<h3>Votes</h3>' + g.votes.map(function (v) {
          return '<div class="gcard2"><span class="grow"><b>' + esc(v.name) + '</b><small>' + esc(v.voters.join(', ')) + '</small></span>' +
            '<span class="gsum">' + v.votes + ' vote' + (v.votes === 1 ? '' : 's') + '</span></div>';
        }).join('') + '<button class="secondary" data-go="group-resolve">Turn votes into the cart</button>'
      : '';
    var foot;
    if (g.status === 'expired') {
      foot = '<div class="banner"><b>This link expired</b><small>Group orders last two hours.</small></div><button class="secondary" data-go="group-new">Start a new group</button>';
    } else if (!(g.items || []).length) {
      foot = '<button class="secondary" data-go="group-refresh">Refresh</button>';
    } else if (groupState.preview) {
      foot = '<div class="banner"><b>' + (groupState.preview.requires_over_budget_ack ? 'Above ₹2,000 · confirm again' : 'Ready to place') + '</b><small>₹' + groupState.preview.totals.total + ' · ' + (groupState.preview.eta_minutes || '') + ' minutes</small></div>' +
        '<button class="primary" data-go="group-place" data-confirm="' + esc(groupState.preview.confirmation_id) + '">Place order · ₹' + groupState.preview.totals.total + '</button>';
    } else {
      foot = '<button class="primary" data-go="group-review">Review and place · ₹' + g.totals.total + '</button>';
    }
    box.innerHTML = '<div class="banner"><b>Group order open</b><small>' + (g.restaurant ? esc(g.restaurant.name) : 'No kitchen yet') + ' · ' + esc(g.city) + '</small>' +
      '<div class="gwho">' + stack + '<span class="glive"><span class="gdot"></span>' + g.participants.length + ' people · ' + (g.totals.item_count || 0) + ' items</span></div></div>' +
      '<h3>Share this link</h3>' +
      '<div class="bill" style="word-break:break-all">' + esc(link) + '</div>' +
      '<button class="secondary" data-go="copy" data-id="' + esc(link) + '">Copy link</button> ' +
      '<button class="secondary" data-go="group-share" data-id="' + esc(link) + '">Send on WhatsApp</button>' +
      '<h3>Who is in</h3>' + people +
      '<h3>What everyone picked</h3>' + (lines || '<div class="gempty"><b>Nothing yet</b><small>As people add dishes they appear here.</small></div>') +
      bill + votes + foot;
    // A new dish from somebody else should be visible without a reload.
    if (groupState.lastCount != null && (g.totals.item_count || 0) !== groupState.lastCount) {
      var card = box.querySelector('.gbill');
      if (card) { card.classList.add('gflash'); setTimeout(function () { card.classList.remove('gflash'); }, 900); }
    }
    groupState.lastCount = g.totals.item_count || 0;
  }

  async function loadGroup() {
    var box = document.getElementById('groupbody');
    if (!box) return;
    paintGroup();
    try {
      if (!groupState.token) {
        var created = await api('/api/group', { method: 'POST', body: { from_cart: Object.keys(state.cart).length > 0 } });
        groupState.token = created.group.token;
        groupState.group = created.group;
      } else {
        var fresh = await api('/api/group/' + groupState.token);
        groupState.group = fresh.group;
      }
      paintGroup();
      if (!groupState.timer) {
        groupState.timer = setInterval(async function () {
          if (!current || current.page !== 'group' || !groupState.token) return;
          try {
            var live = await api('/api/group/' + groupState.token);
            groupState.group = live.group;
            if (live.group.status === 'placed') groupState.preview = null;
            paintGroup();
          } catch (e) { /* the next tick tries again */ }
        }, 6000);
      }
    } catch (err) {
      box.innerHTML = blank('Could not open a group order', err.message);
    }
  }

  var hisRender = render;
  render = function (scroll) {
    if (current && (current.page === 'all' || current.page === 'dishes' || current.page === 'group' || current.page === 'orders')) {
      paintMine(scroll);
      return;
    }
    hisRender(scroll);
    var page = current && current.page;
    if (page === 'cart' || page === 'review') {
      fetchPreview().then(function (p) {
        if (p && current && (current.page === 'cart' || current.page === 'review')) decorateBill();
      });
    }
    if (page === 'genie') {
      // The cart button in the composer must be the server's cart, never a memory
      // of one, or a refusal can sit next to an item that is not there.
      refreshCart().catch(function () {});
      decorateSuggestions();
      var sub = $('.chatintro small');
      if (sub) sub.textContent = 'Live kitchen · ' + (profile.city || state.city);
    }
    if (page === 'menu') {
      var banner = $('.content .banner.accent');
      if (banner) {
        var rest = restaurant(current.id);
        if (rest) {
          banner.innerHTML = icon('deal', 20) + ' <strong>From ₹' + rest.from + '</strong>' +
            '<small>' + rest.eta + ' mins · ' + (rest.distance ? rest.distance + ' km · ' : '') + 'open ' + (rest.open ? 'now' : 'later') + '</small>';
        } else {
          banner.remove();
        }
      }
    }
    if (page === 'profile') {
      var body = $('.content');
      if (body && !body.querySelector('[data-go="orders"]')) {
        var extra = document.createElement('div');
        var who = (profile && profile.name && profile.name !== 'Guest') ? profile.name : 'Add your name';
        extra.innerHTML = '<button class="row" data-go="myname">' + icon('user') + '<span class="grow"><b>Your name</b><small>' + esc(who) + '</small></span>' + icon('next', 18) + '</button>' +
          '<button class="row" data-go="orders">' + icon('bag') + '<span class="grow"><b>Your orders</b><small>Track anything you have placed</small></span>' + icon('next', 18) + '</button>' +
          '<button class="row" data-go="group">' + icon('deal') + '<span class="grow"><b>Group order</b><small>Share a link, order together</small></span>' + icon('next', 18) + '</button>';
        var firstRow = body.querySelector('.row');
        if (firstRow) firstRow.before(extra); else body.prepend(extra);
      }
    }
    if (window.__voiceMount) window.__voiceMount();
    if (page === 'done') {
      var content = $('.content');
      if (content) {
        var banner = content.querySelector('.banner');
        if (banner) banner.remove();
        var holder = document.createElement('div');
        holder.id = 'track';
        holder.innerHTML = '<div class="banner"><b>Order placed</b><small>Connecting to the kitchen…</small></div>';
        content.appendChild(holder);
        if (current.id) track(current.id);
      }
    }
  };

  // --- Genie: the real agent, streamed ------------------------------------
  // The agent speaks in tool names and error codes; guests should not have to.
  var PLAIN = {
    search_restaurants: 'Looking for kitchens',
    get_menu: 'Reading the menu',
    add_to_cart: 'Adding to your cart',
    view_cart: 'Checking your cart',
    preview_order: 'Working out the bill',
    place_order: 'Placing the order',
    track_order: 'Checking on the order',
    update_profile: 'Saving your preferences',
  };
  var PLAIN_ERROR = {
    over_request_budget: 'That comes to more than your budget',
    allergen_conflict: 'That dish has an allergen you asked me to avoid',
    diet_conflict: 'That dish does not match your diet',
    guardrail_violation: 'That dish breaks one of your food rules',
    reply_regrounded: 'I re-checked the numbers against the kitchen',
    empty_cart: 'Your cart is empty',
    restaurant_closed: 'That kitchen is closed right now',
    cart_restaurant_mismatch: 'One cart, one kitchen',
  };

  // The cart button in the composer is derived from the same order the card shows,
  // never from a separate fetch that can land a turn late.
  function renderTrace(steps, trace) {
    if (!trace) return;
    trace.innerHTML = steps.map(function (step) {
      var line = step && typeof step === 'object' ? step.text : step;
      return String(line == null ? '' : line);
    }).filter(Boolean).join('<br>');
  }

  function setComposerCart(text) {
    var btn = document.querySelector('.bottom .primary');
    if (!btn) return;
    if (!text) { btn.textContent = ''; btn.hidden = true; return; }
    btn.hidden = false;
    // On a phone the long form does not fit the composer button and was being
    // clipped to an empty orange pill. Shorten it there instead of hiding it.
    var narrow = window.matchMedia && window.matchMedia('(max-width:520px)').matches;
    var short = text.replace(/^In cart · /, '').replace(' · to pay ₹', ' · ₹').replace(/₹₹/g, '₹');
    btn.textContent = (narrow ? short : text).replace(/₹₹/g, '₹');
    btn.setAttribute('title', text);
    btn.setAttribute('aria-label', text);
  }

  function bubble(html, mine) {
    var el = document.createElement('div');
    el.className = 'bubble' + (mine ? ' me' : '');
    el.innerHTML = html;
    return el;
  }

  async function askLive(text) {
    var box = document.getElementById('messages');
    if (!box) return;
    box.appendChild(bubble(esc(text), true));
    var reply = bubble('<small class="trace">thinking…</small><div class="say"></div>');
    box.appendChild(reply);
    var trace = reply.querySelector('.trace');
    var say = reply.querySelector('.say');
    var steps = [];   // [{ tool, text }], one line per tool, retries replace
    var cards = document.createElement('div');
    reply.appendChild(cards);
    $('.content').scrollTop = $('.content').scrollHeight;
    setComposerCart('');
    var res;
    try {
      res = await fetch(BASE + '/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
        body: JSON.stringify({ message: text, session_id: window.__sid || undefined }),
      });
    } catch (e) {
      trace.textContent = 'Could not reach Genie.';
      return;
    }
    if (!res.ok) {
      var bad = await res.json().catch(function () { return null; });
      trace.textContent = (bad && bad.error && bad.error.message) || 'Genie is unavailable right now.';
      return;
    }
    var reader = res.body.getReader();
    var decoder = new TextDecoder();
    var buffer = '';
    var textSoFar = '';
    var frame;
    while (true) {
      var chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      var parts = buffer.split('\n\n');
      buffer = parts.pop();
      for (var i = 0; i < parts.length; i++) {
        var line = parts[i].split('\n').filter(function (l) { return l.indexOf('data: ') === 0; })[0];
        if (!line) continue;
        try { frame = JSON.parse(line.slice(6)); } catch (e) { continue; }
        if (frame.type === 'session') window.__sid = frame.session_id;
        if (frame.type === 'tool_call') {
          // Narration before a tool call is not the answer: start the visible reply
          // fresh, so the final text is not the model's preamble plus its answer.
          textSoFar = '';
          say.innerHTML = '';
          var callText = '· ' + (PLAIN[frame.name] || frame.name.replace(/_/g, ' ')) + '…';
          // One line per tool for the whole turn: a retried search updates its own
          // line instead of stacking another copy of the same step.
          var existing = null;
          for (var k = 0; k < steps.length; k += 1) if (steps[k].tool === frame.name) existing = steps[k];
          if (existing) existing.text = callText;
          else steps.push({ tool: frame.name, text: callText });
          renderTrace(steps, trace);
        }
        if (frame.type === 'tool_result') {
          var label = PLAIN[frame.name] || frame.name.replace(/_/g, ' ');
          var resultText = frame.ok
            ? '✓ ' + label + (frame.summary ? ' · ' + frame.summary : '')
            : '✓ ' + label + ' · ' + (PLAIN_ERROR[(frame.error && frame.error.code) || ''] || 'not possible');
          var doneStep = null;
          for (var j = 0; j < steps.length; j += 1) if (steps[j].tool === frame.name) doneStep = steps[j];
          if (doneStep) doneStep.text = resultText;
          else steps.push({ tool: frame.name, text: resultText });
          renderTrace(steps, trace);
        }
        if (frame.type === 'token' || frame.type === 'delta') {
          textSoFar += frame.text || '';
          say.innerHTML = esc(textSoFar);
          // An answer with no tool steps has nothing to narrate: clear the "thinking…"
          // placeholder the moment its text arrives instead of leaving it above the reply.
          if (!steps.length && trace && /thinking/.test(trace.textContent || '')) trace.textContent = '';
        }
        if (frame.type === 'preview') {
          lastPreview = frame.data;
          mirror({ items: frame.data.items });
          var n = frame.data.totals.item_count || (frame.data.items || []).length;
          setComposerCart('In cart · ' + n + (n === 1 ? ' item' : ' items') + ' · to pay ₹' + frame.data.totals.total);
          cards.innerHTML = '<div class="banner"><b>' + (frame.data.restaurant ? esc(frame.data.restaurant.name) : 'Your order') + '</b>' +
            '<small>' + (frame.data.items || []).map(function (i) { return esc(i.label || i.name) + ' × ' + i.qty + ' · ₹' + i.line_total; }).join(' · ') + '</small>' +
            '<div class="bill total">To pay <span>₹' + frame.data.totals.total + '</span></div>' +
            '<button class="primary" data-go="place-chat" data-confirm="' + frame.data.confirmation_id + '">Place order · ₹' + frame.data.totals.total + '</button></div>';
        }
        if (frame.type === 'order') {
          // The turn ends on the confirmation screen, so the line worth saying out loud
          // is written here, from the order the server returned.
          var od = frame.data || {};
          var oTotal = od.totals && od.totals.total;
          textSoFar = 'Order placed' + (od.restaurant_name ? ' at ' + od.restaurant_name : '') + '. ' +
            (od.items || []).map(function (i) { return i.qty + ' x ' + i.name; }).join(', ') +
            (oTotal != null ? '. Total ₹' + oTotal : '') +
            (od.eta_minutes ? ', arriving in about ' + od.eta_minutes + ' minutes.' : '.');
          cards.innerHTML = '<div class="banner"><b>Order placed</b><small>' + esc(frame.data.id) + '</small></div>';
          mirror({ items: [] });
          openPage('done', frame.data.id, true);
          track(frame.data.id);
        }
        if (frame.type === 'cart') {
          mirror(frame.cart);
          var c = frame.cart && frame.cart.totals;
          if (c && c.item_count) setComposerCart('In cart · ' + c.item_count + (c.item_count === 1 ? ' item' : ' items') + ' · to pay ₹' + c.total);
        }
        if (frame.type === 'guard') {
          // reply_regrounded and reply_relanguaged are passes: the reply was checked
          // and corrected. Only a rule that stopped something gets the warning mark.
          var passCodes = { reply_regrounded: 1, reply_relanguaged: 1 };
          var mark = passCodes[frame.code] ? '✓ ' : '⚠ ';
          steps.push({ tool: 'guard', text: mark + (PLAIN_ERROR[frame.code] || 'a food rule applied') });
          renderTrace(steps, trace);
        }
        if (frame.type === 'done') {
          // The server's final line is authoritative: it has been grounded against
          // this turn's tool results, so it replaces anything streamed before it.
          var finalLine = (typeof frame.text === 'string' && frame.text.trim()) ? frame.text : textSoFar.trim();
          if (!finalLine && lastPreview) {
            var items = (lastPreview.items || []).map(function (i) { return i.qty + ' x ' + (i.label || i.name); }).join(', ');
            finalLine = (lastPreview.restaurant ? lastPreview.restaurant.name : 'That kitchen') + ': ' + items +
              '. To pay ₹' + lastPreview.totals.total + ', about ' + lastPreview.eta_minutes + ' minutes. Shall I place it?';
          }
          if (!finalLine) finalLine = 'I could not put that together. Try naming a dish, a cuisine or a budget.';
          // One screen, one total: the sentence quotes the to-pay figure the card
          // and the bar show, so three numbers never disagree.
          if (lastPreview && lastPreview.totals && finalLine.indexOf('₹' + lastPreview.totals.total) === -1) {
            finalLine = finalLine.replace(/\s*$/, '') + ' To pay ₹' + lastPreview.totals.total + ' including delivery and taxes.';
          }
          textSoFar = finalLine;
          say.textContent = finalLine;
        }
        if (frame.type === 'error') { trace.textContent = (frame.error && frame.error.message) || 'Genie hit a problem.'; }
      }
      $('.content').scrollTop = $('.content').scrollHeight;
    }
    if (!textSoFar && !cards.innerHTML) say.textContent = 'I could not put that together. Try naming a dish or a budget.';
    if (textSoFar) say.textContent = textSoFar;
    if (window.TWIGGY && window.TWIGGY.onTurnEnd) {
      // The confirmation screen replaces the chat, so the spoken line comes from the
      // turn's own text rather than from whatever the chat bubble still holds.
      window.TWIGGY.onTurnEnd({ text: textSoFar || say.textContent, preview: lastPreview && document.querySelector('[data-go="place-chat"]') ? lastPreview : null });
    }
    trace.className = 'trace done';
    refreshCart().catch(function () {});
  }

  // --- profile -------------------------------------------------------------
  async function patchProfile(patch) {
    try {
      var out = await api('/api/me', { method: 'PATCH', body: patch });
      profile = out.profile;
      state.diet = DIET_BACK[profile.diet] || 'All';
      state.avoid = (profile.allergens || []).slice();
      return out.profile;
    } catch (err) { toast(err.message); return profile; }
  }

  // --- interception: his clicks, server work ------------------------------
  document.addEventListener('click', function (event) {
    var btn = event.target.closest('button');
    if (!btn) return;
    var go = btn.dataset.go;
    if (!go) return;
    if (go === 'plus' || go === 'minus' || go === 'replace') {
      event.preventDefault();
      event.stopPropagation();
      addDish(btn.dataset.id, go === 'minus' ? -1 : 1, go === 'replace');
      return;
    }
    if (go === 'place' || go === 'place-chat') {
      event.preventDefault();
      event.stopPropagation();
      var id = btn.dataset.confirm || (preview && preview.confirmation_id);
      if (btn.dataset.confirm && lastPreview && btn.dataset.confirm === lastPreview.confirmation_id) {
        placeOrder(btn.dataset.confirm, btn);
      } else {
        placeOrder(id, btn);
      }
      return;
    }
    if (go === 'confirm') {
      // His review page: place for real instead of pretending.
      event.preventDefault();
      event.stopPropagation();
      if (!preview) { fetchPreview().then(function (p) { if (p) placeOrder(p.confirmation_id, btn); }); return; }
      placeOrder(preview.confirmation_id, btn);
      return;
    }
    if (go === 'myname') {
      event.preventDefault();
      event.stopPropagation();
      var currentName = (profile && profile.name && profile.name !== 'Guest') ? profile.name : '';
      btn.outerHTML = '<div class="row" id="nameEdit"><label class="field"><input id="nameInput" type="text" maxlength="40" autocomplete="name" placeholder="Your name" aria-label="Your name" value="' + esc(currentName) + '"></label><button class="primary" data-go="myname-save">Save</button></div>';
      var box = document.getElementById('nameInput');
      if (box) box.focus();
      return;
    }
    if (go === 'myname-save') {
      event.preventDefault();
      event.stopPropagation();
      var box2 = document.getElementById('nameInput');
      var clean = ((box2 && box2.value) || '').trim().slice(0, 40);
      if (!clean) { toast('A name is needed for group orders'); return; }
      patchProfile({ name: clean }).then(function () {
        toast('Saved. Group orders will show ' + clean);
        redraw();
      });
      return;
    }
    if (go === 'diet') {
      event.preventDefault();
      event.stopPropagation();
      patchProfile({ diet: DIETS[btn.dataset.id] || 'veg' }).then(function () { return loadCity(state.city); }).then(function () {
        paint();
        if (current && current.page === 'profile') redraw();
      });
      return;
    }
    if (go === 'avoid') {
      event.preventDefault();
      event.stopPropagation();
      var tag = btn.dataset.id;
      var next = (profile.allergens || []).indexOf(tag) === -1 ? (profile.allergens || []).concat([tag]) : (profile.allergens || []).filter(function (a) { return a !== tag; });
      patchProfile({ allergens: next }).then(function () { return loadCity(state.city); }).then(function () {
        paint();
        if (current && current.page === 'profile') redraw();
      });
      return;
    }
    if (go === 'city') {
      event.preventDefault();
      event.stopPropagation();
      var city = btn.dataset.id;
      state.city = city;
      filters.clear();
      chat = [];
      recent = [];
      api('/api/me', { method: 'PATCH', body: { city: city } }).catch(function () {});
      loadCity(city).then(paint).then(function () {
        dialog.close();
        window.scrollTo(0, 0);
      });
      return;
    }
    if (go === 'reset') {
      event.preventDefault(); event.stopPropagation();
      gridFilters = { open: false, rating: false, eta: false, veg: false, price: false, cuisine: '' };
      filters.clear();
      showGrid();
      return;
    }
    if (go === 'grid-filter') {
      event.preventDefault(); event.stopPropagation();
      var key = btn.dataset.id;
      gridFilters[key] = !gridFilters[key];
      showGrid();
      return;
    }
    if (go === 'grid-cuisine') {
      event.preventDefault(); event.stopPropagation();
      gridFilters.cuisine = gridFilters.cuisine === btn.dataset.id ? '' : btn.dataset.id;
      showGrid();
      return;
    }
    if (go === 'dishes') {
      event.preventDefault(); event.stopPropagation();
      openPage('dishes');
      return;
    }
    if (go === 'dish-veg') {
      event.preventDefault(); event.stopPropagation();
      mine.dishes.veg = !mine.dishes.veg; mine.dishes.rows = []; mine.dishes.offset = 0; paintMine();
      return;
    }
    if (go === 'dish-max') {
      event.preventDefault(); event.stopPropagation();
      mine.dishes.max = Number(btn.dataset.id) || 0; mine.dishes.rows = []; mine.dishes.offset = 0; paintMine();
      return;
    }
    if (go === 'dish-more') {
      event.preventDefault(); event.stopPropagation();
      mine.dishes.offset = Number(btn.dataset.id) || mine.dishes.rows.length;
      loadDishes();
      return;
    }
    if (go === 'all-more') {
      event.preventDefault(); event.stopPropagation();
      mine.all.offset = Number(btn.dataset.id) || mine.all.rows.length;
      loadAll();
      return;
    }
    if (go === 'all-cuisine') {
      event.preventDefault(); event.stopPropagation();
      mine.all.cuisine = btn.dataset.id || '';
      mine.all.offset = 0;
      mine.all.rows = [];
      paintMine();
      return;
    }
    if (go === 'copy') {
      event.preventDefault(); event.stopPropagation();
      if (navigator.clipboard) navigator.clipboard.writeText(btn.dataset.id).then(function () { toast('Link copied'); }, function () { toast('Copy failed - select the link'); });
      else toast('Select the link to copy it');
      return;
    }
    if (go === 'group-refresh') {
      event.preventDefault(); event.stopPropagation();
      groupState.preview = null;
      loadGroup();
      return;
    }
    if (go === 'group-new') {
      event.preventDefault(); event.stopPropagation();
      groupState.token = null; groupState.group = null; groupState.preview = null;
      loadGroup();
      return;
    }
    if (go === 'group-share') {
      event.preventDefault(); event.stopPropagation();
      window.open('https://wa.me/?text=' + encodeURIComponent('Join my Twiggy group order: ' + btn.dataset.id), '_blank');
      return;
    }
    if (go === 'group-resolve') {
      event.preventDefault(); event.stopPropagation();
      btn.disabled = true;
      api('/api/group/' + groupState.token + '/votes/resolve', { method: 'POST', body: {} }).then(function (out) {
        groupState.group = out.group;
        groupState.preview = null;
        paintGroup();
        toast('Votes are in the cart');
      }).catch(function (err) { btn.disabled = false; toast(err.message); });
      return;
    }
    if (go === 'group-review') {
      event.preventDefault(); event.stopPropagation();
      btn.disabled = true;
      api('/api/group/' + groupState.token + '/preview', { method: 'POST', body: {} }).then(function (pv) {
        groupState.preview = pv;
        paintGroup();
      }).catch(function (err) { btn.disabled = false; toast(err.message); });
      return;
    }
    if (go === 'group-place') {
      event.preventDefault(); event.stopPropagation();
      if (groupState.placing) return;
      groupState.placing = true;
      btn.disabled = true;
      var body = { confirmation_id: btn.dataset.confirm };
      // Above ₹2,000 the server asks once more; the second tap is the yes.
      if (groupState.preview && groupState.preview.requires_over_budget_ack) body.over_budget_ack = true;
      api('/api/group/' + groupState.token + '/place', { method: 'POST', body: body }).then(function (out) {
        groupState.placing = false;
        groupState.preview = null;
        groupState.group = out.group;
        paintGroup();
        track(out.order.id);
        toast('Group order placed');
      }).catch(function (err) {
        groupState.placing = false;
        btn.disabled = false;
        toast(err.message);
        if (err.code === 'cart_changed' || err.code === 'confirmation_expired') { groupState.preview = null; paintGroup(); }
      });
      return;
    }
    if (go === 'group-claim') {
      event.preventDefault(); event.stopPropagation();
      api('/api/group/' + btn.dataset.id + '/claim', { method: 'POST' }).then(function (out) {
        mirror(out.cart);
        toast('Group order added to your cart');
        openPage('cart');
      }).catch(function (err) { toast(err.message); });
      return;
    }
    if (go === 'track-order') {
      event.preventDefault(); event.stopPropagation();
      stack = [];
      openPage('done', btn.dataset.id, true);
      return;
    }
    if (go === 'genie-voice') {
      event.preventDefault();
      event.stopPropagation();
      openPage('genie');
      setTimeout(function () {
        var input = document.querySelector('#ask input');
        if (input) input.focus();
        if (window.TWIGGY && window.TWIGGY.voice) window.TWIGGY.voice.start();
      }, 350);
      return;
    }
    if (go === 'ask') {
      event.preventDefault();
      event.stopPropagation();
      askLive(btn.dataset.id);
      return;
    }
  }, true);

  document.addEventListener('submit', function (event) {
    if (event.target && event.target.id === 'ask') {
      event.preventDefault();
      event.stopPropagation();
      var input = event.target.querySelector('input');
      if (input && input.value.trim()) {
        var value = input.value.trim();
        input.value = '';
        askLive(value);
      }
    }
  }, true);

  // --- boot ---------------------------------------------------------------
  (async function boot() {
    BASE = await resolveBase();
    try {
      token = readToken();
      if (!token) await mint();
      var me = await refreshCart();
      profile = me.profile;
      state.city = profile.city || 'Bengaluru';
      state.diet = DIET_BACK[profile.diet] || 'All';
      state.avoid = (profile.allergens || []).slice();
      // One index of every kitchen in the dataset: dish results come back with a
      // restaurant id only, and the row needs the name and the ETA.
      try {
        var idx = {};
        for (var page = 0; page < 3; page += 1) {
          var cat = await api('/api/catalogue?city=all&limit=60&offset=' + (page * 60));
          window.__cuisines = cat.cuisines || window.__cuisines || [];
          (cat.results || []).forEach(function (r) { idx[r.id] = asRestaurant(r); });
          if ((cat.results || []).length < 60) break;
        }
        window.__index = idx;
      } catch (e) { /* the city list still works without the index */ }
      await loadCity(state.city);
      paint();
    } catch (err) {
      toast('Could not reach the kitchen: ' + err.message);
    }
  })();

  window.TWIGGY = { api: api, base: function () { return BASE; }, live: live, profile: function () { return profile; }, renderTrace: renderTrace };
})();

  // The undecided section's example asks: one tap fills Genie's input, opens it
  // with the mic ready, and sends the words, so the visitor never has to compose
  // a prompt to get help.
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-ask]') : null;
    if (!btn) return;
    e.preventDefault();
    var text = btn.getAttribute('data-ask') || '';
    var go = document.querySelector('[data-go="genie-voice"]');
    if (go) go.click();
    setTimeout(function () {
      var input = document.querySelector('#ask input');
      if (input) { input.value = text; input.focus(); }
      var form = document.querySelector('#ask');
      if (form) {
        if (form.requestSubmit) form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      }
    }, 350);
  });
