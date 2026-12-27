'use strict';
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q)), dialog=$('dialog');
const paths={
 pin:'<path d="M20.5 10c0 5.5-8.5 12.4-8.5 12.4S3.5 15.5 3.5 10a8.5 8.5 0 1 1 17 0Z" fill="currentColor" stroke="none"/><circle cx="12" cy="10" r="3.25" fill="white" stroke="none"/>',
 down:'<path d="m6 9 6 6 6-6" stroke-width="3"/>',
 search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16.2 16.2 5 5"/>',
 stars:'<path d="M10 3.4Q11.3 11.7 19 13q-7.7 1.1-9 9-1.4-7.9-9-9 7.6-1.3 9-9.6ZM19 1q.5 4 4 4.5-3.5.5-4 4-.5-3.5-4-4Q18.5 5 19 1Z" fill="currentColor" stroke-width="1"/>',
 deal:'<path d="M8 4 12 1.8 16 4l4.1.7.5 4 2 3.3-2 3.5-.5 4-4.2.6-3.9 2.2-3.8-2.2-4.1-.6-.6-4L1.4 12l2.1-3.4.6-3.9Z"/><path d="m9 15 6-6m-6 .2v-.4m6 6.4v-.4" stroke-width="2.4"/>',
 bag:'<path d="M4 7.5h16l.9 12q0 2-2 2H5q-2 0-2-2Z"/><path d="M8 9.5V6a4 4 0 1 1 8 0v3.5"/>',
 user:'<circle cx="12" cy="8" r="4.4" fill="currentColor" stroke="none"/><path d="M3.7 21c0-10 16.6-10 16.6 0Z" fill="currentColor" stroke="none"/>',
 gift:'<path d="M4.5 10v11H19.5V10M2.5 7h19v4h-19zM12 7v14M12 7c0-2-3.4-7.5-6-4.6C4 5 6 7 12 7Zm0 0c0-2 3.4-7.5 6-4.6C20 5 18 7 12 7Z"/>',
 heart:'<path d="M20.4 5.3A5.7 5.7 0 0 0 12 6a5.7 5.7 0 0 0-8.4 7.8L12 21l8.4-7.2a5.7 5.7 0 0 0 0-8.5Z"/>',
 home:'<path d="m3 10 9-8 9 8v11h-6v-7H9v7H3Z"/>',
 prev:'<path d="M15 5 8 12l7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
 close:'<path d="m6 6 12 12M6 18 18 6"/>',
 rate:'<circle cx="12" cy="12" r="12" fill="currentColor" stroke="none"/><path d="m12 4 2.2 5 5.4.5-4.1 3.8 1.2 5.3-4.7-2.8-4.7 2.8 1.2-5.3-4.1-3.8L9.8 9Z" fill="white" stroke="none"/>',
 check:'<path d="m4 12 5 5L20 6"/>',send:'<path d="M2 3 22 12 2 21l3-9-3-9zm3 9h16"/>'
};
const icon=(n,size=22)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" fill="none">${paths[n]}</svg>`;
$$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon,({pin:26,down:16,user:26,gift:20})[el.dataset.icon]||22));
const esc=t=>String(t).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const photos=[0,2,1,4,5,7,3,10,6,8,9,11];

const invite=new URLSearchParams(location.search).get('group');
// Server invitations are grp_ + base64url, so the class has to allow both cases,
// digits, underscore and dash. A narrower class silently sent guests to the home page.
const guestLink=!!invite && /^[A-Za-z0-9_-]{6,40}$/.test(invite);
const state=guestLink?{city:api.room(invite)?.city||'Bengaluru',cart:{},saved:[],diet:'All',avoid:[],name:'',budget:0}:api.session();
const allergens=['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'];
const diets=['All','Veg','Non-veg','Jain'];
const band=r=>'₹'.repeat(r.band);
const money=v=>'₹'+v.toLocaleString('en-IN');
const allDishes=r=>menus.filter(d=>d.r===r);
const restaurant=id=>list.find(r=>r.id===id),dish=id=>menus.find(d=>d.id===id);
const cartItems=()=>Object.keys(state.cart).map(dish).filter(Boolean);
const amount=()=>api.quote(state.cart);
const activePage=()=>dialog.open?current.page:'home';
let list,menus,picks,chat=[],recent=[],query='',stack=[],timer,current,formDraft,lang='EN',msg='',confirmKey='',speaking,ordersSeeded=false,payWallet=false;
let homeFilters=newFilters();
function sync(){
 if(!guestLink)api.save(state);
 const n=Object.values(state.cart).reduce((a,b)=>a+b,0);
 $$('.counter').forEach(x=>x.textContent=n||'');
 $$('.save').forEach(x=>{const on=state.saved.includes(x.dataset.id);x.classList.toggle('loved',on);x.setAttribute('aria-pressed',on)});
}
function init(){
 const city=state.city;
 ({list,menus}=api.catalogue(city));
 // Two different cuts of the same city. "Top rated" is rating only. The city rail
 // leads with what people actually order here, from the server's own per-dish counts,
 // so the two rails are not one list printed twice.
 const pop=api.popular?api.popular():{};
 const ordered=(r)=>allDishes(r).reduce((n,d)=>n+(pop[d.id]||0),0);
 const byRating=list.filter(r=>r.open).sort((a,b)=>b.rating-a.rating||a.eta-b.eta);
 const byOrders=list.filter(r=>r.open).sort((a,b)=>ordered(b)-ordered(a)||b.rating-a.rating);
 if(byRating.length>1&&byOrders.length>1&&byRating[0].id===byOrders[0].id)byOrders.push(byOrders.shift());
 picks=byOrders.slice(0,12);
 $('#address').textContent=city;
 $('.city').textContent=city;
 $('#popular').innerHTML=picks.map(card).join('');
 $('#popular').scrollLeft=0;
 $$('.city').forEach(el=>el.textContent=city);
 $('#topratedRail').innerHTML=byRating.filter(r=>r.rating>=4.5).slice(0,8).map(card).join('')||blank('No 4.5+ kitchens open right now','Try the city rail instead.');
 $('#topratedRail').scrollLeft=0;
 homeGrid();sync();requestAnimationFrame(rails)
}
function art(n){return `<span class="food" style="--x:${n%4*100/3}%;--y:${Math.floor(n/4)*50}%"></span>`}
function hashId(id){let h=0;for(let i=0;i<String(id).length;i++)h=(h*31+String(id).charCodeAt(i))%9973;return h}
// Every kitchen shows a real, free-licensed photo of the food it cooks, and no two
// kitchens share one: the map is generated with the dataset (photos.js), one picture
// per kitchen inside its own cuisine. The old sprite stays as the fallback so a
// missing file degrades to a picture, never to a blank card.
const SPRITE_CELL={'Biryani':0,Pizza:1,Cakes:2,'North Indian':3,Chinese:4,'South Indian':5,Healthy:6,Burgers:7,'Street Food':8,Seafood:9,Momos:10,Desserts:11};
function spritePlate(r){
 const cell=SPRITE_CELL[r.cuisine]??0;
 return `<span class="plate" style="--x:${(cell%3)*50}%;--y:${Math.floor(cell/3)*100/3}%"></span>`
}
function photo(r){
 const src=window.KITCHEN_PHOTOS&&window.KITCHEN_PHOTOS[r.id];
 if(!src)return spritePlate(r);
 return `<img class="plateImg" src="${src}" alt="" loading="lazy" decoding="async" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'plate'}))">`
}
function dishPhoto(d){
 // The dish's own photo when one has been matched to it. Otherwise a photo from its
 // own cuisine, chosen by a stable hash of the dish id, so two rows in one menu never
 // show the same file and no row shows food from another cuisine.
 const base=String(d.name).replace(/\s*\((Regular|Special|Combo|Large|Small|Mini)\)\s*/i,'').trim();
 const own=window.DISH_PHOTOS&&window.DISH_PHOTOS[base];
 if(own)return `<img class="dishImg" src="${own}" alt="" loading="lazy" decoding="async">`;
 const pool=(window.KITCHEN_PHOTOS_BY_CUISINE&&d.r&&window.KITCHEN_PHOTOS_BY_CUISINE[d.r.cuisine])||[];
 if(!pool.length)return spritePlate(d.r||{cuisine:'Biryani',id:'x'});
 const src=pool[hashId(d.id)%pool.length];
 return `<img class="dishImg" src="${src}" alt="" loading="lazy" decoding="async">`
}
function stats(r){return `<span class="stats"><i>${icon('rate',18)}</i>${r.rating.toFixed(1)} <em></em> ${r.open?r.eta+'–'+(r.eta+5)+' mins':'Closed'}</span>`}
function card(r){
 return `<article class="card ${r.open?'':'closed'}"><button class="tile" data-go="menu" data-id="${r.id}"><span class="photo">${photo(r)}<span class="offer">${r.open?(r.deal?r.deal+'% off up to ₹'+cap(r):'Open now'):'Closed'}</span></span>
 <span class="cardinfo"><span class="title">${r.name}</span>${stats(r)}<span class="meta">${r.cuisine} · ${band(r)}</span>${r.description?`<span class="meta desc">${esc(r.description)}</span>`:''}${couponLine(r)}</span></button>
 <span class="geniepick">${geniePicks(r)}</span>
 <button data-go="save" data-id="${r.id}" class="save" aria-label="Save ${r.name}">${icon('heart',25)}</button></article>`
}
function cap(){return 120}
// Genie's picks are ranked from real signals, in this order: how often this dish has
// actually been ordered (the server's own counter), how the person has ordered it
// before, the dish's rating, and whether it suits the hour. Kitchens rotate through
// their own ranked list by their id, so two kitchens in one cuisine never lead with
// the same dish, and nothing that is not on this menu can appear.
function hourFit(d){
 const h=new Date().getHours(),name=d.name.toLowerCase();
 const breakfast=/dosa|idli|upma|vada|paratha|poha|oats|pongal|appam/;
 const lunch=/biryani|thali|rice|bowl|khichdi|chole|rajma/;
 const evening=/momo|chaat|puri|vada pav|pav bhaji|pizza|burger|roll|fries|samosa/;
 if(h<11)return breakfast.test(name)?1.2:0;
 if(h<16)return lunch.test(name)?1.0:0;
 if(h<19)return evening.test(name)?1.0:0;
 return lunch.test(name)||/curry|masala|naan|roti|noodles|manchurian/.test(name)?0.8:0
}
function myDishCounts(){
 const out={};for(const o of history||[])for(const it of (o.items||[]))out[it.dish_id]=(out[it.dish_id]||0)+1;
 return out
}
function geniePicks(r){
 // Never a dish this person cannot eat: the same diet and allergen rule as the menu.
 const menu=allDishes(r).filter(d=>d.r.open&&allowed(d));
 if(!menu.length)return '';
 const pop=api.popular?api.popular():{},mine=myDishCounts();
 // A kitchen's own cuisine weighs in, so a biryani house leads with biryani and not
 // with the dessert every kitchen happens to list.
 const houseFit=(d)=>{const c=r.cuisine.toLowerCase();const n=d.name.toLowerCase();
  if(c==='biryani')return /biryani/.test(n)?1.2:0;
  if(c==='cakes')return /cake|slice|truffle|velvet/.test(n)?1.2:0;
  if(c==='pizza')return /pizza|breadstick/.test(n)?1.2:0;
  if(c==='chinese')return /noodle|manchurian|fried rice|spring roll|chilli paneer/.test(n)?1.2:0;
  if(c==='south indian')return /dosa|idli|vada|upma|pongal|curry rice/.test(n)?1.2:0;
  if(c==='burgers')return /burger|fries/.test(n)?1.2:0;
  if(c==='north indian')return /paneer|dal|naan|paratha|chicken|kofta|thali/.test(n)?1.2:0;
  if(c==='momos')return /momo/.test(n)?1.2:0;
  if(c==='healthy')return /salad|bowl|khichdi|sprout|fruit/.test(n)?1.2:0;
  if(c==='street food')return /puri|pav|chaat|dabeli|roll|tikki/.test(n)?1.2:0;
  if(c==='seafood')return /fish|prawn|crab|squid/.test(n)?1.2:0;
  if(c==='desserts')return /jamun|rasmalai|custard|brownie|kulfi|chikki/.test(n)?1.2:0;
  return 0};
 const ranked=menu.map(d=>({d,score:(pop[d.id]||0)*3+(mine[d.id]||0)*4+(d.rating||0)+hourFit(d)*2+houseFit(d)})).sort((a,b)=>b.score-a.score||b.d.rating-a.d.rating).map(x=>x.d);
 const start=ranked.length>4?hashId(r.id)%ranked.length:0;
 const pool=[...ranked.slice(start),...ranked.slice(0,start)].slice(0,4);
 return `<span class="gpHead">${icon('stars',14)} Genie's picks</span>`+pool.map(d=>`<span class="gpRow"><b>${esc(d.name)}</b><i>${money(d.price)}</i></span>`).join('');
}
function couponLine(r){
 const best=(r.coupons||[]).slice(-1)[0];
 if(!best)return '';
 return `<span class="coupon">${icon('deal',14)} ${esc(best.label)}</span>`;
}
const blank=(title,text)=>`<div class="blank">${icon('search',29)}<h3>${title}</h3><p>${text}</p></div>`;
function allowed(d,diet=state.diet,avoid=state.avoid){
 return (diet==='All'||diet==='Veg'&&d.veg==='veg'||diet==='Jain'&&d.veg==='veg'&&d.jain||diet==='Non-veg'&&d.veg==='nonveg')&&!d.allergens.some(a=>avoid.includes(a))
}
function items(r){return menus.filter(d=>d.r===r&&allowed(d))}
$('#categories').innerHTML=[2,0,5,3,1,7,4,6,8,9,10,11].map(n=>`<button data-go="category" data-id="${n}" class="cat">${art(n)}<span class="catname">${categories[n]}</span></button>`).join('');
$$('.controls').forEach((c,i)=>c.innerHTML=['prev','next'].map((k,j)=>`<button aria-label="${j?'Next':'Previous'} ${i?'restaurants':'categories'}" data-go="${k}">${icon(k,19)}</button>`).join(''));
function rails(){
 $$('.railcontent').forEach(el=>{
 const [back,next]=el.closest('section').querySelectorAll('.controls button');
 back.disabled=el.scrollLeft<2;next.disabled=el.scrollLeft+el.clientWidth>=el.scrollWidth-2;
 })
}
$$('.railcontent').forEach(el=>el.addEventListener('scroll',rails));window.addEventListener('resize',rails);

