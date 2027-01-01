import {frameDue} from './frames.js';

const STORE='shuya.home.v2';
const $=id=>document.getElementById(id);
const limit=(v,a,b)=>Math.min(b,Math.max(a,v));
const range=(min,max)=>min+Math.random()*(max-min);
const fraction=(n,d)=>Number.isFinite(n)?limit(n,0,1):d;
const choose=items=>items[Math.floor(Math.random()*items.length)];
const smooth=u=>u*u*(3-2*u);
const read=()=>{try{return JSON.parse(localStorage.getItem(STORE))||{}}catch{return {}}};
const time=()=>performance.now()*.001;
const deadline=(v,limitMs)=>Number.isFinite(v)?Math.min(v,Date.now()+limitMs):0;

// Floor coordinates run from 0 to 1 on both devices. Above the rug, furniture
// anchors are resolved against the appropriate painting, never saved as pixels.
export function mount(room,api) {
  const cards=document.querySelector('.cards');
  const wool=$('wool'),icon=wool.firstElementChild,hint=$('hint'),ripple=$('ripple');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const saved=read();
  const fresh=Date.now()-(saved.at||0)<15*60000;
  const make=(id,i)=>{
    const el=$(id),host=el.parentElement,canvas=document.createElement('canvas');
    canvas.className='motion';canvas.setAttribute('aria-hidden','true');
    el.append(canvas);
    const p=saved[id];
    return {
      id,i,el,host,canvas,ctx:canvas.getContext('2d'),label:$('state-'+id),bubble:host.querySelector('.speech'),
      x:fresh?fraction(p?.x,i?.71:.29):i?.71:.29,y:fresh?fraction(p?.y,.6):.6,
      facing:i?-1:1,gait:0,scale:1,step:0,running:false,goal:null,rest:fresh && ['bed','perch','sofa','window'].includes(p?.rest)?p.rest:'',
      pose:'idle',until:0,next:time()+(i?2.7:6.5),sleep:deadline(p?.sleep,120000),frame:'',
      lastDraw:'',lean:0,brush:0,shadow:host.querySelector('.ground')
    };
  };
  const cat=make('cat',0),dog=make('dog',1),pets=[cat,dog];
  const pet=id=>id==='cat'?cat:dog;
  const ball={kind:saved.kind==='ball'?'ball':'yarn',x:fraction(saved.x,.5),y:fraction(saved.y,.78),
    hidden:saved.hidden===true,vx:0,vy:0,z:0,vz:0,angle:0};
  let shy=deadline(saved.shy,55000),lastRemote=deadline(saved.lastRemote,86400000);
  let view,clock=time(),last=clock,frame=0,gesture=null,game=null,formation=null;
  let pending=false,sendTimer,sendAfter=0,sharing=false,quietUntil=0,dirty=false,writeAt=0;
  let selected='',hintTimer,remote=null,statsReady=false;
  const night=()=>api.sky()?.period===4;
  const resting=()=>!document.body.classList.contains('welcome')&&!document.hidden;
  const watching=()=>room.classList.contains('hugging')||room.hasAttribute('data-duet');
  const occupied=()=>!!(gesture||game||formation||selected||watching()||clock<quietUntil);
  const savePet=p=>({x:p.x,y:p.y,sleep:p.sleep,rest:p.rest});
  function save() {
    dirty=false;
    try {localStorage.setItem(STORE,JSON.stringify({at:Date.now(),cat:savePet(cat),dog:savePet(dog),
      x:ball.x,y:ball.y,hidden:ball.hidden,kind:ball.kind,shy,lastRemote,taught:true}))}catch{}
  }
  function changed() {if(!dirty)writeAt=clock+.45;dirty=true}
  function message(text,duration=3500) {
    clearTimeout(hintTimer);hint.textContent=text;hint.classList.add('visible');
    hintTimer=setTimeout(()=>hint.classList.remove('visible'),duration);
  }
  function keep(seconds=5) {quietUntil=Math.max(quietUntil,time()+seconds)}
  function anchor(name) {return view.spots[name]}
  function fit() {
    if(!resting())return;
    const w=room.clientWidth,h=room.clientHeight,small=w<h,base=cat.host.offsetWidth;
    if(!w||!h||!base)return;
    const back=small?.374:.458,depth=.914-back;
    const floor=y=>(y-back)/depth;
    const ratio=h*depth/w;
    const spots=small?
      {bed:[.254,.345],perch:[.194,.176],sofa:[.786,.312],window:[.494,.362],gap:[.787,.351]}:
      {bed:[.177,.438],perch:[.232,.192],sofa:[.75,.384],window:[.50,.446],gap:[.753,.438]};
    for(const [name,[x,y]] of Object.entries(spots))spots[name]={x,y:floor(y)};
    const res=Math.round(base*Math.min(2,devicePixelRatio||1));
    view={w,h,small,back,depth,base,ratio,spots,seat:floor(.73),r:wool.offsetWidth*.43/w};
    for(const p of pets) {
      p.cx=p.host.offsetLeft+base/2;p.cy=p.host.offsetTop+base*.924;
      p.canvas.width=p.canvas.height=res;p.lastDraw='';
      if(p.rest)Object.assign(p,anchor(p.rest));
      if(p.goal?.place)Object.assign(p.goal,anchor(p.goal.place));
      if(formation)navigate(p,p.i?.71:.29,view.seat,'line',2);
      if(!fresh&&!statsReady)p.y=view.seat;
      p.x=limit(p.x,.06,.94);
    }
    prepareBall();statsReady=true;
    paint();
  }
  function floorX(p,y=p.y) {
    return limit(.78+.36*y,.69,1.12)*view.base/view.w;
  }
  function footprint(p) {
    const {small,base,w,h}=view;
    const place=p.rest||p.goal?.place;
    if(!place) {
      const ground=limit(.78+.36*p.y,.68,1.12);
      if(!p.departure||reduce.matches)return ground;
      const t=limit((clock-p.departure.at)/.43,0,1);
      if(t===1){p.departure=null;return ground}
      return p.departure.size+(ground-p.departure.size)*smooth(t);
    }
    const scale={perch:Math.min(w*(small?.175:.115),h*.169)/base,
      sofa:Math.min(w*(small?.225:.151),h*.174)/base,bed:w*(small?.21:.135)/base,window:.74}[place];
    if(p.rest)return scale;
    const gap=Math.hypot(p.x-p.goal.x,(p.y-p.goal.y)*view.ratio);
    return scale+(limit(.78+.36*p.y,.69,1.1)-scale)*smooth(limit(gap/.22,0,1));
  }
  function face(p,look,seconds=0) {
    p.pose=look;p.until=seconds?clock+seconds:0;
    api.pose(p.id,look);
  }
  function setLabel(p,text) {
    if(p.label.textContent!==text)p.label.textContent=text;
  }
  function stand(p) {
    if(p.rest)p.departure={at:clock,size:footprint(p)};
    p.rest='';p.goal=null;p.frame='';p.sleep=0;
    p.lean=0;p.running=false;p.next=clock+range(4,8);
    face(p,'idle');changed();
  }
  function rest(p,place) {
    p.rest=place;Object.assign(p,anchor(place));
    p.next=clock+range(7,15);
    if(place==='bed') {
      p.sleep=Date.now()+(night()?85000:24000);
      p.next=clock+25;face(p,'sleep');
    } else if(place==='perch') {
      p.frame='sit';p.facing=1;
    } else if(place==='sofa') {
      p.facing=-1;p.frame='bow';
    } else if(place==='window') {
      p.frame='sit';p.facing=p.x>.5?-1:1;
    }
    changed();
  }
  function navigate(p,x,y,action='walk',speed=.24,place='') {
    if(p.rest||p.sleep||p.pose!=='idle')stand(p);
    p.goal={x,y,action,speed,place};p.lean=0;
  }
  function visit(p,name) {
    const other=p.i?cat:dog;
    if(other.rest===name||other.goal?.place===name)navigate(other,other.i?.7:.29,.54);
    const a=anchor(name);
    navigate(p,a.x,a.y,'visit',p.i?.5:.38,name);
  }
  function arrive(p,goal) {
    p.goal=null;p.frame='';p.running=false;p.lean=0;
    p.next=clock+range(p.i?3.2:5,p.i?7:11);
    if(goal.place)rest(p,goal.place);
    else if(goal.action==='beckon') {
      face(p,'happy',1.6);
      if(p.i)api.say('dog',choose(['叫我啦？','来了来了！','还想玩什么？']));
    } else if(goal.action==='shy') {
      face(p,'sad');p.next=clock+6;
    } else if(goal.action==='sorry') {
      face(p,'happy',2.4);api.say('dog','我悄悄靠近一点，可以吗？');
    } else if(goal.action==='seek') {
      p.frame='bow';p.facing=p.i?-1:1;
    } else if(goal.action==='curious') {
      p.frame='paw';p.facing=ball.x>p.x?1:-1;p.next=clock+2.4;
    } else if(goal.action==='follow') {
      p.facing=cat.x>dog.x?1:-1;p.frame='bow';
    } else if(goal.action==='greet')face(p,'happy',1.7);
    else if(goal.action==='watch')p.frame='sit';
    changed();
  }
  function move(p,dt) {
    const a=p.goal;
    if(!a)return;
    const dx=a.x-p.x,dy=(a.y-p.y)*view.ratio,gap=Math.hypot(dx,dy);
    const fast=['chase','bring','line'].includes(a.action);
    const climbing=a.place==='perch'||a.place==='sofa';
    const pace=climbing&&gap<.21?.58:a.speed*(fast?1:limit(.4+gap*6,.42,1));
    const step=reduce.matches?gap:pace*dt;
    if(gap<=step+.0015) {p.x=a.x;p.y=a.y;arrive(p,a);return}
    if(Math.abs(dx)>.012)p.facing=dx>0?1:-1;
    p.x+=dx*step/gap;p.y+=dy/view.ratio*step/gap;
    p.running=true;
    p.gait=(p.gait+dt*limit(pace*view.w/view.base*1.72,1.6,3.8))%1;
    const u=p.gait;
    p.step=Math.sin(Math.PI*u)**2*(fast?.086:.038);
    p.frame=u<.18||u>=.81?'land':u<.46||(!fast&&u>.65)?'run':'bound';
    if(climbing&&gap<.21||p.departure&&clock-p.departure.at<.43) {
      const phase=climbing?1-gap/.21:(clock-p.departure.at)/.43;
      p.step=.19*Math.sin(Math.PI*limit(phase,0,1));
      p.frame=phase>.84?'land':'bound';
    }
    p.lean=.032*Math.sin(Math.PI*2*u)*p.facing;
  }
  function stroll(p) {
    const state=api.stats(p.id);
    if(p.sleep>Date.now())return;
    if(p===dog && shy>Date.now()) {
      if(p.rest!=='sofa')visit(p,'sofa');
      else {p.frame='bow';p.facing=-1;p.next=clock+4}
      return;
    }
    if(p===dog&&shy) {
      shy=0;stand(dog);navigate(dog,.57,.73,'sorry',.21);return;
    }
    if(p.rest||p.sleep||p.frame) {
      stand(p);
      navigate(p,p.i?range(.56,.79):range(.21,.42),range(.48,.8),'walk',p.i?.35:.24);
      return;
    }
    const roll=Math.random();
    if(!ball.hidden && roll<.16 && state.energy>24) {
      const sign=ball.x>.5?-1:1;
      navigate(p,limit(ball.x+sign*floorX(p,ball.y)*.44,.18,.82),ball.y,'curious',.33);
    } else if((state.energy<30 || night() || roll<.245)&&!pets.some(q=>q.rest==='bed'||q.goal?.place==='bed'))visit(p,'bed');
    else if(!p.i && roll<.52)visit(p,'perch');
    else if(!p.i && roll<.72)visit(p,'window');
    else if(p.i && roll<.49)visit(p,'sofa');
    else if(p.i && roll<.7 && !cat.rest) {
      const dx=limit(floorX(cat)*.97,.24,.43);
      navigate(p,limit(cat.x+(cat.x>.5?-dx:dx),.18,.82),limit(cat.y+.08,.14,.89),'follow',.37);
    } else {
      const other=p.i?cat:dog;
      let x=range(.18,.82),y=range(.19,.9);
      if(Math.hypot(x-other.x,(y-other.y)*view.ratio)<floorX(p)*.86)x=other.x>.5?.2:.8;
      navigate(p,x,y,'walk',p.i?.4:.22);
    }
  }

  // Small canvases change only at stride/contact boundaries. Translation,
  // airborne arcs, rotation, depth and the shadow are composited every frame.
  function drawAtlas(p,key) {
    const info=api.sprites()?.[key]?.[p.i];
    if(!info)return false;
    if(p.lastDraw===key)return true;
    const [img,x,y,w,h]=info,c=p.ctx,s=p.canvas.width;
    const width=({sit:p.i?.77:.705,bow:.87,push:.93,paw:.775,run:.84,bound:.924,land:.86})[key]*s;
    const height=width*h/w;
    c.clearRect(0,0,s,s);c.imageSmoothingEnabled=true;
    c.drawImage(img,x,y,w,h,(s-width)*.5,s*.935-height,width,height);
    p.lastDraw=key;
    return true;
  }
  function status(p,expression) {
    if(expression==='sleep')return '睡着啦';
    if(expression==='eating')return '吃得好香';
    if(expression==='happy')return '好开心';
    if(expression==='excited')return '好兴奋';
    if(p===dog&&shy>Date.now())return '偷偷看你';
    if(game?.phase==='search')return '找玩具';
    if(game?.phase==='carry'&&p.i)return '叼回来啦';
    if(game?.phase==='pass'||game?.chaser===p)return '玩球中';
    if(p.running)return p.i?'跑来跑去':'散步中';
    if(p.rest)return ({sofa:'趴沙发',perch:'看风景',window:'趴窗边',bed:'睡着啦'})[p.rest];
    const state=api.stats(p.id);
    if(state.full<25)return '肚子饿了';
    if(state.energy<25)return '有点困';
    if(state.mood<25)return '想被抱抱';
    if(p.frame==='bow'||p.frame==='paw')return '想一起玩';
    return p.i?'等你扔球':'发呆中';
  }
  function drawPet(p) {
    const {w,h,back,depth}=view;
    const x=p.x*w,y=(back+p.y*depth)*h;
    const scale=footprint(p);
    const bounce=reduce.matches?0:p.running?p.step:0;
    if(p.bounce!==bounce) {
      p.shadow.style.transform='scale('+(1-bounce*1.55).toFixed(3)+')';
      p.bounce=bounce;
    }
    const expression=api.expression(p.id)||p.pose;
    const key=p.frame;
    const custom=!!(key&&drawAtlas(p,key)&&(!api.expression(p.id)||game||formation||p.running));
    if(p.custom!==custom) {
      p.custom=custom;p.host.classList.toggle('moving',custom);
    }
    if(custom) {
      const natural=(key==='run'||key==='bound'||key==='land'||!p.i)?1:-1;
      const direction=natural===p.facing?1:-1;
      const t='translateY('+(-100*bounce).toFixed(2)+'%) rotate('+p.lean.toFixed(3)+'rad) scaleX('+direction+')';
      if(t!==p.lastT){p.canvas.style.transform=t;p.lastT=t}
    }
    const restingPose=(!custom && (expression==='idle'||expression==='sleep'));
    if(restingPose!==p.breath){p.host.toggleAttribute('data-rest',restingPose);p.breath=restingPose}
    const size=scale*(p.brush>clock&&!reduce.matches?1+.025*Math.sin((p.brush-clock)*18):1);
    const transform='translate3d('+(x-p.cx).toFixed(2)+'px,'+(y-p.cy).toFixed(2)+'px,0) scale('+size.toFixed(4)+')';
    if(p.transform!==transform){p.host.style.transform=transform;p.transform=transform}
    const z=4+Math.round(30*limit(p.y,0,1));
    if(z!==p.z){p.host.style.zIndex=z;p.z=z}
    if(!p.bubble.classList.contains('quiet')) {
      const width=Math.min(220,.51*w)*size*.5+5;
      const shift=(limit(x,width,w-width)-x)/size;
      if(shift!==p.shift){p.host.style.setProperty('--shift-x',shift+'px');p.shift=shift}
    }
    setLabel(p,status(p,expression));
  }

  function prepareBall() {
    icon.className='toy '+ball.kind;
    room.classList.toggle('toy-lost',ball.hidden);
    const label=ball.kind==='ball'?'皮球':'毛线球';
    wool.setAttribute('aria-label',ball.hidden?'从沙发下找出'+label:'拖动或轻拍'+label);
    wool.title=wool.getAttribute('aria-label');
    if(ball.hidden){ball.x=anchor('gap').x;ball.y=0}
    else {ball.x=limit(ball.x,view.r,1-view.r);ball.y=limit(ball.y,.04,.98)}
  }
  function drawBall() {
    const {w,h,back,depth}=view;
    const holding=game?.phase==='carry',picked=gesture?.type==='ball';
    const {x,y}=ball.hidden?anchor('gap'):ball;
    const scale=ball.hidden?.51:holding?.7:picked?1.13:.83+.2*y;
    const delta=ball.z*w;
    const transform='translate3d('+(x*w).toFixed(2)+'px,'+((back+y*depth)*h-delta).toFixed(2)+'px,0) scale('+scale.toFixed(3)+')';
    if(ball.transform!==transform){wool.style.transform=transform;ball.transform=transform}
    if(delta!==ball.lift){wool.style.setProperty('--lift',delta/scale+'px');ball.lift=delta}
    const spin='rotate('+ball.angle.toFixed(3)+'rad)';
    if(spin!==ball.spin){icon.style.transform=spin;ball.spin=spin}
    if(holding!==ball.hold){wool.classList.toggle('caught',holding);ball.hold=holding}
  }
  function paint() {
    if(!view)return;
    drawPet(cat);drawPet(dog);drawBall();
  }
  function pop() {
    if(!reduce.matches) {
      wool.classList.remove('pop');
      requestAnimationFrame(()=>requestAnimationFrame(()=>wool.classList.add('pop')));
    }
  }
  function launch(x,y,z=0) {
    ball.vx=x;ball.vy=y;ball.vz=reduce.matches?0:z;
    ball.z=0;
  }
  function stopGame() {
    if(game)for(const p of pets)if(!p.sleep&&!p.rest)stand(p);
    game=null;launch(0,0);changed();
    if(pending)shareSoon();
  }
  function shareSoon() {
    pending=true;
    clearTimeout(sendTimer);
    sendTimer=setTimeout(send,Math.max(420,(sendAfter-time())*1000));
  }
  async function send() {
    if(sharing||!pending||gesture?.type==='ball'||game?.human&&game.phase!=='search')return;
    pending=false;
    if(!api.online())return;
    sharing=true;sendAfter=time()+2.8;
    try {
      const result=await api.share({kind:ball.kind,x:Math.round(1000*limit(ball.x,0,1)),y:Math.round(1000*limit(ball.y,0,1)),hidden:ball.hidden});
      if(Number.isSafeInteger(result?.at))lastRemote=Math.max(lastRemote,result.at);
      changed();
    }catch{/* This is an optional placement, not a failed care action. */}
    finally{sharing=false;if(pending)shareSoon()}
  }
  function receive(data) {
    if(!Number.isSafeInteger(data?.at)||data.at<=lastRemote||typeof data.name!=='string'||
      !['yarn','ball'].includes(data.kind)||![data.x,data.y].every(Number.isFinite))return;
    lastRemote=data.at;changed();
    if(data.name===api.name()||sharing||pending||gesture||game?.human)return;
    remote=data;
  }
  function unpack() {
    const data=remote;remote=null;
    Object.assign(ball,{kind:data.kind,hidden:data.hidden===true,x:data.x/1000,y:data.y/1000});
    prepareBall();launch(0,0);
    const subject=Array.from(data.name).slice(0,10).join(''),toy=ball.kind==='ball'?'皮球':'毛线球';
    if(ball.hidden) {
      search(false);
      message(subject+' 把'+toy+'藏在沙发下了，找找看',5000);
    } else {
      if(!dog.sleep&&shy<Date.now())navigate(dog,limit(ball.x+(ball.x>.5?-.14:.14),.2,.8),ball.y,'curious',.44);
      pop();message(subject+' 把'+toy+'留在了这里',4500);
    }
    keep(7);changed();
  }
  function endGame() {
    const human=game?.human;
    stopGame();keep(human?5:2);
    if(human)shareSoon();
  }
  function search(human=true) {
    stopGame();
    ball.hidden=true;prepareBall();
    game={phase:'search',at:clock,human};
    const x=anchor('gap').x;
    navigate(cat,x-(view.small?.205:.143),.133,'seek',.64);
    navigate(dog,Math.min(x+.097,.86),.189,'seek',.72);
    message('球滚进沙发底下了，点一下沙发试试',4900);
    if(human)shareSoon();
    changed();
  }
  function retrieve() {
    stopGame();ball.hidden=false;prepareBall();
    ball.x=anchor('gap').x;ball.y=.035;
    launch(-.58,1.25,.26);pop();api.sound('tap');
    game={phase:'roll',at:clock,human:true};
    message('找到了！',1750);
  }
  function swap() {
    stopGame();ball.hidden=false;
    ball.kind=ball.kind==='ball'?'yarn':'ball';
    ball.x=.89;ball.y=.045;prepareBall();launch(-.87,1.46,.42);
    game={phase:'roll',at:clock,human:true};
    message(ball.kind==='ball'?'换成了甲鱼最爱的皮球':'换成了淑雅的毛线球');
    api.sound('tap');pop();
  }
  function approach(p) {
    const width=floorX(p,ball.y);
    const offset=width*(p.i?.367:.415)+view.r*.46;
    const side=ball.x<offset+.105?1:ball.x>1-offset-.105?-1:p.x>ball.x?1:-1;
    return {x:limit(ball.x+side*offset,width*.43,1-width*.43),
      y:limit(ball.y+view.r*.64/view.ratio,.12,1),facing:-side};
  }
  function toss(vx,vy,force) {
    stand(cat);if(shy<=Date.now())stand(dog);
    const speed=Math.hypot(vx,vy*view.ratio);
    const chaser=force||(speed>.93&&shy<Date.now()?dog:cat);
    launch(vx,vy,Math.min(.47,speed*.24));
    game={phase:'chase',chaser,at:clock,human:true,speed};
    api.sound('tap');changed();
  }
  // The same object is playable during a spontaneous rally or an invited one.
  function pass(owner) {
    if(!view||gesture||formation||watching()||selected)return;
    if(ball.hidden&&!owner){search(false);return}
    if(owner){ball.hidden=false;ball.kind=owner==='dog'?'ball':'yarn';prepareBall()}
    stopGame();
    game={phase:'gather',at:clock,human:!!owner,turn:owner==='dog'?dog:cat,hits:0};
    for(const p of pets) {
      stand(p);navigate(p,p.i?.781:.219,.63,'seek',.71);
    }
  }
  function roll(dt,friction=2.1) {
    if(!ball.vx&&!ball.vy&&!ball.vz&&!ball.z)return;
    const {r,ratio}=view;
    const falloff=Math.exp(-friction*dt);
    const dx=ball.vx*(1-falloff)/friction,dy=ball.vy*(1-falloff)/friction;
    ball.x+=dx;ball.y+=dy;ball.angle+=(dx+dy*ratio*.57)/r;
    ball.vx*=falloff;ball.vy*=falloff;
    if(ball.x<r||ball.x>1-r) {
      ball.x=limit(ball.x,r,1-r);ball.vx*=-.68;
    }
    if(ball.y<.017||ball.y>.98) {
      if(ball.y<.017&&game?.phase==='chase'&&Math.abs(ball.x-anchor('gap').x)<.104) {
        search();return;
      }
      ball.y=limit(ball.y,.017,.98);ball.vy*=-.58;
    }
    if(ball.z>0||ball.vz) {
      ball.z+=ball.vz*dt;ball.vz-=2.45*dt;
      if(ball.z<0) {ball.z=0;ball.vz=Math.abs(ball.vz)>.13?-ball.vz*.42:0}
    }
    if(Math.hypot(ball.vx,ball.vy*ratio)<.023)ball.vx=ball.vy=0;
  }
  function rally(t) {
    const g=game,p=g.turn;
    const target=q=>q.x+(q.i?-1:1)*floorX(q)*.415;
    const level=.63-view.r*.56/view.ratio;
    if(g.phase==='gather') {
      if(pets.some(q=>q.goal))return;
      g.phase='pass';g.at=clock;
      g.origin={x:ball.x,y:ball.y};
      return;
    }
    const u=limit(t/(g.hits?.83:.57),0,1);
    const z=g.hits?(1-Math.exp(-2.2*u))/.88919684:smooth(u);
    ball.x=g.origin.x+(target(p)-g.origin.x)*z;
    ball.y=g.origin.y+(level-g.origin.y)*z;
    ball.angle=g.origin.angle||0;
    ball.angle+=(ball.x-g.origin.x)/view.r;
    ball.z=reduce.matches?0:.033*Math.sin(Math.PI*u);
    p.frame=u>.82?'push':'bow';p.lean=p.facing*.035*u;
    const other=p===dog?cat:dog;
    other.frame=u<.24?'push':'bow';other.lean=0;
    if(u>=1) {
      pop();
      if(++g.hits===6){endGame();return}
      g.turn=other;g.origin={x:ball.x,y:ball.y,angle:ball.angle};g.at=clock;
    }
  }
  function advanceGame(dt) {
    const g=game,t=clock-g.at;
    if(g.phase==='pass'||g.phase==='gather'){rally(t);return}
    if(g.phase==='search') {
      for(const p of pets)if(!p.goal) {
        p.lean=.07*Math.sin(t*5+p.i);p.frame=Math.sin(t*4+p.i*3)>.45?'push':'bow';
      }
      if(t>5.4){stopGame();keep(6)}
      return;
    }
    if(g.phase==='carry') {
      ball.x=limit(dog.x+floorX(dog)*dog.facing*.315,view.r,1-view.r);
      ball.y=dog.y;ball.z=floorX(dog)*(.34+dog.step*.82);
      if(!dog.goal) {
        dog.frame='push';dog.facing=-1;
        ball.x=dog.x-floorX(dog)*.36;
        ball.y=.815;ball.z=.028;
        ball.vz=0;ball.vx=-.19;ball.vy=.19;
        g.at=clock;g.phase='roll';api.say('dog','再扔一次！');pop();
      }
      return;
    }
    roll(dt);
    if(game!==g)return;
    if(g.phase==='roll') {
      if(t>2.7||(!ball.vx&&!ball.vy&&!ball.vz&&!ball.z&&t>.6))endGame();
      return;
    }
    const p=g.chaser;
    if(g.phase==='catch') {
      p.frame=t<.22?'push':'bow';p.lean=p.facing*.066*Math.sin(t*8);
      if(t>.39) {
        if(p===cat) {
          launch((ball.x>.5?-1:1)*range(.43,.78),ball.y>.7?-.51:.57,.225);
          g.phase='roll';g.at=clock;pop();
        } else {
          g.phase='carry';g.at=clock;
          navigate(dog,.5+floorX(dog,.78)*.35,.78,'bring',.62);
        }
      }
      return;
    }
    if(t<(p.i?.11:.23))return;
    const mark=approach(p);
    if((Math.hypot(mark.x-p.x,(mark.y-p.y)*view.ratio)<.038&&ball.z<.065&&
        Math.hypot(ball.vx,ball.vy*view.ratio)<.77)||t>3) {
      p.goal=null;p.running=false;p.facing=mark.facing;p.frame='push';p.lean=0;
      g.phase='catch';g.at=clock;launch(0,0);pop();
    } else navigate(p,mark.x,mark.y,'chase',p.i?1.07:.74);
    const other=p===cat?dog:cat;
    if(!other.sleep&&!other.rest&&shy<Date.now()){other.facing=ball.x>other.x?1:-1;other.frame='bow'}
  }

  function select(id='') {
    const was=selected;
    selected=id===selected?'':id;
    cards.dataset.open=selected;
    for(const p of pets)$('profile-'+p.id).setAttribute('aria-expanded',String(selected===p.id));
    if(selected) {
      stopGame();
      const p=pet(selected);
      if(p.goal)stand(p);
      const panel=$('panel-'+selected);
      panel.scrollTop=0;panel.querySelector('.dismiss').focus({preventScroll:true});
      if(p.sleep>Date.now())api.say(p.id,p.i?'嗯……再睡一下。':'喵……还没睡够呢。');
    }else if(was)keep(4);
  }
  function close(refocus=false) {
    const id=selected;
    if(!id)return;
    select();
    if(refocus)$('profile-'+id).focus({preventScroll:true});
  }
  function point(e) {
    const rect=room.getBoundingClientRect();
    const x=(e.clientX-rect.left)/view.w;
    const y=((e.clientY-rect.top)/view.h-view.back)/view.depth;
    return {x,y,t:e.timeStamp};
  }
  function drag(e) {
    const g=gesture;
    if(!g||e.pointerId!==g.id)return;
    const pos=point(e);
    g.length+=Math.hypot((pos.x-g.last.x)*view.w,(pos.y-g.last.y)*view.ratio*view.w);
    g.last=pos;
    if(g.type==='ball') {
      if(g.length<4)return;
      if(ball.hidden){ball.hidden=false;prepareBall()}
      ball.x=limit(pos.x+g.dx,view.r,1-view.r);ball.y=limit(pos.y+g.dy,.025,.98);
      ball.angle+=(ball.x-g.prevX)/view.r;g.prevX=ball.x;
      g.samples.push(pos);
      while(g.samples.length>2&&pos.t-g.samples[0].t>100)g.samples.shift();
      for(const p of pets) {
        if(p.rest||p.sleep||p===dog&&shy>Date.now())continue;
        p.facing=ball.x>p.x?1:-1;p.frame='paw';
      }
    } else if(g.length>12) {
      const p=g.pet;
      if(!g.rubbing) {g.rubbing=true;stand(p);face(p,'happy',1.9)}
      p.brush=clock+.3;
    }
  }
  function release(e,cancel=false) {
    const g=gesture;
    if(!g||(e&&e.pointerId!==g.id))return;
    const wasHidden=ball.hidden;
    if(e&&!cancel&&g.length>3)drag(e);
    gesture=null;
    if(g.el.hasPointerCapture(g.id))g.el.releasePointerCapture(g.id);
    g.el.dataset.ignoreUntil=String(time()+.65);
    if(cancel) {
      if(g.type==='ball')for(const p of pets)if(p.frame==='paw')stand(p);
      changed();return;
    }
    keep(6);
    if(g.type==='pet') {
      if(g.rubbing) {
        if(api.canStroke(g.pet.id))api.stroke(g.pet.id);
        else message('摸到啦，等连上小窝再记进日记。');
      } else select(g.pet.id);
      return;
    }
    if(g.length<6) {
      if(wasHidden||g.hidden)retrieve();
      else toss(ball.x>.5?-.68:.68,-.32);
      return;
    }
    const a=g.samples[0],b=g.last,dt=Math.max(35,b.t-a.t)/1000;
    const vx=(b.x-a.x)/dt,vy=(b.y-a.y)/dt;
    const speed=Math.hypot(vx,vy*view.ratio);
    const k=Math.min(.66,2.55/(speed||1));
    if(Math.abs(ball.x-anchor('gap').x)<.124 && b.y<.096)search();
    else if(speed*k<.14) {
      for(const p of pets)if(p.frame==='paw')stand(p);
      pop();shareSoon();changed();
    } else toss(vx*k,vy*k);
  }
  room.addEventListener('pointerdown',e=>{
    if(!view||!resting()||watching()||formation||gesture||!e.isPrimary||e.button!==0)return;
    const el=e.target.closest('.pet,#wool');
    if(!el||el.disabled)return;
    if(el===wool||selected!==el.id)close();
    const airborne=ball.z/view.ratio;
    api.interrupt();stopGame();hint.classList.remove('visible');
    if(el===wool){remote=null;ball.y=limit(ball.y-airborne,.025,.98)}
    const pos=point(e);
    gesture={type:el===wool?'ball':'pet',id:e.pointerId,el,pet:pet(el.id),last:pos,
      length:0,dx:ball.x-pos.x,dy:ball.y-pos.y,prevX:ball.x,samples:[pos],hidden:ball.hidden};
    if(el===wool) {
      for(const p of pets)if(p.goal&&!(p===dog&&shy>Date.now()))stand(p);
    }else if(gesture.pet.goal&&gesture.pet.y>=0)stand(gesture.pet);
    el.setPointerCapture(e.pointerId);e.preventDefault();
  });
  room.addEventListener('pointermove',drag);
  room.addEventListener('pointerup',e=>release(e));
  room.addEventListener('pointercancel',e=>release(e,true));
  room.addEventListener('lostpointercapture',e=>release(e,true));
  room.addEventListener('contextmenu',e=>e.preventDefault());
  function activate(e,fn) {
    if(e.detail && Number(e.currentTarget.dataset.ignoreUntil)>time())return;
    if(!formation&&!watching())fn();
  }
  wool.onclick=e=>activate(e,()=>{close();stopGame();if(ball.hidden)retrieve();else toss(ball.x>.5?-.64:.64,-.42)});
  for(const p of pets) {
    p.el.onclick=e=>activate(e,()=>select(p.id));
    $('profile-'+p.id).onclick=()=>select(p.id);
    $('panel-'+p.id).querySelector('.dismiss').onclick=()=>close(true);
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){close(true);release(null,true)}});
  document.addEventListener('click',e=>{
    if(e.target.closest('.act,#btn-punish-dog,#btn-coop,#btn-reset,#btn-hug')) {
      release(null,true);close();stopGame();keep(6);
    }
  },true);
  const places={
    'view-outside':()=>api.scene('window'),
    perch:()=>{visit(cat,'perch');message('这里能看见整个家。')},
    bed:()=>{visit(cat,'bed');message('给淑雅找了个暖和的地方。')},
    sofa:()=>{if(ball.hidden)retrieve();else {visit(dog,'sofa');message('把球拖到沙发下面，看看它俩会怎么办。')}},
    basket:swap
  };
  for(const [id,fn] of Object.entries(places))$(id).onclick=()=>{
    if(gesture||watching()||formation)return;
    close();stopGame();keep(7);fn();
  };
  room.addEventListener('click',e=>{
    if(e.target!==room||!view||e.defaultPrevented||watching()||formation||gesture)return;
    if(selected){close();return}
    const pos=point(e);
    if(pos.y<-.03)return;
    api.interrupt();stopGame();keep();
    const x=limit(pos.x,.17,.83),y=limit(pos.y,.1,.96);
    ripple.style.left=(pos.x*100)+'%';ripple.style.top=((view.back+pos.y*view.depth)*100)+'%';
    ripple.classList.remove('go');requestAnimationFrame(()=>requestAnimationFrame(()=>ripple.classList.add('go')));
    if(shy>Date.now()) {
      api.say('dog','我先在这里待一会儿……');
      navigate(cat,x,y,'beckon',.36);
    } else {
      const awake=cat.sleep<Date.now();
      const comes=awake&&(Math.random()<.42||x<.34);
      const gap=limit(floorX(cat,y)*.88,.25,.39);
      const dogX=comes&&x<.34?x+gap:x;
      navigate(dog,dogX,y,'beckon',.68);
      if(comes)navigate(cat,limit(dogX-gap,.17,.83),y,'beckon',.33);
      else if(awake&&!cat.rest&&!cat.goal) {
        cat.frame='sit';cat.facing=dogX>=cat.x?1:-1;
        if(Math.random()<.28)api.say('cat','我在这儿看着就好。');
      }
    }
  });

  // Preserve the existing fireworks and pair scenes. Bring the actors to
  // their real stage marks first. A tap can abort that walk as well.
  function lineup(signal) {
    if(!view||signal.aborted)return Promise.resolve();
    release(null,true);close();stopGame();
    for(const p of pets) {
      stand(p);navigate(p,p.i?.71:.29,view.seat,'line',1.28);
    }
    room.classList.add('forming');
    return new Promise(resolve=>{
      function done() {
        if(formation?.done!==done)return;
        clearTimeout(fallback);signal.removeEventListener('abort',done);
        for(const p of pets) {
          if(!signal.aborted){p.x=p.i?.71:.29;p.y=view.seat}
          stand(p);
        }
        formation=null;room.classList.remove('forming');keep(5);
        paint();resolve();
      }
      const fallback=setTimeout(done,920);
      formation={done};signal.addEventListener('abort',done,{once:true});
    });
  }
  function react(id,look,ms) {
    if(!view)return;
    const p=pet(id);
    if(game)stopGame();
    const returnToRug=p.rest||p.y<.04;
    stand(p);keep(ms*.001+1);
    if(returnToRug)navigate(p,p.i?.73:.27,.4,'walk',.76);
    if(look==='sleep')p.sleep=Date.now()+32000;
    if(look==='happy'&&p.i)shy=0;
    if(look==='happy')p.brush=clock+.4;
  }
  function punish(at=Date.now()) {
    if(!view)return;
    shy=deadline(at+48000,48000);
    if(shy<=Date.now()){shy=0;return}
    stopGame();stand(dog);
    navigate(dog,.816,.18,'shy',.47);
    dog.next=clock+4;changed();
  }
  function reset() {
    release(null,true);stopGame();close();
    for(const p of pets){stand(p);p.x=p.i?.71:.29;p.y=view.seat}
    Object.assign(ball,{x:.5,y:.8,kind:'yarn',hidden:false});
    shy=0;remote=null;pending=false;prepareBall();save();
  }
  function advance(p,dt) {
    if(p.goal)move(p,dt);
    else if(p.until&&p.until<=clock)face(p,'idle');
    if(p.sleep&&p.sleep<=Date.now()) {stand(p);p.next=clock+.3}
    else if(p.sleep>Date.now()&&!p.goal&&p.pose!=='sleep'&&!api.expression(p.id))face(p,'sleep');
    if(p===dog&&shy>0&&shy<=Date.now()&&!p.goal)p.next=0;
    if(!p.goal&&!occupied()&&!p.sleep&&clock>=p.next&&!api.expression(p.id)&&!reduce.matches)stroll(p);
  }
  function tick(now) {
    frame=0;
    if(!resting())return;
    if(frameDue(now)&&view) {
      clock=now*.001;
      const dt=limit(clock-last,0,.055);last=clock;
      if(!watching()) {
        if(remote&&!occupied()&&api.online())unpack();
        if(game)advanceGame(dt);
        for(const p of pets)advance(p,dt);
        paint();
      }
      if(dirty&&clock>=writeAt)save();
    }
    frame=requestAnimationFrame(tick);
  }
  function pause() {
    release(null,true);cancelAnimationFrame(frame);frame=0;
    if(view)save();
  }
  function resume() {
    if(!resting())return;
    clock=last=time();fit();
    if(!frame)frame=requestAnimationFrame(tick);
  }
  new ResizeObserver(fit).observe(room);
  document.addEventListener('visibilitychange',()=>document.hidden?pause():resume());
  addEventListener('pagehide',pause);addEventListener('pageshow',resume);
  new MutationObserver(()=>{if(resting())resume();else pause()}).observe(document.body,{attributes:true,attributeFilter:['class']});
  resume();
  if(!view)return;
  for(const p of pets) {
    if(p.rest==='bed'&&!p.sleep)p.rest='';
    if(p.rest) {
      const wake=p.sleep;rest(p,p.rest);p.sleep=wake;
    }
    if(p.sleep>Date.now())face(p,'sleep');
  }
  if(ball.hidden)search(false);
  else if(shy>Date.now())punish(shy-48000);
  else if(night()&&!fresh) {
    cat.x=.5-floorX(cat)*.375;dog.x=.5+floorX(dog)*.375;
    for(const p of pets){p.sleep=Date.now()+41000;face(p,'sleep')}
  } else if(!fresh&&!reduce.matches) {
    if(saved.at&&Math.random()<.54)rest(cat,'perch');
    if(!dog.sleep)navigate(dog,.71,.72,'greet',.38);
  }
  if(!saved.taught) {
    message('轻拨球给淑雅，甩远一点让甲鱼追',6200);
    setTimeout(()=>{if(resting()&&!occupied())message('点它们看状态，来回滑动就能摸摸',4700)},6750);
  } else if(!ball.hidden && !shy) {
    message(choose(['试试点一下玩具篮换球','点点地毯，看看谁会跑过来','把球藏进沙发下面试试','摸摸它们，或者一起看看窗外']),3900);
  }
  paint();changed();
  return {lineup,pass,react,punish,receive,reset,message,
    look:id=>pet(id).pose,
    busy:()=>occupied()||pets.some(p=>p.sleep>Date.now()||p.goal?.place)||shy>Date.now(),
    focus:select};
}
