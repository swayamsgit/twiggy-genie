/* Twiggy Genie — web client. Everything below talks to the live Worker. */
// The app can be served from Pages (twiggy-genie.pages.dev) while the API and MCP
// server stay on the Worker. Same-origin when served by the Worker itself.
const API = location.hostname.endsWith('workers.dev') ? location.origin : (window.TWIGGY_API || 'https://twiggy-genie.swayamsdeep444.workers.dev');
const CUISINE_IMG = { 'South Indian': 'dosa', Biryani: 'biryani', 'North Indian': 'paneer', Chinese: 'chowmein', 'Street Food': 'samosa', Desserts: 'gulabjamun', Healthy: 'idli', Seafood: 'butterchicken' };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rupees = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

let token = localStorage.getItem('twiggy_token');
let sessionId = localStorage.getItem('twiggy_session') || null;
let busy = false;
let toolCount = 0;
let voiceMode = false;
let catalogueOffset = 0;
let catalogueCuisine = '';
let profile = {};

async function api(path, options = {}) {
  const res = await fetch(API + path, { ...options, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) } });
  return res.json().catch(() => ({}));
}

/* ---------------- group join page ---------------- */
async function groupPage(groupToken) {
  const data = await api(`/api/group/${groupToken}`);
  if (data.error) { document.body.innerHTML = `<div class="joinwrap"><h1>Group order not found</h1><p class="sub">That link may have expired.</p></div>`; return; }
  const group = data.group;
  const menu = group.restaurant_id ? await api(`/api/restaurants/${group.restaurant_id}/menu`) : null;
  const items = (group.items || []).map((i) => {
    const dish = menu ? menu.dishes.find((d) => d.id === i.dish_id) : null;
    return `<div class="joinrow"><div><div class="nm">${i.qty} × ${esc(dish ? dish.name : i.dish_id)}</div><div class="mt">${dish ? rupees(dish.price * i.qty) : ''}</div></div></div>`;
  }).join('');
  const dishes = menu ? menu.dishes.filter((d) => d.allowed).slice(0, 12) : [];
  document.querySelector('.app').innerHTML = `<div class="joinwrap">
    <h1>Join ${esc(group.owner_name)}'s order</h1>
    <p class="sub">${group.restaurant_id ? 'Adding to a group order. Diet and allergen rules from the host still apply.' : 'The host has not picked a restaurant yet.'}</p>
    <div style="margin-bottom:16px">${items || '<p class="sub">Nothing on the ticket yet.</p>'}</div>
    <label style="display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--grey);margin-bottom:10px">Your name
      <input id="guest-name" placeholder="Name" style="width:100%;margin-top:6px;border:1px solid var(--line);border-radius:9px;padding:10px;font-family:inherit;font-size:13px">
    </label>
    <div id="guest-menu">${dishes.map((d) => `<div class="joinrow"><div><div class="nm">${esc(d.name)}</div><div class="mt">${rupees(d.price)} · ${d.spice_level > 3 ? 'spicy' : 'mild'} · ${d.prep_minutes} min</div></div><button data-dish="${d.id}">Add</button></div>`).join('') || '<p class="sub">No menu yet.</p>'}</div>
    <p class="sub" id="guest-note"></p>
  </div>`;
  document.querySelectorAll('#guest-menu button').forEach((b) => b.addEventListener('click', async () => {
    const name = $('guest-name').value.trim() || 'Guest';
    const r = await api(`/api/group/${groupToken}/items`, { method: 'POST', body: JSON.stringify({ dish_id: b.dataset.dish, qty: 1, name }) });
    $('guest-note').textContent = r.error ? r.error.message : 'Added. It is on the host\'s ticket now.';
    if (!r.error) groupPage(groupToken);
  }));
}