const primary=(action,text,id='',cls='primary')=>`<button class="${cls}" data-go="${action}" data-id="${esc(id)}">${text}</button>`;
const cartButton=()=>{const a=amount();return a.n?primary('cart',`${icon('bag',19)} View cart · ${a.n} item${a.n===1?'':'s'} · ${money(a.total)}`):''};
const chip=(action,label,id,on=false)=>primary(action,esc(label),id,'chip'+(on?' active':''));
const rowR=(r,offer=false)=>`<button class="row" data-go="menu" data-id="${r.id}"><span class="photo">${photo(r)}</span><span class="grow"><b>${r.name}</b>${stats(r)}<small ${offer?'class="accent"':''}>${offer?r.deal+'% off up to ₹'+cap(r):r.cuisine}</small></span>${icon('next',17)}</button>`;
const rows=(rs,offer=false)=>rs.map(r=>rowR(r,offer)).join('')||blank('Nothing here yet','Try a different category or adjust your preferences.');
const noMatch=()=>blank('No matching dishes','Try another search or change your food preferences.')+primary('profile','Food preferences','','secondary');
function toast(msg){
 // The sheet's innerHTML is replaced on every render, which used to take the
 // toast element with it and leave every later message invisible.
 let el=$('#toast');
 if(!el){el=document.createElement('div');el.id='toast';el.setAttribute('role','status');}
 (dialog.open?dialog:document.body).append(el);
 el.textContent=msg;el.style.display='block';clearTimeout(timer);timer=setTimeout(()=>{el.style.display='none'},2600)
}
function openPage(page,id,replace=false){
 if(!dialog.open)stack=[];
 if(page==='profile'&&!formDraft)formDraft={...state,avoid:[...state.avoid]};
 else if(!replace&&current)stack.push({...current,scroll:$('.content').scrollTop});
 current={page,id};if(['browse','dishes','category'].includes(page))current.filters=newFilters();render();
}
function back(){
 if(!stack.length){dialog.close();return}
 current=stack.pop();render(current.scroll)
}
function redraw(){render($('.content')?.scrollTop||0)}


