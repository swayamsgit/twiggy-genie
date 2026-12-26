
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
const cities={Bengaluru:'Koramangala',Mumbai:'Bandra West',Delhi:'Hauz Khas',Hyderabad:'Banjara Hills',Pune:'Koregaon Park',Chennai:'Adyar'};
const categories=['Biryani','Cakes','Pizza','Chinese','South Indian','Burgers','North Indian','Momos','Healthy','Street Food','Seafood','Desserts'];
const photos=[0,2,1,4,5,7,3,10,6,8,9,11];
const specials=[
 ['Dum & Spice',0,4.7,25,['Hyderabadi Chicken Biryani',289,'nonveg',4],['Paneer Dum Biryani',249,'veg',3],['Veg Biryani',199,'veg',2],['Egg Biryani',219,'egg',3]],
 ['Oven Story Pizza',2,4.5,20,['Classic Margherita Pizza',229,'veg',1],['Spicy Paneer Pizza',279,'veg',4],['Pepper Chicken Pizza',329,'nonveg',3]],
 ['The Cake Studio',1,4.8,15,['Christmas Chocolate Cake',299,'egg',1],['Eggless Plum Cake',349,'veg',1],['Red Velvet Slice',179,'egg',1]],
 ['The Burger Club',5,4.4,20,['Classic Veg Burger',169,'veg',2],['Crispy Chicken Burger',199,'nonveg',2],['Spicy Paneer Burger',189,'veg',4]],
 ['Momo Station',7,4.6,25,['Steamed Veg Momos',149,'veg',2],['Chicken Momos',199,'nonveg',3],['Chilli Paneer Momos',189,'veg',4]],
 ['Green Fork',8,4.5,20,['Quinoa Salad',199,'veg',1],['Paneer Tikka Salad',239,'veg',3],['Grilled Chicken Bowl',279,'nonveg',2]],
 ['The Coastal Kitchen',10,4.3,30,['Masala Fish Fry',289,'nonveg',4],['Fish Curry Rice',319,'nonveg',3]],
 ['Chaat Bazaar',9,4.4,20,['Pani Puri',109,'veg',3],['Pav Bhaji',149,'veg',3]],
 ['Cocoa & Cream',11,4.6,20,['Chocolate Brownie',189,'egg',1],['Gulab Jamun',99,'veg',1]],
 ['Wok Express',3,4.4,25,['Veg Hakka Noodles',209,'veg',3],['Chilli Paneer',229,'veg',4]],
 ['Dosa Street',4,4.5,20,['Masala Dosa',139,'veg',2],['Idli Sambar',99,'veg',1]],
 ['Delhi Kitchen',6,4.5,25,['Paneer Butter Masala',249,'veg',2],['Butter Chicken',289,'nonveg',3]]
];
const state={city:'Bengaluru',saved:[],cart:{},diet:'All',avoid:[]};
try{Object.assign(state,JSON.parse(localStorage.getItem('twiggy-holiday-v1')))}catch{}
function sync(){
 try{localStorage.setItem('twiggy-holiday-v1',JSON.stringify(state))}catch{}
 const n=Object.values(state.cart).reduce((a,b)=>a+b,0);
 $$('.counter').forEach(x=>x.textContent=n||'');
 $$('.save').forEach(x=>{const on=state.saved.includes(x.dataset.id);x.classList.toggle('loved',on);x.setAttribute('aria-pressed',on)});
}
let list, menus, picks, filters=new Set(), chat=[], recent=[], query='', stack=[], timer, current;
function init(){
 const city=state.city;
 list=catalog.filter(r=>r.city===city).map((r,i)=>({...r,eta:15+5*((i*3+1)%6),cat:categories.indexOf(r.cuisine),deal:[50,20,40,60,30][i%5]}));
 if(!window.LIVE_MODE) specials.forEach(([name,cat,rating,eta,...items],i)=>{
  if(list.some(r=>r.open&&r.cat===cat))return;
  const id=city[0]+city[1]+i;
  list.push({name,id,city,rating,eta,cat,open:true,cuisine:categories[cat],deal:[60,50,40,50,30][i%5],menu:items.map(([name,p,v,s],j)=>[id+'-'+j,name,p,v,false,s,[...(cat===0?[]:['gluten']),'dairy',...(v==='egg'?['egg']:[]),...(cat===1?['tree_nut']:[])],eta-6,rating])})
 });
 menus=list.flatMap(r=>r.menu.map(([id,name,price,veg,jain,spice,allergens,prep,rating])=>({id,name,price,veg,jain,spice,allergens,prep,rating,r})));
 const sorted=list.filter(r=>r.open).sort((a,b)=>b.rating-a.rating);
 picks=[0,2,1,6,3,5,4,7,11,9,8,10].map(cat=>sorted.find(r=>r.cat===cat)).filter(Boolean);
 $('#address').textContent=cities[city]+', '+city;
 $('.city').textContent=city;
 $('#popular').innerHTML=picks.map(card).join('');
 $('#popular').scrollLeft=0;
 showGrid();sync();requestAnimationFrame(rails)
}
function art(n){return `<span class="food" style="--x:${n%4*100/3}%;--y:${Math.floor(n/4)*50}%"></span>`}
function photo(r){const n=photos[r.cat];return `<span class="plate" style="--x:${n%3*50}%;--y:${Math.floor(n/3)*100/3}%"></span>`}
function stats(r){return `<span class="stats"><i>${icon('rate',18)}</i>${r.rating.toFixed(1)} <em></em> ${r.open?r.eta+'–'+(r.eta+5)+' mins':'Closed'}</span>`}
function card(r){
 return `<article class="card ${r.open?'':'closed'}"><button class="tile" data-go="menu" data-id="${r.id}"><span class="photo">${photo(r)}<span class="offer">${r.open?r.deal+'% OFF UP TO ₹'+cap(r):'Closed'}</span></span>
 <span class="cardinfo"><span class="title">${r.name}</span>${stats(r)}<span class="meta">${r.cuisine} · ${cities[r.city]}</span></span></button>
 <button data-go="save" data-id="${r.id}" class="save" aria-label="Save ${r.name}">${icon('heart',25)}</button></article>`
}
function cap(r){return r.deal===60?120:r.deal===50?100:80}
const blank=(title,text)=>`<div class="blank">${icon('search',29)}<h3>${title}</h3><p>${text}</p></div>`;
function allowed(d,diet=state.diet,avoid=state.avoid){
 return (diet==='All'||diet==='Veg'&&d.veg==='veg'||diet==='Jain'&&d.veg==='veg'&&d.jain||diet==='Non-veg'&&d.veg==='nonveg')&&!d.allergens.some(a=>avoid.includes(a))
}
function items(r){return menus.filter(d=>d.r===r&&allowed(d))}
function showGrid(){
 const opts=['Open now','Ratings 4.0+','Under 30 mins','Veg options','Under ₹250','50% off or more'];
 $('#filters').innerHTML=opts.map((o,i)=>`<button data-go="filter" data-id="${i}" class="chip ${filters.has(i)?'active':''}" aria-pressed="${filters.has(i)}">${o}</button>`).join('')+(filters.size?'<button class="accent" data-go="reset">Clear</button>':'');
 const grid=list.filter(r=>(!filters.has(0)||r.open)&&(!filters.has(1)||r.rating>=4)&&(!filters.has(2)||r.eta<30)&&(!filters.has(5)||r.deal>=50)&&items(r).some(d=>(!filters.has(3)||d.veg==='veg')&&(!filters.has(4)||d.price<250))).sort((a,b)=>b.open-a.open||b.rating-a.rating);
 $('#results').innerHTML=grid.map(card).join('')||blank('No matching restaurants','Try changing your filters or food preferences.');sync()
}
$('#categories').innerHTML=[0,1,2,5,4,3,6,7,8,9,10,11].map(n=>`<button data-go="category" data-id="${n}" class="cat">${art(n)}${categories[n]}</button>`).join('');
$$('.controls').forEach((c,i)=>c.innerHTML=['prev','next'].map((k,j)=>`<button aria-label="${j?'Next':'Previous'} ${i?'restaurants':'categories'}" data-go="${k}">${icon(k,19)}</button>`).join(''));
function rails(){
 $$('.railcontent').forEach(el=>{
 const [back,next]=el.closest('section').querySelectorAll('.controls button');
 back.disabled=el.scrollLeft<2;next.disabled=el.scrollLeft+el.clientWidth>=el.scrollWidth-2;
 })
}
$$('.railcontent').forEach(el=>el.addEventListener('scroll',rails));window.addEventListener('resize',rails);
$('#snow').innerHTML=Array.from({length:48},(_,i)=>`<span style="--x:${(i*37)%100}%;--w:${1.5+(i*17)%4}px;--d:-${(i*5.5)%11.8}s;--s:${6+i%8}s"></span>`).join('');
window.bootLocal=init;if(!window.LIVE_MODE)init();


