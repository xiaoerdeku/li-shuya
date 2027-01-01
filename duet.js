import {frameDue} from './frames.js';

// Time-based toy theatre. Coordinates are measured in pet widths, with both
// actors standing on the same rug as the regular pet controls.
const PI=Math.PI, TAU=2*PI;
const mix=(a,b,t)=>a+(b-a)*t;
const clamp=t=>Math.max(0,Math.min(1,t));
const ramp=(a,b,t)=>clamp((t-a)/(b-a));
function ease(a,b,t) {const v=ramp(a,b,t);return v*v*(3-2*v);}
function arc(t) {return 4*t*(1-t)}
const descriptions={
  yarn:'淑雅拨了拨毛线球，甲鱼用前爪把它推了回来。',
  chase:'淑雅先跑，甲鱼跟着她在地毯上兜圈子。',
  nose:'淑雅和甲鱼闭上眼睛，轻轻碰了碰鼻尖。',
  nap:'甲鱼挨着淑雅，靠在一起睡着了。',
  kiss:'淑雅悄悄亲了一下甲鱼的脸颊。',
  butterfly:'一只小蝴蝶飞进来，两只一起跳起来够它。',
  tap:'淑雅伸爪碰了碰甲鱼的脑袋，甲鱼歪着头看她。',
  window:'淑雅和甲鱼肩并肩，望着窗外。',
  biscuit:'甲鱼把小饼干推给了淑雅。',
  cuddle:'甲鱼跑过来，给了淑雅一个大大的拥抱。'
};
const durations={yarn:7.5,chase:7.1,nose:5.4,nap:10,kiss:5.4,butterfly:7.7,
  tap:5.9,window:8.4,biscuit:6.8,cuddle:6.2};

// Choose only among gestures the two pets currently have the energy for.
// Suppress the three most recent ones whenever enough candidates exist.
export function choose(cat,dog,sky,recent=[],owner) {
  const full=Math.min(cat.full,dog.full),energy=Math.min(cat.energy,dog.energy);
  const mood=Math.min(cat.mood,dog.mood);
  const lively=full>=25 && energy>=35 && mood>=30;
  if(owner) {
    if(!lively)return null;
    return owner==='cat'?'yarn':'chase';
  }
  const quiet=sky.period===4 || energy<30;
  const outside=sky.weather==='rain'||sky.weather==='snow';
  const daytime=!sky.night;
  const choices={
    window:outside?10:sky.night?5:2,
    nap:quiet?14:outside?4:sky.period===1?2:1,
    nose:mood<35?6:3, cuddle:mood<35?6:1.3, kiss:1.1,
    biscuit:full<32?10:1.6,
    yarn:lively?(quiet ? .45:6):0, chase:lively?(quiet ? .35:4):0,
    butterfly:lively&&daytime&&!outside?3:0, tap:lively&&!quiet?2:0
  };
  let entries=Object.entries(choices).filter(([key,w])=>w && !recent.includes(key));
  if(!recent.length && lively && !quiet && !outside) {
    entries=entries.filter(([key])=>['yarn','chase','nose','butterfly','window'].includes(key));
  }
  let roll=Math.random()*entries.reduce((sum,[,w])=>sum+w,0);
  for(const [key,w] of entries)if((roll-=w)<0)return key;
  return 'nose';
}
async function load(name) {
  const img=new Image();
  img.decoding='async';
  img.src=new URL('art/'+name+'.webp',import.meta.url);
  await img.decode();
  return img;
}
// Each frame has its own trimmed bounds. The different heights keep tails,
// ears and bows in the shot without moving the paw contact point on the floor.
export async function prepare() {
  const [meet,run,play,close,hug,props]=await Promise.all(
    ['meet','run','play','close','hug','toys'].map(load));
  const sprites={
    sit:[[meet,74,46,383,475],[meet,519,45,433,476]],
    fly:[[meet,57,533,399,470],[meet,511,534,457,471]],
    reach:[[meet,71,1010,410,488],[meet,543,1009,416,489]],
    bow:[[play,14,96,460,414],[play,502,96,510,415]],
    push:[[play,14,562,467,389],[play,520,567,497,384]],
    paw:[[play,27,994,438,493],[play,526,985,463,504]],
    run:[[run,36,38,446,439],[run,39,528,452,448]],
    bound:[[run,530,31,482,409],[run,527,522,486,408]],
    land:[[run,1049,48,450,444],[run,1051,539,457,452]],
    nose:[close,22,16,708,459],nap:[close,784,36,736,404],
    window:[close,92,503,607,509],kiss:[close,768,504,724,487],
    cuddle:[hug,0,0,hug.width,hug.height],
    yarn:[props,150,3,149,145],bone:[props,151,151,148,147]
  };
  return {sprites,descriptions,choose,play:(key,canvas,signal)=>animate(key,canvas,signal,sprites)};
}

