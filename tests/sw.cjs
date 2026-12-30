// Service-worker cache contract, no browser or external network required.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const handlers={},map=new Map(),name='dildo-v0.9.10-reliability',scope='https://test.invalid/NFL-Market-Dashboard/';
let offline=false,contentType='text/html',fetches=0;
const cache={addAll:async urls=>{for(const u of urls)map.set(u,new Response('cached app',{headers:{'Content-Type':'text/html'}}))},match:async k=>map.get(k)?.clone(),put:async(k,v)=>map.set(k,v.clone())};
const ctx=vm.createContext({URL,Response,fetch:async()=>{fetches++;if(offline)throw Error('offline');return new Response('live app',{headers:{'Content-Type':contentType}})},caches:{open:async n=>{assert.equal(n,name);return cache},keys:async()=>[name],delete:async()=>true},self:{registration:{scope},addEventListener:(n,f)=>handlers[n]=f,clients:{claim:async()=>{}}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),ctx);
function dispatch(url,mode='navigate',method='GET'){let promise=null;handlers.fetch({request:{url,mode,method},respondWith:r=>promise=r});return promise}
(async()=>{
 let installed;handlers.install({waitUntil:p=>installed=p});await installed;
 assert.ok(map.has('./index.html?v=0.9.10'));
 assert.equal(dispatch(scope+'WORKER-DEPLOY.md'),null,'documentation must not replace cached HTML shell');
 assert.equal(dispatch(scope+'other.html'),null);
 assert.equal(dispatch('https://other.invalid/'),null);
 assert.equal(dispatch(scope,'navigate','POST'),null);
 const live=await dispatch(scope);assert.equal(await live.text(),'live app');
 contentType='application/json';const other=await dispatch(scope);assert.equal(await other.text(),'live app');
 offline=true;const saved=await dispatch(scope+'?v=0.9.10');assert.equal(await saved.text(),'live app');assert.equal(saved.headers.get('Content-Type'),'text/html');
 assert.equal(fetches,3);console.log('PASS: versioned app shell, navigation scope, non-HTML cannot poison offline cache, offline recovery');
})().catch(e=>{console.error(e);process.exitCode=1});
