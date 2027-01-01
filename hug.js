import {frameDue} from './frames.js';

// A small, self-contained scene. All positions are evaluated from elapsed time,
// so a slow frame never changes a rocket's flight path or the end of the hug.
const TAU = Math.PI * 2;
const clamp = n => Math.max(0, Math.min(1, n));
const mix = (a,b,t) => a + (b-a)*t;
function ease(a,b,t) {
  const f = clamp((t-a)/(b-a));
  return f*f*(3-2*f);
}

async function picture(name) {
  const image = new Image();
  image.decoding = 'async';
  image.src = new URL('art/' + name + '.webp', import.meta.url);
  await image.decode();
  return image;
}

export async function prepare() {
  const [embrace, steps, dusk] = await Promise.all(['hug','meet','wish-night'].map(picture));
  return (canvas, signal) => play(canvas, signal, {embrace,steps,dusk});
}

// A warm core and a larger, softer halo, cached instead of blurring every spark.
function light(color) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 48;
  const c = tile.getContext('2d');
  const g = c.createRadialGradient(24,24,0,24,24,24);
  g.addColorStop(0,'#ffffff');
  g.addColorStop(.12,'#fffbe4');
  g.addColorStop(.22,color+'f0');
  g.addColorStop(.42,color+'66');
  g.addColorStop(.72,color+'20');
  g.addColorStop(1,color+'00');
  c.fillStyle=g;
  c.fillRect(0,0,48,48);
  return tile;
}

// Seconds until burst, x, y, radius (in room heights), palette, silhouette.
// The first lift-off comes after the paws meet. The last shell draws a heart.
const score = [
  [1.96,.208,.305,.232,0], [2.33,.784,.32,.22,1],
  [2.91,.50,.155,.113,3,true],
  [3.38,.296,.228,.155,2], [3.82,.816,.39,.17,0],
  [4.25,.18,.41,.165,3], [4.59,.704,.185,.15,2],
  [5.08,.238,.302,.235,1], [5.18,.768,.295,.228,0],
  [5.46,.50,.152,.121,3,true]
];
function display(narrow) {
  const palettes = [
    ['#ffab32','#ffe089','#ff6f63'],
    ['#ff598c','#ffafca','#ffa657'],
    ['#6ce2ff','#9d92ff','#fff3a2'],
    ['#ff3764','#ff76ae','#ffad91']
  ];
  const lights = new Map();
  return score.map(([when,x,y,radius,scheme,heart])=>{
    const colors=palettes[scheme];
    if (narrow && !heart) {
      x += x < .5 ? -.038 : .038;
      radius *= .91;
    }
    if (narrow && heart) { y+=.034; radius*=1.23; }
    const sparks = [];
    const count = heart ? 59 : narrow ? 47 : 71;
    for(let i=0;i<count;i++) {
      const a = TAU*(i+(heart ? 0 : Math.random()*.75))/count;
      let vx,vy;
      if (heart) {
        // A parametric heart in screen coordinates.
        vx = Math.sin(a)**3;
        vy = (-13*Math.cos(a)+5*Math.cos(2*a)+2*Math.cos(3*a)+Math.cos(4*a)-2)/16;
      } else {
        const speed = (.82+.22*Math.random())*(i%3 ? 1 : .38+.33*Math.random());
        vx = Math.cos(a)*speed;
        vy = Math.sin(a)*speed;
      }
      const color=colors[i%colors.length];
      if(!lights.has(color)) lights.set(color,light(color));
      sparks.push({vx,vy,color,glow:lights.get(color),weight:.72+Math.random()*.56,
        phase:Math.random()*TAU, life:heart ? 1.17 : .83+Math.random()*.52});
    }
    return {when,x,y,radius,heart,sparks};
  });
}

