// A narrow, anonymous guest client for public Firestore rooms.
// The same Firestore rules apply here and in the GitHub Pages Web SDK client.
const ORIGIN = 'https://xiaoerdeku.github.io';
const BASE = 'https://firestore.googleapis.com/v1/projects/li-shuya-couple/databases/(default)/documents/rooms/';
// pet: 'cat' (李淑雅) or 'dog' (甲鱼). Each has its own Firestore document.
const PETS = {
  cat: { doc: BASE + 'SHUYA_PUBLIC', label: '淑雅', acts: {
    feed: ['喂了淑雅一顿饭', 30, 6, 0],
    play: ['陪淑雅玩了逗猫棒', -5, 25, -12],
    pat:  ['摸了摸淑雅', 0, 10, 0],
    sleep:['哄淑雅睡了一觉', 0, 4, 45]
  } },
  dog: { doc: BASE + 'SHUYA_DOG_PUBLIC', label: '甲鱼', acts: {
    feed: ['喂了甲鱼一颗大骨头', 30, 6, 0],
    play: ['陪甲鱼玩扔球游戏', -5, 25, -12],
    pat:  ['摸了摸甲鱼', 0, 10, 0],
    sleep:['哄甲鱼睡了一觉', 0, 4, 45],
    punish:['罚甲鱼面壁思过', 0, -25, 0]
  } }
};
const DEFAULT_PET = 'cat';
function petOf(input) { return PETS[input.pet || DEFAULT_PET]; }
const clamp = x => Math.min(100, Math.max(0, Math.round(x)));
const bad = (code, status=400) => Object.assign(new Error(code), {status});
const binary = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));
const utf8 = new TextEncoder();
const asBase64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function ticketKey(env) {
  return crypto.subtle.importKey('raw',binary(env.TICKET_KEY),'AES-GCM',false,['encrypt','decrypt']);
}
async function seal(env, session) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({name:'AES-GCM',iv},await ticketKey(env),utf8.encode(JSON.stringify(session)));
  return asBase64(iv) + asBase64(encrypted);
}
async function openTicket(env, ticket) {
  try {
    if(typeof ticket !== 'string' || ticket.length > 5200) return null;
    const plain = await crypto.subtle.decrypt({name:'AES-GCM',iv:binary(ticket.slice(0,16))},await ticketKey(env),binary(ticket.slice(16)));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { return null; }
}
async function upstream(url, options) {
  const abort = new AbortController();
  const timer = setTimeout(()=>abort.abort(),6500);
  try {
    const res = await fetch(url,{...options,signal:abort.signal,redirect:'error'});
    const body = await res.json();
    return {ok:res.ok,status:res.status,body};
  } finally { clearTimeout(timer); }
}
// One Firebase anonymous session per visitor. Never send a raw ID or refresh token to the page.
async function guest(env, ticket, writing) {
  const session = ticket ? await openTicket(env, ticket) : null;
  if(session && session.expires > Date.now()+60000) return {id:session.id};
  if(!session && (writing || ticket)) throw bad('session',401);
  const key = encodeURIComponent(env.FIREBASE_WEB_KEY);
  const renew = !!session;
  const auth = await upstream(renew ? 'https://securetoken.googleapis.com/v1/token?key='+key :
      'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key='+key, {
    method:'POST',headers:{'Content-Type':renew?'application/x-www-form-urlencoded':'application/json'},
    body:renew?new URLSearchParams({grant_type:'refresh_token',refresh_token:session.refresh}).toString():JSON.stringify({returnSecureToken:true})
  });
  if(!auth.ok) throw bad(renew && auth.status===400?'session':'login',renew && auth.status===400?401:503);
  const a=auth.body;
  const id=a.idToken || a.id_token, refresh=a.refreshToken || a.refresh_token;
  if(!id || !refresh) throw bad('login',503);
  const expires=Date.now() + Number(a.expiresIn || a.expires_in || 3600)*1000;
  return {id,ticket:await seal(env,{id,refresh,expires})};
}
const integer = n=>({integerValue:String(n)});
function encode(p) {
  const fields = {};
  for(const key of ['born','seen','full','mood','energy']) fields[key] = integer(p[key]);
  fields.log = {arrayValue:{values:p.log.map(({t,text})=>({mapValue:{fields:{t:{stringValue:t},text:{stringValue:text}}}}))}};
  return {fields};
}
function decode(d) {
  const f=d.fields, p={};
  for(const key of ['born','seen','full','mood','energy']) {
    p[key]=Number(f[key].integerValue);
    if(!Number.isSafeInteger(p[key])) throw bad('room',502);
  }
  p.log=(f.log.arrayValue.values||[]).slice(0,50).map(v=>{
    const row=v.mapValue.fields;
    return {t:row.t.stringValue,text:row.text.stringValue};
  });
  return p;
}
function care(p, input, spec) {
  const now=Date.now(), h=Math.max(0,(now-p.seen)/3600000);
  const full=clamp(p.full-1.2*h), mood=clamp(p.mood-0.8*h), energy=clamp(p.energy+2*h);
  const {action,name}=input;
  if((action==='feed' && full>=98) || (action==='play' && energy<15) ||
     (action==='sleep' && energy>85) || (action==='punish' && mood<=5))
    throw bad('changed',409);
  const [line,df,dm,de]=spec.acts[action];
  const t=new Date(now+8*3600000).toISOString().slice(11,16);
  const log=[{t,text:name+' '+line},...p.log].slice(0,50);
  return {born:p.born,seen:now,full:clamp(full+df),mood:clamp(mood+dm),energy:clamp(energy+de),log};
}
async function room(id,input,spec) {
  const headers={Authorization:'Bearer '+id,'Content-Type':'application/json'};
  for(let attempt=0;attempt<3;attempt++) {
    const read=await upstream(spec.doc,{method:'GET',headers});
    if(!read.ok && read.status===404) {
      // First visit to a pet's room: create it with a fresh pet, then continue.
      const now=Date.now();
      const fresh={born:now,seen:now,full:80,mood:80,energy:80,log:[]};
      const created=await upstream(spec.doc,{method:'PATCH',headers,body:JSON.stringify(encode(fresh))});
      if(!created.ok) throw bad(created.status===401?'session':'write',created.status===401?401:503);
      if(input.op==='read') return fresh;
      continue;
    }
    if(!read.ok) throw bad(read.status===401?'session':'read',read.status===401?401:503);
    const pet=decode(read.body);
    if(input.op==='read') return pet;
    // Only retry definite conflicts. A timeout could have occurred after a successful write.
    const version=read.body.updateTime;
    if(!version) throw bad('read',503);
    const patch=await upstream(spec.doc+'?currentDocument.updateTime='+encodeURIComponent(version),{
      method:'PATCH',headers,body:JSON.stringify(encode(care(pet,input,spec)))
    });
    if(patch.ok) return decode(patch.body);
    if(patch.status===401) throw bad('session',401);
    // Report definite refusals separately from timeouts. Log only the
    // allow-listed action and pet, never a name, document or session.
    if(patch.status===403 || patch.body?.error?.status==='PERMISSION_DENIED') {
      console.warn('Firestore write denied',spec===PETS.dog?'dog':'cat',input.action);
      throw bad('write_denied',403);
    }
    if(patch.status===429) throw bad('busy',429);
    if(patch.body?.error?.status==='INVALID_ARGUMENT') throw bad('write_invalid',422);
    if(!['ABORTED','FAILED_PRECONDITION'].includes(patch.body?.error?.status)) throw bad('write',503);
  }
  throw bad('conflict',409);
}
// One short-lived, public toy placement. Positions use the playable floor,
// not pixels or a stream of finger movements. Never write a play gesture to
// the care documents or treat it as a stat-changing action.
let lastToy;
const rates = new Map();
function checkRate(request,kind) {
  // Best-effort per-isolate burst guard. Do not log IPs or names.
  const ip=request.headers.get('CF-Connecting-IP')||'shared';
  const now=Date.now(), key=kind+ip;
  const limit=kind==='login'?10:kind==='toy'?24:kind==='care'?60:100;
  if(rates.size>1500) rates.clear();
  let item = rates.get(key);
  if(!item || now>=item.until) {item={n:0,until:now+60000};rates.set(key,item);}
  if(++item.n>limit) throw bad('busy',429);
}
async function inputFor(req) {
  if(!req.body||!/^text\/plain(?:;|$)/i.test(req.headers.get('content-type')||'')) throw bad('input');
  const reader=req.body.getReader();
  let length=0, str='';
  const decoder=new TextDecoder();
  for(;;) {
    const {done,value}=await reader.read();
    if(done)break;
    if((length+=value.byteLength)>6144) {await reader.cancel();throw bad('input',413);}
    str+=decoder.decode(value,{stream:true});
  }
  let input;
  try {input=JSON.parse(str+decoder.decode());} catch {throw bad('input');}
  if(input?.op==='toy') {
    if(Object.keys(input).some(k=>!['op','ticket','pet','name','kind','x','y','hidden'].includes(k)) ||
       input.pet!=='dog' || typeof input.ticket!=='string' || input.ticket.length>5200 ||
       typeof input.name!=='string' || !input.name.trim() || input.name.length>20 ||
       /[\x00-\x1f\x7f\u2028\u2029]/u.test(input.name) ||
       !['yarn','ball'].includes(input.kind) || typeof input.hidden!=='boolean' ||
       ![input.x,input.y].every(v=>Number.isInteger(v) && v>=0 && v<=1000))throw bad('input');
    return input;
  }
  if(!input||!['read','care'].includes(input.op)||Object.keys(input).some(k=>!['op','name','action','ticket','pet'].includes(k))) throw bad('input');
  if(input.pet!==undefined && !Object.prototype.hasOwnProperty.call(PETS,input.pet)) throw bad('input');
  const spec=petOf(input);
  if(input.ticket!==undefined && (typeof input.ticket!=='string'||input.ticket.length>5200))throw bad('input');
  if(input.op==='care') {
    if(typeof input.action!=='string' || !Object.prototype.hasOwnProperty.call(spec.acts,input.action) ||
       typeof input.name!=='string' || !input.name.trim() || input.name.length>20 ||
       /[\x00-\x1f\x7f\u2028\u2029]/u.test(input.name))throw bad('input');
    input.name=input.name.trim();
  }
  return input;
}
const HOME = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>淑雅的小窝 · 共养同步</title><style>body{margin:0;min-height:100svh;display:grid;place-content:center;text-align:center;background:#fdf3f7;color:#4a3f55;font:16px/1.7 system-ui}main{max-width:23rem;padding:24px}h1{font-size:1.35rem}a{display:inline-block;padding:10px 22px;border-radius:24px;background:#984169;color:white;font-weight:600;text-decoration:none}svg{width:100px}</style><main><svg viewBox="0 0 100 90" fill="#fffaf5" stroke="#756179" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M16 38 17 10Q18 5 37 23Q50 19 63 23Q82 5 83 10L84 38C107 96 -7 96 16 38Z"/><path d="M28 48q4-7 9 0m26 0q4-7 9 0M44 55q5 7 6 0 3 7 6 0"/><path d="M23 56h8m38 0h8" stroke="#f5a7b8" stroke-width="5"/></svg><h1>淑雅的小窝</h1><p>这里是公共小窝的备用同步服务。回到养猫页面，看到「公共共养中」就能一起照顾淑雅和甲鱼了。</p><a href="https://xiaoerdeku.github.io/li-shuya/">回到小窝</a></main></html>';
export default {
  async fetch(req,env) {
    const url = new URL(req.url);
    const headers={'Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
    if(url.pathname==='/' && req.method==='GET')return new Response(HOME,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
    const origin=req.headers.get('Origin');
    if(origin!==ORIGIN && origin!==url.origin) return new Response('Forbidden',{status:403,headers});
    headers['Access-Control-Allow-Origin']=origin;
    const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
    if(url.pathname!=='/v1/pet'||url.search)return reply({error:'route'},404);
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
    if(req.method!=='POST')return reply({error:'method'},405);
    try {
      const input=await inputFor(req);
      checkRate(req,input.op);
      if(input.op==='toy') {
        // Use an existing valid session. Don't start a separate sign-in or
        // refresh while a shared care operation might be in progress.
        const session=await openTicket(env,input.ticket);
        if(!session || !(session.expires>Date.now())) throw bad('session',401);
        const {name,kind,x,y,hidden}=input;
        const at=Math.max(Date.now(),(lastToy?.at||0)+1);
        lastToy={at,name:name.trim(),kind,x,y,hidden};
        return reply({at});
      }
      if(!input.ticket) checkRate(req,'login');
      const auth=await guest(env,input.ticket,input.op==='care');
      const pet=await room(auth.id,input,petOf(input));
      if(lastToy && Date.now()-lastToy.at>12*3600000) lastToy=undefined;
      const toy=input.op==='read' && input.pet==='dog'?lastToy:undefined;
      return reply({pet,ticket:auth.ticket,toy});
    }catch(e){return e.status && e.status>=400 && e.status<=599 ? reply({error:e.message},e.status) : reply({error:'connection'},503);}
  }
};