function sprite(c,[img,sx,sy,sw,sh],x,y,w,angle=0,flip=false) {
  const h=w*sh/sw;
  c.save();
  c.translate(x,y);
  c.rotate(angle);
  if(flip)c.scale(-1,1);
  c.drawImage(img,sx,sy,sw,sh,-w/2,-h,w,h);
  c.restore();
}
function shadow(c,x,y,w,alpha=1) {
  c.save();
  c.translate(x,y);
  c.scale(w,w*.15);
  const g=c.createRadialGradient(0,0,.01,0,0,.55);
  g.addColorStop(0,'#47202c73');g.addColorStop(.6,'#72332d35');g.addColorStop(1,'#88483100');
  c.globalAlpha=alpha;
  c.fillStyle=g;c.fillRect(-.56,-.56,1.12,1.12);c.restore();
}
function dot(c,x,y,r,fill) {
  c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,TAU);c.fill();
}
function heart(c,x,y,size,age) {
  if(age<0||age>1)return;
  c.save();c.translate(x+.034*Math.sin(age*5),y-age*.24);
  const s=size*ease(0,.22,age);
  c.scale(s,s);c.rotate(.13*Math.sin(age*6));
  c.globalAlpha=ease(1,.68,age);c.beginPath();
  c.moveTo(0,.94);c.bezierCurveTo(-1.95,-.32,-.74,-1.58,0,-.56);
  c.bezierCurveTo(.74,-1.58,1.95,-.32,0,.94);
  const g=c.createLinearGradient(0,-1,0,.94);
  g.addColorStop(0,'#ffb2b6');g.addColorStop(.48,'#ff5c7e');g.addColorStop(1,'#d52a60');
  c.fillStyle=g;c.fill();dot(c,-.49,-.49,.15,'#fff7ec');c.restore();
}
function sparkle(c,x,y,time) {
  if(time<0||time>1)return;
  c.save();c.globalAlpha=1-time;
  c.strokeStyle='#fff7c0';c.lineWidth=.017;c.lineCap='round';
  for(let i=0;i<6;i++){
    const a=i*TAU/6+.15,d=.064+time*.22;
    c.beginPath();c.moveTo(x+d*Math.cos(a),y+d*Math.sin(a));
    c.lineTo(x+(d+.043)*Math.cos(a),y+(d+.043)*Math.sin(a));c.stroke();
  }
  c.restore();
}
function actor(ctx,id,frame,x,y,jump=0,angle=0,scale=1,flip=false) {
  const {c,sprites}=ctx;
  const piece=sprites[frame][id];
  const w=({sit:id ? .771:.704,reach:.73,fly:.785,bow:.849,push:.91,paw:.775,
    run:.82,bound:.89,land:.825})[frame]*scale;
  shadow(c,x,y,w*(.87-.66*jump),1-jump);
  sprite(c,piece,x,y+.017-jump,w,angle,flip);
}