function reason(d,p=state){
 const clashes=d.allergens.filter(x=>p.avoid.includes(x));
 const why=[];
 if(!allowed(d,p.diet,[]))why.push(`outside your ${p.diet} diet`);
 if(clashes.length)why.push('contains '+clashes.join(', ').replaceAll('_',' '));
 return why.join(' and ')
}
function line(d,mode='menu',person=state){
 const group=mode==='group',n=person.cart[d.id]||0,block=reason(d,person);
 const step=(act,txt,label,cls='')=>`<button class="${cls}" data-go="${group?'g'+act:act}" data-id="${d.id}" aria-label="${label} ${esc(d.name)}">${txt}</button>`;
 const spin=`<span class="step">${n?step('minus','−','Remove one')+n+step('plus','+','Add one'):step('plus','ADD','Add','add')}</span>`;
 const desc=(d.description?`<small class="dishdesc">${esc(d.description)}</small>`:'')+(mode===true?`<small>${esc(d.r.name)} · ${d.r.eta}–${d.r.eta+5} mins</small>`:'');
 const controls=block?'':!d.r.open?'<small>Closed</small>':spin;
 return `<div class="row">${dishPhoto(d)}<div class="grow"><b><i class="veg ${d.veg}" aria-label="${d.veg}"></i>${esc(d.name)}</b>${desc}
 <span>${money(d.price)}</span>${mode==='cart'?`<small>${n} × ${money(d.price)} · ${money(n*d.price)}</small>`:`<small>${d.jain?'Jain · ':''}${['No heat','Mild','Mild','Medium','Hot','Extra hot'][d.spice]||'Spiced'} · ${d.allergens.length?'Contains '+d.allergens.join(', ').replaceAll('_',' '):'No allergens listed'}</small>`}
 ${block?`<small class="reason">Blocked · ${esc(block)}</small>`:''}</div><div class="right">${controls}${mode==='cart'?'<br>'+step('remove','Remove','Remove','remove'):''}${group&&!block?'<br>'+chip('vote',`↑ ${person.votes.includes(d.id)?'Voted':'Vote'} · ${votes(d.id)}`,d.id,person.votes.includes(d.id)):''}</div></div>`
}
function newFilters(){return {on:[],cuisine:'',max:'',limit:12}}
const opts=['Open now','Rating 4.0+','Under 30 min','Veg only','Under ₹250','50% off or more'];
const selectOptions=(arr,v)=>arr.map(x=>`<option ${v===x?'selected':''}>${esc(x)}</option>`).join('');
function filterUI(f,dishes=false){
 return opts.map((s,i)=>i===3&&dishes?`<button role="switch" aria-checked="${f.on.includes(3)}" data-go="filter" data-id="3" class="chip ${f.on.includes(3)?'active':''}">Veg only · ${f.on.includes(3)?'On':'Off'}</button>`:chip('filter',s,i,f.on.includes(i))).join('')+`<select class="chip ${f.cuisine?'active':''}" id="${f===homeFilters?'homeCuisine':'cuisine'}" aria-label="Cuisine"><option value="">Cuisine</option>${selectOptions(categories,f.cuisine)}</select>${dishes?`<label>Max ₹ <input type="number" min="0" id="maxPrice" placeholder="Any" value="${esc(f.max)}"></label>`:''}`+primary('reset','Reset','','accent')
}
function results(f,kind,cat){
 const has=i=>f.on.includes(i);
 const match=d=>(!has(3)||d.veg==='veg')&&(!has(4)||d.price<250)&&(!f.max||d.price<=Number(f.max));
 const kitchens=list.filter(r=>(kind!=='category'||r.cat===+cat)&&(!f.cuisine||r.cuisine===f.cuisine)&&(!has(0)||r.open)&&(!has(1)||r.rating>=4)&&(!has(2)||r.eta<30)&&(!has(5)||r.deal>=50)&&allDishes(r).some(match)).sort((a,b)=>b.open-a.open||b.rating-a.rating);
 const dishes=kind==='dishes';
 const rows=dishes?kitchens.flatMap(r=>allDishes(r).filter(match)):kitchens;
 return {html:rows.slice(0,f.limit).map(x=>dishes?line(x,true):card(x)).join('')||blank('No matches in '+state.city,'Reset filters to see more options.'),more:rows.length>f.limit?primary('more','Load more · '+(rows.length-f.limit)+' left','','chip center'):'',n:rows.length}
}
function homeGrid(){
 const {html,more}=results(homeFilters,'home');
 $('#filters').innerHTML=filterUI(homeFilters);$('#results').innerHTML=html;$('#more').innerHTML=more;sync()
}
function browseBody(){
 const {filters:f,page,id}=current,{html,more,n}=results(f,page,id);
 return `<div class="filters">${filterUI(f,page==='dishes')}</div><div id="browseResults"><small>${n} ${page==='dishes'?'dishes':'kitchens'} in ${state.city}</small><div class="grid ${page==='dishes'?'dishgrid':''}">${html}</div>${more}</div>`
}
function searchBody(){
 const q=query.trim().toLowerCase();
 const kitchens=q?list.filter(r=>(r.name+' '+r.cuisine).toLowerCase().includes(q)):picks.slice(0,6);
 const ds=q?menus.filter(d=>d.name.toLowerCase().includes(q)).sort((a,b)=>b.r.open-a.r.open||b.rating-a.rating):[];
 return `<div class="chips">${['Biryani','Pizza','Paneer','Cake','Burger','Dosa','Momos'].map(v=>chip('term',v,v,v.toLowerCase()===q)).join('')}</div>`+(kitchens.length?`<h3>${q?'Restaurants':'Top restaurants'} in ${state.city}</h3><div class="grid">${kitchens.map(card).join('')}</div>`:'')+(ds.length?`<h3>Dishes</h3><div class="grid dishgrid">${ds.map(d=>line(d,true)).join('')}</div>`:'')+(!kitchens.length&&!ds.length?blank('No results for “'+esc(query.trim())+'”','Try a different dish, cuisine or restaurant.'):'')
}
function prefs(p){
 return `<label class="entry">Name<input id="personName" maxlength="42" value="${esc(p.name)}" placeholder="Your name" required></label>
 <h3>Diet</h3><div class="chips">${diets.map(t=>chip('diet',t,t,p.diet===t)).join('')}</div>
 <h3>Allergens</h3><div class="chips">${allergens.map(t=>chip('avoid',t.replace('_',' '),t,p.avoid.includes(t))).join('')}</div><small>Check with the kitchen before ordering if you have a severe allergy.</small>`
}
function profile(){
 const p=formDraft;
 const acc=api.account();
 const accountRows=acc.email
  ? `<div class="row"><span class="grow"><b>${esc(acc.email)}</b><small>Signed in · your orders and preferences are saved</small></span></div>`
  : `<button class="row" data-go="auth"><span class="grow"><b>Sign in or create an account</b><small>Keep your orders if you change phone</small></span>${icon('next',18)}</button>`;
 const w=api.walletSync();
 const walletRow=w?`<button class="row" data-go="wallet"><span class="grow"><b>Twiggy Wallet</b><small>${money(w.balance)} available · tap to top up</small></span>${icon('next',18)}</button>`:'';
 return accountRows+walletRow+[['group','Group order','user'],['orders','Your orders','bag'],['faves','Saved restaurants','heart']].map(([k,t,i])=>`<button class="row" data-go="${k}">${icon(i,19)}<span class="grow">${t}</span>${icon('next',18)}</button>`).join('')+prefs(p)+`
 <label class="entry">City<select id="pCity">${selectOptions(Object.keys(cities),p.city)}</select></label>
 <label class="entry">Delivery address<input id="pAddr" maxlength="160" value="${esc(p.address)}" required></label>
 <label class="entry">Default budget (₹)<input type="number" min="1" max="1000000" id="pBudget" value="${esc(p.budget)}" required></label>
 <div class="note">Changing cities clears your cart. Saving new preferences removes blocked items from it.</div>`
}
function changeCity(city){
 if(state.city===city)return;
 Object.assign(state,{city,cart:{},address:cities[city]});query='';homeFilters=newFilters();chat=[];recent=[];msg='';init();window.scrollTo(0,0)
}
function saveProfile(){
 if(!['#personName','#pAddr','#pBudget'].every(s=>$(s).reportValidity()&&$(s).value.trim()))return toast('Enter your name, address and budget');
 changeCity(formDraft.city);
 Object.assign(state,{...formDraft,name:formDraft.name.trim(),address:formDraft.address.trim(),budget:Number(formDraft.budget)});
 for(const d of cartItems())if(!allowed(d))delete state.cart[d.id];
 chat=[];recent=[];sync();dialog.close();toast('Profile saved')
}
function walletLine(a){
 const w=api.walletSync();
 if(!w)return '';
 const enough=w.balance>=a.total;
 return `<div class="wallet"><div class="bill"><b>Twiggy Wallet</b><span>${money(w.balance)}</span></div>`+
  (enough?`<button class="primary" data-go="payWallet">Pay with Twiggy Wallet · ${money(a.total)}</button><small>Balance after: ${money(w.balance-a.total)}</small>`
        :`<button class="secondary" data-go="topup" data-id="${a.total-w.balance}">Top up ${money(a.total-w.balance)}</button><small>Short by ${money(a.total-w.balance)}</small>`)+`</div>`
}
function bill(a){
 return `<h3>Bill details</h3>`+[['Items',money(a.sub)],...(a.off?[['New Year offer','−'+money(a.off)]]:[]),...(a.coupon?[[a.couponLabel||'Coupon','−'+money(a.coupon)]]:[]),['Delivery',money(a.delivery)],['Taxes',money(a.tax)],['Total',money(a.total)]].map(([k,v],i)=>`<div class="bill ${i===4?'total':i===1?'green':''}">${k}<span>${v}</span></div>`).join('')
}
const destination=()=>((state.address||cities[state.city]||'')+', '+state.city);
function preview(a,cart){
 return `<div class="banner"><b>${esc(a.r.name)}</b>${stats(a.r)}<small>Deliver to ${esc(destination())}</small></div>`+a.ds.map(d=>`<div class="bill"><span>${cart[d.id]} × ${esc(d.name)}</span><b>${money(cart[d.id]*d.price)}</b></div>`).join('')+bill(a)+(state.budget>0&&a.total>state.budget?`<div class="warning">This is ${money(a.total-state.budget)} above your ${money(state.budget)} budget.</div>`:'')+(a.closing?`<div class="warning">Kitchen closes soon at ${a.r.hours.slice(-5)}.</div>`:'')
}
const stages=['Placed','Accepted','Preparing','Out for delivery','Delivered'];
// The journey the person is shown runs the seven beats of a real delivery, not the
// five status codes the server stores. The live badge above it always says where
// the order actually is, so the preview never passes itself off as the truth.
const JOURNEY=[
 {short:'Placed',t:'Order placed',c:'Your order reached the kitchen.',p:0,d:4200},
 {short:'Accepted',t:'Restaurant accepted',c:'The kitchen accepted your order and put it in the queue.',p:0.05,d:5000},
 {short:'Preparing',t:'Food is being prepared',c:'Your food is on the fire right now.',p:0.12,d:6000},
 {short:'Assigned',t:'Delivery executive assigned',c:'RIDER has been assigned and is heading to the kitchen.',p:0.18,d:5500,rider:true},
 {short:'Picked up',t:'Order picked up',c:'RIDER has your order and has left the kitchen.',p:0.26,d:5500,rider:true},
 {short:'On the way',t:'On the way to you',c:'RIDER is riding to your address now.',p:0.68,d:7000,rider:true},
 {short:'Delivered',t:'Delivered',c:'Delivered to your door. Enjoy your food.',p:1,d:4500}
];
const RIDERS=[['Ravi Kumar',4.8,1240],['Imran Shaikh',4.7,982],['Suresh Naik',4.9,1610],['Anil Yadav',4.6,744],['Prakash Rao',4.8,1105]];
function riderFor(id){
 let h=0;for(const ch of String(id))h=(h*31+ch.charCodeAt(0))>>>0;
 const r=RIDERS[h%RIDERS.length];
 return {name:r[0],rating:r[1],trips:r[2],last:'••••'+(1000+h%9000)};
}
const LIVE2J={0:0,1:1,2:2,3:5,4:6};
let jTimer=null;const playedOnce={};
function mountJourney(o){
 const el=$('#journey');if(!el||!o)return;
 clearTimeout(jTimer);
 const r=riderFor(o.id);
 const card=$('#ridercard');
 if(card){
  card.innerHTML=`<span class="av">${esc(r.name[0])}</span><div><b>${esc(r.name)}</b><small>★ ${r.rating} · ${r.trips} deliveries · ${esc(r.last)}</small></div><button id="jcall" type="button">Call</button>`;
  card.dataset.name=r.name;
 }
 const liveStep=Number(el.dataset.live);
 const live=liveStep<0?0:(LIVE2J[liveStep]??0);
 // The preview opens where the order actually is, every earlier beat already
 // filled, so its lit dot can never trail the live badge. From there it plays on.
 restAt(live,o);
 el.onclick=(ev)=>{
  const t=ev.target.closest('#jplay,#jcall');
  if(!t)return;
  if(t.id==='jcall'){toast('Calling '+r.name+' · '+r.last);return}
  playJourney(o,0);
 };
 if(!playedOnce[o.id]){playedOnce[o.id]=1;if(liveStep<4)setTimeout(()=>playJourney(o,live),900)}
}
// Paint the beats up to `n` and describe beat n, without playing.
function restAt(n,o){
 const el=$('#journey');if(!el||!o)return;
 const r=riderFor(o.id);
 const dots=[...el.querySelectorAll('.jdot')],fill=el.querySelector('.jfill'),cap=$('#jcap'),btn=$('#jplay'),card=$('#ridercard');
 dots.forEach((d,k)=>{d.classList.toggle('done',k<n);d.classList.toggle('on',k===n)});
 const j=JOURNEY[Math.min(n,JOURNEY.length-1)];
 if(cap)cap.innerHTML=`<b>${esc(j.t)}</b> · ${esc(j.c.replace('RIDER',r.name))}`;
 if(fill)fill.style.width=(j.p*88)+'%';
 if(card)card.classList.toggle('on',!!j.rider);
 if(btn)btn.textContent=n>=JOURNEY.length-1?'Replay the journey':'Watch the full journey';
 if(window.TwiggyMap)window.TwiggyMap.setProgress(j.p);
}
function playJourney(o,startAt=0){
 const el=$('#journey');if(!el)return;
 const r=riderFor(o.id);
 const dots=[...el.querySelectorAll('.jdot')],fill=el.querySelector('.jfill'),cap=$('#jcap'),btn=$('#jplay'),card=$('#ridercard');
 clearTimeout(jTimer);
 el.dataset.playing='1';btn.textContent='Playing the journey…';btn.disabled=true;
 dots.forEach(d=>d.classList.remove('on','done'));
 if(card)card.classList.remove('on');
 let i=Math.max(0,Math.min(startAt,JOURNEY.length-1));
 const step=()=>{
  if(!document.getElementById('journey'))return;
  const j=JOURNEY[i];
  dots.forEach((d,k)=>{d.classList.toggle('on',k===i);d.classList.toggle('done',k<i)});
  cap.innerHTML=`<b>${esc(j.t)}</b> · ${esc(j.c.replace('RIDER',r.name))}`;
  fill.style.width=(j.p*88)+'%';
  if(window.TwiggyMap)window.TwiggyMap.setProgress(j.p);
  if(card)card.classList.toggle('on',!!j.rider);
  i++;
  if(i<JOURNEY.length)jTimer=setTimeout(step,JOURNEY[i-1].d);
  else{el.dataset.playing='0';btn.textContent='Replay the journey';btn.disabled=false}
 };
 step();
}
let history=guestLink?[]:api.orders();
const label=o=>stages[api.stage(o).step]||'Cancelled';
const clock=o=>{const st=api.stage(o);if(st.step<0)return 'Cancelled';if(st.step>=4)return 'Delivered';return st.mins>0?st.mins+' min left':'arriving now'};
function snapshot(a,cart,group){return JSON.stringify([cart,a.total,destination(),group?.id,group?.version])}
function placeButton(a,cart,group){
 const armed=confirmKey===snapshot(a,cart,group);
 return (armed?'<div class="warning">Over ₹2,000. No order placed yet. Tap again to confirm.</div>':'')+primary(group?'groupPlace':'place',(armed?'Confirm again':'Place order')+' · '+money(a.total))
}
async function placeOrder(group){
 if(guestLink)return;
 if(group){
  // The group's own preview mints the confirmation id the server will accept,
  // and the host is the only person allowed to use it.
  try{
   const fresh=await api.loadGroup(room.id);
   if(fresh.order)return toast('This group order is already placed');
   const preview=await api.groupPreview(room.id);
   const total=preview.totals.total;
   const key='group:'+room.id+':'+fresh.version+':'+total;
   if(total>2000&&confirmKey!==key){confirmKey=key;redraw();return}
   const placed=await api.groupPlace(room.id,preview.confirmation_id);
   confirmKey='';
   await api.refreshOrders();history=api.orders();
   room=await api.loadGroup(room.id);
   const id=placed.id||placed.order_id;
   chat.push({text:`Order ${id} placed.`,traces:['Placed the group order'],track:id});
   seen[id]=0;stack=[];openPage('track',id,true);
  }catch(err){toast(err.message||'Could not place the group order')}
  return;
 }
 const cart=group?pooled():state.cart,a=api.quote(cart);
 if(!a.n||a.ds.some(d=>!d.r.open||d.r!==a.r||(!group&&!allowed(d))))return toast('Check the cart before ordering');
 const key=snapshot(a,cart,group);
 if(a.total>2000&&confirmKey!==key){confirmKey=key;redraw();if(current.page==='genie')scrollEnd();return}
 let o;
 const payWith=payWallet?'wallet':undefined;
 try{o=await api.place(a,cart,destination(),group?.id,a.total>2000,payWith)}catch(err){
  const friendly={over_budget_approval_required:'This is over ₹2,000. Tap again to confirm.',confirmation_expired:'That quote expired. Review the order again.',cart_changed:'The cart changed. Review the order again.',restaurant_closed:'That kitchen has closed. Pick another one.',insufficient_wallet:err.message};
  const msg=String(err.message||'');
  return toast(friendly[err.code]||(/above the .?2000 limit/.test(msg)?'This is over ₹2,000. Tap again to confirm.':msg)||'Could not place the order');
 }
 confirmKey='';history=api.orders();payWallet=false;
 if(payWith)api.wallet(true).catch(()=>{});
 if(group){group.order=o;api.saveRoom(group);delete state.rooms[state.city]}
 else state.cart={};
 sync();recent=[];chat=chat.filter(x=>!x.preview);
 chat.push({text:`Order ${o.id} placed at ${o.name}.`,traces:['Placed the order after confirmation'],track:o.id});
 seen[o.id]=0;stack=[];openPage('track',o.id,true)
}
function mountTrackMap(o){
 const el=document.getElementById('trackmap');
 if(!el)return;
 if(!window.TwiggyMap){el.dataset.dbg='no-map-module';return;}
 // The order can be missing from the cached list for a moment after a reload;
 // fall back to the newest one rather than leaving an empty box.
 o=o||history[0];
 if(!o){el.dataset.dbg='no-order';return;}
 const kitchen=(o.restaurantId?list.find(k=>k.id===o.restaurantId):null)||list.find(k=>k.name===o.name)||null;
 const from=o.lat!=null?{lat:o.lat,lng:o.lng,name:o.name}:(kitchen&&kitchen.lat!=null?{lat:kitchen.lat,lng:kitchen.lng,name:kitchen.name}:null);
 const points=list.filter(k=>k.lat!=null&&k.lng!=null);
 const to=points.length?{
  lat:points.reduce((sum,k)=>sum+k.lat,0)/points.length,
  lng:points.reduce((sum,k)=>sum+k.lng,0)/points.length,
  label:o.address||state.city,
 }:null;
 const st=api.stage(o);
 TwiggyMap.mount(el,{from,to,progress:st.step<0?0:Math.min(1,st.step/4)});
 mountJourney(o);
}
let authMode='signin';
async function submitAuth(signup){
 const mail=(($('#authEmail')||{}).value||'').trim();
 const pass=(($('#authPassword')||{}).value||'');
 const name=(($('#authName')||{}).value||'').trim();
 const errBox=$('#authError');
 const fail=function(msg){if(errBox){errBox.textContent=msg;errBox.hidden=false}toast(msg)};
 if(!mail||!mail.includes('@'))return fail('Enter a valid email');
 if(pass.length<6)return fail('The password needs at least 6 characters');
 if(signup&&!name)return fail('Enter your name');
 try{
  if(signup)await api.signUp(mail,pass,name);else await api.signIn(mail,pass);
  history=api.orders();chat=[];recent=[];sync();
  toast(signup?'Account created. Your cart and orders came with you.':'Signed in');
  stack=[];openPage('profile',null,true);
 }catch(err){fail(err.message||'That did not work')}
}
async function signoutNow(){
 try{await api.signOut()}catch(err){return toast(err.message||'Could not sign out')}
 history=api.orders();chat=[];recent=[];sync();toast('Signed out');stack=[];openPage('profile',null,true)
}
function ordersView(){
 return history.map(o=>`<button class="row" data-go="track" data-id="${o.id}"><span class="grow"><b>${esc(o.name)} · ${money(o.total)}</b><small>${o.id} · ${new Date(o.start).toLocaleString('en-IN')}</small><small>${o.lines.map(l=>l.qty+' × '+esc(l.name)).join(', ')}</small><b class="accent">${label(o)}</b></span>Track ${icon('next',16)}</button>`).join('')||blank('No orders yet','Orders you place will appear here.')
}
// The line under the order has to match where the order actually is: offering a
// cancellation window on a delivered order is a promise the app cannot keep.
function trackNote(step){
 if(step<0)return 'This order was cancelled.';
 if(step<2)return 'Cancellation is available until preparation starts.';
 if(step<4)return 'The kitchen is on it. Cancellation closes once preparation starts.';
 return 'Delivered. Hope it was good.';
}
function tracking(o){
 const {step,mins}=api.stage(o);
 const paidLine=o.paidWith==='twiggy_wallet'
  ? `<div class="banner"><div class="bill green">Paid from Twiggy Wallet <b>−${money(o.total)}</b></div><div class="bill">Wallet balance <b>${money(o.walletAfter||0)}</b></div></div>`
  : '';
 return `<div class="partyTop"><small>${o.id} · ${esc(o.name)}</small><b>${label(o)}${step>=0&&step<4?' · '+clock(o):''}</b></div>`+paidLine+`
 <div id="trackmap" class="trackmap" aria-label="Route from the kitchen to you"></div>
 <div class="liverail"><h4>Order status<span class="livebadge">what the kitchen is doing now</span></h4>
 <ol class="timeline">${stages.map((s,i)=>`<li class="${step>i?'past':step===i?'now':''}">${s}</li>`).join('')}</ol></div>
 <div class="journey" id="journey" data-live="${step}">
  <h4>Journey preview<span class="livebadge">live stage: ${step<0?'cancelled':stages[Math.min(step,stages.length-1)]}</span></h4>
  <div class="jrail"><span class="jfill"></span>${JOURNEY.map((j,i)=>`<span class="jdot" data-j="${i}"><i>${i+1}</i>${esc(j.short)}</span>`).join('')}</div>
  <div class="jcap" id="jcap">The full trip, from the kitchen door to yours, in under a minute.</div>
  <div class="ridercard" id="ridercard"></div>
  <button class="jbtn" id="jplay" type="button">Watch the full journey</button>
 </div>
 <small>${esc(o.address)} · ${money(o.total)}</small><div class="note">${trackNote(step)}</div>`+([0,1].includes(step)?primary('cancel','Cancel order',o.id,'secondary'):'')
}
const seen=Object.fromEntries(history.map(o=>[o.id,api.stage(o).step]));
async function updateOrders(){
 if(guestLink)return;
 try{await api.refreshOrders()}catch{return}
 history=api.orders();let changed=false;
 // The first pass records where every existing order already is. Announcing them
 // would fill the chat with history the person has already seen.
 const seeding=!ordersSeeded;
 for(const o of history){
  const {step,mins}=api.stage(o);
  if(seen[o.id]===step)continue;
  if(!seeding){
   changed=true;
   chat.push({text:`${o.id} · ${label(o)}${step>=0&&step<4?' · '+clock(o):''}`,traces:['Updated order status'],track:o.id});
  }
  seen[o.id]=step
 }
 ordersSeeded=true;
 if(activePage()==='track'){
  const o=history.find(x=>x.id===current.id);
  if(o){const tip=label(o)+api.stage(o).mins;if($('#status').dataset.status!==tip){
   const playing=document.getElementById('journey')?.dataset.playing==='1';
   if(playing){
    // The journey is mid-play: repainting the whole sheet would restart it, so
    // only the live header moves while the animation keeps running.
    const st=api.stage(o),head=$('#status .partyTop');
    if(head)head.innerHTML=`<small>${esc(o.id)} · ${esc(o.name)}</small><b>${label(o)}${st.step>=0&&st.step<4?' · '+clock(o):''}</b>`;
    $('#status').dataset.status=tip;
   }else{
    $('#status').innerHTML=tracking(o);$('#status').dataset.status=tip;mountTrackMap(o)
   }
  }}
 }else if(changed&&activePage()==='orders')redraw();
 else if(changed&&activePage()==='genie')updateMessages()
}