/* ---------------- profile ---------------- */
function profileText() {
  const diet = { veg: 'Veg', nonveg: 'No restriction', jain: 'Jain', eggitarian: 'Eggitarian' }[profile.diet] || 'Veg';
  const allergens = (profile.allergens || []).length ? 'no ' + profile.allergens.join(', ') : 'no allergens';
  return `${diet} · ${allergens}${profile.budget ? ' · ' + rupees(profile.budget) : ''}`;
}
function openProfile() {
  $('p-diet').value = profile.diet || 'veg';
  $('p-city').value = profile.city || 'Bengaluru';
  $('p-budget').value = profile.budget || '';
  $('p-address').value = profile.address || '';
  document.querySelectorAll('#p-allergens input').forEach((c) => { c.checked = (profile.allergens || []).includes(c.value); });
  $('p-note').textContent = '';
  $('profile-modal').hidden = false;
}
async function saveProfile() {
  const body = {
    diet: $('p-diet').value,
    city: $('p-city').value,
    budget: Number($('p-budget').value) || null,
    address: $('p-address').value,
    allergens: [...document.querySelectorAll('#p-allergens input')].filter((c) => c.checked).map((c) => c.value),
  };
  const res = await api('/api/me', { method: 'PATCH', body: JSON.stringify(body) });
  if (res.error) { $('p-note').textContent = res.error.message; return; }
  profile = res.profile;
  $('prof-text').textContent = profileText();
  $('loc-city').textContent = `${profile.city} ▾`;
  $('picks-sub').textContent = `${profile.diet === 'veg' ? 'Veg' : profile.diet}, ${(profile.allergens || []).length ? 'no ' + profile.allergens.join(', ') : 'no restrictions'} · ${profile.city} · under ₹1,500 for two`;
  $('p-note').textContent = 'Saved. Genie uses this from the next message.';
  loadRestaurants();
  setTimeout(() => { $('profile-modal').hidden = true; }, 700);
}

/* ---------------- catalogue ---------------- */
function cardHtml(r, i) {
  const img = CUISINE_IMG[r.cuisine] || 'dosa';
  const pick = i === 0;
  return `<div class="card reveal${pick ? ' pick' : ''}">
    ${pick ? '<svg class="holly" viewBox="0 0 24 24"><path d="M4 14c3-1 5-4 4-7 3 1 5 4 4 7" fill="#0E6B3D"/><path d="M20 14c-3-1-5-4-4-7-3 1-5 4-4 7" fill="#127a47"/><circle cx="12" cy="16" r="2.6" fill="#C4262E"/><circle cx="6" cy="9" r="1.4" fill="#C4262E"/><circle cx="18" cy="9" r="1.4" fill="#C4262E"/></svg>' + '<div class="seal"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M5 19c0-4 3-6 3-9M11 19c0-3.5 2.6-5.5 2.6-8"/></svg>GENIE PICK</div>' : ''}
    <div class="ph" style="background-image:url('/img/${img}.jpg')"><div class="offer">${r.accepting_orders ? `<span class="cane">Free delivery${window.innerWidth < 430 ? '' : ' over ₹499'}</span>` : 'Closed right now'}</div></div>
    <div class="body">
      <div class="row1"><span class="nm">${esc(r.name)}</span><span class="chip-rate">★ ${r.rating}</span></div>
      <div class="meta"><span>${esc(r.cuisine)} · ${rupees(r.cheapest_dish_price)} and up</span><span>${r.eta_minutes} min</span></div>
      <div class="tags"><span class="tag2 g">${r.dishes_for_you} for you</span><span class="tag2">${r.distance_km} km</span></div>
    </div></div>`;
}
function rowHtml(r) {
  const img = CUISINE_IMG[r.cuisine] || 'dosa';
  return `<div class="lrow reveal gift"><div class="thumb" style="background-image:url('/img/${img}.jpg')"></div>
    <div class="li"><div class="lname">${esc(r.name)}</div><div class="lmeta">${esc(r.city)} · ${esc(r.cuisine)} · ${r.eta_minutes} min · ${r.distance_km} km</div>
      <div class="ltags"><span class="tag2">${r.dishes_for_you} dishes for you</span><span class="tag2 g">${r.accepting_orders ? 'open' : 'closed'}</span></div></div>
    <div class="chip-rate">★ ${r.rating}</div></div>`;
}
function dishRow(d) {
  return `<div class="lrow reveal"><div class="thumb" style="background-image:url('/img/${CUISINE_IMG[d.restaurant.cuisine] || 'dosa'}.jpg')"></div>
    <div class="li"><div class="lname">${esc(d.name)}</div><div class="lmeta">${esc(d.restaurant.name)} · ${esc(d.restaurant.city)} · ${d.spice_level > 3 ? 'spicy' : 'mild'} · ${d.prep_minutes} min</div>
      <div class="ltags"><span class="tag2">${d.veg_type === 'veg' ? (d.jain_friendly ? 'jain friendly' : 'veg') : d.veg_type}</span><span class="tag2 g">${rupees(d.price)}</span></div></div>
    <div class="chip-rate">★ ${d.rating}</div></div>`;
}