const restaurant=id=>list.find(r=>r.id===id), dish=id=>menus.find(d=>d.id===id);
const cartItems=()=>Object.keys(state.cart).map(dish).filter(Boolean);
const money=v=>'₹'+v.toLocaleString('en-IN');
const amount=()=>{
 const ds=cartItems(),n=ds.reduce((a,d)=>a+state.cart[d.id],0),sub=ds.reduce((a,d)=>a+d.price*state.cart[d.id],0),r=ds[0]?.r;
 const off=r?Math.min(cap(r),Math.round(sub*r.deal/100)):0;
 return {ds,n,sub,r,off,total:sub-off}
};
const primary=(action,text,id='',cls='primary')=>`<button class="${cls}" data-go="${action}" data-id="${esc(id)}">${text}</button>`;
const cartButton=()=>{const a=amount();return a.n?primary('cart',`${icon('bag',19)} View cart · ${a.n} item${a.n===1?'':'s'} · ${money(a.total)}`):''};
const chip=(action,label,id,on=false)=>primary(action,esc(label),id,'chip'+(on?' active':''));
const rowR=(r,offer=false)=>`<button class="row" data-go="menu" data-id="${r.id}"><span class="photo">${photo(r)}</span><span class="grow"><b>${r.name}</b>${stats(r)}<small ${offer?'class="accent"':''}>${offer?r.deal+'% off up to ₹'+cap(r):r.cuisine}</small></span>${icon('next',17)}</button>`;
const rows=(rs,offer=false)=>rs.map(r=>rowR(r,offer)).join('')||blank('Nothing here yet','Try a different category or adjust your preferences.');
function line(d,source=false){
 const n=state.cart[d.id]||0;
 return `<div class="row"><div class="grow"><b><i class="veg ${d.veg}" aria-label="${d.veg}"></i>${d.name}</b>
 ${source?`<small>${d.r.name} · ${d.r.eta}–${d.r.eta+5} mins</small>`:''}<span>₹${d.price}</span>
 <small>${d.jain?'Jain · ':''}${d.spice>=4?'Spicy · ':''}${d.allergens.length?'Contains '+d.allergens.join(', ').replaceAll('_',' '):'No allergens listed'}</small></div>
 ${d.r.open?`<span class="step">${n?`<button aria-label="Remove one ${d.name}" data-go="minus" data-id="${d.id}">−</button>${n}<button aria-label="Add one ${d.name}" data-go="plus" data-id="${d.id}">+</button>`:`<button class="add" data-go="plus" data-id="${d.id}" aria-label="Add ${d.name}">ADD</button>`}</span>`:'Closed'}</div>`
}
const noMatch=()=>blank('No matching dishes','Try another search or change your food preferences.')+primary('profile','Food preferences','','secondary');
function searchBody(){
 const q=query.toLowerCase().trim();
 if(!q)return `<h3>Popular searches</h3><div class="chips">${categories.slice(0,8).map(name=>chip('term',name,name)).join('')}</div><h3>Top picks in ${state.city}</h3>${rows(picks.slice(0,5))}`;
 const rs=list.filter(r=>(r.name+' '+r.cuisine).toLowerCase().includes(q)&&items(r).length);
 const ds=menus.filter(d=>d.r.open&&allowed(d)&&d.name.toLowerCase().includes(q)).sort((a,b)=>b.rating-a.rating);
 return (rs.length?`<h3>Restaurants</h3>${rows(rs)}`:'')+(ds.length?`<h3>Dishes</h3>${ds.map(d=>line(d,true)).join('')}`:'')||noMatch()
}
function toast(msg){
 const el=$('#toast');el.textContent=msg;el.style.display='block';clearTimeout(timer);timer=setTimeout(()=>el.style.display='none',1800)
}
function openPage(page,id,replace=false){
 if(!dialog.open)stack=[];
 else if(!replace&&current)stack.push({...current,scroll:$('.content').scrollTop});
 current={page,id};render();
}
function back(){
 if(!stack.length){dialog.close();return}
 current=stack.pop();render(current.scroll)
}
function redraw(){render($('.content')?.scrollTop||0)}
function render(scroll){
 const {page,id}=current;
 let title,body,actions='',a=amount(),r,ds;
 switch(page){
 case 'location':
  title='Delivery location';
  body='<h3>Choose your city</h3>'+Object.entries(cities).map(([city,area])=>`<button data-go="city" data-id="${city}" class="row ${city===state.city?'active':''}">${icon('pin',23)}<span class="grow"><b>${area}</b><small>${city}</small></span>${city===state.city?icon('check'):''}</button>`).join('')+(a.n?'<div class="banner">Changing cities will clear your cart.</div>':'');
  break;
 case 'profile':
  title='Your profile';
  body=`<button class="row" data-go="location">${icon('pin')}<span class="grow"><b>Home</b><small>${cities[state.city]}, ${state.city}</small></span>${icon('next',18)}</button><button class="row" data-go="faves">${icon('heart')}<span class="grow">Saved restaurants</span>${icon('next',18)}</button>
  <h3>Food preferences</h3><div class="chips">${['All','Veg','Non-veg','Jain'].map(t=>chip('diet',t,t,state.diet===t)).join('')}</div>
  <h3>Ingredients to avoid</h3><div class="chips">${['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'].map(t=>chip('avoid',t.replace('_',' '),t,state.avoid.includes(t))).join('')}</div>
  <div class="banner"><small>Preferences filter menus and remove incompatible items from this demo cart. Ingredient information is illustrative.</small></div>`;
  actions=primary('back','Done');break;
 case 'faves':
  title='Saved restaurants';
  const saved=list.filter(r=>state.saved.includes(r.id));
  body=saved.length?`<h3>${state.city}</h3>`+rows(saved):blank('No favourites in '+state.city,'Tap the heart on a restaurant to save it here.');break;
 case 'category':
  title=categories[id];
  const group=list.filter(r=>r.cat===Number(id)&&items(r).length).sort((a,b)=>b.open-a.open||b.rating-a.rating);
  ds=menus.filter(d=>group.includes(d.r)&&d.r.open&&allowed(d)).sort((a,b)=>b.rating-a.rating).slice(0,8);
  body=`<div class="row">${art(id)}<div class="grow"><b>${title} in ${state.city}</b><small>${group.length} restaurant${group.length===1?'':'s'}</small></div></div>`+(group.length?rows(group):noMatch())+(ds.length?'<h3>Recommended dishes</h3>'+ds.map(d=>line(d,true)).join(''):'');actions=cartButton();break;
 case 'search':
  title='Search';
  body=`<label class="field">${icon('search',20)}<input id="lookup" type="search" placeholder="Search restaurants or dishes" aria-label="Search restaurants or dishes" value="${esc(query)}"></label><div id="lookupResults">${searchBody()}</div>`;actions=cartButton();break;
 case 'offers':
  title='Festive picks';
  body=`<div class="banner"><span class="accent">${icon('gift')} </span><h3>Tonight’s best</h3><p>The kitchens near you with the strongest ratings and the quickest ovens.</p></div>`+rows(list.filter(r=>r.open&&items(r).length).sort((a,b)=>b.rating-a.rating||a.eta-b.eta));break;
 case 'surprise':{
  title='Santa’s secret pick';
  const candidate=dish(id);
  if(!candidate||!allowed(candidate)){
   const pool=menus.filter(d=>d.r.open&&allowed(d)).sort((x,y)=>y.rating-x.rating).slice(0,40);
   if(!pool.length){body=noMatch();break}
   current.id=pool[Math.floor(Math.random()*pool.length)].id;
  }
  const pick=dish(current.id);
  body='<div class="reveal"><i class="toy gift"></i><h3>'+pick.name+'</h3><p>'+pick.r.name+' · '+pick.r.deal+'% off up to ₹'+cap(pick.r)+'</p></div>'+line(pick,true)+primary('menu','View restaurant menu',pick.r.id,'secondary');
  if(a.n)body+='<br><br>'+cartButton();
  actions=primary('another','Pick another dish');
  break;
 }
 case 'menu':
  r=restaurant(id);title=r.name;ds=items(r);
  body=`<div class="row"><span class="photo">${photo(r)}</span><div class="grow">${stats(r)}<small>${r.cuisine} · ${state.city}</small></div><button class="heartbtn ${state.saved.includes(id)?'accent':''}" aria-label="Save restaurant" data-go="save" data-id="${id}">${icon('heart')}</button></div>
  ${r.open?`<div class="banner accent">${icon('deal',20)} <strong>${r.deal}% off up to ₹${cap(r)}</strong><small>Christmas offer applied automatically</small></div>`:'<div class="banner">Closed for orders</div>'}
  <h3>Menu</h3>`+(ds.map(d=>line(d)).join('')||noMatch());
  actions=cartButton();break;
 case 'switch':
  title='Start a new cart?';
  body=`<div class="banner"><h3>One restaurant per order</h3><p>Replace your items from ${a.r.name} with ${dish(id).name} from ${dish(id).r.name}?</p></div>`+primary('replace','Replace cart',id)+'<br><br>'+primary('back','Keep my cart','','secondary');break;
 case 'cart':case 'review':
  title=page==='cart'?'Your cart':'Review order';
  if(!a.n){body=blank('Your cart is empty','Choose something delicious to start your order.');actions=primary('close','Browse restaurants');break}
  body=`<div class="banner"><b>${a.r.name}</b>${stats(a.r)}<small>Home · ${cities[state.city]}, ${state.city}</small></div>
  ${a.ds.map(d=>line(d)).join('')}<button class="accent" data-go="menu" data-id="${a.r.id}">+ Add more items</button>
  <h3>Bill details</h3><div class="bill">Item total <span>${money(a.sub)}</span></div>
  <div class="bill green">Christmas offer <span>−${money(a.off)}</span></div><div class="bill">Delivery <span class="green">Free</span></div>
  <div class="bill total">To pay <span>${money(a.total)}</span></div><small>Demo only. No payment or delivery will take place.</small>`;
  actions=page==='cart'?primary('review','Review order · '+money(a.total)):primary('confirm','Confirm demo order · '+money(a.total));break;
 case 'done':
  title='Order confirmed';
  body=`<div class="chatintro"><i>${icon('check',32)}</i><h3>Your festive feast is in!</h3><p>${esc(id)}</p><div class="banner">This was a simulated order. No real order was placed.</div></div>`;actions=primary('close','Back to home');break;
 case 'genie':
  title='Twiggy Genie';
  body=`<div class="chatintro"><i>${icon('stars',32)}</i><h3>What are you craving?</h3><p>Tell me your budget, favourite dish or spice level.</p><small>Live kitchen · ${state.city}</small></div><div class="chips">${['Spicy veg under ₹300','Christmas cake','Pizza under ₹300','Something sweet'].map(q=>chip('ask',q,q)).join('')}</div><div id="messages" aria-live="polite">${chat.map(m=>`${m.q?`<div class="bubble me">${esc(m.q)}</div>`:''}<div class="bubble">${esc(m.text)}</div>${m.matches?`<details><summary>Menu search · ${m.matches.length} picks</summary>Filtered local menus by price, availability and preferences.</details>${m.matches.map(d=>line(d,true)).join('')}`:''}`).join('')}</div>`;
  actions=`<div style="width:100%">${a.n?cartButton()+'<div style="height:12px"></div>':''}<form class="field" id="ask"><input aria-label="Message Genie" maxlength="200" placeholder="Ask Genie…" autocomplete="off" required><button class="send" aria-label="Send message">${icon('send',21)}</button></form></div>`;break;
 }
 dialog.innerHTML=`<div class="bar">${stack.length?`<button class="round" aria-label="Back" data-go="back">${icon('prev',18)}</button>`:''}<h2 id="title">${title}</h2><button class="round" data-go="close" aria-label="Close">${icon('close',19)}</button></div><div class="content">${body}</div>${actions?`<div class="bottom">${actions}</div>`:''}`;
 if(!dialog.open)dialog.showModal();
 if(scroll==null)dialog.querySelector('.bar button').focus({preventScroll:true});
 if(scroll==null&&page==='search')$('#lookup').focus();
 else if(scroll==null&&page==='genie'&&window.innerWidth>740)$('#ask input').focus();
 $('.content').scrollTop=scroll??(page==='genie'&&chat.length?$('.content').scrollHeight:0);
}


