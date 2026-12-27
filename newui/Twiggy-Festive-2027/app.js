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
const guestLink=!!invite && /^[a-z0-9]{8,32}$/.test(invite);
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
let list,menus,picks,chat=[],recent=[],query='',stack=[],timer,current,formDraft,lang='EN',msg='',confirmKey='',speaking;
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
 const sorted=list.filter(r=>r.open).sort((a,b)=>b.rating-a.rating);
 picks=[0,2,5,6,1,3,4,7,11,9,8,10].map(cat=>sorted.find(r=>r.cat===cat)).filter(Boolean);
 $('#address').textContent=city;
 $('.city').textContent=city;
 $('#popular').innerHTML=picks.map(card).join('');
 $('#popular').scrollLeft=0;
 homeGrid();sync();requestAnimationFrame(rails)
}
function art(n){return `<span class="food" style="--x:${n%4*100/3}%;--y:${Math.floor(n/4)*50}%"></span>`}
function photo(r){const n=photos[r.cat];return `<span class="plate" style="--x:${n%3*50}%;--y:${Math.floor(n/3)*100/3}%"></span>`}
function stats(r){return `<span class="stats"><i>${icon('rate',18)}</i>${r.rating.toFixed(1)} <em></em> ${r.open?r.eta+'–'+(r.eta+5)+' mins':'Closed'}</span>`}
function card(r){
 return `<article class="card ${r.open?'':'closed'}"><button class="tile" data-go="menu" data-id="${r.id}"><span class="photo">${photo(r)}<span class="offer">${r.open?r.deal+'% off up to ₹'+cap(r):'Closed'}</span></span>
 <span class="cardinfo"><span class="title">${r.name}</span>${stats(r)}<span class="meta">${r.cuisine} · ${band(r)}</span></span></button>
 <button data-go="save" data-id="${r.id}" class="save" aria-label="Save ${r.name}">${icon('heart',25)}</button></article>`
}
function cap(r){return r.deal===60?120:r.deal===50?100:80}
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
 const el=$('#toast');(dialog.open?dialog:document.body).append(el);el.textContent=msg;el.style.display='block';clearTimeout(timer);timer=setTimeout(()=>el.style.display='none',1800)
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
 const desc=mode===true?`<small>${esc(d.r.name)} · ${d.r.eta}–${d.r.eta+5} mins</small>`:'';
 const controls=block?'':!d.r.open?'<small>Closed</small>':spin;
 return `<div class="row"><div class="grow"><b><i class="veg ${d.veg}" aria-label="${d.veg}"></i>${esc(d.name)}</b>${desc}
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
 <h3>Allergens</h3><div class="chips">${allergens.map(t=>chip('avoid',t.replace('_',' '),t,p.avoid.includes(t))).join('')}</div><small>Demo ingredient data. Check with the kitchen before ordering.</small>`
}
function profile(){
 const p=formDraft;
 return [['group','Group order','user'],['orders','Your orders','bag'],['party','Plan a party','stars'],['faves','Saved restaurants','heart']].map(([k,t,i])=>`<button class="row" data-go="${k}">${icon(i,19)}<span class="grow">${t}</span>${icon('next',18)}</button>`).join('')+prefs(p)+`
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
function bill(a){
 return `<h3>Bill details</h3>`+[['Items',money(a.sub)],['New Year offer','−'+money(a.off)],['Delivery',money(a.delivery)],['Taxes',money(a.tax)],['Total',money(a.total)]].map(([k,v],i)=>`<div class="bill ${i===4?'total':i===1?'green':''}">${k}<span>${v}</span></div>`).join('')
}
const destination=()=>state.address+', '+state.city;
function preview(a,cart){
 return `<div class="banner"><b>${esc(a.r.name)}</b>${stats(a.r)}<small>Deliver to ${esc(destination())}</small></div>`+a.ds.map(d=>`<div class="bill"><span>${cart[d.id]} × ${esc(d.name)}</span><b>${money(cart[d.id]*d.price)}</b></div>`).join('')+bill(a)+(a.total>state.budget?`<div class="warning">This is ${money(a.total-state.budget)} above your ${money(state.budget)} budget.</div>`:'')+(a.closing?`<div class="warning">Kitchen closes soon at ${a.r.hours.slice(-5)}.</div>`:'')+`<small>Demo checkout · No payment or delivery.</small>`
}
const stages=['Placed','Accepted','Preparing','Out for delivery','Delivered'];
let history=guestLink?[]:api.orders();
const label=o=>stages[api.stage(o).step]||'Cancelled';
function snapshot(a,cart,group){return JSON.stringify([cart,a.total,destination(),group?.id,group?.version])}
function placeButton(a,cart,group){
 const armed=confirmKey===snapshot(a,cart,group);
 return (armed?'<div class="warning">Over ₹2,000. No order placed yet. Tap again to confirm.</div>':'')+primary(group?'groupPlace':'place',(armed?'Confirm again':'Place order')+' · '+money(a.total))
}
function placeOrder(group){
 if(guestLink)return;
 if(group&&(!refreshRoomForOrder()||group.order))return;
 const cart=group?pooled():state.cart,a=api.quote(cart);
 if(!a.n||a.ds.some(d=>!d.r.open||d.r!==a.r||(!group&&!allowed(d))))return toast('Check the cart before ordering');
 const key=snapshot(a,cart,group);
 if(a.total>2000&&confirmKey!==key){confirmKey=key;redraw();if(current.page==='genie')scrollEnd();return}
 const o=api.place(a,cart,destination(),group?.id);
 confirmKey='';history=api.orders();
 if(group){group.order=o;api.saveRoom(group);delete state.rooms[state.city]}
 else state.cart={};
 sync();recent=[];chat=chat.filter(x=>!x.preview);
 chat.push({text:`Order ${o.id} placed at ${o.name}.`,traces:['Placed the order after confirmation'],track:o.id});
 seen[o.id]=0;stack=[];openPage('track',o.id,true)
}
function ordersView(){
 return history.map(o=>`<button class="row" data-go="track" data-id="${o.id}"><span class="grow"><b>${esc(o.name)} · ${money(o.total)}</b><small>${o.id} · ${new Date(o.start).toLocaleString('en-IN')}</small><small>${o.lines.map(l=>l.qty+' × '+esc(l.name)).join(', ')}</small><b class="accent">${label(o)}</b></span>Track ${icon('next',16)}</button>`).join('')||blank('No orders yet','Orders you place will appear here.')
}
function tracking(o){
 const {step,mins}=api.stage(o);
 return `<div class="partyTop"><small>${o.id} · ${esc(o.name)}</small><b>${label(o)}${step>=0&&step<4?' · '+mins+' min left':''}</b></div>
 <ol class="timeline">${stages.map((s,i)=>`<li class="${step>i?'past':step===i?'now':''}">${s}</li>`).join('')}</ol>
 <small>${esc(o.address)} · ${money(o.total)}</small><div class="note">Demo tracking runs in one minute. Cancellation is available until preparation starts.</div>`+([0,1].includes(step)?primary('cancel','Cancel order',o.id,'secondary'):'')
}
const seen=Object.fromEntries(history.map(o=>[o.id,api.stage(o).step]));
function updateOrders(){
 if(guestLink)return;
 history=api.orders();let changed=false;
 for(const o of history){
  const {step,mins}=api.stage(o);
  if(seen[o.id]===step)continue;
  changed=true;
  chat.push({text:`${o.id} · ${label(o)}${step>=0&&step<4?' · '+mins+' min left':''}`,traces:['Updated order status'],track:o.id});
  seen[o.id]=step
 }
 if(activePage()==='track'){
  const o=history.find(x=>x.id===current.id);
  if(o){const tip=label(o)+api.stage(o).mins;if($('#status').dataset.status!==tip){$('#status').innerHTML=tracking(o);$('#status').dataset.status=tip}}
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
function enterGroup(){
 who=state.user;room=api.room(state.rooms[state.city]);
 if(!room||room.order){
  room=api.createRoom(person(state,who));
  room.kitchen=amount().r?.id||picks[0].id;api.saveRoom(room);state.rooms[state.city]=room.id;sync()
 }else{
  const host=me();Object.assign(host,{name:state.name,diet:state.diet,avoid:[...state.avoid]});
  for(const id in host.cart)if(!allowed(dish(id)))delete host.cart[id];
  host.votes=host.votes.filter(id=>allowed(dish(id)));api.saveRoom(room)
 }
 openPage('group')
}
function visit(){
 room=api.room(invite);
 try{who=sessionStorage.getItem('visitor:'+invite)}catch{}
 openPage(me()?'guest':'join')
}
function join(){
 const name=guestDraft.name.trim();
 if(!name)return toast('Enter your name');
 room=api.room(invite);
 if(!room||room.order)return toast('This group has closed');
 who=api.uid();try{sessionStorage.setItem('visitor:'+invite,who)}catch{}
 room.people.push(person({...guestDraft,name},who));api.saveRoom(room);openPage('guest','',true)
}
function refreshRoomForOrder(){
 const fresh=api.room(room.id);
 if(!fresh||fresh.version!==room.version){pollGroup();toast('Group changed. Review the updated bill.');return false}
 return !fresh.order
}
function pollGroup(){
 if(!room||!['guest','group','groupReview','join'].includes(activePage()))return;
 const fresh=api.room(room.id);
 if(!fresh)return;
 if(fresh.version===room.version){
  if(room.order&&activePage()==='guest'&&$('#groupStatus'))$('#groupStatus').textContent=label(room.order);
  return
 }
 const old=api.quote(pooled()).n;
 room=fresh;confirmKey='';flash=api.quote(pooled()).n>old;
 if(activePage()==='join'&&!room.order)return;
 redraw();if(flash)toast('Someone added to the group cart');flash=false
}
function groupAction(go,id){
 if(!room||!refreshRoomForOrder())return;
 const p=me(),d=dish(id),r=restaurant(room.kitchen);
 if(!p)return;
 if(go==='kitchen'){
  if(!guestLink&&restaurant(id)?.open&&!Object.keys(pooled()).length&&!room.people.some(x=>x.votes.length))room.kitchen=id;
  else return toast('Clear picks and votes before changing kitchens')
 }else if(go==='convert'&&!guestLink){
  for(const x of room.people){
   for(const key of x.votes){
    const item=dish(key);
    if(item?.r===r&&allowed(item,x.diet,x.avoid))x.cart[key]=Math.max(x.cart[key]||0,1)
   }
   x.votes=[]
  }
 }else if(go==='rename'){
  const name=$('#rename').value.trim();if(!name)return toast('Enter a name');
  p.name=name;current.renaming=false
 }else{
  if(!d||d.r!==r||!allowed(d,p.diet,p.avoid)||!r.open)return;
  if(go==='vote')p.votes=p.votes.includes(id)?p.votes.filter(k=>k!==id):[...p.votes,id];
  else{p.cart[id]=(p.cart[id]||0)+(go==='gplus'?1:-1);if(p.cart[id]<1)delete p.cart[id]}
 }
 api.saveRoom(room);redraw();if(go==='convert')toast('Voted dishes added to each voter’s cart')
}
function groupView(){
 const p=me(),bag=pooled(),a=api.quote(bag),r=restaurant(room.kitchen),ds=allDishes(r),tally=ds.filter(d=>votes(d.id)).sort((a,b)=>votes(b.id)-votes(a.id));
 const url=new URL(location.href);url.search='?group='+room.id;url.hash='';
 const status=room.order?label(room.order):'Live';
 const people=room.people,avatars=people.map(x=>`<span title="${esc(x.name)}">${esc(x.name[0].toUpperCase())}</span>`).join('');
 let body=`<div class="partyTop"><b><span id="groupStatus">${status}</span> · ${esc(r.name)}</b><div class="avatars">${avatars}</div>${people.length} ${people.length===1?'person':'people'} · ${a.n} item${a.n===1?'':'s'} · ${room.city}</div>`;
 if(!room.order&&!guestLink)body+=`<h3>Invite your friends</h3><div class="link"><input aria-label="Invite link" id="invite" readonly value="${esc(url.href)}">${primary('copy','Copy','','accent')}<a href="https://wa.me/?text=${encodeURIComponent('Join my Twiggy group order '+url.href)}" target="_blank" rel="noopener noreferrer">WhatsApp</a></div><div class="note">Demo sync works in tabs of this browser. <a href="${esc(url.href)}" target="_blank" rel="noopener">Open guest view</a></div>
 <label class="entry">Group kitchen<select id="kitchen" ${a.n||tally.length?'disabled':''}>${list.filter(k=>k.open).map(k=>`<option value="${k.id}" ${k===r?'selected':''}>${k.name} · ${k.cuisine}</option>`).join('')}</select></label><small>Clear picks and votes to switch kitchens.</small>`;
 if(guestLink)body+=`<div class="note">Only the host can place this order.${room.order?'':' '+primary('renaming','Rename','','accent')}</div>`+(current.renaming?`<label class="entry">Your name<input id="rename" maxlength="42" value="${esc(current.renameText??p.name)}"></label>`+primary('rename','Save name','','accent'):'');
 body+='<h3>Who’s in</h3>'+people.map(x=>`<div class="row"><span class="grow"><b>${esc(x.name)}${x===p?' · You':''}${x.id===room.host?' · Host':''}</b><small>${x.diet} · ${x.avoid.length?'Avoids '+x.avoid.join(', ').replaceAll('_',' '):'No allergens listed'}</small></span></div>`).join('');
 let cum=0,bodyShare=0;
 body+='<h3>Everyone’s picks</h3>'+people.map(x=>{
  const sub=api.quote(x.cart).sub;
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
setInterval(()=>{updateOrders();pollGroup()},1000);


function scrollEnd(){const el=$('.content');el.scrollTop=el.scrollHeight}
function messages(){
 const a=amount();
 return chat.map(m=>`${m.q?`<div class="bubble me">${esc(m.q)}</div>`:''}${(m.traces||[]).map(t=>`<div class="trace">${icon('check',15)} ${esc(t)}</div>`).join('')}${m.text?`<div class="bubble">${esc(m.text)}</div>`:''}${(m.matches||[]).map(d=>line(d,true)).join('')}${m.preview&&a.n?`<section class="preview"><h3>Order preview</h3>${preview(a,state.cart)}${placeButton(a,state.cart)}</section>`:''}${m.track?chip('track','Track order',m.track):''}`).join('')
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
 <small>${state.city} · ${time} · ${api.weather(state.city)} (sample)</small>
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
function ask(q){
 q=q.trim();if(!q)return;
 msg='';const a=amount();
 if(/^(yes|confirm|हाँ|हां)$/i.test(q)&&chat.at(-1)?.preview&&a.n)return placeOrder();
 if(/review|preview|checkout|place order|कार्ट/i.test(q))return chatPreview(q);
 if(/track|status/i.test(q)){
  const o=history[0];chat.push({q,text:o?o.id+' · '+label(o):'No orders yet.',track:o?.id,traces:['Checked your recent orders']});return render()
 }
 const m=api.reply(q,{menus,recent,a});
 if(m.preview)return chatPreview(q);
 if(m.matches)recent=m.matches;
 if(m.add||m.set){
  const d=dish(m.add||m.set);
  if(!d||!d.r.open||!allowed(d))return toast('That dish is unavailable');
  if(a.r&&a.r!==d.r)return openPage('switch',d.id);
  state.cart[d.id]=(m.set?0:state.cart[d.id]||0)+m.qty;
  sync();chat.push({q,text:'Updated '+d.name+'.',traces:['Updated the cart quantity']});return chatPreview()
 }
 if(lang==='हिं'&&m.matches)m.text='ये आपके लिए कुछ सुझाव हैं।';
 chat.push(m);render()
}
function changeCart(go,id){
 const d=dish(id);if(!d||!d.r.open||!allowed(d))return;
 if(go==='replace')state.cart={};
 if(amount().r&&amount().r!==d.r)return openPage('switch',id);
 state.cart[id]=(state.cart[id]||0)+(go==='minus'?-1:1);
 if(go==='remove'||state.cart[id]<=0)delete state.cart[id];
 confirmKey='';sync();chat.forEach(x=>x.preview=false);
 if(go==='replace')back();
 if(current.page==='genie'){
  chat.push({text:`${d.name} · ${state.cart[id]||0} in your cart`,traces:['Updated your cart']});
  chatPreview()
 }else redraw()
}
async function music(){
 const player=$('audio');player.volume=.45;
 try{if(player.paused)await player.play();else player.pause()}catch{return toast('Audio playback is unavailable')}
 $('#music').setAttribute('aria-pressed',!player.paused);$('#music span').textContent=player.paused?'Music off':'Music on'
}

function render(scroll){
 const {page,id}=current;
 let title,body,actions='',a=amount(),r,ds;
 switch(page){
 case 'party':{
  title='Plan a party';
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
  body='<div class="reveal"><i class="luckyStar"></i><h3>'+pick.name+'</h3><p>'+pick.r.name+' · '+pick.r.deal+'% off up to ₹'+cap(pick.r)+'</p></div>'+line(pick,true)+primary('menu','View restaurant menu',pick.r.id,'secondary');
  if(a.n)body+='<br><br>'+cartButton();
  actions=primary('another','Pick another dish');
  break;
 }
 case 'menu':
  r=restaurant(id);title=r.name;ds=allDishes(r);
  body=`<div class="row"><span class="photo">${photo(r)}</span><div class="grow">${stats(r)}<small>${r.cuisine} · ${state.city} · ${band(r)}</small></div><button class="heartbtn ${state.saved.includes(id)?'accent':''}" aria-label="Save restaurant" data-go="save" data-id="${id}">${icon('heart')}</button></div>
  ${r.open?`<div class="good">Open · ${r.hours}</div><div class="banner accent">${icon('deal',20)} <strong>${r.deal}% off up to ₹${cap(r)}</strong><small>New Year offer applied automatically</small></div>`:`<div class="banner">Closed for orders · ${r.hours}</div>`}
  <h3>Menu</h3>`+(ds.map(d=>line(d)).join('')||noMatch());
  actions=cartButton();break;
 case 'switch':
  title='Start a new cart?';
  body=`<div class="banner"><h3>One restaurant per order</h3><p>Replace your items from ${a.r.name} with ${dish(id).name} from ${dish(id).r.name}?</p></div>`+primary('replace','Replace cart',id)+'<br><br>'+primary('back','Keep my cart','','secondary');break;

 case 'profile':title='Your profile';body=profile();actions=primary('saveProfile','Save profile');break;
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
 title='Review order';body=a.n?preview(a,state.cart):blank('Your cart is empty','Add something first.');
 actions=a.n?`<div class="composer">${placeButton(a,state.cart)}</div>`:'';break;
 case 'orders':title='Your orders';body=ordersView();break;
 case 'track':
 title='Track order';body=`<div id="status">${tracking(history.find(x=>x.id===id))}</div>`;actions=primary('home','Back home');break;
 case 'genie':title='Ask Genie';({body,actions}=chatView(a));break;
 case 'join':
 title='Join group order';body=!room?blank('Group unavailable','For this demo, open the invitation in another tab of the host’s browser.'):room.order?blank('This group has checked out','Ask the host for a new invitation.'):`<div class="partyTop"><b>${esc(room.people[0].name)}’s group</b><small>${room.city} · ${esc(restaurant(room.kitchen).name)}</small></div>`+prefs(guestDraft);
 actions=room&&!room.order?primary('joinNow','Join group'):'';break;
 case 'group':case 'guest':
 title=guestLink?'Your group':'Group order';({body,actions}=groupView());break;
 case 'groupReview':{
 title='Review group order';const bag=pooled(),groupBill=api.quote(bag);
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
 case 'plus':case 'minus':case 'replace':case 'remove':return changeCart(go,id);
 case 'place':return placeOrder();
 case 'cancel':{
  if(!api.cancel(id))return toast('Preparation has already started');
  const order=history.find(o=>o.id===id);
  if(order.groupId){const g=api.room(order.groupId);g.order.cancelled=true;api.saveRoom(g)}
  updateOrders();return redraw()
 }
 case 'group':return enterGroup();
 case 'joinNow':return join();
 case 'renaming':current.renaming=!current.renaming;return redraw();
 case 'rename':case 'gplus':case 'gminus':case 'vote':case 'convert':return groupAction(go,id);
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
function partyView(){
 const offers=partyOptions(), pick=offers[party.index%offers.length];
 let body=`<div class="partyTop"><b>One restaurant, ${party.people} guests</b><small>We’ll select one item per guest using your food preferences.</small></div>
 <div class="row"><b>Party size</b><span class="step"><button data-go="headcount" data-id="-1" aria-label="One less guest" ${party.people<=2?'disabled':''}>−</button>${party.people}<button data-go="headcount" data-id="1" aria-label="One more guest" ${party.people>=12?'disabled':''}>+</button></span></div>
 <h3>Budget per person</h3><div class="chips">${[150,200,300,500].map(v=>chip('limit',money(v),v,party.limit===v)).join('')}</div><div class="row"><span>Vegetarian only</span><button role="switch" aria-label="Vegetarian only" aria-checked="${party.veg}" data-go="vegOnly" class="switch"></button></div>`;
 if(!pick)return {body:body+blank('No matching party menu','Try a higher budget or check your food preferences.'),actions:primary('profile','Food preferences')};
 body+=`<div class="partyResult"><div class="row">${art(pick.r.cat)}<span class="grow"><b>${pick.r.name}</b>${stats(pick.r)}</span></div>${pick.parts.map(([d,q])=>`<div class="bill"><span><i class="veg ${d.veg}"></i>${q} × ${d.name}</span><b>${money(d.price*q)}</b></div>`).join('')}<div class="bill green">New Year savings <b>−${money(pick.savings)}</b></div><div class="bill total">Party total <span>${money(pick.total)}</span></div><small>About ${money(Math.round(pick.total/party.people))} per person</small></div>`;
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


init();if(guestLink)visit();