async function loadRestaurants() {
  const [picks, specials] = await Promise.all([api('/api/restaurants?limit=3&max_eta=60'), api('/api/restaurants?limit=3&min_rating=4.2&max_eta=75')]);
  const results = picks.results || [];
  $('cards').innerHTML = results.length ? results.map(cardHtml).join('') : '<div class="empty"><img class="ill" src="/img/ill/no-results.svg" alt="">Nothing matches those rules. Try loosening the profile.</div>';
  const rows = (specials.results || []).filter((r) => !results.some((p) => p.id === r.id));
  $('rows').innerHTML = (rows.length ? rows : specials.results || []).map(rowHtml).join('');
  observeReveals();
}

async function loadCatalogue(reset = false) {
  if (reset) { catalogueOffset = 0; $('browse-list').innerHTML = ''; }
  const q = `/api/catalogue?city=all&offset=${catalogueOffset}&limit=24${catalogueCuisine ? '&cuisine=' + encodeURIComponent(catalogueCuisine) : ''}`;
  const data = await api(q);
  if (reset) {
    $('browse-filters').innerHTML = ['', ...(data.cuisines || [])].map((c) => `<button class="tag2${catalogueCuisine === c ? '' : ' g'}" data-cuisine="${esc(c)}">${c ? esc(c) : 'All cuisines'}</button>`).join('');
    document.querySelectorAll('#browse-filters button').forEach((b) => b.addEventListener('click', () => { catalogueCuisine = b.dataset.cuisine; loadCatalogue(true); }));
    $('browse-count').textContent = `${data.total} kitchens across 6 cities that can feed you`;
  }
  $('browse-list').insertAdjacentHTML('beforeend', (data.results || []).map(rowHtml).join(''));
  catalogueOffset += (data.results || []).length;
  $('browse-more').style.display = catalogueOffset < data.total ? 'block' : 'none';
  observeReveals();
}

async function searchDishes(q) {
  if (!q.trim()) { loadRestaurants(); $('search-note').textContent = ''; return; }
  const data = await api(`/api/dishes?q=${encodeURIComponent(q)}&limit=12`);
  $('cards').innerHTML = `<div class="empty" id="search-note">${data.total} dishes match "${esc(q)}" that are safe for you</div>`;
  $('rows').innerHTML = (data.results || []).map(dishRow).join('') || '<div class="empty"><img class="ill" src="/img/ill/no-results.svg" alt="">Nothing found. Try another dish.</div>';
  observeReveals();
}

/* ---------------- cart, chat, tracking ---------------- */
function renderCart(cart) {
  const bar = $('cartbar');
  const emptyNote = $('empty-cart');
  if (emptyNote && cart && !cart.is_empty) emptyNote.remove();
  if (!cart || cart.is_empty) {
    bar.style.display = 'none';
    if (!$('thread').children.length && !$('empty-cart')) {
      const e = document.createElement('div'); e.id = 'empty-cart'; e.className = 'empty';
      e.innerHTML = '<img class="ill" src="/img/ill/empty-cart.svg" alt="">Your cart is empty. Ask Genie and it fills itself.';
      $('thread').appendChild(e);
    }
    return;
  }
  bar.style.display = 'flex';
  $('cart-count').textContent = `${cart.totals.item_count} item${cart.totals.item_count === 1 ? '' : 's'}`;
  $('cart-total').textContent = rupees(cart.totals.total);
  $('cart-note').textContent = `${cart.restaurant ? cart.restaurant.name : ''}${cart.eta_minutes ? ' · arriving in ' + cart.eta_minutes + ' min' : ''} · Genie approves this spread`;
  bar.classList.remove('bump'); void bar.offsetWidth; bar.classList.add('bump');
}
function scrollThread() {
  const t = $('thread');
  if (t) t.scrollTop = t.scrollHeight;
}

