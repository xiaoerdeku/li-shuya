import assert from 'node:assert/strict';
import app from './room.mjs';
const env={TICKET_KEY:btoa('a'.repeat(32)),FIREBASE_WEB_KEY:'mock'};
const origin='https://xiaoerdeku.github.io', url='https://test.example/v1/pet';
const send=async(input,org=origin,path=url)=>app.fetch(new Request(path,{method:'POST',headers:{origin:org,'Content-Type':'text/plain'},body:JSON.stringify(input)}),env);
const int=n=>({integerValue:String(n)}), now=Date.now();
let doc={updateTime:'t1',fields:{born:int(now),seen:int(now),full:int(80),mood:int(80),energy:int(80),log:{arrayValue:{}}}};
const respond=(data,status=200)=>new Response(JSON.stringify(data),{status});
let count=0,rewrites=0,release,both;
globalThis.fetch=async(url,init)=>{
  if(url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=')){count++;return respond({idToken:'simulatedGuest'+count,refreshToken:'opaqueGuest',expiresIn:3600});}
  assert.ok(url.startsWith('https://firestore.googleapis.com/v1/projects/li-shuya-couple/databases/(default)/documents/rooms/SHUYA_PUBLIC'));
  assert.match(init.headers.Authorization,/^Bearer simulatedGuest[12]$/);
  if(init.method==='GET') {
    const snapshot=respond(doc);
    if(both) { if(both===1) {both=2;await new Promise(resolve=>{release=resolve});} else {both=0;release();} }
    return snapshot;
  }
  assert.equal(init.method,'PATCH');
  if(new URL(url).searchParams.get('currentDocument.updateTime')!==doc.updateTime) {
    rewrites++;return respond({error:{status:'FAILED_PRECONDITION'}},400);
  }
  doc={...JSON.parse(init.body),updateTime:'t'+(1+Number(doc.updateTime.slice(1)))};
  return respond(doc);
};
const read={op:'read'};
assert.equal((await send(read,'https://example.org')).status,403);
assert.equal((await send(read,origin,'https://test.example/v1/private')).status,404);
assert.equal((await send({op:'care',name:'a',action:'pat'})).status,401);
assert.equal((await send({op:'read',path:'other'})).status,400);
const a=await send(read), b=await send(read);
assert.equal(a.headers.get('Access-Control-Allow-Origin'),origin);
const one=await a.json(), two=await b.json();
assert.ok(one.ticket && two.ticket && one.ticket!==two.ticket && !one.ticket.includes('simulatedGuest'));
const act=(name,ticket,action)=>({op:'care',name,ticket,action});
assert.equal((await send(act('x','invalid','pat'))).status,401);
assert.equal((await send(act('x',one.ticket,'__proto__'))).status,400);
assert.equal((await send(act('x',one.ticket,'reset'))).status,400);
assert.equal((await send(act(' ',one.ticket,'pat'))).status,400);
assert.equal((await send({...act('x',one.ticket,'pat'),full:100})).status,400);
both=1;
const responses=await Promise.all([send(act('甲',one.ticket,'feed')),send(act('乙',two.ticket,'pat'))]);
assert.ok(responses.every(r=>r.ok));
const view=async(ticket)=>(await send({...read,ticket})).json();
const v=await view(one.ticket);assert.deepEqual(v,await view(two.ticket));
assert.equal(v.pet.log.length,2);assert.equal(v.pet.mood,96);assert.equal(v.pet.full,100);assert.equal(v.pet.born,now);assert.equal(rewrites,1);
assert.equal((await send(act('甲',one.ticket,'feed'))).status,409);
assert.equal((await send(act('乙',two.ticket,'play'))).status,200);
assert.equal((await send(act('乙',two.ticket,'sleep'))).status,200);
for(let i=0;i<50;i++)assert.equal((await send(act('甲',one.ticket,'pat'))).status,200);
assert.equal((await view(two.ticket)).pet.log.length,50);assert.equal(count,2);
console.log('PASS both guest sessions, concurrent CAS retry, action bounds and all four actions, history capped, restricted path, origin, ticket & input checks.');
