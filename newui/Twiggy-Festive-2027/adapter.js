'use strict';
// Local fixture adapter. Replace the exported methods with your service calls.
const cities={Bengaluru:'Koramangala',Mumbai:'Bandra West',Delhi:'Hauz Khas',Hyderabad:'Banjara Hills',Pune:'Koregaon Park',Chennai:'Adyar'};
const categories=['Biryani','Cakes','Pizza','Chinese','South Indian','Burgers','North Indian','Momos','Healthy','Street Food','Seafood','Desserts'];
const specials=[
 ['Dum & Spice',0,4.7,25,['Hyderabadi Chicken Biryani',289,'nonveg',4],['Paneer Dum Biryani',249,'veg',3],['Veg Biryani',199,'veg',2],['Egg Biryani',219,'egg',3]],
 ['Oven Story Pizza',2,4.5,20,['Classic Margherita Pizza',229,'veg',1],['Spicy Paneer Pizza',279,'veg',4],['Pepper Chicken Pizza',329,'nonveg',3]],
 ['The Cake Studio',1,4.8,15,['Midnight Chocolate Cake',299,'egg',1],['Eggless Plum Cake',349,'veg',1],['Red Velvet Slice',179,'egg',1]],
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

const api=(()=>{
function catalogue(city){
 let list,menus;
 list=catalog.filter(r=>r.city===city).map((r,i)=>({...r,eta:15+5*((i*3+1)%6),cat:categories.indexOf(r.cuisine),deal:[50,20,40,60,30][i%5]}));
 specials.forEach(([name,cat,rating,eta,...items],i)=>{
  if(list.some(r=>r.open&&r.cat===cat))return;
  const id=city[0]+city[1]+i;
  list.push({name,id,city,rating,eta,cat,band:2,hours:'10:00-23:00',open:true,cuisine:categories[cat],deal:[60,50,40,50,30][i%5],menu:items.map(([name,p,v,s],j)=>[id+'-'+j,name,p,v,false,s,[...(cat===0?[]:['gluten']),'dairy',...(v==='egg'?['egg']:[]),...(cat===1?['tree_nut']:[])],eta-6,rating])})
 });
 menus=list.flatMap(r=>r.menu.map(([id,name,price,veg,jain,spice,allergens,prep,rating])=>({id,name,price,veg,jain,spice,allergens,prep,rating,r})));

return {list,menus}
}
function reply(q,{menus,recent,a}){
 q=q.trim();if(!q)return;
 const s=q.toLowerCase().replace(/पिज़?्ज़?ा/g,'pizza').replace(/पनीर/g,'paneer').replace(/केक/g,'cake').replace(/बिरयानी/g,'biryani').replace(/मसालेदार/g,'spicy').replace(/शाकाहारी/g,'veg').replace(/कार्ट/g,'cart').replace(/पहला जोड़ें/g,'add first'),m={q,traces:[]};
 const budget=+(s.match(/(?:under|below|within|budget|less than|up to|₹)\s*(?:₹|rs\.?)?\s*(\d+)/)?.[1]||Infinity);
 const diet=/jain/.test(s)?'Jain':/non[ -]?veg/.test(s)?'Non-veg':/\bveg(etarian)?\b/.test(s)?'Veg':'All';
 const avoid=['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'].filter(t=>s.includes(t.replace('_',' '))&&/(without|allerg|no |free|avoid)/.test(s));
 const maxTime=+(s.match(/(\d+)\s*min/)?.[1]||Infinity);
 const terms=s.match(/\b(paneer|chicken|biryani|dosa|pizza|momo|burger|brownie|cake|dessert|chocolate|salad|noodle|rice|chaat|sweet|chinese|fish|idli|dal|roll|south indian|north indian|healthy|veg manchurian|seafood|prawn|mutton|paratha|pav|chole|rasmalai|gulab jamun|puri)s?\b/g)||[];
 if(/\b(cart|checkout|place order|order now)\b/.test(s)&&!s.includes('add')){
  if(a.n)return {preview:true};
  m.text='Your cart is empty. Try asking for a dish first.'
 }else if(/make (it|that) (two|2)|double it/.test(s)&&a.n){
  return {set:a.ds.at(-1).id,qty:2}
 }else if(/^(add|i.ll take|make it)/.test(s)&&recent.length&&(!terms.length||/first|second|third/.test(s))){
  const d=recent[/second/.test(s)?1:/third/.test(s)?2:0];
  if(!d)m.text='Which dish would you like?';
  else return {add:d.id,qty:/\b(two|2)\b/.test(s)?2:1}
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
 if(m.matches)m.traces=['Checked open kitchens in '+state.city,'Compared menu prices, delivery times and food preferences'];return m;
}


const memory=new Map(), prefix="twiggy27:";
function get(key,otherwise=null){
 try{return JSON.parse(localStorage.getItem(prefix+key))??otherwise}catch{return memory.get(key)??otherwise}
}
function put(key,value){
 memory.set(key,value);try{localStorage.setItem(prefix+key,JSON.stringify(value))}catch{}
 return value
}
const uid=()=>Array.from(crypto.getRandomValues(new Uint32Array(3)),v=>v.toString(36)).join('');
function session(){
 const st=get('guest')||{user:uid(),city:'Bengaluru',name:'Guest',address:'Koramangala',budget:500,diet:'All',avoid:[],saved:[],cart:{},rooms:{}};
 return put('guest',st);
}
function quote(cart){
 const ds=Object.keys(cart).map(dish).filter(Boolean),r=ds[0]?.r;
 const n=ds.reduce((a,d)=>a+cart[d.id],0),sub=ds.reduce((a,d)=>a+d.price*cart[d.id],0);
 const off=r?Math.min(cap(r),Math.round(sub*r.deal/100)):0;
 const delivery=n?29:0,tax=Math.round((sub-off)*.05);
 const now=new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'}).split(':').map(Number);
 const left=(Number(r?.hours?.slice(-5,-3))*60-now[0]*60-now[1]+1440)%1440;
 return {ds,n,sub,r,off,delivery,tax,total:sub-off+delivery+tax,closing:left<=45}
}
function orders(){return get('orders:'+state.user,[])}
function stage(o){
 const t=Math.max(0,Date.now()-o.start);
 return {step:o.cancelled?-1:Math.min(4,Math.floor(t/15000)),mins:Math.max(0,Math.ceil(o.eta*(1-t/60000)))}
}
function place(a,cart,address,groupId){
 const order={id:'TW-'+uid().slice(0,7).toUpperCase(),start:Date.now(),eta:a.r.eta,name:a.r.name,city:state.city,address,total:a.total,groupId,lines:a.ds.map(d=>({qty:cart[d.id],name:d.name,price:d.price}))};
 put('orders:'+state.user,[order,...orders()]);
 return order
}
function cancel(id){
 const list=orders(),o=list.find(x=>x.id===id);
 if(!o||![0,1].includes(stage(o).step))return false;
 o.cancelled=true;put('orders:'+state.user,list);return true
}
function room(id){return get('room:'+id)}
function saveRoom(g){g.version=(g.version||0)+1;return put('room:'+g.id,g)}
function createRoom(host){
 return saveRoom({id:uid(),city:state.city,host:host.id,people:[host],version:0})
}
return {session,save:s=>put('guest',s),catalogue,quote,reply,orders,stage,place,cancel,room,saveRoom,createRoom,uid,
 weather:city=>({Bengaluru:'22° · Breezy',Delhi:'14° · Cool',Mumbai:'26° · Clear',Chennai:'25° · Cloudy',Pune:'19° · Clear',Hyderabad:'21° · Clear'})[city]};

})();
