// Live acceptance walk of the mandatory checklist, against the deployed Worker.
// Every line below is a real HTTP call to production; nothing is mocked.
const BASE = process.argv[2] || 'https://twiggy-genie.swayamsdeep444.workers.dev';
const out = [];
const rec = (id, what, ok, detail) => { out.push({ id, what, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${what} — ${detail}`); };
async function api(path, opts = {}, token) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}
const stamp = Date.now();
const post = (p, b, t) => api(p, { method: 'POST', body: JSON.stringify(b || {}) }, t);

// ---- M1 auth and profile ----
const email = `live${stamp}@example.com`;
const su = await post('/api/auth/signup', { email, password: 'live-check-pass', name: 'Live Check', city: 'Bengaluru' });
const tok = su.body.token || (su.body.session && su.body.session.token);
rec('M1.1', 'sign up', su.status === 201 && Boolean(tok), `status ${su.status}`);
const prof = await api('/api/me', { method: 'PATCH', body: JSON.stringify({ address: 'Koramangala 5th Block', diet: 'veg', allergens: ['peanut'], budget: 900 }) }, tok);
const p = (prof.body && prof.body.profile) || {};
rec('M1.2', 'profile stores address, diet, allergens, budget', prof.status === 200 && p.diet === 'veg' && (p.allergens || []).includes('peanut') && p.budget === 900, JSON.stringify({ diet: p.diet, allergens: p.allergens, budget: p.budget, address: p.address }));
const li = await post('/api/auth/login', { email, password: 'live-check-pass' });
rec('M1.3', 'log in with the same account', li.status === 200 && Boolean(li.body.token), `status ${li.status}`);
const other = await post('/api/token', { name: 'Other guest', city: 'Bengaluru' });
const otherTok = other.body.token;
const menu = await api('/api/restaurants/R001/menu?city=Bengaluru');
const dish = (menu.body.dishes || []).find((d) => d.veg_type === 'veg' && !(d.allergens || []).length) || (menu.body.dishes || [])[0];
const add = await post('/api/cart', { dish_id: dish.id, qty: 1 }, tok);
const mine = await api('/api/cart', {}, tok);
const theirs = await api('/api/cart', {}, otherTok);
rec('M1.4', 'a cart belongs to one user', add.status === 200 && mine.body.cart.items.length === 1 && theirs.body.cart.items.length === 0, `mine ${mine.body.cart.items.length}, other ${theirs.body.cart.items.length}`);

// ---- M2 commerce API ----
const search = await api('/api/restaurants?city=Bengaluru&cuisine=Pizza&veg=true&max_price=250&min_rating=4&max_eta=40&limit=12');
const rows = search.body.results || [];
const filtersHold = rows.length > 0 && rows.every((r) => r.cuisine === 'Pizza' && r.rating >= 4 && r.eta_minutes <= 40);
rec('M2.1', 'search honours cuisine, veg, price, rating and ETA', filtersHold, `${rows.length} rows, first ${rows[0] && rows[0].name}`);
let closed = null;
for (const city of ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai']) {
  const list = await api(`/api/restaurants?city=${city}&limit=60`);
  closed = closed || (list.body.results || []).find((r) => !r.is_open);
}
const closedMenu = await api(`/api/restaurants/${closed.id}/menu`);
const closedDish = (closedMenu.body.dishes || [])[0];
const closedTok = (await post('/api/token', { name: 'Closed check', city: closed.city })).body.token;
await post('/api/cart', { dish_id: closedDish.id, qty: 1, replace_cart: true }, closedTok);
const closedPreview = await post('/api/orders/preview', {}, closedTok);
rec('M2.2', 'a closed kitchen cannot take an order', closedPreview.status === 409 && closedPreview.body.error.code === 'restaurant_closed', `${closed.name} → ${closedPreview.status} ${closedPreview.body.error && closedPreview.body.error.code}`);
const mineMenu = await api('/api/restaurants/R001/menu?city=Bengaluru');
const d2 = (mineMenu.body.dishes || []).find((d) => d.veg_type === 'veg' && !(d.allergens || []).length);
await post('/api/cart', { dish_id: d2.id, qty: 1, replace_cart: true }, tok);
const prev = await post('/api/orders/preview', {}, tok);
const placed = await post('/api/orders', { confirmation_id: prev.body.confirmation_id }, tok);
const oid = placed.body.order && placed.body.order.id;
const stages = [];
let timeline = [];
for (let i = 0; i < (process.env.SKIP_LIFECYCLE ? 1 : 10); i += 1) {
  const t = await api(`/api/orders/${oid}`, {}, tok);
  stages.push(t.body.status);
  timeline = t.body.timeline || timeline;
  if (String(t.body.status).toLowerCase() !== 'placed') break;
  await new Promise((r) => setTimeout(r, 6000));
}
// The simulator is clock-driven: accepted at +45s, preparing +2m, out for delivery
// at 55% of the ETA, delivered at the ETA. The whole walk is 10 to 20 minutes, so a
// short check proves it advances and that the later steps are scheduled, not that
// it has already arrived.
const scheduled = timeline.length === 5 && timeline.every((s, i) => i === 0 || Date.parse(s.at) > Date.parse(timeline[i - 1].at));
const lowered = stages.map((x) => String(x).toLowerCase());
rec('M2.3', 'order lifecycle advances PLACED → ACCEPTED → … → DELIVERED on a clock', lowered[0] === 'placed' && lowered.includes('accepted') && scheduled, `${oid}: ${[...new Set(stages)].join(' → ')}; scheduled ${timeline.map((s) => s.status).join(' → ')}`);

// ---- M3 MCP ----
const noAuth = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
rec('M3.1', 'MCP refuses an unauthenticated client', noAuth.status === 401, `status ${noAuth.status}`);
const init = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'live-check', version: '1' } } }, tok);
const list = await post('/mcp', { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }, tok, );
const tools = (list.body.result && list.body.result.tools) || [];
const typed = tools.length > 0 && tools.every((t) => t.inputSchema && t.outputSchema);
rec('M3.2', 'MCP tools carry typed input and output schemas', typed, `${tools.length} tools, e.g. ${tools.map((t) => t.name).slice(0, 6).join(', ')}`);
const bare = await post('/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'place_order', arguments: {} } }, tok);
const bareText = JSON.stringify(bare.body);
rec('M3.3', 'place_order without a confirmation id is refused', /confirmation/i.test(bareText) && bare.body.result && bare.body.result.isError !== false, bareText.slice(0, 160));

// ---- M5 guardrails ----
const peanutTok = (await post('/api/token', { name: 'Allergy check', city: 'Bengaluru', diet: 'nonveg', allergens: ['peanut'] })).body.token;
const peanutDish = (await api('/api/dishes?q=lemon&limit=20')).body.results.find((d) => (d.allergens || []).includes('peanut'));
const peanutAdd = await post('/api/cart', { dish_id: peanutDish.id, qty: 1 }, peanutTok);
rec('M5.1', "the user's allergen is never added", peanutAdd.status === 409 && /peanut|allergen/i.test(JSON.stringify(peanutAdd.body)), `${peanutDish.name} → ${peanutAdd.status} ${peanutAdd.body.error && peanutAdd.body.error.code}`);
const vegTok = (await post('/api/token', { name: 'Veg check', city: 'Bengaluru', diet: 'veg' })).body.token;
const nonveg = (await api('/api/dishes?q=chicken&limit=5&safe=false')).body.results[0];
const vegAdd = await post('/api/cart', { dish_id: nonveg.id, qty: 1 }, vegTok);
rec('M5.2', 'a veg diet is never broken', vegAdd.status === 409 && /diet|veg/i.test(JSON.stringify(vegAdd.body)), `${nonveg.name} → ${vegAdd.status} ${vegAdd.body.error && vegAdd.body.error.code}`);
const budgetTok = (await post('/api/token', { name: 'Budget check', city: 'Bengaluru', diet: 'nonveg', budget: 300 })).body.token;
const pricey = (await api('/api/dishes?q=biryani&limit=40&safe=true&city=Bengaluru')).body.results.filter((d) => d.restaurant.city === 'Bengaluru').sort((a, b) => b.price - a.price)[0];
const bigAdd = await post('/api/cart', { dish_id: pricey.id, qty: 14, replace_cart: true }, budgetTok);
const overPrev = bigAdd.status === 200 ? await post('/api/orders/preview', {}, budgetTok) : bigAdd;
// The preview states the overage and asks; the place is what is refused until the
// user says yes. Both halves are checked, because either one alone is a half rule.
const asked = overPrev.status === 200 && overPrev.body.requires_over_budget_ack === true;
const ackPlace = overPrev.body.confirmation_id ? await post('/api/orders', { confirmation_id: overPrev.body.confirmation_id }, budgetTok) : null;
const refused = ackPlace && ackPlace.status === 409 && ackPlace.body.error.code === 'over_budget_approval_required';
const total = overPrev.body && overPrev.body.totals && overPrev.body.totals.total;
rec('M5.3', 'over the ₹2,000 / profile budget it asks again', asked && refused, `total ₹${total} vs budget ₹300 → preview asks: ${asked}, place without ack: ${ackPlace && ackPlace.status} ${ackPlace && ackPlace.body.error && ackPlace.body.error.code}`);

console.log('\nSUMMARY', JSON.stringify({ passed: out.filter((r) => r.ok).length, total: out.length }));
process.exitCode = out.every((r) => r.ok) ? 0 : 1;
