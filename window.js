import {frameDue} from './frames.js';

// Both players see the same imaginary weather. Beijing has a fixed UTC+8 offset.
const HOUR = 3600000;
const unit = x => x - Math.floor(x);
const lerp = (a,b,t) => a+(b-a)*t;
const clamp = v => Math.max(0,Math.min(1,v));
const smooth = v => clamp(v)**2*(3-2*clamp(v));
function random(n) {
  n = Math.imul(n ^ (n>>>16), 0x45d9f3b);
  n = Math.imul(n ^ (n>>>16), 0x45d9f3b);
  return ((n ^ (n>>>16))>>>0) / 4294967296;
}

function forecast(slot) {
  const month = new Date(slot*2*HOUR).getUTCMonth()+1;
  const winter = month===12 || month<=2;
  const roll = random(slot+43);
  if (winter && roll<.23) return 'snow';
  if (roll<(winter ? .33:.22)) return 'rain';
  if (roll<(winter ? .54:.45)) return 'cloud';
  return 'sun';
}
const times = ['清晨','白天','傍晚','夜晚','深夜'];
const weatherNames = {sun:'晴',cloud:'多云',rain:'小雨',snow:'飘雪'};
export function climateAt(ms) {
  const hours = ms/HOUR+8, h=hours%24, slot=Math.floor(hours/2);
  const period = h<6||h>=23?4:h<9?0:h<17?1:h<19?2:3;
  const weather = forecast(slot);
  const snowAge = weather==='snow' ? (forecast(slot-1)==='snow'?1:unit(hours/2)) : 0;
  return {h,period,weather,snowAge,night:period>=3,
    label:times[period]+' · '+weatherNames[weather]};
}