function hideIdle() {
  const idle = $('panel-idle');
  if (idle) idle.style.display = 'none';
}

function bubble(role, text) {
  const el = document.createElement('div');
  el.className = `bubble ${role === 'user' ? 'u' : 'a'}`;
  el.innerHTML = `<div class="who">${role === 'user' ? 'You' : 'Genie'}</div><span class="text"></span>`;
  el.querySelector('.text').textContent = text;
  $('thread').appendChild(el);
  scrollThread();
  return el;
}
function setState(state, sub) {
  $('genie-state').textContent = state;
  if (sub) $('genie-sub').textContent = sub;
  const busyState = ['thinking', 'working', 'listening'].includes(state);
  $('genie-mark').classList.toggle('working', busyState);
  const panel = document.querySelector('.panel');
  if (panel) panel.dataset.aura = busyState ? 'thinking' : state === 'watching' ? 'done' : 'idle';
}
function logLine(name, args) {
  toolCount += 1;
  $('log-count').textContent = `${toolCount} tool calls · live`;
  const el = document.createElement('div');
  el.className = 'ln live';
  el.innerHTML = `<span>${new Date().toLocaleTimeString('en-GB', { hour12: false })}</span><span><b>${esc(name)}</b> <span class="args">${esc(args)}</span><span class="spin"></span></span>`;
  $('log-body').appendChild(el);
  $('log-body').scrollTop = $('log-body').scrollHeight;
  return el;
}
function showPreview(data) {
  const el = document.createElement('div');
  el.className = 'preview-card';
  el.innerHTML = `${data.requires_over_budget_ack ? '<img class="ill bub" src="/img/ill/budget.svg" alt="">' : ''}<div class="top"><span>${esc(data.restaurant ? data.restaurant.name : 'Your order')}</span><span>${rupees(data.totals.total)}</span></div>
    <ul>${data.items.map((i) => `<li><span>${i.qty} × ${esc(i.name)}</span><span>${rupees(i.line_total)}</span></li>`).join('')}
      <li><span>Delivery and taxes</span><span>${rupees(data.totals.delivery_fee + data.totals.taxes)}</span></li>
      <li><span>Arriving in</span><span>${data.eta_minutes} min</span></li></ul>
    <button class="confirm">${data.requires_over_budget_ack ? 'Yes, place it anyway' : 'Yes, place it'}</button>`;
  // The preview already carries a signed confirmation, so the click places the
  // order directly. A model round trip here could re-ask instead of placing.
  el.querySelector('.confirm').addEventListener('click', async (e) => {
    const btn = e.target;
    btn.disabled = true;
    const label = data.requires_over_budget_ack ? 'Yes, place it anyway' : 'Yes, place it';
    if (!data.confirmation_id) { send('yes place it'); return; }
    btn.textContent = 'Placing…';
    const r = await api('/api/orders', {
      method: 'POST',
      headers: { 'idempotency-key': 'ui-' + String(data.confirmation_id).slice(-40) },
      body: JSON.stringify({ confirmation_id: data.confirmation_id, over_budget_ack: Boolean(data.requires_over_budget_ack) }),
    });
    if (r && r.order) {
      btn.textContent = 'Placed';
      bubble('genie', `Placed with ${r.order.restaurant_name}. Order #${String(r.order.id).slice(-6).toUpperCase()}, ${rupees(r.order.totals ? r.order.totals.total : data.totals.total)}, arriving in about ${r.order.eta_minutes} minutes. I will watch it from here.`);
      const c = await api('/api/cart');
      if (c && c.cart) renderCart(c.cart);
      setState('watching', 'tracking your order');
      showTrack(r.order.id);
      return;
    }
    bubble('genie', (r && r.error && r.error.message) || 'That did not go through. Try again.');
    btn.disabled = false;
    btn.textContent = label;
  });
  $('thread').appendChild(el);
  scrollThread();
}
async function showTrack(orderId, quiet) {
  const data = await api(`/api/orders/${orderId}`);
  if (data.error) return;
  const steps = data.timeline.map((s) => {
    const cls = s.status === data.status ? 'now' : s.reached ? 'done' : '';
    const label = { PLACED: 'Placed', ACCEPTED: 'Accepted', PREPARING: 'Preparing', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered' }[s.status];
    return `<div class="st ${cls}"><div class="d"></div>${label}</div>`;
  }).join('');
  const el = $('track');
  const stale = $('empty-cart');
  if (stale) stale.remove();
  // The order panel needs the room; collapse the activity log while it is showing.
  $('log').classList.add('closed');
  el.style.display = 'block';
  scrollThread();
  const stateIll = data.status === 'OUT_FOR_DELIVERY' ? 'rider' : data.status === 'DELIVERED' ? 'placed' : 'placed';
  el.innerHTML = `<img class="ill sm" src="/img/ill/${stateIll}.svg" alt=""><div class="stamp">GENIE IS WATCHING</div>
    <div class="hd"><b>Order #${esc(orderId.slice(-6).toUpperCase())}</b><small>${data.status === 'DELIVERED' ? 'Delivered' : 'Arriving ' + new Date(data.estimated_delivery_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small></div>
    <div class="rail">${steps}</div>
    <div class="note">${esc(data.restaurant)} · ${rupees(data.totals.total)} · ${data.can_cancel ? 'I can still cancel it if you change your mind.' : 'Too late to cancel, it is on its way.'}</div>`;
  if (!quiet) setState('watching', `${data.status.replace(/_/g, ' ').toLowerCase()} · #${orderId.slice(-4).toUpperCase()}`);
  if (!['DELIVERED', 'CANCELLED'].includes(data.status) && !el.dataset.streaming) {
    el.dataset.streaming = orderId;
    const es = new EventSource(`${API}/api/orders/${orderId}/stream?token=${encodeURIComponent(token)}`);
    es.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'status') {
        showTrack(orderId, true);
        setState('watching', `${msg.status.replace(/_/g, ' ').toLowerCase()} · #${orderId.slice(-4).toUpperCase()}`);
        if (msg.status === 'DELIVERED') { es.close(); delete el.dataset.streaming; }
      }
    };
    es.onerror = () => es.close();
  }
}