// Group host and invite views. The demo gives each invite tab its own guest.
let room,who,flash=false,guestDraft={name:'',diet:'All',avoid:[]};
function person(p,id){return {id,name:p.name,avoid:[...p.avoid],diet:p.diet,cart:{},votes:[]}}
const me=()=>room?.people.find(p=>p.id===who);
const votes=id=>room.people.filter(p=>p.votes.includes(id)).length;
const pooled=()=>room.people.reduce((bag,p)=>{
 for(const [id,n] of Object.entries(p.cart))bag[id]=(bag[id]||0)+n;
 return bag
},{});
async function enterGroup(){
 try{
  who=null;
  let token=state.rooms[state.city];
  let loaded=null;
  if(token){ try{loaded=await api.loadGroup(token)}catch{loaded=null} }
  if(!loaded||loaded.order){
   loaded=await api.createRoom(person(state,state.user));
   state.rooms[state.city]=loaded.id;sync();
  }
  room=loaded;who=loaded.host;
  openPage('group');
 }catch(err){toast(err.message||'Could not start a group order')}
}
async function visit(){
 try{room=await api.loadGroup(invite)}catch{openPage('join');return}
 try{who=sessionStorage.getItem('visitor:'+invite)}catch{}
 openPage(who&&me()?'guest':'join')
}
async function join(){
 // Read the field itself: a programmatic fill does not always fire `input`,
 // and the name is the one thing a guest must give.
 const field=$('#personName');
 const name=String((field&&field.value)||guestDraft.name||'').trim();
 if(!name)return toast('Enter your name');
 try{
  const p=await api.joinRoom(invite,{...guestDraft,name});
  who=p.id;try{sessionStorage.setItem('visitor:'+invite,who)}catch{}
  room=await api.loadGroup(invite);
  openPage('guest','',true)
 }catch(err){toast(err.message||'Could not join this group')}
}
async function refreshRoomForOrder(){
 try{
  const fresh=await api.loadGroup(room.id);
  if(!fresh||fresh.version===room.version)return !fresh?.order;
  room=fresh;confirmKey='';toast('The group changed. Review the updated bill.');redraw();return !fresh.order
 }catch{return false}
}
async function pollGroup(){
 if(!room||!['guest','group','groupReview','join'].includes(activePage()))return;
 try{
  const before=room.version;
  const fresh=await api.loadGroup(room.id);
  if(!fresh||fresh.version===before)return;
  room=fresh;confirmKey='';redraw();
 }catch{}
}
async function groupAction(go,id){
 if(!room){return toast('Open the group order again to pick up where you left off')}
 const p=me(),d=dish(id);
 try{
  if(go==='kitchen')return toast('Add the first dish and that kitchen becomes the group kitchen');
  if(go==='convert'){await api.groupConvert(room.id);room=await api.loadGroup(room.id);toast('Voted dishes added to each voter’s cart');return redraw()}
  if(go==='rename'){
   const name=$('#rename').value.trim();if(!name)return toast('Enter a name');
   const joined=await api.joinRoom(room.id,{name,diet:p.diet,avoid:p.avoid});
   who=joined.id;try{sessionStorage.setItem('visitor:'+room.id,who)}catch{}
   room=await api.loadGroup(room.id);current.renaming=false;return redraw()
  }
  if(!p){return toast('You are not in this group on this device. Join again with your name.')}
  if(!d){return toast('That dish is not on this kitchen menu')}
  if(go==='vote'){await api.groupVote(room.id,p.id,id)}
  else{
   const qty=(p.cart[id]||0)+(go==='gplus'?1:-1);
   await api.groupItems(room.id,p.id,id,Math.max(0,qty))
  }
  room=await api.loadGroup(room.id);redraw();
 }catch(err){toast(err.message||'That did not go through')}
}
function groupView(){
 const p=me(),bag=pooled(),a=api.groupQuote(room)||api.quote(bag),r=restaurant(room.kitchen),ds=r?allDishes(r):[],tally=ds.filter(d=>votes(d.id)).sort((a,b)=>votes(b.id)-votes(a.id));
 const url=new URL(location.href);url.search='?group='+room.id;url.hash='';
 const status=room.order?label(room.order):'Live';
 const people=room.people,avatars=people.map(x=>`<span title="${esc(x.name)}">${esc(x.name[0].toUpperCase())}</span>`).join('');
 let body=`<div class="partyTop"><b><span id="groupStatus">${status}</span>${r?' · '+esc(r.name):' · pick a kitchen'}</b><div class="avatars">${avatars}</div>${people.length} ${people.length===1?'person':'people'} · ${a.n} item${a.n===1?'':'s'} · ${room.city}</div>`;
 if(!room.order&&!guestLink)body+=`<h3>Invite your friends</h3><div class="link"><input aria-label="Invite link" id="invite" readonly value="${esc(url.href)}">${primary('copy','Copy','','accent')}<a href="https://wa.me/?text=${encodeURIComponent('Join my Twiggy group order '+url.href)}" target="_blank" rel="noopener noreferrer">WhatsApp</a></div><div class="note">Everyone who opens this link joins the same live order. <a href="${esc(url.href)}" target="_blank" rel="noopener">Open guest view</a></div>
 <label class="entry">Group kitchen<select id="kitchen" ${a.n||tally.length?'disabled':''}>${list.filter(k=>k.open).map(k=>`<option value="${k.id}" ${k===r?'selected':''}>${k.name} · ${k.cuisine}</option>`).join('')}</select></label><small>Clear picks and votes to switch kitchens.</small>`;
 if(!r){
  body+='<h3>Choose a kitchen</h3>'+list.filter(k=>k.open).slice(0,12).map(k=>`<button class="row" data-go="gkitchen" data-id="${k.id}"><span class="grow"><b>${esc(k.name)}</b>${stats(k)}<small>${k.cuisine} · ${k.deal?'up to '+k.deal+'% off':'no offer'}</small></span>${icon('next',17)}</button>`).join('')+'<small>One kitchen per group order. The first dish picks it for everyone.</small>';
  return {body,actions:''};
 }
 if(guestLink)body+=`<div class="note">Only the host can place this order.${room.order?'':' '+primary('renaming','Rename','','accent')}</div>`+(current.renaming?`<label class="entry">Your name<input id="rename" maxlength="42" value="${esc(current.renameText??p.name)}"></label>`+primary('rename','Save name','','accent'):'');
 body+='<h3>Who’s in</h3>'+people.map(x=>`<div class="row"><span class="grow"><b>${esc(x.name)}${x===p?' · You':''}${x.id===room.host?' · Host':''}</b><small>${x.diet} · ${x.avoid.length?'Avoids '+x.avoid.join(', ').replaceAll('_',' '):'No allergens listed'}</small></span></div>`).join('');
 let cum=0,bodyShare=0;
 body+='<h3>Everyone’s picks</h3>'+people.map(x=>{
  const serverShare=(room.per_person||[]).find(pp=>pp.participant_id===x.id);
  const sub=serverShare?serverShare.subtotal:api.quote(x.cart).sub;
  const share=a.sub?Math.round((cum+sub)*a.total/a.sub)-Math.round(cum*a.total/a.sub):0;cum+=sub;
  if(x===p)bodyShare=share;
  return `<div class="bill"><b>${esc(x.name)}</b><b>${money(sub)}</b></div>`+(sub?Object.keys(x.cart).map(k=>`<small>${x.cart[k]} × ${esc(dish(k).name)} · ${money(dish(k).price*x.cart[k])}</small>`).join(''):'<small>Nothing picked yet</small>')
 }).join('');

 body+=bill(a)+`<div class="bill you">Your share <span>${money(bodyShare||0)}</span></div>`;
 if(room.order)return {body,actions:''};
 body+='<h3>Votes</h3>'+(tally.length?tally.map(d=>`<div class="bill">${esc(d.name)}<b>↑ ${votes(d.id)}</b></div>`).join('')+(!guestLink?primary('convert','Turn votes into cart','','secondary')+'<small>One portion per voter. Existing portions count.</small>':''):'<small>Vote for dishes on the menu below.</small>');
 body+=`<h3>${esc(r.name)} menu</h3>`+ds.map(d=>line(d,'group',p)).join('');
 return {body,actions:!guestLink&&a.n?primary('groupReview','Review group order · '+money(a.total)):''}
}
window.addEventListener('storage',pollGroup);
setInterval(()=>{updateOrders()},15000);
setInterval(()=>{pollGroup()},10000);