// The camera follows the pets toward the window. On the rug they hop in,
// make contact, pause together, then take a smaller step back to their seats.
function closeScene(ctx,key,t,duration) {
  const {c,sprites,d,H}=ctx;
  const watch=key==='window',nap=key==='nap';
  const age=Math.min(t,duration-t);
  const contact=key==='nose' && t>2.18 && t<3.12;
  const apart=contact ? Math.sin((t-2.18)/.94*PI) : 0;
  if(age<1.12 || apart>.15) {
    for(let i=0;i<2;i++) {
      const side=i?1:-1, lead=key==='cuddle'?!i:i;
      const f=ramp(.29+lead*.10,1.11,age);
      const z=ease(0,1,f);
      const x=side*(mix(d,watch ? .241:.333,z)+.067*apart);
      const jump=arc(f)*(t>duration/2 ? .062:.126);
      let frame='sit';
      if(nap && z>.42)frame='bow';
      else if(watch && f>.16)frame=f<.72?'fly':'sit';
      else if(key==='cuddle' && z>.76)frame='reach';
      else if(!nap && f>.15 && f<.81 && t<duration/2)frame='fly';
      actor(ctx,i,frame,x,watch?-.135*H*z:0,jump,-side*.048*arc(f),
        watch?1-.23*z:nap?1-.13*z:1);
    }
    return;
  }
  const f=ease(1.12,1.54,age);
  const width=({nose:1.375,cuddle:1.46,kiss:1.36,nap:1.62,window:Math.min(1.025,H*.62)})[key];
  const y=watch?-.135*H:.012;
  const phase=t-1.12;
  const lean=(watch ? .012:nap ? .006:.032)*Math.sin(phase*(nap?2.35:3.8))*f;
  shadow(c,0,y,width*.93);
  sprite(c,sprites[key],0,y-(1-f)*.014,width,lean);
  if(nap) {
    for(let i=0;i<3;i++) {
      const u=(phase*.47+i/3)%1;
      c.save();c.translate(.45+u*.19,-.74-u*.34);
      c.rotate(-.25+u*.2);c.globalAlpha=Math.sin(PI*u)*f;
      c.lineWidth=.019;c.lineCap='round';c.lineJoin='round';
      c.strokeStyle='#fff8df';c.shadowColor='#604159';c.shadowBlur=3;
      const r=.03+.022*u;
      c.beginPath();c.moveTo(-r,-r);c.lineTo(r,-r);c.lineTo(-r,r);c.lineTo(r,r);c.stroke();c.restore();
    }
  } else if(watch) {
    heart(c,.009,y-width*.81,.048,(t-4.1)/1.63);
  } else {
    heart(c,.01,-.875,.084,phase/1.52);
    if(key==='kiss'||key==='cuddle') {
      heart(c,.21,-.91,.045,(phase-.32)/1.24);
      heart(c,-.19,-.915,.053,(phase-.55)/1.49);
    }
    if(key==='nose')heart(c,.012,-.816,.066,(t-3.08)/1.28);
  }
}

