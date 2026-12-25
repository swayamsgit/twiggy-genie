
(()=>{
const intro=document.querySelector('#intro'), canvas=document.querySelector('#night'), skip=document.querySelector('#skip'), replay=document.querySelector('#replay'), reduce=matchMedia('(prefers-reduced-motion:reduce)');
const ctx=canvas.getContext('2d'),tau=2*Math.PI;
const rand=n=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a)};
let w,h,unit,time,start,frame,limit,cache,returnFocus;
const local=(x,y,s,draw)=>{ctx.save();ctx.translate(x,y);ctx.scale(s,s);draw();ctx.restore()};
const rect=(x,y,width,height,fill,r=0)=>{ctx.fillStyle=fill;if(!r){ctx.fillRect(x,y,width,height);return}ctx.beginPath();ctx.roundRect(x,y,width,height,r);ctx.fill()};
const dot=(x,y,r,fill)=>{ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()};
const gradient=(y,end,...cols)=>{let g=ctx.createLinearGradient(0,y,0,end);cols.forEach((c,i)=>g.addColorStop(i/(cols.length-1),c));return g};
const path=(d,fill,stroke,weight=1)=>{const p=new Path2D(d);if(fill){ctx.fillStyle=fill;ctx.fill(p)}if(stroke){ctx.lineWidth=weight;ctx.strokeStyle=stroke;ctx.stroke(p)}};
const glow=(x,y,r,c)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,'transparent');dot(x,y,r,g)};
function sparkle(x,y,r,col){local(x,y,r,()=>path('M0 -1 Q.1 -.11 .85 0 Q.11 .11 0 1 Q-.1 .1 -.85 0 Q-.1 -.11 0 -1',col))}
function fir(x,y,s,lit=false,dark=false){
 local(x,y,s,()=>{
 rect(-3,-50,6,50,'#16394b');
 for(let i=0;i<4;i++){
  local(0,-i*22,1-.169*i,()=>{
   path('M0 -68 Q-14 -28 -37 -5 Q0 7 37 -5 Q17 -23 0 -68',dark?'#0a2838':'#0b4656');
   path('M0 -69 Q-9 -40 -30 -15 Q-31 -8 -19 -14 Q-9 -7 1 -16 Q14 -10 19 -16 Q34 -9 30 -16 Q14 -30 0 -69',dark?'#4189a2':'#a7e4f5');
   if(lit)for(let j=0;j<5;j++)dot(j*11-22,-13-(j-2)**2*2,2.15,j%2?'#ffe57d':'#ff875d')
  })
 }
 })
}
function house(x,y,s,n){
 local(x,y,s,()=>{
 rect(-38,-60,78,60,n%2?'#446887':'#346081');
 rect(17,-85,9,26,'#854555');rect(15,-87,13,5,'#dbf9ff',2);
 path('M-44 -57L0 -97L46 -57Z','#3a506f');
 path('M-46 -56L0 -97L46 -56',null,'#d7f4ff',9);
 for(const a of [-24,19]){rect(a-5,-43,14,21,'#ffaa55',2);rect(a+1,-43,2,21,'#914e4c');rect(a-5,-34,14,2,'#914e4c')}
 dot(0,-69,6,'#ffd686');rect(-7,-27,14,27,'#153355',3);glow(0,-40,62,'#ffbd6555')
 })
}
function paintSky(){
 const moonX=w*.79,moonY=h*.175,r=Math.min(w*.06,h*.056);
 rect(0,0,w,h,gradient(0,h*.83,'#081532','#103562','#207098','#5ab7bf','#ffcc9b'));
 glow(moonX,moonY,r*4,'#fff1b168');dot(moonX,moonY,r,'#fff4c8');
 for(let j=0;j<3;j++)dot(moonX+r*(rand(j)-.4),moonY+r*(rand(j+76)-.5),r*(.08+rand(8+j)*.14),'#e2bd7430');
 for(let n=0;n<320;n++)dot(rand(n+12)*w,rand(n+49)*h*.62,.4+rand(n)*.95,'#fcebc5b0');
 for(let n=0;n<2;n++){
  const level=h*(.59+n*.08),height=h*(.16-n*.04);
  for(let i=-1;i<=8;i++){
   const x=w*(i+n*.41)*.145, top=level-height*(rand(i+10*n)*.6+.56);
   const dx=w*.18;
   path(`M${x-dx} ${level}L${x} ${top}L${x+dx} ${level}Z`,n?'#3b85a5':'#82bccf');
   path(`M${x} ${top}l${dx} ${level-top}h${-dx*.63}Z`,n?'#245881':'#5296ba');
   path(`M${x} ${top}l${dx*.42} ${(level-top)*.42}l${-dx*.3} ${-(level-top)*.2}l${-dx*.15} ${(level-top)*.15}l${-dx*.09} ${-(level-top)*.14}l${-dx*.27} ${(level-top)*.16}Z`,'#e4f9ffb0')
  }
  rect(0,level-1,w,h-level+1,n?'#39688c':'#84c1da')
 }
 const ridge=h*.68;
 for(let i=-2;i<w/14+2;i++)fir(i*14,ridge,unit*(.56+rand(i)*.6),false,true);
 rect(0,ridge-13,w,h-ridge+13,'#96d4e8');
 for(let i=-1;i<w/70+1;i++)house(i*70+rand(i)*25,ridge,unit*(.55+rand(30+i)*.6),i);
 for(let i=-2;i<w/68+2;i++)fir(i*68+24,ridge+9,unit*(.5+rand(90+i)*.85),i%4===1);
 const ty=h*.755;
 rect(0,ty-1,w,h-ty+1,gradient(ty,h,'#14384e','#06172e'));
 for(let i=0;i<w+200;i+=155){
  path(`M${i+11} ${h} V${ty+92}a66 66 0 0 1 132 0V${h}Z`,gradient(ty,h,'#5e9fb9','#163854'));
  rect(i,ty+10,150,5,'#1a5161');
  for(let j=0;j<12;j++)dot(i+13*j,ty+12,1.9,'#ffd37a')
 }
 rect(0,ty,w,7,'#d1f1ff');rect(0,ty+7,w,4,'#528bac');
 cache=document.createElement('canvas');cache.width=canvas.width;cache.height=canvas.height;
 cache.getContext('2d').drawImage(canvas,0,0)
}
function fit(){
 w=intro.clientWidth;h=intro.clientHeight;
 if(!w||!h)return;
 const ratio=Math.min(devicePixelRatio||1,1.75,2400/w);
 unit=Math.min(h/800,Math.max(.58,w/1160));
 canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 ctx.scale(ratio,ratio);ctx.lineCap=ctx.lineJoin='round';paintSky()
}
const gold='#ffd272',ruby='#c92127',pine='#07574e',cream='#fff4d7';
function wheel(x,r,angle){
 local(x,-r,r/28,()=>{
  dot(0,0,28,'#0e2133');dot(0,0,24,gold);dot(0,0,21,'#9a2028');
  ctx.rotate(angle);
  for(let n=0;n<8;n++){ctx.rotate(tau/8);rect(-2.5,-21,5,22,'#f26434')}
  dot(0,0,9,gold);dot(0,0,5,'#542738')
 })
}
function stringLights(x,y,len,num){
 for(let n=0;n<num;n++){
  const k=n/(num-1);dot(x+k*len,y+Math.sin(k*3*Math.PI)*4,2.5,n%3?'#fff4ad':'#ff7345')
 }
}
function carriage(x,angle,n){
 local(x,0,1,()=>{
  rect(-30,-30,330,9,'#18303a');rect(0,-45,300,17,'#331e2b',5);
  rect(4,-147,292,106,n%2?pine:ruby,10);
  rect(4,-70,292,4,gold);rect(4,-51,292,4,gold);
  for(let j=0;j<5;j++){
   local(16+56*j,-131,1,()=>{
    rect(0,0,43,49,gold,6);rect(3,3,37,43,gradient(0,47,'#fff8c9','#ffad38'),5);
    if((j+n)%2===0){
     dot(21,27,13,'#b96632');dot(16,26,2,'#42221a');dot(26,26,2,'#42221a');path('M15 31 Q21 37 27 31',null,cream,2);rect(11,39,21,7,'#ba5323',3)
    }else{rect(19,0,4,49,'#96462b')}
    rect(2,11,39,2,'#bc702f')
   })
  }
  rect(-5,-154,310,13,'#143f43',6);rect(-3,-159,306,8,'#e2f8ff',5);
  stringLights(2,-143,296,25);
  for(const k of [31,73,228,269])wheel(k,21,angle*1.333)
 })
}
function train(x,y,t){
 local(x,y,unit,()=>{
  const angle=x/(unit*28);
  for(let n=0;n<4;n++)carriage(335+n*317,angle,n);
  path('M-8 -19 L30 -55 H60 L47 -19Z',ruby,gold,3);
  rect(25,-60,291,26,'#7f1e22',4);rect(22,-60,291,5,gold,3);
  rect(30,-135,210,75,gradient(-135,-60,'#147870',pine,'#063341'),25);
  rect(56,-169,30,38,ruby);path('M57 -159L44 -187H99L85 -159Z',ruby);rect(44,-188,55,9,gold,4);
  for(let k=0;k<7;k++){
   const a=(t*1.23+k/7)%1;
   ctx.globalAlpha=.72*(1-a);dot(70+a*118,-191-a*93,6+a*23,'#f2fbff');ctx.globalAlpha=1
  }
  rect(127,-157,37,23,gold,11);
  for(const k of [59,102,166])rect(k,-135,8,74,gold,4);
  rect(194,-186,113,131,ruby,7);rect(208,-171,85,86,gold,12);rect(212,-167,77,78,'#632a27',9);
  local(247,-118+Math.sin(8*t)*2,1,()=>{
   dot(0,1,26,cream);dot(0,-8,21,'#ffbc87');dot(-10,-9,2.8,'#331c27');dot(6,-9,2.8,'#331c27');
   dot(-9,3,9,cream);dot(8,3,9,cream);dot(-2,-1,6,'#ef6940');
   path('M-21 -23Q-8 -63 28 -31L19 -18Z','#ed4032');rect(-23,-25,46,9,cream,5);dot(27,-29,6,cream)
  })
  rect(183,-195,136,14,'#19464c',6);rect(185,-202,132,9,'#f3ffff',6);
  rect(196,-80,110,4,gold);stringLights(42,-66,255,25);
  dot(31,-102,20,gold);dot(28,-102,14,'#ffffed');glow(25,-102,65,'#fff6a0ce');
  path('M25 -110L-155 -165V-45L25 -94Z','#fff9bc24');
  for(const k of [61,119,177,235,293])wheel(k,28,angle);
  rect(60+Math.cos(angle)*11,-32+Math.sin(angle)*11,233,7,'#e7b26e',4)
 })
}
function draw(ms){
 if(intro.hidden)return;
 if(start==null)start=ms;
 time=Math.min(1,(ms-start)/4300);
 const t=time*4.3;
 ctx.drawImage(cache,0,0,w,h);
 for(let j=0;j<32;j++)sparkle(w*rand(j),h*rand(j+21)*.57,1.5+4.5*(1+Math.sin(3*t+j))*.5,'#fff6c5');
 const rail=h*.755;
 for(let i=0;i<2;i++){
  const xx=i?w*.94:w*.05;
  fir(xx,rail-2,unit*(i?2.48:2.05),true);
  fir(xx+(i?-1:1)*72*unit,rail,unit*1.46,true)
 }
 const centre=w*.5-unit*220;
 const x=centre+(w*.56+unit*245)*(Math.pow(1-2*time,3)*.57+(1-2*time)*.43);
 train(x,rail,t);
 for(let i=0;i<Math.ceil(w/95)+5;i++){
  const xx=(95*i+time*260)%(w+285)-130;
  fir(xx,h+40+rand(i)*35,unit*(1.2+rand(i*8)*1.14),false,true)
 }
 rect(0,h*.895,w,h*.11,gradient(h*.895,h,'#071b3100','#04172c'));
 for(let j=0;j<Math.min(410,w*.35);j++){
  const d=rand(j+37),dy=(rand(j)*h+t*(20+d*65))%(h+20);
  dot((rand(j-21)*w+t*(10+d*24)+Math.sin(t+j)*7+w)%w,dy-10,.6+2.3*d,'#ffffffb5')
 }
 if(time<1)frame=requestAnimationFrame(draw);else finish()
}
function finish(){
 clearTimeout(limit);cancelAnimationFrame(frame);intro.hidden=true;intro.classList.remove('playing');document.body.classList.remove('travelling');
 for(const el of document.body.children)if(el!==intro)el.inert=false;
 if(returnFocus)replay.focus({preventScroll:true});
 document.querySelector('.winter').classList.add('arrived');cache=null;canvas.width=canvas.height=1
}
function play(manual=false){
 if(reduce.matches&&!manual){finish();return}
 document.querySelector('.winter').classList.remove('arrived');
 returnFocus=manual;start=null;intro.hidden=false;document.body.classList.add('travelling');
 for(const el of document.body.children)if(el!==intro)el.inert=true;
 if(manual)skip.focus({preventScroll:true});
 fit();intro.classList.add('playing');frame=requestAnimationFrame(draw);limit=setTimeout(finish,4900)
}
skip.onclick=finish;replay.onclick=()=>play(true);
window.addEventListener('resize',()=>{if(!intro.hidden)fit()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!intro.hidden)finish()});
play();
})();