async function send(text) {
  hideIdle();
  if (busy || !text.trim()) return;
  busy = true; $('send').disabled = true; $('input').value = '';
  bubble('user', text);
  const reply = bubble('genie', '');
  reply.classList.add('thinking');
  const thinkIll = document.createElement('img');
  thinkIll.className = 'ill bub'; thinkIll.src = '/img/ill/thinking.svg'; thinkIll.alt = '';
  reply.insertBefore(thinkIll, reply.querySelector('.text'));
  const textEl = reply.querySelector('.text');
  setState('thinking', 'reading menus and checking your rules');
  let lastTool = null;
  try {
    const res = await fetch(API + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ message: text, session_id: sessionId }) });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (ev.type === 'session') { sessionId = ev.session_id; localStorage.setItem('twiggy_session', sessionId); }
        else if (ev.type === 'token') { reply.classList.remove('thinking'); if (thinkIll.parentNode) thinkIll.remove(); textEl.textContent += ev.text; scrollThread(); }
        else if (ev.type === 'tool_call') { lastTool = logLine(ev.name, Object.keys(ev.args || {}).length ? JSON.stringify(ev.args).slice(0, 44) : ''); setState('working', ev.name.replace(/_/g, ' ')); }
        else if (ev.type === 'tool_result' && lastTool) {
          lastTool.classList.remove('live');
          const spin = lastTool.querySelector('.spin'); if (spin) spin.remove();
          const out = document.createElement('span');
          out.className = ev.ok ? 'ok' : 'no';
          out.textContent = ev.ok ? ` → ${ev.summary}` : ' → blocked';
          if (!ev.ok) { const panel = document.querySelector('.panel'); if (panel) panel.dataset.aura = 'blocked'; }
          if (!ev.ok && !reply.querySelector('.ill.blocked')) {
            const b = document.createElement('img'); b.className = 'ill bub blocked'; b.src = '/img/ill/blocked.svg'; b.alt = '';
            reply.insertBefore(b, reply.querySelector('.text'));
          }
          lastTool.querySelector('span span:last-child').appendChild(out);
        }
        else if (ev.type === 'cart') renderCart(ev.cart);
        else if (ev.type === 'preview') { showPreview(ev.data); setState('holding your order', 'waiting for your yes'); scrollThread(); }
        else if (ev.type === 'order') showTrack(ev.data.id);
        else if (ev.type === 'done') {
          reply.classList.remove('thinking');
          textEl.textContent = ev.text || textEl.textContent;
          renderCart(ev.cart);
          setState('ready', 'ask me anything else');
          scrollThread();
          if (voiceMode && ev.text) speak(ev.text);
        } else if (ev.type === 'error') textEl.textContent = 'Something went wrong: ' + (ev.error ? ev.error.message : 'unknown');
      }
    }
  } catch (err) {
    textEl.textContent = 'Could not reach the server. ' + err.message;
  } finally {
    reply.classList.remove('thinking');
    busy = false; $('send').disabled = false; $('input').focus();
  }
}