function toy(ctx,key,t,duration) {
  const {c,sprites,d,W}=ctx;
  const gift=key==='biscuit',age=Math.min(t,duration-t);
  const reach=ease(.16,.99,age);
  const offset=mix(d,Math.min(W*.303,.965),reach);
  const r=gift ? .133:.122;
  const endpoint=offset-.498;
  const hits=gift?[1.68,3.38]:[1.36,2.48,3.6,4.72,5.84];
  const from=gift?1:-1;
  let x=from*endpoint,y=0;
  for(let i=1;i<hits.length;i++) {
    const f=ramp(hits[i-1],hits[i],t);
    const sign=from*(i%2?1:-1);
    if(!f)break;
    if(gift) {
      x=sign*endpoint*(2*(1-f)**2-1)-.175*ease(3.53,4.14,t);
      y=.09*ease(3.53,4.14,t);
    } else {
      x=sign*endpoint*(1-2*f);
      // A short airborne hop followed by a smaller bounce and roll.
      y=f<.55 ? .102*arc(f/.55) : .031*arc((f-.55)/.45);
    }
  }
  for (let i=0;i<2;i++) {
    const side=i?1:-1;
    const gap=Math.min(...hits.map((v,k)=>side===from*(k%2?-1:1)?Math.abs(v-t):Infinity));
    const tap=ease(.28,.04,gap);
    const chewing=gift && !i && t>3.54 && t<4.82;
    const angle=chewing ? .04*Math.sin(t*15):-.038*side*tap;
    const frame=age<.48?'sit':(tap>.28?'push':gift&&i&&t>2.4?'paw':'bow');
    actor(ctx,i,frame,side*(offset-.031*tap),0,.03*arc(reach),angle);
    if(!gift)sparkle(c,side*endpoint,-.15,(t-(hits.find((v,k)=>side===from*(k%2?-1:1)&&t>=v&&t<v+.35)??-5))/.35);
  }
  const a=ease(.37,.84,t)*ease(gift?4.45:duration-.42,gift?3.72:duration-1.1,t);
  if(a>0) {
    const radius=r*(gift?a:1);
    shadow(c,x,.003,.31,a*.82);
    c.save();c.translate(x,-y-radius*.82);c.rotate(gift?-.67:x/r);
    c.globalAlpha=a;
    sprite(c,sprites[gift?'bone':'yarn'],0,radius,radius*2);
    c.restore();
  }
  if(gift){
    for(let i=0;i<7;i++) {
      const v=ramp(3.6+i*.08,4.34+i*.08,t);
      if(v>0&&v<1)dot(c,x+.13*Math.cos(i*5)*v,-.13-.09*arc(v)+.12*v,.016*(1-v),'#ffbf53');
    }
    heart(c,-offset+.22,-.72,.066,(t-4.13)/1.45);
    heart(c,offset-.15,-.89,.056,(t-4.54)/1.47);
  }
}

// The two laps go around the same oval. Nearer runners are drawn last, at
// a larger scale. Each stride has takeoff, flight, landing and a planted paw.
function chase(ctx,t,duration) {
  const {W,H,d}=ctx;
  const age=Math.min(t,duration-t);
  const entry=ease(.3,1,age);
  const a=mix(d,Math.min(W/2-.44,1.25),entry);
  const racers=[0,1].map(i=>{
    const f=ramp(.71+i*.29,duration-.9+i*.22,t);
    const theta=PI*(i?0:1)+4*PI*(f-Math.sin(TAU*f)*.061);
    const depth=Math.sin(theta);
    const x=a*Math.cos(theta),y=(depth*.135-.063)*H*entry;
    const stride=(f*14)%1;
    const flying=arc(ramp(.08,.88,stride));
    const frame=age<.31?'sit':f===0||f===1?'bow':stride<.13||stride>.81?'land':stride<.41?'run':'bound';
    const scale=1-entry*(.16-depth*.135);
    return {i,x,y,depth,frame,jump:.082*flying*scale,
      angle:frame==='bow'?0:-depth*.052*Math.sin(stride*TAU),scale,
      flip:f>0&&f<1&&depth>0};
  });
  racers.sort((a,b)=>a.y-b.y);
  for(const p of racers)actor(ctx,p.i,p.frame,p.x,p.y,p.jump,p.angle,p.scale,p.flip);
}
function butterfly(c,x,y,t) {
  c.save();
  c.translate(x,y);c.rotate(.29*Math.sin(t*4));c.scale(.78,.78);
  for(const i of [-1,1]){
    c.save();c.scale(i*(.59+.38*Math.sin(t*28)),1);
    const g=c.createLinearGradient(0,-.107,.06,.067);
    g.addColorStop(0,'#fffdd3');g.addColorStop(.37,'#ffb030');g.addColorStop(1,'#ff5a62');
    c.fillStyle=g;c.strokeStyle='#87364e';c.lineWidth=.01;
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(.18,-.246,.225,.002,.109,.005);
    c.bezierCurveTo(.155,.116,.021,.119,0,.024);c.closePath();c.fill();c.stroke();
    dot(c,.104,-.043,.018,'#fffcd4');dot(c,.061,.044,.012,'#ffe6b2');c.restore();
  }
  dot(c,0,-.011,.019,'#763e56');dot(c,0,.017,.012,'#a34741');c.restore();
}
function catchWings(ctx,t,duration) {
  const {c,d,W,H}=ctx;
  const start=.74,interval=1.32;
  const phase=(t-start)*PI/interval;
  const swoop=Math.sin(phase);
  const entrance=ease(.07,.78,t),leave=ease(duration-.83,duration-.12,t);
  const x=-(1-entrance)*W*.8-.108*swoop+.24*Math.sin(2*phase)*(1-swoop**2)+leave*W*.8;
  const y=-Math.min(1.18,H*.78)+.54*swoop**4+.025*Math.sin(t*8);
  for(const i of [0,1]) {
    const side=i?1:-1,age=Math.min(t,duration-t);
    const u=((t-start-.35-i*interval)/(2*interval)+1)%1;
    const jump=arc(ramp(0,.34,u))*ease(.2,.72,age);
    const f=age<.37?'sit':jump>.33?'fly':'paw';
    const move=mix(d,Math.min(.543,d),ease(.31,.8,age));
    actor(ctx,i,f,side*(move-.12*jump),0,jump*.155,side*.074*jump);
  }
  butterfly(c,x,y,t);
}
function tap(ctx,t,duration) {
  const {c,d}=ctx;
  const step=ease(.45,1.55,t)*ease(4.8,4,t);
  const x=mix(d,.35,step);
  const boop=ease(1.62,1.93,t)*ease(2.33,2.04,t);
  const react=arc(ramp(2,2.92,t));
  const raise=t>1.38 && t<2.33;
  actor(ctx,1,t>1.34&&t<2.06?'bow':t>3&&t<4.24?'paw':'sit',
    x+.079*react,0,react*.136,react*.19);
  actor(ctx,0,raise?'paw':t>2.7&&t<3.73?'bow':'sit',-x+.093*boop,0,.06*arc(step),.15*boop);
  sparkle(c,.07,-.48,(t-1.92)/.55);
  heart(c,.22,-.86,.069,(t-3.1)/1.38);
}