function ask(q){
 q=q.trim();if(!q)return;
 const s=q.toLowerCase(),a=amount(),m={q};
 const budget=+(s.match(/(?:under|below|within|budget|less than|up to|₹)\s*(?:₹|rs\.?)?\s*(\d+)/)?.[1]||Infinity);
 const diet=/jain/.test(s)?'Jain':/non[ -]?veg/.test(s)?'Non-veg':/\bveg(etarian)?\b/.test(s)?'Veg':'All';
 const avoid=['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'].filter(t=>s.includes(t.replace('_',' '))&&/(without|allerg|no |free|avoid)/.test(s));
 const maxTime=+(s.match(/(\d+)\s*min/)?.[1]||Infinity);
 const terms=s.match(/\b(paneer|chicken|biryani|dosa|pizza|momo|burger|brownie|cake|dessert|chocolate|salad|noodle|rice|chaat|sweet|chinese|fish|idli|dal|roll|south indian|north indian|healthy|veg manchurian|seafood|prawn|mutton|paratha|pav|chole|rasmalai|gulab jamun|puri)s?\b/g)||[];
 if(/\b(cart|checkout|place order|order now)\b/.test(s)&&!s.includes('add')){
  if(a.n)return openPage('cart');
  m.text='Your cart is empty. Try asking for a dish first.'
 }else if(/make (it|that) (two|2)|double it/.test(s)&&a.n){
  const d=a.ds.at(-1);state.cart[d.id]=2;sync();m.text='Your cart now has 2 × '+d.name+'. Review it before confirming.'
 }else if(/^(add|i.ll take|make it)/.test(s)&&recent.length&&(!terms.length||/first|second|third/.test(s))){
  const d=recent[/second/.test(s)?1:/third/.test(s)?2:0];
  if(!d)m.text='Which dish would you like?';
  else if(a.r&&a.r!==d.r)return openPage('switch',d.id);
  else{state.cart[d.id]=(state.cart[d.id]||0)+(/\b(two|2)\b/.test(s)?2:1);sync();m.text='Added '+d.name+'. You can adjust the quantity in your cart.'}
 }else if(!terms.length&&budget===Infinity&&diet==='All'&&!/spicy|mild|surprise|food|hungry|less spicy|dinner|lunch/.test(s)){
  m.text='Which dish or budget should I look for? Try “paneer under ₹300”.'
 }else{
  const mild=/less spicy|not spicy|mild/.test(s);
  const used=new Set();
  recent=menus.filter(d=>{
   const label=(d.name+' '+d.r.cuisine).toLowerCase();
   return d.r.open&&allowed(d)&&allowed(d,diet,avoid)&&d.price<=budget&&d.r.eta+5<=maxTime&&(mild?d.spice<=2:!s.includes('spicy')||d.spice>=4)&&terms.every(t=>t.startsWith('sweet')?[1,11].includes(d.r.cat):label.includes(t==='chinese'?t:t.replace(/s$/,'')))
  }).sort((a,b)=>b.rating-a.rating||a.price-b.price).filter(d=>{const key=d.name.split(' (')[0];if(used.has(key))return false;used.add(key);return true}).slice(0,3);
  m.text=recent.length?'Here are my picks. Tap ADD to put a dish in your cart.':'I couldn’t find a match. Would you like to try a different dish or budget?';
  if(recent.length)m.matches=recent
 }
 chat.push(m);render()
}
function refreshPreferences(){
 for(const d of cartItems())if(!allowed(d))delete state.cart[d.id];
 chat=[];recent=[];showGrid();redraw()
}
document.addEventListener('input',e=>{if(e.target.id==='lookup'){query=e.target.value;$('#lookupResults').innerHTML=searchBody()}});
document.addEventListener('submit',e=>{if(e.target.id==='ask'){e.preventDefault();ask($('#ask input').value)}});
document.addEventListener('click',e=>{
 const btn=e.target.closest('button');
 if(!btn){if(e.target===dialog&&e.clientX<dialog.getBoundingClientRect().left)dialog.close();return}
 const {go,id}=btn.dataset;
 if(!go)return;
 switch(go){
 case 'home':window.scrollTo(0,0);break;
 case 'back':back();break;
 case 'close':dialog.close();break;
 case 'search':query='';openPage(go);break;
 case 'term':query=id;render();break;
 case 'ask':ask(id);break;
 case 'another':{
  const pool=menus.filter(d=>d.r.open&&allowed(d)&&d.name!==dish(current.id).name).sort((x,y)=>y.rating-x.rating).slice(0,40);
  if(pool.length)openPage('surprise',pool[Math.floor(Math.random()*pool.length)].id,true);
  else openPage('profile');
  break;
 }
 case 'next':case 'prev':{
  const rail=btn.closest('.rail').querySelector('.railcontent');
  rail.scrollBy({left:(go==='next'?1:-1)*rail.clientWidth*.8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});break}
 case 'filter':filters.has(+id)?filters.delete(+id):filters.add(+id);showGrid();break;
 case 'reset':filters.clear();showGrid();break;
 case 'diet':state.diet=id;refreshPreferences();break;
 case 'avoid':state.avoid=state.avoid.includes(id)?state.avoid.filter(v=>v!==id):[...state.avoid,id];refreshPreferences();break;
 case 'city':
  if(id!==state.city){state.city=id;filters.clear();state.cart={};chat=[];recent=[];init();window.scrollTo(0,0)}
  dialog.close();break;
 case 'save':{
  const on=state.saved.includes(id);state.saved=on?state.saved.filter(v=>v!==id):[...state.saved,id];sync();
  if(dialog.open)redraw();else toast(on?'Removed from saved':'Saved to favourites');break}
 case 'plus':case 'minus':case 'replace':{
  const d=dish(id);if(!d||!d.r.open||!allowed(d))return;
  if(go==='replace')state.cart={};
  if(amount().r&&amount().r!==d.r)return openPage('switch',id);
  state.cart[id]=(state.cart[id]||0)+(go==='minus'?-1:1);
  if(state.cart[id]<=0)delete state.cart[id];sync();
  if(go==='replace')back();else redraw();break}
 case 'confirm':{
  const a=amount();if(!a.n||current.page!=='review')return;
  state.cart={};chat=[];recent=[];sync();stack=[];openPage('done',`${a.n} item${a.n===1?'':'s'} from ${a.r.name} · ${money(a.total)}`,true);break}
 default:openPage(go,id)
 }
});