/* ---------------- voice ---------------- */
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ' rupees '));
  u.rate = 1.02; u.pitch = 1.0;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
function voiceNotice(message) {
  const el = $('thread');
  const note = document.createElement('div');
  note.className = 'bubble a';
  note.innerHTML = `<div class="who">Genie</div><span class="text"></span>`;
  note.querySelector('.text').textContent = message;
  el.appendChild(note);
  el.scrollIntoView({ block: 'end' });
}
function setupVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('mic');
  if (!SR) {
    mic.classList.add('off');
    mic.title = 'Voice input is not available in this browser';
    mic.addEventListener('click', () => voiceNotice('This browser cannot take voice input. Type it instead and I will do the rest, or open Twiggy in Chrome or Safari.'));
    return;
  }
  const rec = new SR();
  rec.lang = 'en-IN'; rec.interimResults = false; rec.maxAlternatives = 1;
  mic.addEventListener('click', () => {
    if (rec.__on) { rec.stop(); return; }
    try { rec.start(); } catch { /* already started */ }
  });
  rec.onstart = () => { rec.__on = true; mic.classList.add('on'); setState('listening', 'say what you want to eat'); };
  rec.onend = () => { rec.__on = false; mic.classList.remove('on'); setState('ready', 'ask me anything else'); };
  rec.onerror = (e) => {
    rec.__on = false; mic.classList.remove('on');
    const reason = e && e.error;
    if (reason === 'not-allowed' || reason === 'service-not-allowed') {
      mic.classList.add('off');
      voiceNotice('I need microphone permission to hear you. Allow the mic in your browser settings, or just type it.');
    } else if (reason === 'no-speech') {
      voiceNotice('I did not catch that. Try again, a little closer to the mic.');
    } else {
      voiceNotice('Voice input hiccuped. Type it and I will take it from there.');
    }
  };
  rec.onresult = (e) => {
    const said = e.results[0][0].transcript;
    voiceMode = true;
    send(said);
  };
}

