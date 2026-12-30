// Dependency-free regression suite for dashboard script initialization and logic.
// Browser smoke tests live in smoke.cjs; run with Playwright + Chromium.
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8'),scripts=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(x=>x[1]);
function element(){const names=new Set();return {textContent:'',innerHTML:'',value:'',checked:false,disabled:false,style:{},dataset:{},className:'',classList:{add(...xs){xs.forEach(x=>names.add(x))},remove(...xs){xs.forEach(x=>names.delete(x))},toggle(n,on){if(on??!names.has(n))names.add(n);else names.delete(n)},contains:n=>names.has(n)},setAttribute(){},addEventListener(){},querySelector(){return element()},querySelectorAll(){return[]},appendChild(){},remove(){},click(){}}}
const ids=new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x=>[x[1],element()]));
function memory(){const m=new Map();return{get length(){return m.size},getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),key:i=>[...m.keys()][i]}}
const logs=[];const ctx=vm.createContext({console:{log:console.log,warn:(...a)=>logs.push(a.join(' ')),error:(...a)=>logs.push(a.join(' '))},document:{getElementById:i=>ids.get(i)||null,querySelector:()=>null,querySelectorAll:()=>[],createElement:element,body:element(),addEventListener(){},visibilityState:'visible'},window:{addEventListener(){},scrollTo(){}},navigator:{onLine:false},localStorage:memory(),sessionStorage:memory(),location:{href:'https://example.test/',origin:'https://example.test'},setTimeout,clearTimeout,setInterval:()=>0,clearInterval,URL,Blob,TextEncoder,AbortController,crypto:require('node:crypto').webcrypto,fetch:async()=>{throw Error('Offline fixture')},alert(){},confirm:()=>false});
function run(x){return vm.runInContext(x,ctx)}
(async()=>{
 for(const s of scripts)run(s);
 await new Promise(r=>setTimeout(r,0));
 assert.ok(!logs.some(x=>x.includes('before initialization')),logs.join('; '));
 assert.match(ids.get('acceptanceSummary').textContent,/NO GO FOR REAL MONEY WAGERS/);
 assert.equal(run('WAGER_RECOMMENDATIONS_APPROVED'),false);
 assert.ok(ids.has('eventsTabLabel')&&ids.has('eventsTabIcon'),'sport nav targets must exist');
 assert.equal(run('fmtOdds(null)'),'—');
 assert.equal(run('propShadowProjection({side:"OVER",line:20},{baseline:null,recent:20,usage:20})'),null);
 assert.equal(run('propFilter="passing";propFilterMatch({market:"completions"})'),true);
 assert.equal(run('propThresholds("rush_attempts").take'),3);
 // Focused props: no low-confidence or single-sided markets, no repeated alt lines.
 run('propFilter="all"');
 ctx.propRow={gameId:'1',playerId:'player-1',player:'Fixture Player',market:'completions',line:20,over:{price:-250},under:{price:200},twoSided:true,marketLean:'OVER',fair:{over:68.2,under:31.8},projection:null,classification:'NO PROJECTION'};
 assert.equal(run('strongPropSignal(propRow).kind'),'market');
 assert.equal(run('strongPropSignal({...propRow,fair:{over:64.9,under:35.1}})'),null);
 assert.equal(run('strongPropSignal({...propRow,twoSided:false,under:null})'),null);
 assert.equal(run('strongPropSignal({...propRow,projection:21,projectionEdge:1,modelSide:"OVER",classification:"SHADOW LEAN"})'),null);
 assert.equal(run('strongPropSignal({...propRow,projection:24,projectionEdge:4,modelSide:"OVER",classification:"SHADOW STRONG"}).kind'),'model');
 assert.equal(run('strongPropSignal({...propRow,projection:24,projectionEdge:4,modelSide:"UNDER",classification:"SHADOW STRONG"})'),null);
 assert.equal(run('selectTopPropSignals(Array.from({length:12},(_,i)=>({...propRow,playerId:String(i)}))).visible.length'),6);
 assert.equal(run('selectTopPropSignals([propRow,{...propRow,line:21}]).total'),1);
 assert.equal(run('propFilter="receiving";selectTopPropSignals([propRow]).total'),0);run('propFilter="all"');
 assert.ok(!run('renderTopPropCard(strongPropSignal(propRow))').includes('confidence'));

 const now=new Date(),future=new Date(+now+86400000).toISOString(),past=new Date(+now-86400000).toISOString();
 ctx.testProp={gameId:'1',playerId:'2',player:'Player',market:'completions',line:20,price:-110,book:'DraftKings',side:'OVER',updatedAt:now.toISOString()};
 ctx.testGames=[{id:'1',kickoff:future}];
 assert.ok(run('normalizeNFLProp(testProp,testGames)'));
 assert.equal(run('normalizeNFLProp({...testProp,price:null},testGames)'),null);
 assert.equal(run('normalizeNFLProp({...testProp,updatedAt:null},testGames)'),null);
 assert.equal(run('normalizeNFLProp({...testProp,side:""},testGames)'),null);
 assert.equal(run('normalizeNFLProp({...testProp,book:"Other"},testGames)'),null);
 assert.equal(run('normalizeNFLProp(testProp,[{id:"1",kickoff:"bad"}])'),null);
 ctx.past=past;assert.equal(run('normalizeNFLProp(testProp,[{id:"1",kickoff:past}])'),null);
 // Real quote timing, provider boundaries, phase identity and fail-closed cache.
 ctx.pairFixture={sport:'nfl',season:2026,week:1,seasonType:3,games:ctx.testGames,nflProps:[{...ctx.testProp,provider:'a',price:-250},{...ctx.testProp,provider:'a',side:'UNDER',price:200}],propFeedStatus:'RECEIVED',propFeedFetchedAt:now.toISOString()};
 assert.equal(run('buildNFLPropPipeline(pairFixture).coverage.passing'),1);
 assert.equal(run('selectTopPropSignals(buildNFLPropPipeline(pairFixture).rows).total'),1);
 assert.equal(run('buildNFLPropPipeline({...pairFixture,nflProps:[pairFixture.nflProps[0],{...pairFixture.nflProps[1],provider:"b"}]}).coverage.passing'),0);
 assert.equal(run('buildNFLPropPipeline({...pairFixture,nflProps:[pairFixture.nflProps[0],{...pairFixture.nflProps[1],updatedAt:new Date(Date.now()-240000).toISOString()}]}).coverage.passing'),0);
 assert.equal(run('buildNFLPropPipeline({...pairFixture,nflProps:[...pairFixture.nflProps,{...pairFixture.nflProps[0],price:-110}]}).coverage.passing'),0);
 assert.equal(run('buildNFLPropPipeline({...pairFixture,nflProps:[{...pairFixture.nflProps[0],price:-110,updatedAt:new Date(Date.now()-1000).toISOString()},...pairFixture.nflProps]}).rows[0].over.price'),-250);
 assert.equal(run('buildNFLPropPipeline({...pairFixture,nflProps:[{...pairFixture.nflProps[0],updatedAt:new Date(Date.now()-901000).toISOString()},pairFixture.nflProps[1]]}).coverage.passing'),0);
 assert.notEqual(run('propCacheKey(pairFixture)'),run('propCacheKey({...pairFixture,seasonType:2})'));
 assert.equal(run('new URL(propFeedURL("https://test.invalid/nfl-props",pairFixture)).searchParams.get("seasonType")'),'3');
 assert.equal(run('propFeedCurrent(pairFixture)'),true);
 assert.equal(run('propFeedCurrent({...pairFixture,propFeedStatus:"CACHED"})'),false);
 assert.equal(run('propFeedCurrent({...pairFixture,propFeedFetchedAt:new Date(Date.now()-901000).toISOString()})'),false);
 run('propSport="nfl";renderNFLPropPipeline(pairFixture)');assert.match(ids.get('propShadowStatus').textContent,/Pass 1 · Rush 0 · Rec 0/);
 run('propFilter="rushing";renderNFLPropPipeline(pairFixture)');assert.match(ids.get('propShadowCards').innerHTML,/coverage gap/);
 run('propFilter="all";renderNFLPropPipeline({...pairFixture,propFeedStatus:"CACHED"})');assert.match(ids.get('propShadowStatus').textContent,/saved or expired quotes hidden/);assert.ok(!ids.get('propShadowCards').innerHTML.includes('Player'));
 // Missing opposite-side price is not inferred from favorite price; protected model weights unchanged.
 assert.equal(run('marketOptions({books:[{name:"DraftKings",spread:-3,homePrice:-110,linePrice:-110}]},"spread","away")[0].price'),null);
 ctx.fixture={sport:'nfl',source:'Fixture',season:2026,week:17,updatedAt:now.toISOString(),games:[{id:'1',away:'AWY',home:'HOM',kickoff:future,market:{spread:-4,total:45.5},books:[],snapshots:[]}]};
 run('localStorage.setItem(DAILY_PIN_KEY,JSON.stringify({nfl:{day:dailyKey(),payload:fixture}}));sportState.nfl=fixture;let testPulls=0;fetchESPN=async sport=>{testPulls++;return {...fixture,sport,updatedAt:new Date().toISOString(),games:fixture.games.map(g=>({...g,market:{...g.market,spread:-6}}))}};saveWithHistory=async p=>{p.__snapshotId="fixture";p.__pulledAt=p.updatedAt};latestSnapshot=async()=>null;');
 await run('refreshOnce("nfl")');assert.equal(run('testPulls'),1);assert.equal(run('sportState.nfl.games[0].market.spread'),-6);assert.equal(run('pinnedToday("nfl").payload.games[0].market.spread'),-4);assert.equal(ids.get('refreshBtn').disabled,false);
 run('sportState.cfb={...fixture,sport:"cfb"};');await run('switchSport("cfb")');assert.equal(run('activeSport'),'cfb');assert.equal(run('current.sport'),'cfb');assert.equal(ids.get('eventsTabIcon').textContent,'🏟️');await run('switchSport("nfl")');assert.equal(run('current.sport'),'nfl');
 run('fetchESPN=async()=>{throw Error("test outage")}');await run('refreshOnce("nfl")');assert.equal(run('sportState.nfl.games[0].market.spread'),-6);assert.match(ids.get('pullMessage').textContent,/Refresh failed/);
 run('sportState.nfl={...fixture,updatedAt:past};v910Slate=null;v920Capture()');assert.match(ids.get('v920LearningSummary').textContent,/Fresh timestamped NFL slate required/);
 assert.equal(run('v920Read().length'),0);
 assert.equal(run('parseSpread({spread:-3},"AWY","HOM")'),null,'ambiguous signed spread not assumed home line');
 assert.equal(run('parseSpread({details:"AWY -3",spread:-3},"AWY","HOM")'),3);
 assert.equal(run('parseSpread({spread:-3,homeTeamOdds:{favorite:true}},"AWY","HOM")'),-3);
 assert.equal(run('validGamePrice(" ")'),null);
 assert.equal(run('bestOption({books:[{name:"DraftKings",spread:-3,homePrice:-110,awayPrice:null}]},"spread","home")'),null);
 assert.equal(run('bestOption({books:[{name:"DraftKings",spread:-3,homePrice:-110,awayPrice:-105}]},"spread","home").price'),-110);
 assert.equal(run('footballBoardIdentity({season:{year:2026,type:2},week:{number:5},events:[]},2026,4)'),false);
 assert.equal(run('footballBoardIdentity({season:{year:2026,type:3},week:{number:5},events:[]},2026,5)'),false);
 assert.equal(run('liveFootballSnapshot(fixture)'),false,'persisted timestamps never constitute a current live snapshot');
 assert.equal(run('liveFootballSnapshot(sportState.nfl)'),false,'failed refresh invalidates live eligibility');
 // V0.9.8: immutable prospective comparison, strict quote and final-score identity.
 const cov={successfulWeeks:[1,2,3,4],failedWeeks:[],completedGames:64,invalidScores:0,duplicateGames:0};
 const team=(rating,margin,pf,pa)=>({games:4,rating,opponentAdjusted:true,marginAvg:margin,pointsForAvg:pf,pointsAgainstAvg:pa});
 const game=(id,weak=false)=>({id,home:'HOM',away:'AWY',status:'STATUS_SCHEDULED',kickoff:future,books:[{name:'DraftKings',spread:weak?-.5:-2.5,total:45,homePrice:-110,awayPrice:-110,overPrice:-110,underPrice:-110}],teamContext:{home:weak?team(1,3,23,22):team(15,20,35,15),away:weak?team(-1,1,22,23):team(-10,-5,20,30)},contextMeta:{historyCoverage:cov}});
 ctx.scoreFixture={sport:'nfl',season:2026,seasonType:2,week:5,updatedAt:new Date().toISOString(),games:[game('strong'),game('weak',true)]};
 assert.equal(run('liveFootballSnapshot(scoreFixture)'),false);
 run('verifiedFootballSnapshots.add(scoreFixture)');assert.equal(run('liveFootballSnapshot(scoreFixture)'),true);
 assert.ok(run('deterministicCandidate(scoreFixture.games[0],"nfl")'));
 assert.equal(run('deterministicCandidate({...scoreFixture.games[0],contextMeta:{historyCoverage:{...scoreFixture.games[0].contextMeta.historyCoverage,invalidScores:1}}},"nfl")'),null);
 assert.equal(run('deterministicCandidate({...scoreFixture.games[0],books:scoreFixture.games[0].books.map(b=>({...b,homePrice:null,awayPrice:null,overPrice:null,underPrice:null}))},"nfl")'),null);
 run('sportState.nfl=scoreFixture;renderDailyReadiness()');assert.match(ids.get('v990DailyStatus').innerHTML,/LIVE/);
 run('verifiedFootballSnapshots.delete(scoreFixture);renderSignals(scoreFixture);renderGames(scoreFixture);renderDailyReadiness()');assert.match(ids.get('bestBets').innerHTML,/LIVE MARKETS NOT VERIFIED/);assert.match(ids.get('games').innerHTML,/SAVED ONLY/);assert.match(ids.get('v990DailyStatus').innerHTML,/SAVED \/ UNVERIFIED/);
 assert.equal(run('v980Capture(scoreFixture,"ENDPOINT").added'),0);
 assert.equal(run('v980Capture({...scoreFixture,seasonType:3},"ESPN").added'),0);
 assert.equal(run('v980Capture({...scoreFixture,updatedAt:past},"ESPN").added'),0);
 assert.equal(run('v980Capture({...scoreFixture,games:scoreFixture.games.map(g=>({...g,status:"STATUS_FINAL"}))},"ESPN").added'),0);
 assert.equal(run('v980Capture({...scoreFixture,games:scoreFixture.games.map(g=>({...g,contextMeta:{historyCoverage:{...g.contextMeta.historyCoverage,failedWeeks:[1]}}}))},"ESPN").added'),0);
 assert.equal(run('v980Capture({...scoreFixture,games:scoreFixture.games.map(g=>({...g,books:g.books.map(b=>({...b,homePrice:null,awayPrice:null,overPrice:null,underPrice:null}))}))},"ESPN").added'),0);
 assert.equal(run('v980Capture(scoreFixture,"ESPN").added'),4);
 assert.equal(run('v980Read().length'),4);
 assert.equal(run('v980Read().filter(r=>r.edgeRatio<1).length'),2);
 assert.equal(run('v980Capture({...scoreFixture,games:scoreFixture.games.map(g=>({...g,books:g.books.map(b=>({...b,spread:-4.5}))}))},"ESPN").added'),0);
 assert.equal(run('v980Read().length'),4);
 assert.equal(run('v980Report().models.length'),2);
 assert.equal(run('v980Read().every(r=>r.grade===null)'),true);
 assert.equal(run('v980Pair({...scoreFixture.games[0],books:[...scoreFixture.games[0].books,{...scoreFixture.games[0].books[0],awayPrice:-120}]},{type:"spread",side:"home",line:-2.5,price:-110})'),null);
 // Synthetic past observation to test grading, never backfilled into actual user storage.
 ctx.archived=run('({...v980Read().find(r=>r.selection.type==="spread"),kickoff:new Date(Date.now()-14400000).toISOString(),snapshotAt:new Date(Date.now()-18000000).toISOString(),capturedAt:new Date(Date.now()-17999000).toISOString()})');
 ctx.finalEvent={id:ctx.archived.gameId,date:ctx.archived.kickoff,competitions:[{status:{type:{completed:true,name:'STATUS_FINAL'}},competitors:[{homeAway:'home',team:{abbreviation:'HOM'},score:'28'},{homeAway:'away',team:{abbreviation:'AWY'},score:'14'}]}]};
 assert.equal(run('v980GradeEvent(archived,finalEvent).result'),'WIN');
 assert.equal(run('v980GradeEvent(archived,{...finalEvent,id:"other"})'),null);
 assert.equal(run('v980GradeEvent(archived,{...finalEvent,date:past})'),null);
 assert.equal(run('v980GradeEvent(archived,{...finalEvent,competitions:[{...finalEvent.competitions[0],status:{type:{completed:true,name:"STATUS_CANCELED"}}}]})'),null);
 assert.equal(run('v980GradeEvent(archived,{...finalEvent,competitions:[{...finalEvent.competitions[0],competitors:[{...finalEvent.competitions[0].competitors[0],score:" "},finalEvent.competitions[0].competitors[1]]}]})'),null);
 assert.equal(run('v980Outcome({...archived,selection:{...archived.selection,type:"spread",side:"away",line:14}},{away:14,home:28},new Date().toISOString()).result'),'PUSH');
 assert.equal(run('v980Outcome({...archived,selection:{...archived.selection,type:"total",side:"under",line:42}},{away:14,home:28},new Date().toISOString()).result'),'PUSH');
 assert.equal(run('v980ReadBoard({season:{year:2026,type:3},week:{number:5},events:[finalEvent]},2026,5)'),null);
 assert.equal(run('v980ReadBoard({season:{year:2026,type:2},week:{number:5},events:[finalEvent,finalEvent]},2026,5)'),null);
 assert.equal(run('v980Metrics([{...archived,grade:v980GradeEvent(archived,finalEvent)}]).hitRate'),1);
 assert.equal(run('v980Metrics([{...archived,grade:{...v980GradeEvent(archived,finalEvent),result:"LOSS"}}]).graded'),0);
 assert.equal(run('v980Metrics([archived]).hitRate'),null);
 assert.equal(run('v980Wilson(0,0)'),null);
 assert.ok(run('v980Wilson(10,20)[0]')<.5&&run('v980Wilson(10,20)[1]')>.5);
 run('v980Render()');assert.match(ids.get('v980Results').innerHTML,/Frozen NFL card/);assert.match(ids.get('v980Results').innerHTML,/Current-season challenger/);
 assert.equal(run('v920Read().length'),0,'legacy journal preserved');
 // Prior-week recovery: one transient mismatch is retried; parallel reads are bounded.
 ctx.historyCalls={};ctx.historyActive=0;ctx.historyMax=0;
 run(`fetchJSON=async url=>{const week=Number(new URL(url).searchParams.get('week'));historyCalls[week]=(historyCalls[week]||0)+1;historyActive++;historyMax=Math.max(historyMax,historyActive);await new Promise(r=>setTimeout(r,5));historyActive--;return {season:{year:2026,type:2},week:{number:week===2&&historyCalls[week]===1?99:week},events:[{...finalEvent,id:String(week),date:new Date(Date.now()-86400000*week).toISOString()}]};}`);
 const history=await run('fetchPriorTeamContext(2026,7,"nfl")');
 assert.equal(history.coverage.completedGames,6);assert.equal(history.coverage.failedWeeks.length,0);assert.equal(ctx.historyCalls[2],2);assert.ok(ctx.historyMax<=4);
 await run('fetchPriorTeamContext(2026,7,"nfl")');assert.equal(ctx.historyCalls[2],2,'complete history reused in session');
 // Sustained failure remains incomplete; never fabricate historical games.
 run(`fetchJSON=async url=>{const week=Number(new URL(url).searchParams.get('week'));if(week===2)throw Error('upstream unavailable');return {season:{year:2026,type:2},week:{number:week},events:[{...finalEvent,id:String(week),date:past}]};}`);
 const partial=await run('fetchPriorTeamContext(2026,4,"nfl")');assert.equal(partial.coverage.completedGames,2);assert.equal(partial.coverage.failedWeeks[0],2);
 console.log('PASS: bounded history concurrency, transient retry, session reuse and persistent failure guard');
 // End-to-end mocked grading cycle with verified scoreboard metadata and immutable finals.
 ctx.scoreboard={season:{year:2026,type:2},week:{number:5},events:[ctx.finalEvent]};
 run('v980Write([archived]);fetchJSON=async()=>scoreboard');
 assert.equal(await run('v980Grade(true)'),1);
 assert.equal(run('v980Read()[0].grade.result'),'WIN');
 assert.equal(await run('v980Grade(true)'),0);
 assert.equal(run('v980Read()[0].grade.result'),'WIN');
 run('localStorage.setItem(V980_KEY,"broken")');assert.throws(()=>run('v980Capture(scoreFixture,"ESPN")'));assert.equal(run('localStorage.getItem(V980_KEY)'),'broken','corrupt evidence not overwritten');
 console.log('PASS: NFL scorecard, two model cohorts, weak and strong coverage, immutable pregame capture, phase and stale guards, real quote pairing, verified final outcomes, pushes, Wilson intervals, corrupt archive safety');
 console.log('PASS: scripts initialize, acceptance report, research hold, prop validation/filtering, strong-signal shortlist/cap, missing prices, live refresh vs pin, outage fallback, stale capture exclusion');
})().catch(e=>{console.error(e);process.exitCode=1});
