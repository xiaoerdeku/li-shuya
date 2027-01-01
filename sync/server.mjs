import http from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {isIP} from 'node:net';
import room from './room.mjs';

// This is the existing public browser key, never an Admin SDK key.
const index=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const webKey=process.env.FIREBASE_WEB_KEY || index.match(/apiKey:\s*"([^"]+)"/)?.[1];
if(!webKey || !index.includes('li-shuya-couple')) throw Error('Missing web configuration');
const seed=process.env.GUEST_SESSION_SECRET;
if(process.env.RENDER && (!seed || seed.length<32)) throw Error('Provide a random guest session secret');
const env={
  FIREBASE_WEB_KEY:webKey,
  TICKET_KEY:seed?createHash('sha256').update(seed).digest('base64'):randomBytes(32).toString('base64')
};
// This branch can also host the whole game, with no cross-site requests from the phone.
const page=index.replace("referrerPolicy:'no-referrer'","referrerPolicy:'strict-origin-when-cross-origin'").replace(/const RELAY = '[^']+';/, "const RELAY = '/v1/pet';")
  .replace(/const requested = [^;]+;/, "const requested = 'backup';");
if(!page.includes("const RELAY = '/v1/pet';") || !page.includes("const requested = 'backup';")) throw Error('Missing game route');
const publicOrigin = process.env.RENDER_EXTERNAL_URL ? new URL(process.env.RENDER_EXTERNAL_URL).origin :
  'http://127.0.0.1:'+(process.env.PORT || 10000);
// Only serve the same local art assets as GitHub Pages.
const scripts = new Map(['hug', 'window', 'duet', 'frames', 'home'].map(name => {
  const path = '/' + name + '.js';
  return [path, readFileSync(new URL('..' + path, import.meta.url))];
}));
const art = new Map(['shuya-clay', 'jiayu-clay', 'playroom', 'playroom-phone', 'toys',
  'hug', 'meet', 'wish-night', 'close', 'run', 'play', 'home', 'home-phone'].map(name => {
  const path = '/art/' + name + '.webp';
  return [path, readFileSync(new URL('..' + path, import.meta.url))];
}));
const server=http.createServer(async(req,res)=>{
  const end=(status,message='')=>{ res.writeHead(status,{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'no-store'});res.end(message); };
  try {
    if(req.url==='/healthz' && (req.method==='GET'||req.method==='HEAD')) return end(200,'ok');
    if (req.method === 'GET' || req.method === 'HEAD') {
      const path = req.url.split('?')[0];
      const script = scripts.has(path);
      const bytes = script ? scripts.get(path) : art.get(path);
      if (bytes) {
        res.writeHead(200, {'Content-Type':script ? 'text/javascript; charset=utf-8' : 'image/webp',
          'Content-Length':bytes.length,'Cache-Control':script ? 'no-cache' : 'public, max-age=86400',
          'X-Content-Type-Options':'nosniff'});
        return res.end(req.method==='GET' ? bytes : undefined);
      }
    }
    if((req.method==='GET'||req.method==='HEAD') && (req.url==='/'||req.url?.startsWith('/?'))) {
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
        'Content-Security-Policy':"default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"});
      return res.end(req.method==='GET'?page:undefined);
    }
    if(req.url!=='/v1/pet')return end(404);
    if(!['OPTIONS','POST'].includes(req.method))return end(405);
    if(Number(req.headers['content-length']||0)>6144)return end(413);
    const chunks=[];
    let size=0;
    for await(const chunk of req) {
      if((size+=chunk.length)>6144)return end(413);
      chunks.push(chunk);
    }
    const headers=new Headers();
    if(req.headers.origin)headers.set('Origin',req.headers.origin);
    if(req.headers['content-type'])headers.set('Content-Type',req.headers['content-type']);
    const forwarded=String(req.headers['x-forwarded-for']||'').split(',').pop().trim();
    const source=process.env.RENDER && isIP(forwarded)?forwarded:req.socket.remoteAddress;
    if(source) headers.set('CF-Connecting-IP',source);
    const request=new Request(publicOrigin+req.url,{
      method:req.method,headers,body:req.method==='POST'?Buffer.concat(chunks):undefined
    });
    const response=await room.fetch(request,env);
    res.writeHead(response.status,Object.fromEntries(response.headers.entries()));
    res.end(new Uint8Array(await response.arrayBuffer()));
  } catch {
    if(!res.headersSent) end(503,'Service unavailable');
    else res.end();
  }
});
server.headersTimeout=10000;
server.requestTimeout=20000;
server.listen(Number(process.env.PORT || 10000),process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
process.on('SIGTERM',()=>server.close());