/* ---------------- group order ---------------- */
async function openGroup() {
  $('group-modal').hidden = false;
  $('group-body').innerHTML = '<p class="sheet-sub">Starting the ticket…</p>';
  const res = await api('/api/group', { method: 'POST', body: JSON.stringify({ from_cart: true }) });
  if (res.group && !res.group.restaurant_id) {
    $('group-body').innerHTML = '<p class="sheet-sub">Add a dish to your cart first, then start the group order so your friends see the same menu.</p>';
    return;
  }
  if (res.error) { $('group-body').innerHTML = `<p class="sheet-sub">${esc(res.error.message)}</p>`; return; }
  const url = `${location.origin}/group/${res.group.token}`;
  const render = async () => {
    const g = await api(`/api/group/${res.group.token}`);
    const guests = (g.group.guests || []).map((x) => `<div class="guest"><span>${esc(x.name)}</span><span>${esc(x.dish)}</span></div>`).join('');
    $('group-body').innerHTML = `<label style="display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--grey)">Share this link
      <div class="group-link"><input id="g-link" value="${esc(url)}" readonly><button id="g-copy" type="button">Copy</button></div></label>
      <div style="font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--grey);margin:12px 0 6px">On the ticket</div>
      ${guests || '<p class="sheet-sub">Nobody has added anything yet.</p>'}
      <button class="primary" id="g-claim" style="margin-top:14px">Bring it into my cart</button>`;
    $('g-copy').addEventListener('click', async () => { await navigator.clipboard.writeText(url); $('g-copy').textContent = 'Copied'; });
    $('g-claim').addEventListener('click', async () => {
      const r = await api(`/api/group/${res.group.token}/claim`, { method: 'POST', body: '{}' });
      if (r.error) return;
      renderCart(r.cart); $('group-modal').hidden = true;
      bubble('genie', `Brought the group ticket into your cart. ${r.cart.totals.item_count} items, ${rupees(r.cart.totals.total)}. Say the word and I will place it.`);
    });
  };
  await render();
  setInterval(() => { if (!$('group-modal').hidden) render(); }, 6000);
}

/* ---------------- misc ---------------- */
function observeReveals() {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '40px' });
  document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
}
function renderTicker() {
  const items = ['Mulled wine mocktails', 'Gulab jamun box', 'Festive biryani', 'Roast chicken, Indian style', 'Christmas thali', 'Filter coffee, extra strong'];
  $('ticker').innerHTML = [...items, ...items].map((t) => `<span>${esc(t)}</span><i>·</i>`).join('');
}

async function bootstrap() {
  if (!token) {
    const data = await api('/api/eval/token', { method: 'POST', body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 1500 }) });
    token = data.token; localStorage.setItem('twiggy_token', token);
  }
  const me = await api('/api/me');
  if (me.error) { localStorage.removeItem('twiggy_token'); return bootstrap(); }
  profile = me.profile || {};
  $('loc-city').textContent = `${profile.city} ▾`;
  $('prof-text').textContent = profileText();
  $('picks-sub').textContent = `${profile.diet === 'veg' ? 'Veg' : profile.diet}, ${(profile.allergens || []).length ? 'no ' + profile.allergens.join(', ') : 'no restrictions'} · ${profile.city} · under ₹1,500 for two`;
  renderCart(me.cart);
  renderIdle(me);
  const last = (me.orders || [])[0];
  if (last) showTrack(last.order_id, true);
}

$('composer').addEventListener('submit', (e) => { e.preventDefault(); send($('input').value); });
$('log-head').addEventListener('click', () => $('log').classList.toggle('closed'));
$('cart-view').addEventListener('click', () => { $('thread').scrollIntoView({ behavior: 'smooth', block: 'end' }); if (!$('thread').children.length) send('what is in my cart?'); });
$('ask-genie').addEventListener('click', () => { $('panel').classList.add('open'); setTimeout(() => $('input').focus(), 300); });
$('panel-close').addEventListener('click', () => $('panel').classList.remove('open'));
document.querySelectorAll('.bottomnav .it')[3].addEventListener('click', () => { $('panel').classList.add('open'); setTimeout(() => $('input').focus(), 300); });
document.querySelectorAll('.bottomnav .it')[0].addEventListener('click', () => { $('panel').classList.remove('open'); window.scrollTo({ top: 0, behavior: 'smooth' }); });
// The composer is narrow on phones: give it a placeholder that fits rather than
// letting the text clip mid-letter.
function fitPlaceholder() {
  const el = $('input');
  if (!el) return;
  el.placeholder = window.innerWidth < 430 ? 'Ask Genie anything' : 'Ask Genie for something else';
  const search = $('search');
  if (search) search.placeholder = window.innerWidth < 1500 ? 'Search dishes or kitchens' : 'Search 3,000 dishes, restaurants, cuisines';
}
fitPlaceholder();
window.addEventListener('resize', fitPlaceholder);