(()=>{
const hero=document.querySelector('.winter'), lights=document.querySelector('.lights'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
document.querySelector('.steam').innerHTML=Array.from({length:7},(_,i)=>`<i style="--d:${-i*.321}s"></i>`).join('');
document.querySelector('#snow').insertAdjacentHTML('beforeend',[[6,30],[12,13],[43,32],[48,74],[91,18],[97,27],[53,13],[75,17],[4,67],[41,59],[17,52]].map(([x,y],i)=>`<i class="heroStar" style="left:${x}%;top:${y}%;--d:${-i*.63}s"></i>`).join(''));
function garland(){
 const w=hero.clientWidth,h=lights.clientHeight,section=w<610?w/2:w/4;
 const colors=['#fff3a4','#ffb041','#fff9db','#ff8175','#fff5b0'];
 let out=`<svg aria-hidden="true" viewBox="0 0 ${w} ${h}"><defs><radialGradient id="halo"><stop stop-color="#fffab0"/><stop offset=".47" stop-color="#ffb331" stop-opacity=".6"/><stop offset="1" stop-color="#ffc934" stop-opacity="0"/></radialGradient></defs>`;
 for(let x=0;x<w-1;x+=section){
  let amp=(x===0||x+section===w)?.94:.58;
  if(w<610)amp=.68;
  const rise=amp*h;
  out+=`<path d="M${x} -7 q ${section/2} ${rise} ${section} 0" fill="none" stroke="#603618" stroke-width="2"/>`;
  const n=Math.max(6,Math.round(section/33));
  for(let i=0;i<n;i++){
   const t=(i+.5)/n,dx=x+t*section,dy=-7+2*t*(1-t)*rise;
   const a=Math.atan2(2*rise*(1-2*t),section)*57.3;
   out+=`<g transform="translate(${dx} ${dy}) rotate(${a*.65})"><rect x="-2.45" y="-1" width="4.9" height="6" rx="1.4" fill="#57502c"/><g class="bulb" style="--d:${-(i*1.35+x*.43)%4}s"><circle cy="8" r="16" fill="url(#halo)"/><ellipse cy="8" rx="3.45" ry="5.6" fill="${colors[i%5]}"/><ellipse cy="6" rx="1.4" ry="2.4" fill="white"/></g></g>`
  }
 }
 lights.innerHTML=out+'</svg>'
}
garland();window.addEventListener('resize',garland);
let last=0,lastX=0,lastY=0;
function dust(x,y,force=false){
 if(reduced.matches)return;
 const dot=document.createElement('i'),a=Math.random()*Math.PI*2,dist=force?26+Math.random()*44:12;
 dot.className='magic';dot.ariaHidden='true';dot.style.cssText=`--l:${x}px;--t:${y}px;--tx:${Math.cos(a)*dist}px;--ty:${Math.sin(a)*dist+(force?0:14)}px;--hue:${['#fca51a','#ffa02a','#ffe488','#ff6345','#ffd361'][Math.floor(Math.random()*5)]}`;
 (document.querySelector('dialog[open]')||document.body).append(dot);
 setTimeout(()=>dot.remove(),635)
}
document.addEventListener('pointermove',e=>{
 if(e.pointerType!=='mouse'||reduced.matches)return;
 if(e.timeStamp-last<45||Math.hypot(e.clientX-lastX,e.clientY-lastY)<12)return;
 last=e.timeStamp;lastX=e.clientX;lastY=e.clientY;
 dust(lastX,lastY);
 if(e.target.closest('.winter'))hero.style.setProperty('--dx',((.5-e.clientX/window.innerWidth)*14)+'px')
},{passive:true});
document.addEventListener('click',e=>{
 if(e.target.closest('#unwrap,.save,.genie,.step .add,.profile,.cat,.pick button'))for(let i=0;i<9;i++)dust(e.clientX,e.clientY,true)
},true);
})();

// A native PNG pointer remains available until the animated pointer is ready.
(() => {
  const sprite = document.createElement('span');
  const img = new Image();
  sprite.id = 'deerPointer';
  sprite.setAttribute('aria-hidden', 'true');
  sprite.setAttribute('popover', 'manual');
  img.alt = '';
  img.src = 'assets/cursor.png';
  sprite.append(img);
  document.body.append(sprite);

  const root = document.documentElement;
  const fine = matchMedia('(any-pointer:fine)');
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  let shown = false;
  let last = { x: -100, y: -100 };

  const place = () => {
    // The nose is the hotspot: the face is centred on the point that clicks.
    sprite.style.transform = `translate3d(${last.x - 18}px, ${last.y - 18}px, 0)`;
  };
  const hide = () => {
    if (!shown) return;
    shown = false;
    try { sprite.hidePopover(); } catch (e) { /* already hidden */ }
    root.classList.remove('deerOn');
  };
  const show = () => {
    if (shown) return;
    shown = true;
    try { sprite.showPopover(); } catch (e) { /* no popover support: stays in flow */ }
    root.classList.add('deerOn');
    place();
  };

  const overEl = (event) => (event.target && event.target.nodeType === 1 ? event.target : null);
  document.addEventListener('pointermove', (event) => {
    // Touch and pen keep the native pointer, and so does a reduced-motion user.
    if (event.pointerType !== 'mouse' || !fine.matches || calm.matches || !img.naturalWidth) { hide(); return; }
    const over = overEl(event);
    if (over && over.closest('input, textarea, select, [contenteditable]')) { hide(); return; }
    last = { x: event.clientX, y: event.clientY };
    show();
    place();
    sprite.classList.toggle('perk', Boolean(over && over.closest('button, summary, a, .card, .row, .chip')));
  }, { passive: true });

  // Press: a small dip of the face plus a nose flash, never a move of the sprite.
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || !shown) return;
    sprite.classList.add('tap');
  }, true);
  document.addEventListener('pointerup', () => sprite.classList.remove('tap'), true);
  document.addEventListener('pointercancel', () => sprite.classList.remove('tap'), true);
  document.addEventListener('pointerout', (event) => { if (!event.relatedTarget) hide(); });
  window.addEventListener('blur', hide);
  // A modal dialog puts the page behind it in the top layer: the sprite is a
  // popover for exactly this reason, so it stays visible and keeps its position.
  document.addEventListener('toggle', (event) => { if (event.target.tagName === 'DIALOG' && shown) place(); }, true);
})();

// Header picks up a shadow once the hero has scrolled away.
(() => {
  const head = document.querySelector('header');
  if (!head) return;
  const onScroll = () => head.classList.toggle('stuck', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();
