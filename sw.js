const CACHE='dildo-v0.9.10-reliability';
const CORE=['./index.html?v=0.9.10','./manifest.json?v=0.9.10','./icon.png?v=0.9.10'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dildo-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET')return;
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const navigate=e.request.mode==='navigate';
 const name=u.pathname.slice(scope.pathname.length);
 if(navigate&&!['','index.html'].includes(name))return;
 if(!navigate&&!['index.html','manifest.json','icon.png'].includes(name))return;
 const key=navigate||name==='index.html'?CORE[0]:name==='manifest.json'?CORE[1]:CORE[2];
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{const r=await fetch(e.request,{cache:'no-store'});if(r.ok){const content=String(r.headers.get('Content-Type')||'').toLowerCase();if(!navigate||content.includes('text/html'))await cache.put(key,r.clone());return r}
   if(r.status>=500)return (await cache.match(key))||r;return r;
  }catch{return (await cache.match(key))||new Response('Dashboard unavailable offline. Reconnect and refresh.',{status:503,headers:{'Content-Type':'text/plain'}})}
 })());
});
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting();if(e.data?.type==='CLEAR_CACHES')e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('dildo-')&&k!==CACHE).map(k=>caches.delete(k)))))});
