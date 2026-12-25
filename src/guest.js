// The page a guest lands on when someone shares a group order link.
// Served by the worker at /group/{token}: no build step, no cookie, and the
// group token is the only capability it needs.

const escape = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function renderGuestPage(token, { apiBase = '' } = {}) {
  const safe = escape(token).replace(/[^A-Za-z0-9_-]/g, '');
  return `<!doctype html><html lang="en-IN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Join the group order · Twiggy</title>
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="https://twiggy-genie.pages.dev/assets/cursor.png">
<link rel="stylesheet" href="https://twiggy-genie.pages.dev/style.css">
<link rel="stylesheet" href="https://twiggy-genie.pages.dev/holiday.css">
<style>
  body{background:#fff}
  .guesthead{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #eee5df}
  .guesthead .wrap{display:flex;align-items:center;gap:12px;padding:12px 16px}
  .guesthead b{font-size:1.05rem}
  .guesthead small{color:var(--muted);display:block}
  main{max-width:640px;margin:0 auto;padding:16px 16px 80px}
  .guestrow{display:flex;align-items:center;gap:12px;padding:12px;border:1px solid #f0e3da;border-radius:16px;margin:10px 0;background:#fff}
  .guestrow .grow{flex:1;min-width:0}
  .guestrow b{display:block;font-size:.98rem}
  .guestrow small{color:var(--muted)}
  .qty{display:flex;align-items:center;gap:8px}
  .qty button{width:34px;height:34px;border-radius:50%;border:1px solid #f0e3da;background:#fff;font-size:1.1rem;line-height:1}
  .foot{position:fixed;left:0;right:0;bottom:0;background:#fff;border-top:1px solid #eee5df;padding:10px 16px;display:flex;gap:10px;justify-content:center}
  .foot .primary{flex:1;max-width:420px}
  input.name{width:100%;padding:13px 14px;border:1px solid #f0e3da;border-radius:14px;font-size:1rem}
</style></head><body>
<div class="guesthead"><div class="wrap">
  <svg width="26" height="30" viewBox="0 0 48 54" fill="none" aria-hidden="true"><path fill="#FF5200" d="M24 1C10 1 2 10 2 22c0 13 14 26 20 30q2 2 4 0c6-4 20-17 20-30C46 10 38 1 24 1Z"/><path fill="#fff" d="M20.5 10h7.6l-1.2 6.3H36l-1.3 6.1h-9l-1.2 6q-.6 4.6 7.7 2.5L31 37.3q-16.5 3-14.1-9.9l1-5H11l1.3-6.1h6.9Z"/></svg>
  <span><b>Group order</b><small id="who">Loading…</small></span>
</div></div>
<main>
  <div id="app"><div class="blank"><h3>Opening the group order…</h3><p>One moment.</p></div></div>
</main>
<div class="foot"><button class="primary" id="done" hidden>Done</button></div>
<script>
const TOKEN = ${JSON.stringify(safe)};
const API = ${JSON.stringify(apiBase)} || location.origin;
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let group = null;
let menu = [];
let guest = localStorage.getItem('twiggy-guest-name') || '';

async function get(path, opts) {
  const res = await fetch(API + path, Object.assign({ headers: { 'content-type': 'application/json' } }, opts || {}));
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body && body.error && body.error.message) || 'Something went wrong');
  return body;
}

async function load() {
  try {
    const data = await get('/api/group/' + TOKEN);
    group = data.group;
    $('#who').textContent = (group.restaurant_id ? 'Ordering together' : 'Pick the first dish') + ' · ' + group.city;
    if (group.restaurant_id) {
      const m = await get('/api/restaurants/' + group.restaurant_id + '/menu');
      menu = (m.dishes || []).filter((d) => d.allowed !== false);
      window.__rest = m.restaurant;
    } else {
      const list = await get('/api/restaurants?city=' + encodeURIComponent(group.city) + '&limit=8');
      window.__picks = list.results;
    }
    paint();
  } catch (err) {
    $('#app').innerHTML = '<div class="blank"><h3>This link is not open</h3><p>' + esc(err.message) + '</p></div>';
  }
}

function itemRows() {
  const items = (group.items || []).map((i) => {
    const dish = menu.find((d) => d.id === i.dish_id);
    return '<div class="guestrow"><span class="grow"><b>' + esc(dish ? dish.name : i.dish_id) + '</b><small>' + (dish ? '₹' + dish.price : '') + '</small></span>' +
      '<span class="qty"><button data-minus="' + esc(i.dish_id) + '" aria-label="Remove one">−</button><b>' + i.qty + '</b><button data-plus="' + esc(i.dish_id) + '" aria-label="Add one">+</button></span></div>';
  }).join('');
  const total = (group.items || []).reduce((n, i) => {
    const dish = menu.find((d) => d.id === i.dish_id);
    return n + (dish ? dish.price * i.qty : 0);
  }, 0);
  return items + (total ? '<div class="bill total">Items so far <span>₹' + total + '</span></div>' : '');
}

function paint() {
  const items = itemRows();
  const picker = group.restaurant_id
    ? '<h3>Add something</h3>' + menu.slice(0, 40).map((d) =>
        '<div class="guestrow"><span class="grow"><b>' + esc(d.name) + '</b><small>₹' + d.price + (d.allergens && d.allergens.length ? ' · contains ' + esc(d.allergens.join(', ').replace(/_/g, ' ')) : '') + '</small></span>' +
        '<button class="primary" data-add="' + esc(d.id) + '">Add</button></div>').join('')
    : '<h3>Choose a kitchen</h3>' + (window.__picks || []).map((r) =>
        '<div class="guestrow"><span class="grow"><b>' + esc(r.name) + '</b><small>' + esc(r.cuisine) + ' · ' + r.eta_minutes + ' mins · from ₹' + r.cheapest_dish_price + '</small></span>' +
        '<button class="primary" data-rest="' + esc(r.id) + '">Open</button></div>').join('');
  $('#app').innerHTML =
    '<div class="banner"><b>' + (group.owner_name ? esc(group.owner_name) + ' started this order' : 'Group order') + '</b>' +
    '<small>' + (group.guests ? group.guests.length : 0) + ' guest(s) have added so far</small></div>' +
    (guest ? '' : '<h3>Your name</h3><input class="name" id="name" placeholder="So they know who added what" value="">') +
    '<h3>In the cart</h3>' + (items || '<div class="blank"><h3>Nothing yet</h3><p>Add the first dish below.</p></div>') + picker;
  $('#done').hidden = false;
}

document.addEventListener('click', async (event) => {
  const btn = event.target.closest('button');
  if (!btn) return;
  const nameInput = document.getElementById('name');
  if (nameInput && nameInput.value.trim()) { guest = nameInput.value.trim(); localStorage.setItem('twiggy-guest-name', guest); }
  if (btn.dataset.rest) {
    const m = await get('/api/restaurants/' + btn.dataset.rest + '/menu');
    menu = (m.dishes || []).filter((d) => d.allowed !== false);
    window.__rest = m.restaurant;
    group.restaurant_id = btn.dataset.rest;
    paint();
    return;
  }
  const dishId = btn.dataset.add || btn.dataset.plus;
  const delta = btn.dataset.minus ? -1 : 1;
  if (dishId) {
    try {
      const qty = btn.dataset.minus
        ? Math.max(0, ((group.items.find((i) => i.dish_id === dishId) || {}).qty || 0) - 1)
        : ((group.items.find((i) => i.dish_id === dishId) || {}).qty || 0) + 1;
      const out = await get('/api/group/' + TOKEN + '/items', { method: 'POST', body: JSON.stringify({ dish_id: dishId, qty: Math.max(1, qty), name: guest || 'Guest' }) });
      group = out.group;
      paint();
    } catch (err) {
      alert(err.message);
    }
  }
});
$('#done').addEventListener('click', () => {
  document.body.innerHTML = '<main><div class="blank"><h3>You are in</h3><p>Your dishes are in the shared cart. The person who shared the link places the order.</p></div></main>';
});
load();
</script></body></html>`;
}
