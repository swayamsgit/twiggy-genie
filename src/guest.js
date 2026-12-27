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
  input.name{width:100%;padding:13px 14px;border:1px solid #f0e3da;border-radius:14px;font-size:1rem}
  /* Group order: people are the design, so each one gets a colour and an initial. */
  .who{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:14px 0 6px}
  .av{width:38px;height:38px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:.95rem;letter-spacing:.01em;box-shadow:0 2px 6px #00000014;flex:0 0 auto}
  .av.sm{width:30px;height:30px;font-size:.8rem}
  .who .av{margin-right:-8px}
  .who .more{font-size:.85rem;color:var(--muted);margin-left:14px}
  .pcard{display:flex;gap:12px;align-items:flex-start;padding:14px;border:1px solid #f0e3da;border-radius:18px;background:#fff;margin:10px 0;animation:gpop .28s var(--spring, cubic-bezier(.22,1.2,.36,1)) both}
  .pcard.host{border-color:#ffd0b6;background:#fffaf6}
  .pcard .grow{flex:1;min-width:0}
  .pcard b{display:block;font-size:.98rem}
  .pcard small{color:var(--muted);display:block;line-height:1.5}
  .pcard .sum{font-weight:700;white-space:nowrap}
  .pill{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.02em;padding:3px 8px;border-radius:999px;background:#fff2e8;color:#d44400;margin-left:6px;vertical-align:1px}
  .pill.deciding{background:#f3f1ef;color:#7a7570}
  .live{display:inline-flex;align-items:center;gap:6px;font-size:.8rem;color:var(--muted)}
  .dot{width:7px;height:7px;border-radius:50%;background:#2bb673;box-shadow:0 0 0 0 #2bb67366;animation:pulse 1.8s infinite}
  .gcard{margin:10px 0;padding:14px;border:1px solid #f0e3da;border-radius:18px;background:#fff}
  .gcard .line{display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:.95rem}
  .gcard .line span:last-child{font-variant-numeric:tabular-nums}
  .gcard .tot{border-top:1px dashed #eadfd6;margin-top:8px;padding-top:10px;font-weight:800;font-size:1.02rem}
  .mine{background:#fff6ef;border:1px solid #ffd9bf;border-radius:14px;padding:10px 12px;margin-top:10px;display:flex;justify-content:space-between;font-weight:700}
  .empty{padding:26px 18px;border:1px dashed #eadfd6;border-radius:18px;text-align:center;background:#fffdfb}
  .empty b{display:block;margin-bottom:4px}
  .empty small{color:var(--muted)}
  @keyframes gpop{from{opacity:0;transform:translateY(6px) scale(.985)}to{opacity:1;transform:none}}
  @keyframes pulse{0%{box-shadow:0 0 0 0 #2bb67366}70%{box-shadow:0 0 0 8px #2bb67300}100%{box-shadow:0 0 0 0 #2bb67300}}
  .flash{animation:gflash .9s ease-out}
  @keyframes gflash{0%{background:#fff2e8}100%{background:#fff}}
</style></head><body>
<div class="guesthead"><div class="wrap">
  <svg width="26" height="30" viewBox="0 0 48 54" fill="none" aria-hidden="true"><path fill="#FF5200" d="M24 1C10 1 2 10 2 22c0 13 14 26 20 30q2 2 4 0c6-4 20-17 20-30C46 10 38 1 24 1Z"/><path fill="#fff" d="M20.5 10h7.6l-1.2 6.3H36l-1.3 6.1h-9l-1.2 6q-.6 4.6 7.7 2.5L31 37.3q-16.5 3-14.1-9.9l1-5H11l1.3-6.1h6.9Z"/></svg>
  <span><b>Group order</b><small id="who">Loading…</small></span>
</div></div>
<main>
  <div id="app"><div class="blank"><h3>Opening the group order…</h3><p>One moment.</p></div></div>
</main>
<script>
const TOKEN = ${JSON.stringify(safe)};
const API = ${JSON.stringify(apiBase)} || location.origin;
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ALLERGENS = ['peanut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish', 'tree_nut'];
const DIETS = [['veg', 'Vegetarian'], ['nonveg', 'No restriction'], ['jain', 'Jain'], ['eggitarian', 'Eggitarian']];
let group = null;
let menu = [];
let picks = [];
let me = null;
const saved = (() => { try { return JSON.parse(localStorage.getItem('twiggy-guest') || 'null'); } catch (e) { return null; } })();
if (saved && saved.token === TOKEN) me = saved;

async function get(path, opts) {
  const res = await fetch(API + path, Object.assign({ headers: { 'content-type': 'application/json' } }, opts || {}));
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error((body && body.error && body.error.message) || 'Something went wrong');
  return body;
}

const mine = () => (me && group ? group.participants.find((p) => p.id === me.id) : null);
const COLOURS = ['#FF5200', '#1F7A6B', '#4B5BD6', '#B4437A', '#8A5A00', '#2E6DA4', '#7A4BD6', '#0F7B3F'];
// Colour by position in the group, not by a hash of the id: two people in the same
// order must never land on the same colour.
const colourFor = (participant) => {
  const list = (group && group.participants) || [];
  const at = list.findIndex((p) => p.id === (participant && participant.id));
  return COLOURS[(at >= 0 ? at : 0) % COLOURS.length];
};
const initial = (name) => String(name || '?').trim().charAt(0).toUpperCase();
const avatar = (p, small) => '<span class="av' + (small ? ' sm' : '') + '" style="background:' + colourFor(p) + '" title="' + esc(p.name) + '">' + esc(initial(p.name)) + '</span>';
const votedFor = (dishId) => Boolean(group && group.votes && group.votes.some((v) => v.dish_id === dishId && v.voters.includes((mine() || {}).name)));
const myItems = () => (group ? group.items.filter((i) => me && i.participant_id === me.id) : []);

function allowedForMe(dish) {
  const p = mine();
  if (!p) return true;
  if (p.diet === 'veg' && dish.veg_type !== 'veg') return false;
  if (p.diet === 'jain' && !(dish.veg_type === 'veg' && dish.jain_friendly)) return false;
  if (p.diet === 'eggitarian' && !(dish.veg_type === 'veg' || dish.veg_type === 'egg')) return false;
  return !(dish.allergens || []).some((a) => (p.allergens || []).includes(a));
}

function money(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }

function joinCard() {
  return '<div class="banner"><b>Join the group order</b><small>Your dishes carry your name, and only your own diet and allergies are checked on them.</small></div>' +
    '<h3>Your name</h3><input class="name" id="name" placeholder="e.g. Riya" value="' + esc((saved && saved.name) || '') + '">' +
    '<h3>What you eat</h3><div class="chips">' + DIETS.map(([v, label]) =>
      '<button class="chip' + ((saved && saved.diet === v) || (!saved && v === 'nonveg') ? ' active' : '') + '" data-diet="' + v + '">' + label + '</button>').join('') + '</div>' +
    '<h3>Anything you cannot eat</h3><div class="chips">' + ALLERGENS.map((a) =>
      '<button class="chip" data-allergen="' + a + '">' + a.replace(/_/g, ' ') + '</button>').join('') + '</div>' +
    '<div class="foot"><button class="primary" id="join">Join this order</button></div>';
}

function peopleCard() {
  const stack = group.participants.slice(0, 6).map((p) => avatar(p, true)).join('');
  const more = group.participants.length > 6 ? '<span class="more">+' + (group.participants.length - 6) + '</span>' : '';
  const rows = group.participants.map((p) =>
    '<div class="pcard' + (p.host ? ' host' : '') + '">' + avatar(p) +
    '<span class="grow"><b>' + esc(p.name) + (p.host ? '<span class="pill">host</span>' : '') + '</b>' +
    '<small>' + esc(p.diet) + (p.allergens && p.allergens.length ? ' · no ' + esc(p.allergens.join(', ').replace(/_/g, ' ')) : '') + '</small>' +
    '<small>' + (p.item_count ? p.item_count + ' item' + (p.item_count === 1 ? '' : 's') + ' added' : 'still deciding') + '</small></span>' +
    (p.item_count ? '' : '<span class="pill deciding">waiting</span>') + '</div>').join('');
  return '<div class="who">' + stack + more + '<span class="live"><span class="dot"></span>' + group.participants.length + ' in this order</span></div>' + rows;
}

function cartCard() {
  const meNow = mine();
  if (!group.items.length) {
    return '<h3>In the shared cart</h3><div class="empty"><b>Waiting for the first dish</b>' +
      '<small>Pick something below and it lands here under your name.</small></div>';
  }
  const who = new Map((group.participants || []).map((p) => [p.id, p]));
  const cards = group.per_person.map((person) => {
    const person_ = who.get(person.participant_id) || { id: person.participant_id, name: person.name };
    return '<div class="pcard' + (person_ === meNow ? ' host' : '') + '">' + avatar(person_) +
      '<span class="grow"><b>' + esc(person.name) + '</b>' +
      '<small>' + person.items.map(esc).join(' · ') + '</small></span>' +
      '<span class="sum">' + money(person.subtotal) + '</span></div>';
  }).join('');
  const myShare = group.per_person.filter((p) => meNow && p.participant_id === meNow.id).reduce((n, p) => n + p.subtotal, 0);
  return '<h3>In the shared cart</h3>' + cards +
    '<div class="gcard"><div class="line"><span>Items</span><span>' + money(group.totals.subtotal) + '</span></div>' +
    '<div class="line"><span>Delivery</span><span>' + (group.totals.delivery_fee ? money(group.totals.delivery_fee) : 'Free') + '</span></div>' +
    (group.totals.taxes ? '<div class="line"><span>Taxes</span><span>' + money(group.totals.taxes) + '</span></div>' : '') +
    '<div class="line tot"><span>Total</span><span>' + money(group.totals.total) + '</span></div>' +
    (myShare ? '<div class="mine"><span>Your share</span><span>' + money(myShare) + '</span></div>' : '') +
    '</div>' +
    '<small>Only ' + esc(group.host_name) + ' can place this order.</small>';
}

function pickerCard() {
  const p = mine();
  if (!p) return '';
  const hasKitchen = Boolean((group.restaurant && group.restaurant.id) || group.restaurant_id);
  const list = hasKitchen ? menu.filter(allowedForMe).slice(0, 60) : [];
  if (hasKitchen) {
    return '<h3>Add something for ' + esc(p.name) + '</h3>' + list.map((d) => {
      const line = myItems().find((i) => i.dish_id === d.id);
      return '<div class="guestrow"><span class="grow"><b>' + esc(d.name) + '</b><small>₹' + d.price +
        (d.allergens && d.allergens.length ? ' · contains ' + esc(d.allergens.join(', ').replace(/_/g, ' ')) : '') + '</small></span>' +
        (line
          ? '<span class="qty"><button data-minus="' + esc(d.id) + '" aria-label="One less">−</button><b>' + line.qty + '</b><button data-add="' + esc(d.id) + '" aria-label="One more">+</button></span>'
          : '<button class="primary" data-add="' + esc(d.id) + '">Add</button>') +
        '<button class="secondary" data-vote="' + esc(d.id) + '">' + (votedFor(d.id) ? 'Voted' : 'Vote') + '</button></div>';
    }).join('');
  }
  return '<h3>Choose a kitchen</h3>' + picks.map((r) =>
    '<div class="guestrow"><span class="grow"><b>' + esc(r.name) + '</b><small>' + esc(r.cuisine) + ' · ' + r.eta_minutes + ' mins · from ₹' + r.cheapest_dish_price + '</small></span>' +
    '<button class="primary" data-rest="' + esc(r.id) + '">Open</button></div>').join('');
}

function tallyCard() {
  if (!group.votes || !group.votes.length) return '';
  return '<h3>Votes so far</h3>' + group.votes.map((v) =>
    '<div class="guestrow"><span class="grow"><b>' + esc(v.name) + '</b><small>' + esc(v.voters.join(', ')) + '</small></span><b>' + v.votes + '</b></div>').join('') +
    '<small>The host turns the winners into the cart.</small>';
}

function statusCard() {
  if (group.status === 'placed') {
    return '<div class="banner"><b>Order placed</b><small>' + esc(group.host_name) + ' placed it · ' + esc(group.placed_order_id || '') + '</small></div>';
  }
  if (group.status === 'expired') {
    return '<div class="banner"><b>This link expired</b><small>Group orders last two hours. Ask the host for a new one.</small></div>';
  }
  return '';
}

let lastCount = null;
function paint() {
  $('#who').innerHTML = (group.restaurant ? esc(group.restaurant.name) + ' · ' + esc(group.city) : esc(group.city) + ' · pick a kitchen') +
    (group.participants.length ? ' · ' + group.participants.length + ' people' : '');
  if (!me) { $('#app').innerHTML = joinCard(); return; }
  const closed = group.status !== 'open';
  $('#app').innerHTML = statusCard() +
    '<div class="banner"><b>' + esc(group.host_name) + ' started this order</b><small>' + group.participants.length +
    ' people · ' + (group.totals.item_count || 0) + ' items · ' + (group.restaurant ? esc(group.restaurant.name) : 'no kitchen yet') + '</small></div>' +
    cartCard() + tallyCard() + peopleCard() + (closed ? '' : pickerCard()) +
    '<p style="text-align:center;color:var(--muted);margin:24px 0"><small>You are ' + esc(mine().name) + ' · <a href="#" id="rename">change name</a></small></p>';
  if (lastCount != null && (group.totals.item_count || 0) !== lastCount) {
    const card = document.querySelector('.gcard');
    if (card) { card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 900); }
  }
  lastCount = group.totals.item_count || 0;
  const rename = document.getElementById('rename');
  if (rename) rename.addEventListener('click', (e) => { e.preventDefault(); localStorage.removeItem('twiggy-guest'); me = null; paint(); });
}

async function load() {
  try {
    const data = await get('/api/group/' + TOKEN);
    group = data.group;
    if (group.restaurant_id) {
      const m = await get('/api/restaurants/' + group.restaurant_id + '/menu');
      menu = m.dishes || [];
      window.__rest = m.restaurant;
    } else {
      const list = await get('/api/restaurants?city=' + encodeURIComponent(group.city) + '&limit=10');
      picks = list.results || [];
    }
    paint();
  } catch (err) {
    $('#app').innerHTML = '<div class="blank"><h3>This link is not open</h3><p>' + esc(err.message) + '</p></div>';
  }
}

document.addEventListener('click', async (event) => {
  const btn = event.target.closest('button, a');
  if (!btn) return;
  if (btn.dataset.diet) {
    document.querySelectorAll('[data-diet]').forEach((b) => b.classList.toggle('active', b === btn));
    return;
  }
  if (btn.dataset.allergen) { btn.classList.toggle('on'); return; }
  if (btn.id === 'join') {
    const name = (document.getElementById('name') || {}).value || '';
    const dietBtn = document.querySelector('[data-diet].active');
    const allergens = [...document.querySelectorAll('[data-allergen].active')].map((b) => b.dataset.allergen);
    try {
      const out = await get('/api/group/' + TOKEN + '/join', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), diet: dietBtn ? dietBtn.dataset.diet : 'nonveg', allergens }),
      });
      me = { id: out.participant.id, name: out.participant.name, token: TOKEN };
      localStorage.setItem('twiggy-guest', JSON.stringify(me));
      group = out.group;
      if (!group.restaurant_id) {
        const list = await get('/api/restaurants?city=' + encodeURIComponent(group.city) + '&limit=10');
        picks = list.results || [];
      }
      paint();
    } catch (err) { alert(err.message); }
    return;
  }
  if (btn.dataset.rest) {
    // A guest picking the kitchen used to set only restaurant_id, while the
    // picker and the header both read group.restaurant, so the menu never
    // appeared and no guest could add a dish. Set the object the render reads.
    try {
      const m = await get('/api/restaurants/' + btn.dataset.rest + '/menu');
      menu = m.dishes || [];
      group.restaurant_id = btn.dataset.rest;
      const pick = picks.find((r) => r.id === btn.dataset.rest) || {};
      group.restaurant = m.restaurant || { id: btn.dataset.rest, name: pick.name || 'This kitchen' };
      paint();
    } catch (err) {
      alert(err.message);
    }
    return;
  }
  if (btn.dataset.vote && me) {
    try {
      const out = await get('/api/group/' + TOKEN + '/votes', { method: 'POST', body: JSON.stringify({ participant_id: me.id, dish_id: btn.dataset.vote }) });
      group = out.group;
      paint();
    } catch (err) { alert(err.message); }
    return;
  }
  const dishId = btn.dataset.add || btn.dataset.minus;
  if (dishId && me) {
    const line = myItems().find((i) => i.dish_id === dishId);
    try {
      const out = btn.dataset.minus
        ? await get('/api/group/' + TOKEN + '/items', { method: 'PATCH', body: JSON.stringify({ participant_id: me.id, dish_id: dishId, qty: Math.max(0, (line ? line.qty : 1) - 1) }) })
        : await get('/api/group/' + TOKEN + '/items', { method: 'POST', body: JSON.stringify({ participant_id: me.id, dish_id: dishId, qty: 1 }) });
      group = out.group;
      if (group.restaurant_id && !menu.length) {
        const m = await get('/api/restaurants/' + group.restaurant_id + '/menu');
        menu = m.dishes || [];
      }
      paint();
    } catch (err) { alert(err.message); }
  }
});
load();
</script></body></html>`;
}