function fireworks(c, w, h, t, bursts) {
  const scale = Math.min(h,w*.95),unit = scale/390;
  c.save();
  c.lineCap='round';
  c.globalCompositeOperation='lighter';
  for(const {when,x,y,radius,heart,sparks} of bursts) {
    const age=t-when;
    if (age<-.57 || age>1.36) continue;
    const X=x*w, Y=y*h, R=radius*scale, first=sparks[0];
    if (age<0) {
      if (heart) continue;
      // A rising comet trails gold dust as it slows near the apex.
      for (let i=0;i<17;i++) {
        const u=1+(age-i*.011)/.57;
        if (u<0) break;
        const px=X+(x<.5?1:-1)*h*.093*(1-u)+Math.sin(i*3.6)*i*.09*unit;
        const py=Y+(.65-y)*h*(1-u)*(1-.54*u);
        const size=(i?8-i*.27:21)*unit;
        c.globalAlpha=(1-i/17)*.94;
        c.drawImage(first.glow,px-size/2,py-size/2,size,size);
      }
      continue;
    }
    // Exponential drag in both axes, gravity only in the vertical direction.
    const expansion=1-Math.exp(-3.45*age);
    const span=R*expansion;
    const gravity=(heart ? .033 : .102)*scale;
    const trail=Math.max(0,age-(heart?.065:.145));
    const prev=R*(1-Math.exp(-3.45*trail));
    if(age<.43) {
      const g=c.createRadialGradient(X,Y,0,X,Y,R*1.36);
      g.addColorStop(0,first.color+'a8'); g.addColorStop(1,first.color+'00');
      c.globalAlpha=(1-age/.43)*.58;
      c.fillStyle=g;c.fillRect(X-1.4*R,Y-1.4*R,R*2.8,R*2.8);
    }
    for (const s of sparks) {
      if(age>s.life) continue;
      const power=(1-ease(.45*s.life,s.life,age))*(.84+.16*Math.cos(age*22+s.phase));
      const px=X+s.vx*span, py=Y+s.vy*span+gravity*age*age;
      c.globalAlpha=power*(heart ? .42 : .77);
      c.lineWidth=Math.max(.65,1.56*unit*s.weight*(1-age*.52));
      c.strokeStyle=s.color;
      c.beginPath();
      c.moveTo(X+s.vx*prev,Y+s.vy*prev+gravity*trail*trail);
      c.lineTo(px,py); c.stroke();
      const size=(heart?10.2:12.6)*unit*s.weight;
      c.globalAlpha=power;
      c.drawImage(s.glow,px-size/2,py-size/2,size,size);
      if(!heart && age>.18 && s.weight>1.03) {
        c.globalAlpha=power*.65;
        c.drawImage(s.glow,X+s.vx*prev-3*unit,Y+s.vy*prev+gravity*trail*trail-3*unit,6*unit,6*unit);
      }
    }
  }
  c.restore();
}

function shadow(c,x,y,size) {
  c.save();
  c.translate(x,y);
  c.scale(size,size*.15);
  const g=c.createRadialGradient(0,0,0,0,0,.5);
  g.addColorStop(0,'#77342590');g.addColorStop(.55,'#963d2e42');g.addColorStop(1,'#ae542800');
  c.fillStyle=g;c.fillRect(-.5,-.5,1,1);
  c.restore();
}

// The rows in meet.webp have slightly different baselines. Anchor the feet,
// so the turn, airborne stride and open arms meet the rug in the same place.
const rows = [
  {top:36,end:526,feet:514,extent:447},
  {top:532,end:1006,feet:998,extent:451},
  {top:1008,end:1504,feet:1489,extent:469}
];
function approach(c, sheet, layout, time, returning) {
  const {w,size,feet,left,right}=layout;
  for(const side of [0,1]) {
    const start = side ? right : left;
    const inward = side ? -1 : 1;
    const s = time + (side ? -.04 : 0);
    const step=clamp((s-.38)/.59);
    const jump=4*step*(1-step);
    const close=ease(.93,1.18,s);
    const p=clamp((s-.39)/.6);
    const x=mix(start,w/2-inward*size*.394,p) + inward*size*.081*close;
    const y=feet-size*(returning ? .079 : .136)*jump;
    const row = s>=.957 ? 2 : (!returning && step>0 && step<1 ? 1 : 0);
    const {top,end,feet:baseline,extent}=rows[row];
    const scale=size*.869/extent;
    shadow(c,x,feet,size*(.9-.18*jump));
    c.drawImage(sheet,side*512,top,512,end-top,
      x-(side?240:263)*scale,y-(baseline-top)*scale,512*scale,(end-top)*scale);
  }
}