function scrollEnd(){const el=$('.content');el.scrollTop=el.scrollHeight}
function messages(){
 const a=amount();
 return chat.map(m=>`${m.q?`<div class="bubble me">${esc(m.q)}</div>`:''}${(m.traces||[]).map(t=>`<div class="trace">${icon('check',15)} ${esc(t)}</div>`).join('')}${m.text?`<div class="bubble">${esc(m.text)}</div>`:''}${(m.matches||[]).map(d=>line(d,true)).join('')}${(m.suggestions||[]).map(sg=>`<button class="sugcard" data-go="ordersug" data-id="${sg.dish.id}"><span class="sugtop"><b>${esc(sg.dish.name)}</b><span class="sugprice">${sg.saving>0?`<s>${money(sg.list_price)}</s> `:''}${money(sg.all_in)}</span></span><small>${esc(sg.restaurant.name)} · ${esc(sg.restaurant.cuisine)}</small><small class="green">${money(sg.all_in)} all in: ${money(sg.payable)} item + ${money(sg.delivery_fee)} delivery + ${money(sg.taxes)} taxes</small>${sg.saving>0?`<small class="green">${esc(sg.coupon?sg.coupon.label:'New Year offer')} · you save ${money(sg.saving)} on the item</small>`:''}</button>`).join('')}${m.preview&&a.n?`<section class="preview"><h3>Order preview</h3>${preview(a,state.cart)}${placeButton(a,state.cart)}</section>`:''}${m.track?chip('track','Track order',m.track):''}`).join('')
}
function updateMessages(){
 $('#messages').innerHTML=messages();scrollEnd()
}
function chatView(a){
 const hi=lang==='हिं';
 const examples=hi?['पनीर','पिज्जा','बिरयानी','केक']:['Spicy veg under ₹300','Pizza in 30 mins','Chocolate cake','Something sweet'];
 const time=new Date().toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
 const picks=menus.filter(d=>d.r.open&&allowed(d)&&d.price<=state.budget).sort((x,y)=>y.rating-x.rating);
 const chosen=[...new Set(picks.map(d=>d.r.cat))].slice(0,3).map(k=>picks.find(d=>d.r.cat===k));
 let body=`<div class="chatintro"><i>${icon('stars',30)}</i><h3>${hi?'क्या खाने का मन है?':'What are you craving?'}</h3><p>${hi?'डिश या बजट बताएं।':'Tell me your budget, favourite dish or spice level.'}</p></div>
 <div class="chips">${examples.map(v=>chip('ask',v,v)).join('')}</div>
 <small>${state.city} · ${time}${api.weather(state.city)?' · '+api.weather(state.city):''}</small>
 <div class="strip">${chosen.map(d=>`<button data-go="pick" data-id="${d.id}"><small>${d.r.cuisine}</small><b>${esc(d.name)}</b>${money(d.price)} · ${d.r.eta} min</button>`).join('')}</div>
 <div id="messages" aria-live="polite">${messages()}</div>`;
 let actions=`<div class="composer">${a.n?cartButton():primary('cart','View cart · 0','','secondary')}<form class="field" id="ask">
 <button type="button" data-go="lang" class="accent" aria-label="Switch Hindi and English">${hi?'हिं / EN':'EN / हिं'}</button>
 <input aria-label="Message Genie" maxlength="200" placeholder="${hi?'जिनी से पूछें…':'Ask Genie…'}" autocomplete="off" value="${esc(msg)}" required>
 <button type="button" id="mic" data-go="mic" aria-label="Voice input"><svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v4"/></svg></button>
 <button class="send" type="submit" aria-label="Send message">${icon('send',19)}</button></form></div>`;
 return {body,actions}
}
function mic(){
 if(speaking){speaking.stop();return}
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech)return toast('Voice input is unavailable here. Type your request instead.');
 const s=speaking=new Speech();s.lang=lang==='EN'?'en-IN':'hi-IN';
 s.onstart=()=>{$('#mic')?.classList.add('live');toast('Listening…')};
 s.onresult=e=>{msg=e.results[0][0].transcript;if($('#ask input'))$('#ask input').value=msg};
 s.onerror=e=>{if(e.error!=='aborted')toast('Voice input unavailable. Check microphone access.')};
 s.onend=()=>{speaking=null;$('#mic')?.classList.remove('live')};
 try{s.start()}catch{speaking=null;toast('Microphone unavailable')}
}
function chatPreview(q=''){
 const a=amount();chat.forEach(x=>x.preview=false);
 chat.push({q,text:a.n?'Check the details before placing your order.':'Your cart is empty.',preview:!!a.n,traces:a.n?['Read your cart','Checked delivery, fees and budget']:['Read your cart']});render();scrollEnd()
}
// "Something spicy under 200": a stated constraint comes back as five real dishes
// with the price after their own coupon, not as prose. The five come from the server,
// which filters on what the person would pay.
function wantsSuggestions(q){
 return /spic|hot|teekh|mirch|under\s*₹?\s*\d|below\s*₹?\s*\d|budget|cheap|₹\s*\d{2,5}/i.test(q)&&/\b(dish|dishes|item|items|suggest|show|what|give|order)\b|spic|under|below|budget/i.test(q)
}
async function ask(q){
 q=q.trim();if(!q)return;
 msg='';
 const entry={q,traces:[]};
 chat.push(entry);render();scrollEnd();
 if(wantsSuggestions(q)){
  try{
   const out=await api.suggest(q);
   entry.traces=['Searched the menu for what you asked','Priced each one after its kitchen coupon'];
   entry.suggestions=(out&&out.results)||[];
   entry.text=entry.suggestions.length
    ? `${entry.suggestions.length} dishes match${out.query&&out.query.max_price?' under '+money(out.query.max_price):''}, each priced at what you actually pay once its delivery and taxes are in, so the card and the bill agree. Tap one and it goes straight to the bill.`
    : 'Nothing matched that. Try a higher budget or a different taste.';
   render();scrollEnd();
   return
  }catch(err){/* fall through to the agent */}
 }

 try{
  const out=await api.reply(q,{menus,recent,a:amount()},{
   trace:lines=>{entry.traces=lines;if($('#messages'))updateMessages()},
   text:t=>{entry.text=t;if($('#messages'))updateMessages()}
  });
  entry.traces=out.traces||[];entry.text=out.text||'';
  if(out.track)entry.track=out.track;
  if(out.matches)recent=out.matches;
  entry.preview=Boolean(out.preview);
  sync();render();scrollEnd();
 }catch(err){
  entry.text=err.message||'Genie is unavailable right now.';render();scrollEnd();
 }
}
async function changeCart(go,id){
 const d=dish(id);if(!d||!d.r.open||!allowed(d))return;
 const next=go==='replace'?{}:{...state.cart};
 if(go!=='replace'&&amount().r&&amount().r!==d.r)return openPage('switch',id);
 if(go!=='replace'){
  next[id]=(next[id]||0)+(go==='minus'?-1:1);
  if(go==='remove'||next[id]<=0)delete next[id];
 }
 try{await api.setCart(next)}catch(err){return toast(err.message||'Could not update the cart')}
 state.cart=next;
 confirmKey='';sync();chat.forEach(x=>x.preview=false);
 if(go==='replace')back();
 if(current.page==='genie'){
  chat.push({text:`${d.name} · ${state.cart[id]||0} in your cart`,traces:['Updated your cart']});
  chatPreview()
 }else redraw()
}
async function orderSuggestion(dishId){
 const d=dish(dishId);
 if(!d)return toast('That dish is not on the menu any more');
 if(!d.r.open)return toast(d.r.name+' is closed right now');
 if(!allowed(d))return toast('That one is blocked by your diet or allergen settings');
 try{await api.setCart({[dishId]:1})}catch(err){return toast(err.message||'Could not start that order')}
 state.cart={[dishId]:1};confirmKey='';sync();
 // Straight to the bill, which is the server's own preview, so placing is the only step left.
 openPage('review');
}
async function openWallet(){
 try{await api.wallet(true)}catch{}
 const w=api.walletSync()||{balance:0,entries:[]};
 openPage('walletPage');
}
async function doTopUp(amount){
 try{await api.topUp(amount);toast('Added '+money(amount)+' to your Twiggy Wallet');redraw()}
 catch(err){toast(err.message||'Top-up failed')}
}
async function openParty(){openPage('party');await partyLoad()}
async function reviewParty(){
 try{partyPreviewData=await api.partyPreview();confirmKey='';redraw()}
 catch(err){toast(err.message||'Could not price the party')}
}
async function placeParty(){
 const p=partyPreviewData;if(!p)return reviewParty();
 if(p.requires_over_budget_ack&&confirmKey!=='party'){confirmKey='party';return redraw()}
 try{
  const out=await api.partyPlace(p.confirmation_id,p.requires_over_budget_ack===true);
  partyPreviewData=null;partyMode=false;partyState=out.party||partyState;
  partyStatusData=await api.partyStatus().catch(()=>null);
  try{history=api.orders()}catch{}
  redraw();toast('Party placed · '+((out.receipt&&out.receipt.kitchens)||(out.party&&out.party.order_ids||[]).length||1)+' kitchen order'+(1===((out.receipt&&out.receipt.kitchens)||1)?'':'s'))
 }catch(err){
  if(err.code==='cart_changed'||err.code==='total_changed'||err.code==='confirmation_expired'){partyPreviewData=null;redraw()}
  toast(err.message||'The party was not placed')
 }
}
async function music(){
 const player=$('audio');player.volume=.45;
 try{if(player.paused)await player.play();else player.pause()}catch{return toast('Audio playback is unavailable')}
 $('#music').setAttribute('aria-pressed',!player.paused);$('#music span').textContent=player.paused?'Music off':'Music on'
}