function animate(key,canvas,signal,sprites) {
  return new Promise((resolve,reject)=>{
    const stage=canvas.parentElement;
    const cat=stage.querySelector('.resident.cat');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const c=canvas.getContext('2d');
    const duration=durations[key],start=performance.now();
    let frame,ctx,resize=true;
    function measure() {
      const w=stage.clientWidth,h=stage.clientHeight,s=cat.offsetWidth;
      const scale=Math.min(devicePixelRatio||1,2);
      canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
      const x=canvas.width/w,y=canvas.height/h;
      c.setTransform(x*s,0,0,y*s,x*w*.5,y*(cat.offsetTop+s*.924));
      ctx={c,sprites,d:(w*.5-cat.offsetLeft)/s-.5,W:w/s,H:h/s};
      resize=false;
    }
    function stop(error) {
      cancelAnimationFrame(frame);
      removeEventListener('resize',measureSoon);
      signal.removeEventListener('abort',cancel);
      canvas.width=canvas.height=1;
      if(error)reject(error);else resolve();
    }
    function cancel(){stop()}
    function measureSoon(){resize=true}
    function animatePair(now) {
      const elapsed=Math.max(0,(now-start)/1000);
      if(elapsed>=(reduced.matches?3.65:duration))return stop();
      try {
        if(resize||(!reduced.matches&&frameDue(now))) {
          if(resize) measure();
          const t=reduced.matches?(key==='nose'?1.84:duration*.48):elapsed;
          c.clearRect(-ctx.W,-ctx.H,ctx.W*2,ctx.H*2);
          switch(key) {
            case 'yarn':case 'biscuit':toy(ctx,key,t,duration);break;
            case 'chase':chase(ctx,t,duration);break;
            case 'butterfly':catchWings(ctx,t,duration);break;
            case 'tap':tap(ctx,t,duration);break;
            default:closeScene(ctx,key,t,duration);
          }
        }
        frame=requestAnimationFrame(animatePair);
      }catch(e){stop(e)}
    }
    if(signal.aborted)return resolve();
    addEventListener('resize',measureSoon);
    signal.addEventListener('abort',cancel,{once:true});
    animatePair(start);
  });
}