// Sky zenith, horizon, room tint, lamp light. Interpolate across the sunset.
const stops = [
  [0, '11173e','6a6bb0','181536',.96,.76],
  [5.5,'1b2255','a299c1','1b1f49',.92,.72],
  [6.3,'8174b6','ffa282','9f577c',.38,.26],
  [7.4,'ffb6c4','ffe6a6','fd9567',.23,.04],
  [9,'75c4fd','fff8da','ffd485',.02,0],
  [16.5,'54b3f5','fcfae0','ffcf78',.06,0],
  [17.3,'ff9b86','ffe98a','fc802c',.32,.04],
  [18.1,'9f5ba4','ff9561','d94755',.46,.36],
  [19,'283278','c476a5','332453',.81,.68],
  [21,'161957','6661a6','231944',.92,.73],
  [23,'131644','685f9b','1e173c',.97,.75],
  [24,'11173e','6a6bb0','181536',.96,.76]
];
function color(a,b,t) {
  return [0,2,4].map(i=>Math.round(lerp(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');
}
function palette({h,weather}) {
  const index=stops.findIndex(s=>s[0]>h);
  const a=stops[index-1],b=stops[index],t=smooth((h-a[0])/(b[0]-a[0]));
  const mix=i=>color(a[i],b[i],t);
  const night=lerp(a[5],b[5],t);
  const grey=({sun:0,cloud:.42,rain:.84,snow:.67})[weather];
  return {
    top:color(mix(1),'6c86a6',grey*(1-night)),
    bottom:color(mix(2),'d4e7f4',grey*(1-night)),
    tint:mix(3),opacity:lerp(a[4],b[4],t),night,grey
  };
}
function circle(c,x,y,r,fill) {
  c.fillStyle=fill;
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
}
function glow(c,x,y,r,core,edge) {
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,core);g.addColorStop(1,edge);
  circle(c,x,y,r,g);
}
function star(c,x,y,r,fill) {
  c.fillStyle=fill;c.beginPath();
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4,d=r*(i%2 ? .28:1);
    c.lineTo(x+d*Math.cos(a),y+d*Math.sin(a));
  }
  c.closePath();c.fill();
}
// Pane masks in the welcome room and in each of the two playable rooms.
// The curtains, sill, and wooden crossbars stay in the foreground.
const windows = [
  {w:2022,h:778,x:788,y:53,width:446,height:310,
    panes:'M0 155 L0 143 Q24 104 34 65 Q90 7 213 0 L213 155 Z M238 0 Q355 5 409 58 Q428 116 446 145 L446 155 H238 Z M0 177 H213 V310 H0 Z M238 177 H446 V310 H238 Z'},
  {w:1170,h:780,x:480,y:125,width:211,height:234,
    panes:'M0 117 L0 92 L22 36 Q44 6 96 0 L96 117 Z M114 0 Q166 6 190 38 L211 97 V117 H114 Z M0 132 H96 V234 H0 Z M114 132 H211 V234 H114 Z'},
  {w:1536,h:1024,x:645,y:105,width:246,height:229,
    panes:'M0 116 L0 89 L19 43 Q55 2 112 0 L112 116 Z M133 0 Q190 2 225 43 L246 90 V116 H133 Z M0 134 H112 V229 H0 Z M133 134 H246 V229 H133 Z'},
  {w:1024,h:1536,x:404,y:155,width:218,height:251,
    panes:'M0 130 L0 103 L26 36 Q57 4 101 0 L101 130 Z M118 0 Q161 4 193 36 L218 109 V130 H118 Z M0 146 H101 V251 H0 Z M118 146 H218 V251 H118 Z'}
];

function fit(canvas,w,h,dpr) {
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  return canvas.getContext('2d');
}
function place(stage) {
  const welcome=document.body.classList.contains('welcome');
  const f=windows[welcome?+matchMedia('(max-width:620px)').matches:stage.clientWidth<stage.clientHeight?3:2];
  const w=stage.getBoundingClientRect().width,h=stage.getBoundingClientRect().height;
  const scale=Math.max(w/f.w,h/f.h),dpr=Math.min(2,window.devicePixelRatio||1);
  const glass=stage.querySelector('.glass'),lights=stage.querySelector('.lamps');
  const sx=welcome?scale:w/f.w,sy=welcome?scale:h/f.h;
  const x=(w-f.w*sx)*.5+f.x*sx,y=(h-f.h*sy)*.5+f.y*sy;
  const width=f.width*sx,height=f.height*sy;
  Object.assign(glass.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
  const c=fit(glass,width,height,dpr*1.25),lamp=fit(lights,w,h,dpr);
  c.setTransform(glass.width/f.width,0,0,glass.height/f.height,0,0);
  c.clip(new Path2D(f.panes));
  // Use virtual units to keep flakes round on screens of all shapes.
  c.scale(f.height/200*sy/sx,f.height/200);
  const village=fit(document.createElement('canvas'),width,height,dpr*1.25);
  village.setTransform(c.getTransform());
  lamp.setTransform(lights.width/w,0,0,lights.height/h,0,0);
  return {c,lamp,village,w,h,W:width/height*200};
}

// A string of tiny golden bulbs and pools of warm light on the wall and rug.
function lightRoom(stage,{lamp:c,w,h},p) {
  const {night:n,grey:g}=p;
  stage.style.setProperty('--sky-tone','#'+p.tint);
  stage.style.setProperty('--sky-shade',p.opacity-.20*n);
  stage.style.setProperty('--cloud-shade',g*(1-n)*.33);
  stage.style.setProperty('--pet-light',1-n*.15-g*.05);
  c.clearRect(0,0,w,h);
  if(n<.02)return;
  c.save();
  c.globalAlpha=n;
  c.save();
  c.translate(w*.5,h*.82);c.scale(w,h*.73);
  glow(c,0,0,.6,'#ffb96f9a','#ff9a5800');
  c.restore();
  const count=w/h<1.9?10:16;
  const line=u=>h*(.005+.113*Math.sin(2*Math.PI*u)**2);
  c.strokeStyle='#663936';c.lineWidth=1.3;c.beginPath();
  for(let i=0;i<=100;i++)c.lineTo(i*w/100,line(i/100));
  c.stroke();
  for(let i=0;i<count;i++) {
    const u=(i+.5)/count,x=w*u,y=line(u)+2;
    const r=Math.max(2.6,Math.min(w*.012,h*.01));
    glow(c,x,y,r*9,'#ffbb4eaa','#ff983d00');
    glow(c,x,y,r*3.4,'#fff2a6','#ffad4300');
    circle(c,x,y,r,'#fff4bd');
    circle(c,x-r*.18,y-r*.2,r*.65,'#ffffed');
  }
  c.restore();
}

// Only daylight and accumulated snow change the village. Reuse this layer
// while the clouds, stars, raindrops and snowflakes move each frame.
function backdrop(view,state,p) {
  const {c,W,village}=view, n=p.night;
  village.clearRect(0,0,W+1,201);
  landscape(village,W,state,p);
  const gradient=c.createLinearGradient(0,0,0,170);
  gradient.addColorStop(0,'#'+p.top);gradient.addColorStop(1,'#'+p.bottom);
  view.skyTint=gradient;
  const g=c.createLinearGradient(0,-17,0,13);
  g.addColorStop(0,'#'+color('ffffff','837db5',n));
  g.addColorStop(.66,'#'+color('fffef7','696297',n));
  g.addColorStop(1,'#'+color('c9d9e5','494276',n));
  view.cloudTint=g;
  const shape=view.cloudShape=new Path2D();
  for(const [dx,dy,r] of [[-17,3,10],[14,2,11],[-3,-2,16],[0,4,9]]) {
    shape.moveTo(dx+r,dy);shape.arc(dx,dy,r,0,2*Math.PI);
  }
}
function landscape(c,W,{weather,snowAge},p) {
  const snow=weather==='snow',n=p.night;
  const col=(a,b)=>'#'+color(a,b,n);
  const green=col(snow?'bcd2e7':'92b26e','3a376a');
  for (const [x,y,r] of [[0,195,77],[W,190,82],[W*.41,217,66],[W*.65,225,73]]) {
    circle(c,x,y,r,green);
  }
  const field=c.createLinearGradient(0,145,0,200);
  field.addColorStop(0,col(snow?'e8f7ff':'b5ce78','565293'));
  field.addColorStop(1,col(snow?'a3cdee':'658737','251e46'));
  c.fillStyle=field;c.fillRect(0,158,W,42);
  // The little village lights come on at dusk.
  for (const [u,y,s] of [[.66,146,.84],[.27,151,1.1],[.8,163,1.18],[.42,167,.7]]) {
    c.save();c.translate(u*W,y);c.scale(s,s);
    c.fillStyle=col('f1c892','694057');c.fillRect(0,-6,12,17);
    c.fillStyle=col('ffe6a7','915875');c.fillRect(-12,-6,19,17);
    c.fillStyle=col('985952','381d38');c.fillRect(6,-17,4,9);
    c.fillStyle=col(snow?'f6ffff':'df7057',snow?'bfb4e4':'572c56');
    c.beginPath();c.moveTo(-16,-4);c.lineTo(0,-19);c.lineTo(16,-4);c.closePath();c.fill();
    c.fillStyle=col('a06049','ffbc53');c.fillRect(-8,-1,4,5);c.fillRect(0,-1,5,12);
    if(n>.18)glow(c,0,0,18,'#ffdd7caa','#ffb93d00');
    c.restore();
  }
  for(let i=0;i<21;i++) {
    const u=random(71*i+3278),r=11+random(i*939+47)*17;
    const x=u*W,y=211-Math.abs(u-.5)*81+random(i+211)*27;
    const g=c.createRadialGradient(x-r*.34,y-r*.49,0,x,y,r);
    g.addColorStop(0,col(snow?'f8ffff':'e2ec90',snow?'aaa5db':'58538b'));
    g.addColorStop(1,col(snow?'98b8ca':'699442','252446'));
    circle(c,x,y,r,g);
  }
  if (snow) {
    for(let i=0;i<36;i++){
      const r=5+snowAge*9+3*random(i+53);
      circle(c,W*i/35,203,r,col('f5ffff','d9d8f9'));
    }
  }
}

function precipitation(c,W,t,type) {
  if(type==='snow') {
    for(let i=0;i<65;i++) {
      const r=random(28+i),y=unit(random(79+i)+t*(.09+.18*r))*210-5;
      const x=random(1028+i)*W+Math.sin(i+t*.95)*9;
      circle(c,x,y,1.2+2.4*r,'#ffffffd9');
      if(i%9===0)star(c,x,y,5,'white');
    }
  }
  if(type!=='rain')return;
  c.save();c.lineCap='round';
  for(let i=0;i<85;i++) {
    const u=random(75+i),y=unit(random(i*217)+t*(.86+u*.9))*236-26;
    const x=unit(random(i*89)-y*.00086)*W;
    c.strokeStyle=i%2?'#eefaffac':'#d2edff77';
    c.lineWidth=1.2+u;
    c.beginPath();c.moveTo(x,y);c.lineTo(x-3,y+8+12*u);c.stroke();
  }
  // Larger drops bead on the glass, then slowly slip down.
  for(let i=0;i<17;i++) {
    const f=unit(t/(4+random(i+54)*8)+random(i+306));
    const x=random(i+216)*W,y=14+random(i+59)*160+f**4*85;
    const r=(1+random(i+205)*3.8)*smooth(f*7)*smooth((1-f)*8);
    if (r<.15)continue;
    c.fillStyle='#30507b70';c.beginPath();c.ellipse(x,y,r,r*1.35,0,0,Math.PI*2);c.fill();
    circle(c,x-r*.23,y-r*.56,r*.49,'#f9feff');
    circle(c,x+r*.21,y+r*.64,r*.34,'#b4eaff');
  }
  c.restore();
}
function sky({c,W,village,skyTint,cloudTint,cloudShape},state,p,t,watch) {
  const {weather,h}=state;
  const {night:n,grey:g}=p;
  c.fillStyle=skyTint;c.fillRect(0,0,W,201);
  c.save();
  if(n>.1) {
    for(let i=0;i<45;i++) {
      c.globalAlpha=n*(.7+.3*Math.sin(t*1.4+i));
      const x=random(i+315)*W,y=random(i)*115,r=random(i*37+53);
      if(i%7===0)star(c,x,y,4+3*r,'#ffe9af');
      else circle(c,x,y,1+1.4*r,'#fffad5');
    }
    // A falling star, occasionally in the night sky, or as the pets look up.
    const phase=watch>0 ? watch-2.1 : t%34-7;
    if(weather==='sun' && phase>0 && phase<1.46) {
      const x=W*(.96-.57*phase),y=7+phase*65;
      c.globalAlpha=smooth(phase*3)*smooth((1.46-phase)*3);
      const trail=c.createLinearGradient(x,y,x+68,y-38);
      trail.addColorStop(0,'#fff5b2');trail.addColorStop(1,'#ffffff00');
      c.strokeStyle=trail;c.lineWidth=3;c.beginPath();c.moveTo(x,y);c.lineTo(x+68,y-38);c.stroke();
      star(c,x,y,11,'#fff8c9');
    }
  }
  if(weather==='sun'||weather==='cloud'){
    const moon=h>=19 || h<6;
    const x=W*(moon ? .335:.706);
    const y=moon?49:68-31*clamp(Math.sin((h-6)*Math.PI/13));
    c.globalAlpha=moon?1-g*.5:(1-n)*(.97-g);
    glow(c,x,y,55,'#ffea87cf','#fff99300');
    if(moon) {
      c.fillStyle='#fff2ba';
      c.beginPath();c.moveTo(x+4,y-21);c.bezierCurveTo(x-29,y-18,x-22,y+29,x+9,y+19);
      c.quadraticCurveTo(x+18,y+15,x+20,y+9);c.bezierCurveTo(x+2,y+14,x-8,y-10,x+4,y-21);c.fill();
    } else circle(c,x,y,17,'#fff6c6');
  }
  c.fillStyle=cloudTint;
  c.globalAlpha=weather==='sun'?clamp(.96-n):.88;
  for(let i=0;i<(weather==='sun'?3:7);i++) {
    const x=unit(i*.389+t*(i%2 ? .026:.017))*(W+130)-65;
    const y=(i%3===0?80:i%3===1?42:65)+Math.sin(i*72)*22;
    const s=(i%2?1.1:1.45)*(1+g*.42);
    c.save();c.translate(x,y);c.scale(s,s);c.fill(cloudShape);c.restore();
  }
  c.restore();
  c.drawImage(village.canvas,0,0,W,200);
  precipitation(c,W,t,weather);
  c.fillStyle='#e6f6ff17';
  c.beginPath();c.moveTo(W*.29,0);c.lineTo(W*.39,0);c.lineTo(0,185);c.lineTo(0,140);c.fill();
}
export function mountWindow(stage) {
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  // Use a monotonic clock for motion, and wall time for the weather forecast.
  const origin=Date.now()/1000%86400-performance.now()/1000;
  let frame,timer,viewport,stamp=-1,state,p,inView=true,watchStart;
  function paint(now) {
    const ms=Date.now(),minute=Math.floor(ms/60000);
    if(!viewport) viewport=place(stage);
    if(stamp!==minute) {
      state=climateAt(ms);p=palette(state);stamp=minute;
      stage.dataset.weather=state.weather;
      stage.dataset.period=state.period;
      stage.setAttribute('aria-label','淑雅和甲鱼的小窝，'+state.label+'（模拟天气）');
      lightRoom(stage,viewport,p);
      backdrop(viewport,state,p);
    }
    const watch=stage.dataset.duet==='window';
    if(!watch)watchStart=undefined;
    else watchStart ??= now;
    const elapsed=watch?(now-watchStart)/1000:0;
    sky(viewport,state,p,reduce.matches?1.5:origin+now/1000,reduce.matches?0:elapsed);
  }
  function animateWindow(now) {
    if(frameDue(now)) paint(now);
    frame=requestAnimationFrame(animateWindow);
  }
  function stop() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  }
  function redraw() {
    stop();
    if(document.hidden||!inView)return;
    paint(performance.now());
    if(reduce.matches) timer=setTimeout(redraw,60005-Date.now()%60000);
    else frame=requestAnimationFrame(animateWindow);
  }
  function resize(){ viewport=null;stamp=-1;redraw(); }
  new ResizeObserver(resize).observe(stage);
  new MutationObserver(resize).observe(document.body,{attributes:true,attributeFilter:['class']});
  new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;redraw()}).observe(stage);
  document.addEventListener('visibilitychange',redraw);
  addEventListener('pagehide',stop);
  addEventListener('pageshow',resize);
  addEventListener('resize',resize);
  reduce.addEventListener('change',redraw);
  redraw();
}