$('profile-btn').addEventListener('click', openProfile);
$('p-save').addEventListener('click', saveProfile);
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => { b.closest('.modal').hidden = true; }));
$('browse-more').addEventListener('click', () => loadCatalogue(false));
$('search').addEventListener('keydown', (e) => { if (e.key === 'Enter') searchDishes(e.target.value); });
$('search').addEventListener('input', (e) => { if (!e.target.value.trim()) loadRestaurants(); });
$('group-btn').addEventListener('click', openGroup);


/* ---------------- landing cover ---------------- */
function enterApp() {
  document.body.classList.remove('landing-mode');
  if (location.pathname !== '/app') history.pushState({}, '', '/app');
  setTimeout(() => { const i = $('input'); if (i) i.focus(); }, 120);
}
function wireLanding() {
  const isGroup = /^\/group\//.test(location.pathname);
  if (!isGroup && (location.pathname === '/' || location.pathname === '' || location.pathname === '/index.html')) {
    document.body.classList.add('landing-mode');
  }
  ['land-enter', 'land-enter-top'].forEach((id) => {
    const b = $(id);
    if (b) b.addEventListener('click', enterApp);
  });
}
function renderIdle(me) {
  const orders = (me && me.orders) || [];
  const list = $('idle-orders');
  if (list) {
    list.innerHTML = orders.length
      ? orders.slice(0, 3).map((o) => `<div class="idle-order"><span>${esc(o.restaurant_name || 'Order')} · ${rupees(o.totals ? o.totals.total : o.total)}</span><span>${esc(String(o.status || '').toLowerCase())}</span></div>`).join('')
      : '<div class="idle-order"><span>Nothing yet</span><span>—</span></div>';
  }
  const watch = $('idle-watch');
  if (watch) {
    const live = orders.find((o) => o.status && o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
    watch.textContent = live
      ? `${live.restaurant_name || 'Your order'} is ${String(live.status).toLowerCase().replace(/_/g, ' ')}, arriving in about ${live.eta_minutes || 30} minutes.`
      : 'No order in flight. Ask for something and I will place it.';
  }
  document.querySelectorAll('.ask').forEach((b) => {
    if (b.dataset.wired) return;
    b.dataset.wired = '1';
    b.addEventListener('click', () => {
      $('panel').classList.add('open');
      send(b.dataset.ask);
    });
  });
}
wireLanding();

renderTicker();
function tickCountdown() {
  const el = $('countdown');
  if (!el) return;
  const end = new Date('2026-12-26T23:59:00+05:30').getTime();
  const left = end - Date.now();
  if (left <= 0) { el.textContent = 'closed for the season'; return; }
  const d = Math.floor(left / 86400000), h = Math.floor((left % 86400000) / 3600000), m = Math.floor((left % 3600000) / 60000);
  el.textContent = `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
}
tickCountdown(); setInterval(tickCountdown, 30000);
// Sticky header gets a shadow once the page moves.
window.addEventListener('scroll', () => {
  const tb = document.querySelector('.topbar');
  if (tb) tb.classList.toggle('stuck', window.scrollY > 8);
}, { passive: true });

let lastScroll = 0;
window.addEventListener('scroll', () => {
  const y = window.scrollY;
  if (Math.abs(y - lastScroll) < 6) return;
  lastScroll = y;
  const band = document.querySelector('.band');
  const ill = document.querySelector('.hero-ill');
  if (band && y < 400) {
    band.style.transform = `translateY(${y * 0.04}px)`;
    if (ill) ill.style.transform = `translateY(${y * -0.06}px)`;
  }
}, { passive: true });
const groupMatch = location.pathname.match(/^\/group\/([A-Za-z0-9_-]+)/);
if (groupMatch) { groupPage(groupMatch[1]); }
else {
  setupVoice();
  bootstrap().then(() => { loadRestaurants(); loadCatalogue(true); }).catch((err) => { $('cards').innerHTML = `<div class="empty">Could not load: ${esc(err.message)}</div>`; });
  setTimeout(() => { if (!$('thread').children.length) bubble('genie', 'Evening. Christmas mode is on, so the kitchens are busy. Tell me a cuisine, a dish, or a budget and I will sort the rest.'); }, 900);
}
