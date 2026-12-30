/* Run with: npm install --no-save playwright && node tests/smoke.cjs
   Serves the repository on an ephemeral HTTP port and mocks third-party responses. */
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),server=http.createServer((req,res)=>{
 let name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 const file=path.join(root,name);if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',name.endsWith('.html')?'text/html':name.endsWith('.js')?'application/javascript':name.endsWith('.json')?'application/json':'image/png');res.end(fs.readFileSync(file));
});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const page=await context.newPage(),errors=[],warns=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='warning')warns.push(m.text())});
 let spread=-4,aiCalls=0,marketCalls=0,propsCalls=0,failMarket=false;
 const now=()=>new Date().toISOString(),ko=()=>new Date(Date.now()+86400000).toISOString(),odds=()=>({provider:{id:'100',name:'DraftKings'},details:'HOM '+spread,spread,overUnder:45.5,homeTeamOdds:{favorite:true,spreadOdds:-110},awayTeamOdds:{spreadOdds:-105},overOdds:-110,underOdds:-110});
 function event(id,final=false){return{id,date:final?new Date(Date.now()-7*86400000).toISOString():ko(),status:{type:{completed:final,name:final?'STATUS_FINAL':'STATUS_SCHEDULED'}},competitions:[{status:{type:{completed:final,name:final?'STATUS_FINAL':'STATUS_SCHEDULED'}},competitors:[{homeAway:'home',team:{abbreviation:'HOM',displayName:'Home'},score:final?'28':'0'},{homeAway:'away',team:{abbreviation:'AWY',displayName:'Away'},score:final?'20':'0'}],odds:[odds()]}]}}
 await page.route('https://site.api.espn.com/**',async route=>{const url=new URL(route.request().url());const cfb=url.pathname.includes('college-football'),week=Number(url.searchParams.get('week')||5);if(!url.searchParams.has('week'))marketCalls++;if(failMarket)return route.fulfill({status:503,json:{error:'test outage'}});if(cfb)await delay(100);const eid=cfb?'200':'100';await route.fulfill({json:{season:{year:2026,type:2},week:{number:week},events:[event(week<5?eid+'-'+week:eid,week<5)]}})});
 await page.route('https://sports.core.api.espn.com/**',route=>route.fulfill({json:{items:[odds()]}}));
 await page.route('https://nfl-market-dashboard.daltongleghorn03.workers.dev/**',async route=>{
 const url=new URL(route.request().url());if(route.request().method()==='POST'){aiCalls++;await delay(1600);const body=route.request().postDataJSON();return route.fulfill({json:{analysis:{bets:body.snapshot.games.map(g=>({gameId:g.id,decision:'PASS',selection:'PASS',confidence:0,reasons:['Mock context'],risks:[]}))},meta:{parsedCount:body.snapshot.games.length}}})}
 if(url.pathname.includes('-props')){propsCalls++;await delay(350);const gameId=url.pathname.includes('cfb')?'200':'100',base={gameId,playerId:'1',player:'Fixture QB',market:'completions',line:20.5,price:-250,book:'DraftKings',updatedAt:now()};return route.fulfill({json:{source:'Fixture DraftKings',props:[{...base,side:'OVER'},{...base,side:'UNDER',price:200},{...base,playerId:'2',player:'Invalid Price',price:null,side:'OVER'}]}})}
 return route.fulfill({json:{ok:true,version:'fixture',bindings:{}}});
 });
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.getElementById('slateStatus').textContent.includes('2026'));
 await page.waitForFunction(()=>!document.getElementById('refreshBtn').disabled);
 assert.equal(await page.locator('#buildLabel').textContent(),'V0.9.10');
 assert.ok(await page.evaluate(()=>WAGER_RECOMMENDATIONS_APPROVED===false));
 assert.ok(aiCalls>=1,'AI context launched separately');
 assert.ok(await page.evaluate(()=>aiJobs.has('nfl')),'refresh unlocked while AI pending');
 await page.waitForFunction(()=>!aiJobs.has('nfl'));assert.ok(await page.evaluate(()=>!!pinnedToday('nfl')),'original daily context saved');
 let before=marketCalls;spread=-6;await page.locator('#refreshBtn').click();
 await page.waitForFunction(()=>!document.getElementById('refreshBtn').disabled&&sportState.nfl.games[0].market.spread===-6);
 assert.ok(marketCalls>before,'pinned analysis did not suppress live refresh');
 assert.equal(aiCalls,1,'daily refresh did not rerun AI');
 assert.equal(await page.evaluate(()=>pinnedToday('nfl').payload.games[0].market.spread),-4,'pin preserved');
 await page.locator('button[data-page="props"]').click();await page.waitForFunction(()=>document.getElementById('propShadowCards').textContent.includes('Fixture QB'));
 await page.locator('button[data-propfilter="passing"]').click();assert.ok((await page.locator('#propShadowCards').textContent()).includes('Fixture QB'));assert.ok(!(await page.locator('#propShadowCards').textContent()).includes('Invalid Price'));
 assert.equal(propsCalls,1,'one prop request');await page.locator('button[data-page="bets"]').click();await page.locator('button[data-page="props"]').click();assert.equal(propsCalls,1,'reopening did not duplicate feed request');
 await page.locator('button[data-sport="cfb"]').click();await page.locator('button[data-sport="nfl"]').click();await page.waitForFunction(()=>activeSport==='nfl'&&!document.getElementById('refreshBtn').disabled);
 await page.locator('button[data-sport="cfb"]').click();await page.waitForFunction(()=>sportState.cfb?.games?.length&&activeSport==='cfb');await page.locator('button[data-page="bets"]').click();assert.equal(await page.locator('#v930DecisionSection').isVisible(),false);
 await page.locator('button[data-sport="nfl"]').click();await page.waitForFunction(()=>activeSport==='nfl'&&document.getElementById('v930DecisionSection').checkVisibility());
 failMarket=true;await page.locator('#refreshBtn').click();await page.waitForFunction(()=>document.getElementById('pullMessage').textContent.includes('Refresh failed'));assert.equal(await page.evaluate(()=>sportState.nfl.games[0].market.spread),-6);
 await page.locator('button[data-page="more"]').click();assert.ok((await page.locator('#acceptanceSummary').textContent()).includes('NO GO FOR REAL MONEY WAGERS'));
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile horizontal overflow');
 assert.deepEqual(errors,[]);assert.ok(!warns.some(x=>x.includes('before initialization')),warns.join('; '));
 console.log('PASS: startup, safety hold, independent AI, live refresh vs pin, props validation/filter/dedup, rapid sport switch, NFL-only section, outage fallback, acceptance checks, mobile width');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