function render(scroll){
 try{renderScreen(scroll)}catch(err){
  // A broken screen must never leave a blank sheet: show the failure and keep
  // the way out open.
  try{console.error('twiggy render:',err&&err.message||err)}catch{}
  dialog.innerHTML=`<div class="bar"><button class="round" data-go="close" aria-label="Close">${icon('close',19)}</button><h2 id="title">Something went wrong</h2></div><div class="content"><div class="blank"><h3>This screen could not open</h3><p>${esc((err&&err.message)||'Unknown error')}</p></div></div>`;
  if(!dialog.open)dialog.showModal();
 }
}
function renderScreen(scroll){
 const {page,id}=current;
 let title,body,actions='',a=amount(),r,ds;
 switch(page){
 case 'walletPage':{
  title='Twiggy Wallet';
  const w=api.walletSync()||{balance:0,entries:[]};
  body=`<div class="partyTop"><b>${money(w.balance)} available</b><small>Pay for an order straight from this balance.</small></div>`+
   [100,500,1000].map(v=>chip('topup',money(v),v)).join('')+
   `<h3>Recent</h3>`+((w.entries||[]).map(e=>`<div class="bill"><span>${esc(e.kind==='payment'?'Order '+e.order_id:e.kind==='topup'?'Top up':'Opening balance')}</span><b class="${e.amount<0?'':'green'}">${e.amount<0?'−'+money(-e.amount):'+'+money(e.amount)}</b></div>`).join('')||'<small>No entries yet.</small>');
  actions=primary('back','Back','','secondary');
  break;
 }
 case 'party':{
  title='Host your party';
  body=partyBody();
  actions=partyStatusData?primary('home','Back home'):'';
  break;
 }
 case 'planParty':{
  title='Plan a party menu';
  const result=partyView();body=result.body;actions=result.actions;break;
 }
 case 'location':
  title='Delivery location';
  body='<h3>Choose your city</h3>'+Object.entries(cities).map(([city,area])=>`<button data-go="city" data-id="${city}" class="row ${city===state.city?'active':''}">${icon('pin',23)}<span class="grow"><b>${area}</b><small>${city}</small></span>${city===state.city?icon('check'):''}</button>`).join('')+(a.n?'<div class="banner">Changing cities will clear your cart.</div>':'');
  break;
 case 'faves':
  title='Saved restaurants';
  const saved=list.filter(r=>state.saved.includes(r.id));
  body=saved.length?`<h3>${state.city}</h3>`+rows(saved):blank('No favourites in '+state.city,'Tap the heart on a restaurant to save it here.');break;
 case 'offers':
  title='New Year offers';
  body=`<div class="banner"><span class="accent">${icon('gift')} </span><h3>Up to 60% off</h3><p>Choose a restaurant and we’ll apply its New Year offer in your cart.</p></div>`+rows(list.filter(r=>r.open&&r.menu.length).sort((a,b)=>b.deal-a.deal||b.rating-a.rating),true);break;
 case 'surprise':{
  title='Genie’s lucky pick';
  const candidate=dish(id);
  if(!candidate||!allowed(candidate)){
   const pool=menus.filter(d=>d.r.open&&allowed(d));
   if(!pool.length){body=noMatch();break}
   current.id=pool[Math.floor(Math.random()*pool.length)].id;
  }
  const pick=dish(current.id);
  body='<div class="reveal"><i class="luckyStar"></i><h3>'+pick.name+'</h3><p>'+pick.r.name+' · '+pick.r.cuisine+' · '+pick.r.eta+'–'+(pick.r.eta+5)+' mins</p></div>'+line(pick,true)+primary('menu','View restaurant menu',pick.r.id,'secondary');
  if(a.n)body+='<br><br>'+cartButton();
  actions=primary('another','Pick another dish');
  break;
 }
 case 'menu':
  r=restaurant(id);title=r.name;ds=allDishes(r);
  body=`<div class="row"><span class="photo">${photo(r)}</span><div class="grow">${stats(r)}<small>${r.cuisine} · ${state.city} · ${band(r)}</small></div><button class="heartbtn ${state.saved.includes(id)?'accent':''}" aria-label="Save restaurant" data-go="save" data-id="${id}">${icon('heart')}</button></div>
  ${r.open?`<div class="good">Open · ${r.hours}</div><div class="banner accent">${icon('deal',20)} <strong>${r.deal}% off up to ₹${cap(r)}</strong><small>New Year offer applied automatically</small></div>`:`<div class="banner">Closed for orders · ${r.hours}</div>`}
  ${partyMode?`<div class="banner accent">${icon('bag',20)} <strong>Adding to your party order</strong><small>${partyCount()} item${partyCount()===1?'':'s'} from ${partyKitchens().length} kitchen${partyKitchens().length===1?'':'s'} · <button data-go="party" class="accent">View party</button> · <button data-go="exitParty" class="accent">Stop</button></small></div>`:''}
  <h3>Menu</h3>`+(ds.map(d=>line(d)).join('')||noMatch());
  actions=cartButton();break;
 case 'switch':
  title='Start a new cart?';
  body=`<div class="banner"><h3>One restaurant per order</h3><p>Replace your items from ${a.r.name} with ${dish(id).name} from ${dish(id).r.name}?</p></div>`+primary('replace','Replace cart',id)+'<br><br>'+primary('back','Keep my cart','','secondary');break;

 case 'profile':title='Your profile';body=profile();actions=(api.account().email?'<button class="secondary" data-go="signout">Sign out</button> ':'')+primary('saveProfile','Save profile');break;
 case 'auth':{
  const signup=authMode==='signup';
  title=signup?'Create an account':'Sign in';
  body=`<div class="chips">${chip('authMode','Sign in','signin',!signup)}${chip('authMode','Create account','signup',signup)}</div>`+
   (signup?`<label class="entry">Your name<input id="authName" maxlength="42" value="${esc(state.name||'')}" placeholder="Your name" autocomplete="name"></label>`:'')+
   `<label class="entry">Email<input id="authEmail" type="email" maxlength="120" placeholder="you@example.com" autocomplete="email" required></label>
    <label class="entry">Password<input id="authPassword" type="password" maxlength="120" minlength="6" placeholder="At least 6 characters" autocomplete="${signup?'new-password':'current-password'}" required></label>
    <div id="authError" class="warning" hidden></div>
    <div class="note">${signup?'Your cart and any order in flight move into the new account.':'Signing in brings back that account\'s orders and preferences.'}</div>`;
  actions=primary(signup?'doSignup':'doSignin',signup?'Create account':'Sign in');
  break;
 }
 case 'browse':case 'dishes':case 'category':
 title=page==='browse'?'Browse all kitchens':page==='dishes'?'All dishes':categories[id];
 body=browseBody();actions=cartButton();break;
 case 'search':
 title='Search';body=`<div class="field">${icon('search',20)}<input id="lookup" aria-label="Search" maxlength="100" type="text" placeholder="Search dishes or restaurants" value="${esc(query)}">${primary('term','Clear','','accent')}</div><div id="lookupResults">${searchBody()}</div>`;actions=cartButton();break;
 case 'cart':
 title='Your cart';
 if(!a.n){body=blank('Your cart is empty','Choose a dish from a kitchen near you.');actions=primary('browse','Browse all kitchens');break}
 body=`<div class="banner"><b>${esc(a.r.name)}</b>${stats(a.r)}<small>${esc(destination())}</small></div>`+a.ds.map(d=>line(d,'cart')).join('')+primary('menu','+ Add more items',a.r.id,'accent')+bill(a);
 actions=primary('review','Review order · '+money(a.total));break;
 case 'review':
 title='Review order';body=a.n?preview(a,state.cart)+walletLine(a):blank('Your cart is empty','Add something first.');
 actions=a.n?`<div class="composer">${placeButton(a,state.cart)}</div>`:'';break;
 case 'orders':title='Your orders';body=ordersView();break;
 case 'track':
 title='Track order';body=`<div id="status">${tracking(history.find(x=>x.id===id))}</div>`;actions=primary('home','Back home');break;
 case 'genie':title='Ask Genie';({body,actions}=chatView(a));break;
 case 'join':
 title='Join group order';body=!room?blank('Group unavailable','For this demo, open the invitation in another tab of the host’s browser.'):room.order?blank('This group has checked out','Ask the host for a new invitation.'):`<div class="partyTop"><b>${esc(room.people[0].name)}’s group</b><small>${room.city} · ${esc(room.kitchen&&restaurant(room.kitchen)?restaurant(room.kitchen).name:'pick a kitchen')}</small></div>`+prefs(guestDraft);
 actions=room&&!room.order?primary('joinNow','Join group'):'';break;
 case 'group':case 'guest':
 title=guestLink?'Your group':'Group order';({body,actions}=groupView());break;
 case 'groupReview':{
 title='Review group order';const bag=pooled(),groupBill=api.groupQuote(room)||api.quote(bag);
 body=groupBill.n?preview(groupBill,bag):blank('No picks left','Return to your group.');
 actions=groupBill.n?`<div class="composer">${placeButton(groupBill,bag,room)}</div>`:'';break
 }
 }
 dialog.className=(['search','browse','dishes','category'].includes(page)?'wide ':'')+(flash?'flash':'');
 const toastEl=$('#toast');if(toastEl)document.body.append(toastEl);
 dialog.innerHTML=`<div class="bar">${stack.length?`<button class="round" aria-label="Back" data-go="back">${icon('prev',18)}</button>`:''}<h2 id="title">${esc(title)}</h2><button class="round" data-go="close" aria-label="Close">${icon('close',19)}</button></div><div class="content">${body}</div>${actions?`<div class="bottom">${actions}</div>`:''}`;
 if(!dialog.open)dialog.showModal();
 if(scroll==null)dialog.querySelector('.bar button').focus({preventScroll:true});
 if(scroll==null&&page==='search')$('#lookup').focus();
 if(scroll==null&&page==='genie'&&window.innerWidth>740)$('#ask input').focus();
 $('.content').scrollTop=scroll??(page==='genie'&&chat.length?$('.content').scrollHeight:0);
 if(page==='track')mountTrackMap(history.find(x=>x.id===id));
 sync()
}
function filterChange(go,id){
 const home=!dialog.open;
 let f=home?homeFilters:current.filters;
 if(go==='reset'){f=newFilters();if(home)homeFilters=f;else current.filters=f}
 if(go==='filter')f.on=f.on.includes(+id)?f.on.filter(v=>v!==+id):[...f.on,+id];
 if(go==='cuisine')f.cuisine=id;
 f.limit=go==='more'?f.limit+12:12;
 if(home)homeGrid();else redraw()
}
dialog.addEventListener('close',()=>{
 confirmKey='';speaking?.abort();
 if(guestLink)location.replace(location.href.split('?')[0])
});
document.addEventListener('input',e=>{
 const {id,value}=e.target;
 const p=current?.page==='join'?guestDraft:formDraft;
 if(id==='lookup'){query=value;$('#lookupResults').innerHTML=searchBody();sync()}
 if(id==='maxPrice'){
  current.filters.max=value;current.filters.limit=12;
  const el=document.createElement('div');el.innerHTML=browseBody();$('#browseResults').innerHTML=el.querySelector('#browseResults').innerHTML
 }
 if(id==='personName')p.name=value;
 if(id==='pAddr')p.address=value;
 if(id==='pBudget')p.budget=value;
 if(id==='rename')current.renameText=value;
 if(e.target.closest('#ask'))msg=value
});
document.addEventListener('change',e=>{
 const {id,value}=e.target;
 if(id==='pCity'){formDraft.city=value;formDraft.address=cities[value];$('#pAddr').value=cities[value]}
 if(id==='kitchen')groupAction('kitchen',value);
 if(['cuisine','homeCuisine'].includes(id))filterChange('cuisine',value)
});
document.addEventListener('submit',e=>{if(e.target.id==='ask'){e.preventDefault();ask($('#ask input').value)}});
// Any failure inside a screen renders as a message instead of a blank sheet,
// and it is logged so a real defect is visible rather than silent.
window.addEventListener('error',(ev)=>{try{console.error('twiggy:',ev.message)}catch{}});
window.addEventListener('unhandledrejection',(ev)=>{try{console.error('twiggy:',ev.reason&&ev.reason.message||ev.reason)}catch{}});
document.addEventListener('click',async e=>{
 const btn=e.target.closest('button');
 if(!btn){if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)dialog.close();return}
 const {go,id}=btn.dataset;
 if(!go)return;
 if(!['place','groupPlace'].includes(go))confirmKey='';
 switch(go){
 case 'music':return music();
 case 'back':return back();
 case 'close':return dialog.close();
 case 'home':dialog.close();window.scrollTo(0,0);return;
 case 'term':query=id;return render();
 case 'ask':return ask(id);
 case 'lang':lang=lang==='EN'?'हिं':'EN';return redraw();
 case 'mic':return mic();
 case 'pick':recent=[dish(id)];chat.push({matches:recent,traces:['Checked the menu and your preferences'],text:'Here’s my pick.'});return render();
 case 'saveProfile':return saveProfile();
 case 'profile':formDraft={name:state.name,city:state.city,address:state.address,budget:state.budget,diet:state.diet,avoid:[...state.avoid]};return openPage(go);
 case 'diet':case 'avoid':{
  const p=current.page==='join'?guestDraft:formDraft;
  if(go==='diet')p.diet=id;
  else p.avoid=p.avoid.includes(id)?p.avoid.filter(v=>v!==id):[...p.avoid,id];
  return redraw()
 }
 case 'city':changeCity(id);return dialog.close();
 case 'more':case 'reset':case 'filter':return filterChange(go,id);
 case 'plus':case 'minus':
  if(partyMode)return partyStep(go==='plus'?'pplus':'pminus',id);
  return changeCart(go,id);
 case 'replace':case 'remove':return changeCart(go,id);
 case 'place':return placeOrder();
 case 'cancel':{
  if(!api.cancel(id))return toast('Preparation has already started');
  const order=history.find(o=>o.id===id);
  if(order.groupId){const g=api.room(order.groupId);g.order.cancelled=true;api.saveRoom(g)}
  updateOrders();return redraw()
 }
 case 'group':return enterGroup();
 case 'party':return openParty();
 case 'exitParty':partyMode=false;return redraw();
 case 'ordersug':return orderSuggestion(id);
 case 'payWallet':payWallet=true;return placeOrder();
 case 'wallet':return openWallet();
 case 'topup':return doTopUp(Number(id)||500);
 case 'padd':partyMode=true;toast('Adding to your party order');return openPage('browse');
 case 'pplus':case 'pminus':return partyStep(go,id);
 case 'ppreview':return reviewParty();
 case 'pplace':return placeParty();
 case 'joinNow':return join();
 case 'renaming':current.renaming=!current.renaming;return redraw();
 case 'rename':case 'gplus':case 'gminus':case 'vote':case 'convert':return groupAction(go,id);
 case 'gkitchen':room.kitchen=id;return redraw();
 case 'auth':authMode='signin';return openPage('auth');
 case 'authMode':authMode=id;return redraw();
 case 'doSignin':case 'doSignup':return submitAuth(go==='doSignup');
 case 'signout':return signoutNow();
 case 'groupPlace':return placeOrder(room);
 case 'copy':{
  const input=$('#invite');input.select();
  try{await navigator.clipboard.writeText(input.value);toast('Link copied')}
  catch{toast(document.execCommand('copy')?'Link copied':'Select the link and copy it')};return
 }
 case 'save':{
  const on=state.saved.includes(id);state.saved=on?state.saved.filter(v=>v!==id):[...state.saved,id];sync();
  if(dialog.open)redraw();else toast(on?'Removed from saved':'Saved to favourites');break}
 case 'headcount': party.people=Math.max(2,Math.min(12,party.people+Number(id)));party.index=0;redraw();break;
 case 'limit':party.limit=Number(id);party.index=0;redraw();break;
 case 'vegOnly':party.veg=!party.veg;party.index=0;redraw();break;
 case 'reroll':party.index++;redraw();break;
 case 'useParty':{
  const available=partyOptions(),combo=available[party.index%available.length];
  if(!combo)return;
  state.cart=Object.fromEntries(combo.parts.map(([d,qty])=>[d.id,qty]));
  chat.forEach(x=>x.preview=false);sync();openPage('cart');break;
 }
 case 'another':{
  const pool=menus.filter(d=>d.r.open&&allowed(d)&&d.name!==dish(current.id).name).sort((x,y)=>y.rating-x.rating).slice(0,40);
  if(pool.length)openPage('surprise',pool[Math.floor(Math.random()*pool.length)].id,true);
  else toast('No other dishes match these preferences');
  break;
 }
 case 'next':case 'prev':{
  const rail=btn.closest('.rail').querySelector('.railcontent');
  rail.scrollBy({left:(go==='next'?1:-1)*rail.clientWidth*.8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});break}
 default:openPage(go,id)
 }
});
// --- party order: several kitchens, one bill ---------------------------------
// The server owns the party (lines per kitchen, the combined bill with one festive
// cap, one confirmation for the whole party, split placement, per-kitchen status).
// This layer renders it and nothing else: every rupee comes from the server.
let partyState=null,partyMode=false,partyPreviewData=null,partyStatusData=null,partyBusy=false;
function partyLines(v){const out={};for(const k of (v&&v.kitchens)||[])for(const i of k.items)out[i.dish_id]=i.qty;return out}
function partyCount(){return Object.values(partyLines(partyState)).reduce((a,b)=>a+b,0)}
function partyKitchens(){return (partyState&&partyState.kitchens)||[]}
async function partyLoad(){
 try{partyState=await api.partyLoad();partyStatusData=partyState&&partyState.status==='placed'?await api.partyStatus():null;redraw()}
 catch(err){toast(err.message||'Could not load your party')}
}
async function partyStep(go,id){
 if(partyBusy)return;partyBusy=true;
 try{
  const lines=partyLines(partyState),qty=(lines[id]||0)+(go==='pminus'?-1:1);
  partyState=qty>0?await api.partyAdd(id,1):partyState;
  if(qty<=0)partyState=await api.partySetQty(id,0);
  else if(lines[id])partyState=await api.partySetQty(id,qty);
  partyPreviewData=null;redraw()
 }catch(err){toast(err.message||'That did not go through')}
 partyBusy=false
}
function partyBillBlock(v){
 const t=v.totals;
 return `<h3>One bill, ${t.kitchen_count} ${t.kitchen_count===1?'kitchen':'kitchens'}</h3>`+[['Items',money(t.subtotal)],...(t.festive_discount?[['New Year offer','−'+money(t.festive_discount)]]:[]),['Delivery · '+t.kitchen_count+' kitchen'+(t.kitchen_count===1?'':'s'),money(t.delivery_fee)],['Taxes',money(t.taxes)],['Total',money(t.total)]].map(([k,val],i,arr)=>`<div class="bill ${i===arr.length-1?'total':i===1?'green':''}">${k}<span>${val}</span></div>`).join('')
}
function partyBody(){
 const v=partyState,lines=partyLines(v);
 if(!v||!v.kitchens.length)return `<div class="partyTop"><b>Several kitchens, one order</b><small>Add dishes from up to four kitchens and pay once. Each kitchen still cooks and delivers its own share.</small></div>`+`<div class="blank">${icon('bag',29)}<h3>Your party is empty</h3><p>Pick a dish from any kitchen and it lands here instead of your cart.</p></div>`+primary('padd','Add dishes from a kitchen','','primary')+`<button class="row" data-go="group">${icon('user',19)}<span class="grow">Invite friends with a link instead<small>Everyone adds their own picks to one kitchen</small></span>${icon('next',18)}</button>`;
 let body=`<div class="partyTop"><b>${partyCount()} item${partyCount()===1?'':'s'} from ${v.kitchens.length} kitchen${v.kitchens.length===1?'':'s'}</b><small>${esc(v.city)} · one confirmation for the whole party</small></div>`;
 if(v.status==='placed'&&partyStatusData)return partyPlacedBody();
 for(const k of v.kitchens){
  body+=`<h3>${esc(k.name)}${k.open?` · ${k.eta_minutes} mins`:' · closed'}</h3>`+(k.open?'':`<small class="notice">${esc(k.name)} is closed, so this part cannot be placed until it opens.</small>`)+k.items.map(i=>`<div class="row"><div class="grow"><b>${esc(i.name)}</b><span>${money(i.unit_price)}</span><small>${i.qty} × ${money(i.unit_price)} · ${money(i.line_total)}</small></div><div class="right"><span class="step"><button data-go="pminus" data-id="${i.dish_id}" aria-label="One less ${esc(i.name)}">−</button>${i.qty}<button data-go="pplus" data-id="${i.dish_id}" aria-label="One more ${esc(i.name)}">+</button></span></div></div>`).join('')
 }
 body+=partyBillBlock(v);
 body+=primary('padd','Add from another kitchen','','secondary')+'<br><br>';
 if(partyPreviewData){
  const p=partyPreviewData;
  body+=`<div class="banner"><b>Ready to place</b><small>${p.requires_over_budget_ack?'Over ₹2,000: this needs a second tap.':''} The kitchens start cooking once you place.</small></div>`;
  const armed=confirmKey==='party';
  body+=`<div class="composer">${armed?'<div class="warning">Over ₹2,000. No order placed yet. Tap again to confirm.</div>':''}${primary('pplace',(armed?'Confirm again':'Place party order')+' · '+money(p.party.totals.total))}</div>`;
 }else body+=primary('ppreview','Review the combined bill','','primary');
 return body
}
function partyPlacedBody(){
 const s=partyStatusData;
 let body=`<div class="partyTop"><b>Party placed</b><small>${s&&s.party_id?s.party_id:''} · each kitchen has its own status</small></div>`;
 body+=(s&&s.kitchens||[]).map(k=>`<div class="row"><span class="grow"><b>${esc(k.kitchen)}</b><small>${esc(k.order_id)} · ${k.eta_minutes} mins</small></span><span class="accent">${esc(String(k.status).replaceAll('_',' ').toLowerCase())}</span></div>`).join('');
 body+=`<h3>Paid</h3>`+partyBillBlock({totals:s?s.totals:partyState.totals});
 return body
}
// Party suggestions are assembled from a single open kitchen, with one item per guest.
const party={people:4,limit:300,index:0,veg:false};
function partyOptions(){
 const n=party.people, candidates=[];
 for(const r of list.filter(r=>r.open&&![1,11].includes(r.cat))){
  const pool=items(r).filter(d=>(!party.veg||d.veg==='veg')&&!/jeera rice|gulab jamun|fruit custard|rasmalai|chikki/i.test(d.name)).sort((a,b)=>b.rating-a.rating);
  let best=null;
  for(const first of pool){
   for(const second of pool){
    const mix=first.name.split(' (')[0]!==second.name.split(' (')[0];
    const parts=mix?[[first,Math.ceil(n/2)],[second,Math.floor(n/2)]]:[[first,n]];
    const subtotal=parts.reduce((v,[d,q])=>v+d.price*q,0);
    const savings=Math.min(cap(r),Math.round(subtotal*r.deal/100)), total=subtotal-savings+29+Math.round((subtotal-savings)*.05);
    if(total>party.limit*n)continue;
    const score=parts.reduce((v,[d,q])=>v+d.rating*q/n,0)+r.rating+(mix?.6:0);
    if(!best||score>best.score)best={r,parts,total,savings,score};
   }
  }
  if(best)candidates.push(best)
 }
 return candidates.sort((a,b)=>b.score-a.score)
}
// The planner picks the dishes; the kitchen prices them. Every figure below comes
// back from the server's own totals engine for this exact cart, never from
// arithmetic here, so the party total cannot drift from the checkout bill.
function partyBill(pick,bag,q){
 const head=`<div class="row">${art(pick.r.cat)}<span class="grow"><b>${esc(pick.r.name)}</b>${stats(pick.r)}</span></div>`;
 const lines=pick.parts.map(([d,n])=>`<div class="bill"><span><i class="veg ${d.veg}"></i>${n} × ${esc(d.name)}</span><b>${money(d.price*n)}</b></div>`).join('');
 if(!q)return head+lines+`<div class="bill total pending">Party total <span>Checking the live bill…</span></div>`;
 return head+lines
  +(q.off?`<div class="bill green">New Year offer <b>−${money(q.off)}</b></div>`:'')
  +(q.coupon?`<div class="bill green">${esc(q.couponLabel||'Coupon')} <b>−${money(q.coupon)}</b></div>`:'')
  +`<div class="bill">Delivery <b>${money(q.delivery)}</b></div><div class="bill">Taxes <b>${money(q.tax)}</b></div>`
  +`<div class="bill total">Party total <span>${money(q.total)}</span></div><small>About ${money(Math.round(q.total/party.people))} per person · the kitchen's own bill</small>`
}
function quoteParty(pick,bag){
 const key=current.partyKey;
 api.previewCart(Object.keys(bag).map(k=>({dish_id:k,qty:bag[k]}))).then(q=>{
  if(!dialog.open||current.page!=='party'||current.partyKey!==key)return;
  const el=$('#partyBill');if(el)el.innerHTML=partyBill(pick,bag,q);
  const btn=$('[data-go="useParty"]');if(btn)btn.textContent=(amount().n?'Replace cart':'Add party menu')+' · '+money(q.total)
 }).catch(()=>{const el=$('#partyBill .pending span');if(el)el.textContent='Bill unavailable right now'})
}
function partyView(){
 const offers=partyOptions(), pick=offers[party.index%offers.length];
 let body=`<div class="partyTop"><b>One restaurant, ${party.people} guests</b><small>We’ll select one item per guest using your food preferences.</small></div>
 <div class="row"><b>Party size</b><span class="step"><button data-go="headcount" data-id="-1" aria-label="One less guest" ${party.people<=2?'disabled':''}>−</button>${party.people}<button data-go="headcount" data-id="1" aria-label="One more guest" ${party.people>=12?'disabled':''}>+</button></span></div>
 <h3>Budget per person</h3><div class="chips">${[150,200,300,500].map(v=>chip('limit',money(v),v,party.limit===v)).join('')}</div><div class="row"><span>Vegetarian only</span><button role="switch" aria-label="Vegetarian only" aria-checked="${party.veg}" data-go="vegOnly" class="switch"></button></div>`;
 if(!pick)return {body:body+blank('No matching party menu','Try a higher budget or check your food preferences.'),actions:primary('profile','Food preferences')};
 const bag=Object.fromEntries(pick.parts.map(([d,q])=>[d.id,q]));
 current.partyKey=Object.keys(bag).sort().map(k=>k+':'+bag[k]).join(',');
 body+=`<div class="partyResult" id="partyBill">${partyBill(pick,bag,null)}</div>`;
 quoteParty(pick,bag);
 if(offers.length>1)body+=primary('reroll','Try another restaurant','','secondary');
 const full=amount().n>0;
 if(full)body+='<small class="notice">Using this menu will replace your current cart.</small>';
 return {body,actions:primary('useParty',(full?'Replace cart':'Add party menu')+' · '+money(pick.total))}
}
document.addEventListener('keydown',e=>{
 if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!dialog.open&&document.querySelector('#intro').hidden){
  e.preventDefault();openPage('search')
 }
});


api.onRedraw(()=>{if(dialog.open)redraw();else homeGrid()});
api.ready.then(()=>{history=guestLink?[]:api.orders();init();api.loadPopular&&api.loadPopular();api.wallet&&api.wallet(true).catch(()=>{});if(guestLink)visit()});

