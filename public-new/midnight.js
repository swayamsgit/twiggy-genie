
'use strict';
(()=>{
const intro=document.querySelector('#intro'),hero=document.querySelector('.hero'),count=document.querySelector('#count'),skip=document.querySelector('#skip'),replay=document.querySelector('#replay');
const rm=matchMedia('(prefers-reduced-motion: reduce)'), palette=['#ffdb6a','#ff8d70','#ffd776','#ffffff','#fff4c5','#ffbc88'];
const rnd=(a=1)=>Math.random()*a,choose=()=>palette[Math.floor(rnd(palette.length))];
let sky,loop,starting,prev,active=false,visible=true,lastBurst=0,limit;
function stage(host){
 const canvas=host.querySelector('canvas'),g=canvas.getContext('2d'),dpr=Math.min(1.7,devicePixelRatio||1);
 const w=host.clientWidth,h=host.clientHeight;
 canvas.width=w*dpr;canvas.height=h*dpr;g.scale(dpr,dpr);
 const sparks=[],paper=Array.from({length:host===hero?56:105},()=>({x:rnd(w),y:rnd(h),speed:rnd(22)+10,angle:rnd(6.28),s:2+rnd(4),color:choose()}));
 function burst(x,y,r,age=0){
  const hue=choose(),n=host===intro?83:51;
  for(let i=0;i<n;i++){
   const angle=2*Math.PI*i/n,vel=r*(.42+rnd(.72));
   sparks.push({x,y,vx:Math.cos(angle)*vel,vy:Math.sin(angle)*vel,age,life:.92+rnd(.85),color:i%6?hue:'#fff'})
  }
 }
 function paint(dt,t){
  g.clearRect(0,0,w,h);
  for(const p of paper){
   p.y+=dt*p.speed;if(p.y>h+8)p.y=-8;p.angle+=dt;
   g.save();g.translate(p.x+8*Math.sin(p.angle),p.y);g.rotate(p.angle);
   g.globalAlpha=host===hero&&(w>580?p.x<w*.46:p.y<h*.53)?.18:.74;g.fillStyle=p.color;
   if(p.s<3.5){g.fillRect(-p.s,0,p.s*2,1.4);g.fillRect(0,-p.s,1.4,p.s*2)}
   else g.fillRect(0,0,p.s*.8,2*p.s*Math.cos(p.angle*2));g.restore()
  }
  g.globalCompositeOperation='lighter';
  for(let i=sparks.length-1;i>=0;i--){
   const s=sparks[i];s.age+=dt;
   if(s.age>=s.life){sparks.splice(i,1);continue}
   const a=s.age,u=(1-Math.exp(-3.35*a)),v=1-Math.exp(-3.35*Math.max(0,a-.095));
   const x=s.x+s.vx*u,y=s.y+s.vy*u+21*a*a;
   g.globalAlpha=(1-a/s.life)**1.4*(.84+.16*Math.cos(t*.012+i));
   g.strokeStyle=s.color;g.lineWidth=1.55;
   g.beginPath();g.moveTo(s.x+s.vx*v,s.y+s.vy*v+21*(a-.095)**2);g.lineTo(x,y);g.stroke();g.fillStyle=s.color;g.fillRect(x,y,2,2)
  }
  g.globalAlpha=1;g.globalCompositeOperation='source-over'
 }
 return {burst,paint,w,h,host}
}
function stop(){cancelAnimationFrame(loop);clearTimeout(limit)}
function home(){
 stop();active=false;intro.hidden=true;intro.className='';
 for(const el of document.querySelectorAll('header,main,footer,#dock'))el.inert=false;
 if(starting?.manual)replay.focus({preventScroll:true});
 sky=stage(hero);lastBurst=0;prev=performance.now();
 sky.burst(sky.w*.52,sky.h*(sky.w<581?.66:.27),sky.h*.34,.31);
 sky.burst(sky.w*.92,sky.h*.59,sky.h*.37,.47);
 sky.paint(0,prev);if(!rm.matches)loop=requestAnimationFrame(tick)
}
function tick(now){
 if(now-prev<29&&now!==prev){loop=requestAnimationFrame(tick);return}
 const dt=Math.min(.05,Math.max(0,(now-prev)/1000));prev=now;
 if(active){
  const elapsed=Math.max(0,now-starting.time);
  const step=Math.min(3,Math.floor(elapsed/565));
  if(step!==starting.step){
   starting.step=step;
   if(count){count.className=step===3?'end':'';count.innerHTML=`<b>${step===3?'2027':3-step}</b><span>${step===3?'Happy New Year!':'Midnight in…'}</span>`}
   for(let j=0;j<(step===3?6:2);j++)sky.burst(sky.w*(j%2?.8:.2)+rnd(sky.w*.16)-sky.w*.08,sky.h*(.17+rnd(.64)),Math.min(sky.w*.34,sky.h*.35))
  }
  if(elapsed>2970)intro.classList.add('leave');
  if(elapsed>3380){home();return}
 }else if(!visible)return;
 else if(now-lastBurst>1470){
  lastBurst=now;
  const small=sky.w<581;
  sky.burst(sky.w*(small?(rnd()>.5?.12:.88):(.5+rnd(.48))),sky.h*(small?.56+rnd(.39):.13+rnd(.7)),sky.h*(.24+rnd(.22)))
 }
 sky.paint(dt,now);loop=requestAnimationFrame(tick)
}
function play(manual=false){
 // His new landing animation owns the entry, so the canvas countdown stands down.
 if(document.querySelector('#entry')){home();return}
 stop();
 if(!manual&&(rm.matches||new URLSearchParams(location.search).has('group'))){home();return}
 intro.className=manual?'manual':'';intro.hidden=false;active=true;
 for(const el of document.querySelectorAll('header,main,footer,#dock'))el.inert=true;
 if(manual)skip.focus();
 sky=stage(intro);prev=performance.now();starting={time:prev,step:-1,manual};
 tick(prev);limit=setTimeout(home,3950)
}
// The new landing animation replaced the countdown overlay, so #skip and #count
// are gone from the page. Guard them: an unguarded line here threw and took the
// whole file down, which killed the hero particles, the pointer trail and the
// scroll observers with it.
if(skip)skip.onclick=home;
if(replay)replay.onclick=()=>play(true);
document.addEventListener('keydown',e=>{if(active&&e.key==='Escape')home()});
window.addEventListener('resize',()=>{sky=stage(active?intro:hero);if(rm.matches&&!active)sky.paint(0,0)});
new IntersectionObserver(([e])=>{const was=visible;visible=e.isIntersecting;if(visible&&!was&&!active&&!rm.matches){stop();prev=performance.now();loop=requestAnimationFrame(tick)}}).observe(hero);
rm.addEventListener('change',home);
play();
let lastX=0,lastY=0,stamp=0;
function dust(e,n){
 if(rm.matches)return;
 for(let i=0;i<n;i++){
  const el=document.createElement('span');el.className='trail';el.ariaHidden='true';
  const a=rnd(Math.PI*2),d=n>1?30+rnd(58):14;
  el.style.cssText=`--color:${choose()};--x:${d*Math.cos(a)}px;--y:${d*Math.sin(a)+9}px;left:${e.clientX-5}px;top:${e.clientY-6}px`;
  (document.querySelector('dialog[open]')||document.body).append(el);setTimeout(()=>el.remove(),610)
 }
}
document.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||e.timeStamp-stamp<58||Math.hypot(e.clientX-lastX,e.clientY-lastY)<17)return;
 lastX=e.clientX;lastY=e.clientY;stamp=e.timeStamp;dust(e,1)
},{passive:true});
document.addEventListener('click',e=>{
 if(e.target.closest('button')&&e.detail)dust(e,8)
 else if(e.target.closest('.hero')&&!active&&!rm.matches){
  const b=hero.getBoundingClientRect();sky.burst(e.clientX-b.left,e.clientY-b.top,sky.h*.45)
 }
});
})();