function sentiment(c,x,y,r,alpha) {
  c.save();
  c.globalAlpha=alpha;
  c.translate(x,y);
  c.scale(r,r);
  c.beginPath();
  c.moveTo(0,.91);
  c.bezierCurveTo(-.24,.7,-1,.18,-1,-.36);
  c.bezierCurveTo(-1,-.99,-.28,-1.1,0,-.62);
  c.bezierCurveTo(.32,-1.10,1,-.99,1,-.36);
  c.bezierCurveTo(1,.18,.24,.7,0,.91);
  const g=c.createLinearGradient(-.3,-.95,.3,.9);
  g.addColorStop(0,'#ffbcb3');g.addColorStop(.44,'#ff637b');g.addColorStop(1,'#df2c58');
  c.fillStyle=g;c.fill();
  c.fillStyle='#fff3e1';c.beginPath();c.ellipse(-.52,-.49,.21,.10,-.72,0,TAU);c.fill();
  c.restore();
}

function cuddle(c, image, layout, t, still) {
  const {w,h,feet,size}=layout;
  const hold=t-1.18;
  const height=size*.939;
  const width=height*image.width/image.height;
  shadow(c,w/2,feet,width*.886);
  c.save();
  c.translate(w/2,feet);
  if (!still) c.rotate(Math.sin(hold*3.4)*.021*ease(0,.44,hold)*ease(6.69,6.27,t));
  c.drawImage(image,-width/2,-height*.967,width,height);
  c.restore();
  if(still) return;
  // A little heart at first contact. It clears the sky before the fireworks.
  const p=clamp(hold/1.26);
  if(p<1) sentiment(c,w*.5,feet-height*(.885+p*.29),height*(.072+.022*Math.sin(p*Math.PI)),
    ease(0,.12,p)*ease(1,.59,p));
}

function play(canvas, signal, art) {
  const c=canvas.getContext('2d');
  if (!c) throw new Error('Animation canvas unavailable');
  const stage=canvas.parentElement;
  const cat=stage.querySelector('.resident.cat'),dog=stage.querySelector('.resident.dog');
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=still?3.7:7.84;
  let layout, bursts;
  function measure() {
    const w=stage.clientWidth,h=stage.clientHeight;
    const scale=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(w*scale);
    canvas.height=Math.round(h*scale);
    c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    const size=cat.offsetWidth;
    layout={w,h,size,feet:cat.offsetTop+size*.924,left:cat.offsetLeft+size/2,right:dog.offsetLeft+size/2};
    bursts=display(w/h<1.85);
  }
  function draw(t) {
    const {w,h}=layout;
    c.clearRect(0,0,w,h);
    const night=still?1:ease(.86,1.78,t)*ease(6.98,6.06,t);
    if (night>0) {
      c.globalAlpha=night;
      // Crop around the horizon so the original stars stay round on tall screens.
      const sw=Math.min(art.dusk.width,art.dusk.height*w/h);
      c.drawImage(art.dusk,(art.dusk.width-sw)*.5,0,sw,art.dusk.height,0,0,w,h);
      c.globalAlpha=1;
      if (!still || t>.28) fireworks(c,w,h,still?5.94:t,bursts);
    }
    if(still || (t>=1.18 && t<6.66)) cuddle(c,art.embrace,layout,t,still);
    else approach(c,art.steps,layout,Math.min(t,duration-t),t>6);
  }
  return new Promise((resolve,reject)=>{
    let frame, start, last=-1, resize=true;
    function measureSoon(){resize=true;}
    function stop(error) {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',measureSoon);
      signal.removeEventListener('abort',cancel);
      canvas.width=canvas.height=1;
      if(error) reject(error); else resolve();
    }
    function cancel(){stop();}
    function tick(now) {
      if (start===undefined) start=now;
      const t=(now-start)/1000;
      if(t>=duration) return stop();
      try {
        const repaint=resize || (still ? last<=.28 && t>.28 : frameDue(now));
        if(resize) {measure();resize=false;}
        if(repaint) draw(t);
        last=t;
        frame=requestAnimationFrame(tick);
      } catch(error) {stop(error)}
    }
    window.addEventListener('resize',measureSoon);
    signal.addEventListener('abort',cancel,{once:true});
    tick(performance.now());
  });
}
