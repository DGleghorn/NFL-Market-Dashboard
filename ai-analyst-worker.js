// AI Market Terminal V0.8.2 — PGA Event Intelligence
const VERSION='dcc-ai-worker-v0.9.9-production-reliability';
const MODEL='@cf/google/gemma-4-26b-a4b-it',PROMPT_VERSION='dcc-chief-analyst-cf-v6.2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type, X-DCC-Secret','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Max-Age':'86400','Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'};
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:cors});
const clean=(s,n=500)=>String(s??'').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
function modelText(x){
 if(typeof x==='string')return x;
 // Cloudflare Workers AI synchronous text generation returns {response:string, usage:{...}}.
 if(typeof x?.response==='string')return x.response;
 // Defensive compatibility for wrapped REST/OpenAI-compatible response shapes.
 if(typeof x?.result?.response==='string')return x.result.response;
 if(typeof x?.choices?.[0]?.message?.content==='string')return x.choices[0].message.content;
 if(typeof x?.choices?.[0]?.text==='string')return x.choices[0].text;
 if(typeof x?.output_text==='string')return x.output_text;
 if(Array.isArray(x?.response))return x.response.map(y=>typeof y==='string'?y:(y?.text||y?.content||'')).join('\n');
 return '';
}
function responseShape(x){
 try{
  if(x==null)return 'null';
  if(typeof x!=='object')return typeof x;
  const keys=Object.keys(x).slice(0,12);
  const types=keys.map(k=>`${k}:${Array.isArray(x[k])?'array':typeof x[k]}`);
  return types.join(', ')||'object:no-enumerable-keys';
 }catch{return 'uninspectable'}
}
const pass=(id,why='No valid AI row returned.')=>({gameId:String(id),decision:'PASS',marketType:'spread',side:'home',confidence:0,fairLine:'',edge:'',reasons:[],risks:[why],explanation:'PASS — '+why,_fallback:true});
function finiteField(v){const n=Number(String(v??'').trim());return Number.isFinite(n)?n:null}
function marketLineFor(g,marketType,side){
 if(marketType==='spread'){const home=finiteField(g?.market?.spread);if(home==null)return null;return side==='home'?home:-home}
 if(marketType==='total')return finiteField(g?.market?.total);
 return null
}
function normalizeAnalyticalRow(row,g){
 if(row.decision==='PASS')return row;
 const fair=finiteField(row.fairLine),reportedEdge=finiteField(row.edge),marketLine=marketLineFor(g,row.marketType,row.side);
 if(fair==null||reportedEdge==null||marketLine==null)return {...row,decision:'PASS',confidence:0,fairLine:'',edge:'',reasons:[],risks:['Actionable row lacked a numeric fair line, edge, or market line.'],explanation:'PASS — actionable AI row failed deterministic fair-line validation.',_normalizedInvalid:true};
 let calculated;
 if(row.marketType==='spread')calculated=marketLine-fair;
 else if(row.side==='over')calculated=fair-marketLine;
 else calculated=marketLine-fair;
 if(!(calculated>0)||Math.abs(calculated-reportedEdge)>0.35)return {...row,decision:'PASS',confidence:0,fairLine:'',edge:'',reasons:[],risks:[`Actionable row failed edge math: market ${marketLine}, fair ${fair}, reported edge ${reportedEdge}.`],explanation:'PASS — deterministic verification rejected inconsistent fair-line/edge math.',_normalizedInvalid:true};
 return {...row,fairLine:String(fair),edge:String(Number(calculated.toFixed(2))),_edgeVerified:true}
}
function parseLineProtocol(raw,s){
 const games=new Map(s.games.map(g=>[String(g.id),g])),candidates=new Map();
 let text=String(raw??'').replace(/<think>[\s\S]*?<\/think>/gi,'').replace(/```[\s\S]*?```/g,m=>m.replace(/```(?:text|txt)?/gi,'').replace(/```/g,''));
 for(const original of text.split(/\r?\n/)){
  let line=original.trim().replace(/^[-*]\s*/,'').replace(/^\|/,'').replace(/\|$/,''); if(!line||!line.includes('|'))continue;
  const p=line.split('|').map(x=>x.trim()); if(p.length<5)continue;
  const id=String(p[0]).replace(/^GAME[_\s-]*/i,'').trim(); if(!games.has(id))continue;
  const decision=String(p[1]).toUpperCase(),market=String(p[2]).toUpperCase(),side=String(p[3]).toUpperCase();
  const confidence=Number(String(p[4]).replace(/[^0-9.]/g,''));
  if(!['BET','LEAN','PASS'].includes(decision)||!Number.isFinite(confidence))continue;
  const na=v=>['N/A','NA','NONE','-',''].includes(String(v??'').trim().toUpperCase());
  let marketType,normalizedSide;
  if(decision==='PASS'){
   if(confidence!==0)continue;
   if(!(na(market)||['SPREAD','TOTAL'].includes(market)))continue;
   marketType=market==='TOTAL'?'total':'spread';
   const allowed=marketType==='spread'?['HOME','AWAY']:['OVER','UNDER'];
   if(!(na(side)||allowed.includes(side)))continue;
   normalizedSide=allowed.includes(side)?side.toLowerCase():(marketType==='spread'?'home':'over');
  }else{
   if(!['SPREAD','TOTAL'].includes(market))continue;
   marketType=market.toLowerCase();
   const allowed=marketType==='spread'?['HOME','AWAY']:['OVER','UNDER'];
   let resolvedSide=side;
   if(marketType==='spread'&&!allowed.includes(resolvedSide)){
    const g=games.get(id),home=String(g?.home?.abbr||g?.home||'').toUpperCase(),away=String(g?.away?.abbr||g?.away||'').toUpperCase();
    if(resolvedSide===home)resolvedSide='HOME';else if(resolvedSide===away)resolvedSide='AWAY';
   }
   if(!allowed.includes(resolvedSide))continue;
   normalizedSide=resolvedSide.toLowerCase();
  }
  const normField=v=>na(v)?'':clean(v,80);
  let row={gameId:id,decision,marketType,side:normalizedSide,_fallback:false,confidence:decision==='PASS'?0:Math.max(0,Math.min(100,confidence)),fairLine:normField(p[5]),edge:normField(p[6]),reasons:normField(p[7])?[clean(p[7],150)]:[],risks:normField(p[8])?[normField(p[8])]:[],explanation:normField(p[9])||normField(p[7])||'The supplied market data does not establish an edge.'};
  row=normalizeAnalyticalRow(row,games.get(id));
  const rank={BET:3,LEAN:2,PASS:1},prev=candidates.get(id); if(!prev||rank[row.decision]>rank[prev.decision]||(rank[row.decision]===rank[prev.decision]&&row.confidence>prev.confidence))candidates.set(id,row);
 }
 return s.games.map(g=>candidates.get(String(g.id))||pass(g.id,'AI output row was missing or malformed.'));
}
function buildAnalysis(raw,s){
 const bets=parseLineProtocol(raw,s),usable=bets.filter(b=>!b._fallback).length;
 return{model:MODEL,provider:'Cloudflare Workers AI',promptVersion:PROMPT_VERSION,reviewedAt:new Date().toISOString(),
 slateSummary:`Workers AI line review completed; ${usable}/${s.games.length} rows parsed with a scored decision.`,
 audit:'DraftKings market verification remains deterministic in the dashboard.',
 challenge:'Exactly one normalized decision is retained per game; malformed or missing rows are forced to PASS.',sources:[],bets,validated:usable===s.games.length};
}

const PROP_MARKETS='player_pass_yds,player_pass_completions,player_rush_yds,player_rec_yds,player_receptions';
const PROP_MAP={player_pass_yds:'passing_yards',player_pass_completions:'completions',player_rush_yds:'rushing_yards',player_rec_yds:'receiving_yards',player_receptions:'receptions'};
const teamKey=x=>clean(x,100).toLowerCase().replace(/[^a-z0-9]/g,'');
const stablePlayerId=(name,team='')=>{let h=2166136261;for(const c of `${name}|${team}`.toLowerCase()){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return `name-${(h>>>0).toString(16)}`};
function propSeasonType(url){const n=Number(url.searchParams.get('seasonType')||2);return [1,2,3].includes(n)?n:2}
const requestSignal=deadline=>AbortSignal.timeout(Math.max(1,Math.min(5000,deadline-Date.now())));
async function espnGameMap(season,week,sport='nfl',seasonType=2,deadline=Date.now()+10000){
 const league=sport==='cfb'?'college-football':'nfl';
 const u=`https://site.api.espn.com/apis/site/v2/sports/football/${league}/scoreboard?dates=${encodeURIComponent(season)}&seasontype=${seasonType}&week=${encodeURIComponent(week)}&limit=100`;
 const r=await fetch(u,{headers:{Accept:'application/json'},signal:requestSignal(deadline)});if(!r.ok)throw new Error('ESPN matchup map HTTP '+r.status);const d=await r.json(),out=[];
 if(Number(d.season?.year)!==Number(season)||Number(d.season?.type)!==seasonType||Number(d.week?.number)!==Number(week)||!Array.isArray(d.events))throw Error('ESPN matchup map identity mismatch');
 const seen=new Set();
 for(const e of d.events||[]){const id=String(e.id||''),ko=Date.parse(e.date),status=e.competitions?.[0]?.status?.type||e.status?.type;if(!id||seen.has(id))throw Error('ESPN matchup map duplicate or missing game ID');seen.add(id);if(!Number.isFinite(ko)||ko<=Date.now()||ko>Date.now()+14*86400000||!/^STATUS_SCHEDULED$|^scheduled$/i.test(String(status?.name||'')))continue;const cs=e.competitions?.[0]?.competitors||[],h=cs.find(x=>x.homeAway==='home')?.team||{},a=cs.find(x=>x.homeAway==='away')?.team||{};out.push({id,kickoff:e.date,home:[h.displayName,h.shortDisplayName,h.name,h.abbreviation].filter(Boolean).map(teamKey),away:[a.displayName,a.shortDisplayName,a.name,a.abbreviation].filter(Boolean).map(teamKey)})}return out;
}
function teamAliases(x){const s=teamKey(x);if(!s)return[];const aliases=new Set([s]);const map={washingtoncommanders:['washington','was'],greenbaypackers:['greenbay','gb'],tampabaybuccaneers:['tampabay','tb'],newenglandpatriots:['newengland','ne'],newyorkgiants:['newyorkgiants','nyg'],newyorkjets:['newyorkjets','nyj'],losangelesrams:['losangelesrams','la','lar'],losangeleschargers:['losangeleschargers','lac'],lasvegasraiders:['lasvegas','lv'],sanfrancisco49ers:['sanfrancisco','sf'],kansascitychiefs:['kansascity','kc'],neworleanssaints:['neworleans','no']};for(const a of map[s]||[])aliases.add(a);return [...aliases]}
function matchEspnGame(row,games){const hs=teamAliases(row.home_team),as=teamAliases(row.away_team);if(!hs.length||!as.length)return null;const hits=games.filter(g=>hs.some(h=>g.home.includes(h))&&as.some(a=>g.away.includes(a)));if(hits.length!==1)return null;const raw=row.commence_time??row.start_time??row.startTime??row.startsAt??row.event_start_time;if(raw!=null){const n=Number(raw),ts=Number.isFinite(n)?(n<1e12?n*1000:n):Date.parse(raw);if(!Number.isFinite(ts)||Math.abs(ts-Date.parse(hits[0].kickoff))>21600000)return null}return hits[0]}
const quoteNumber=v=>v==null||typeof v==='boolean'||String(v).trim()===''?NaN:Number(v);
const validAmerican=v=>Number.isFinite(v)&&Math.abs(v)>=100;
function freshQuote(ts){const n=Date.parse(ts);return Number.isFinite(n)&&Date.now()-n<=900000&&n<=Date.now()+60000}
function propIso(row){const v=row.snapshot_time??row.last_update??row.updated_at??row.timestamp;if(v==null)return null;const n=Number(v),raw=Number.isFinite(n)?(n<1e12?n*1000:n):v,d=new Date(raw);return Number.isNaN(d.getTime())?null:d.toISOString()}
async function providerJSON(env,path,params={},budget){
 if(!budget||budget.remaining<=0||Date.now()>=budget.deadline)return{ok:false,stage:'provider_budget',status:503,error:'Provider request budget exhausted'};budget.remaining--;
 const u=new URL(`https://parlay-api.com${path}`);for(const [k,v] of Object.entries(params))if(v!==undefined&&v!==null&&String(v)!=='')u.searchParams.set(k,String(v));
 let r;try{r=await fetch(u,{headers:{'X-API-Key':env.PROP_API_KEY,Accept:'application/json'},signal:requestSignal(budget.deadline)})}catch(e){return{ok:false,stage:'provider_fetch',status:502,error:`Provider network failure: ${clean(e?.message||e,160)}`}}
 const headers={hasMore:String(r.headers.get('x-result-has-more')||'').toLowerCase()==='true',nextOffset:r.headers.get('x-next-offset'),providerState:clean(r.headers.get('x-provider-state')||'',1800),marketsServed:clean(r.headers.get('x-markets-served')||'',800),marketsUnservable:clean(r.headers.get('x-markets-unservable')||'',800)};
 if(!r.ok){let body=null,providerRequestId=null;try{body=await r.json();providerRequestId=clean(body?.request_id||body?.requestId||'',80)}catch{}return{ok:false,stage:'provider_http',status:r.status,providerRequestId,error:`Provider HTTP ${r.status}`,headers,body}}
 let data;try{data=await r.json()}catch{return{ok:false,stage:'provider_parse',status:r.status,error:'Provider returned invalid JSON',headers}}
 return{ok:true,status:r.status,data,headers}
}
function discoveredMarkets(data){const src=Array.isArray(data)?data:Array.isArray(data?.markets)?data.markets:Array.isArray(data?.results)?data.results:[];return [...new Set(src.map(x=>typeof x==='string'?x:(x?.market_key||x?.key||x?.market)).filter(Boolean).map(String))]}
async function discoverPropCoverage(env,providerSport,budget){
 const [m,c]=await Promise.all([providerJSON(env,`/v1/sports/${providerSport}/props/markets`,{},budget),providerJSON(env,`/v1/sports/${providerSport}/props/coverage`,{},budget)]);
 const markets=m.ok?discoveredMarkets(m.data):[];
 return{markets,marketsOk:m.ok,marketsStatus:m.status||null,coverageOk:c.ok,coverageStatus:c.status||null,coverage:c.ok?c.data:null,providerState:m.headers?.providerState||c.headers?.providerState||'',errors:[m,c].filter(x=>!x.ok).map(x=>({stage:x.stage,status:x.status||null,error:x.error}))}
}
async function providerPropRequest(env,providerSport,markets,budget){
 const raw=[],pages=[];let offset=0,guard=0,providerState='';
 while(guard++<12){
  const r=await providerJSON(env,`/v1/sports/${providerSport}/props`,{bookmakers:'draftkings',markets:markets.join(','),maxAgeSec:900,offset},budget);
  if(!r.ok)return r;
  if(!Array.isArray(r.data))return{ok:false,stage:'provider_shape',status:r.status,error:'Provider returned an unexpected response shape',headers:r.headers};
  raw.push(...r.data);providerState=r.headers?.providerState||providerState;pages.push({offset,count:r.data.length,hasMore:!!r.headers?.hasMore,nextOffset:r.headers?.nextOffset||null});
  if(!r.headers?.hasMore)break;
  const next=Number(r.headers.nextOffset);if(!Number.isFinite(next)||next<=offset)return{ok:false,stage:'provider_pagination',status:502,error:'Provider pagination did not advance.',headers:r.headers};offset=next;
 }
 if(guard>12)return{ok:false,stage:'provider_pagination',status:502,error:'Provider pagination exceeded the safety limit.'};
 return{ok:true,raw,pages,providerState}
}
async function parlayFootballProps(reqUrl,env,sport,games,budget){
 if(!env.PROP_API_KEY)return json({ok:false,sport,stage:'binding',error:'PROP_API_KEY secret is not configured in Cloudflare.',props:[]},503);
 const season=reqUrl.searchParams.get('season')||new Date().getFullYear(),week=reqUrl.searchParams.get('week')||'';
 const providerSport=sport==='cfb'?'americanfootball_ncaaf':'americanfootball_nfl',configured=PROP_MARKETS.split(','),discovery=await discoverPropCoverage(env,providerSport,budget);
 // Discovery is advisory: if it succeeds, never ask the paid props endpoint for a market the provider says is absent.
 const markets=discovery.marketsOk?configured.filter(x=>discovery.markets.includes(x)):configured;
 if(discovery.marketsOk&&!markets.length)return json({ok:true,sport,source:'DraftKings via ParlayAPI',fetchedAt:new Date().toISOString(),providerRows:0,matchedProps:0,rejected:{},diagnostics:{stage:'no_supported_markets',providerSport,configuredMarkets:configured,availableMarkets:discovery.markets,discovery},props:[]});
 let attempt=await providerPropRequest(env,providerSport,markets,budget),raw=[],recovery={used:false,successfulMarkets:[],failedMarkets:[]},pages=[];
 if(!attempt.ok&&attempt.stage==='provider_http'&&attempt.status>=500){
  recovery.used=true;
  for(const market of markets){const one=await providerPropRequest(env,providerSport,[market],budget);if(one.ok){raw.push(...one.raw);pages.push(...(one.pages||[]).map(x=>({...x,market})));recovery.successfulMarkets.push(market)}else recovery.failedMarkets.push({market,stage:one.stage,status:one.status||null,providerRequestId:one.providerRequestId||null})}
  if(!recovery.successfulMarkets.length)return json({ok:false,sport,stage:'provider_http',providerSport,providerStatus:attempt.status,requestedMarkets:markets,recovery,discovery,error:'Prop provider failed for the bundled request and every individual market request.',props:[]},502);
 }else if(!attempt.ok)return json({ok:false,sport,stage:attempt.stage,providerSport,providerStatus:attempt.status||null,providerRequestId:attempt.providerRequestId||null,requestedMarkets:markets,discovery,error:attempt.error,props:[]},502);
 else{raw=attempt.raw;pages=attempt.pages||[]}
 const seen=new Set();raw=raw.filter(x=>{const k=[x.event_id,x.canonical_event_id,x.market_key,x.player,x.player_name,x.line,x.bookmaker,x.period,x.snapshot_time,x.last_update,x.updated_at,x.timestamp,x.over_price,x.under_price].join('|');if(seen.has(k))return false;seen.add(k);return true});
 const gameMapError=null;
 const props=[],marketRows={};for(const x of raw){const k=String(x.market_key||'unknown');marketRows[k]=(marketRows[k]||0)+1}
 const rejected={book:0,period:0,market:0,game:0,playerLine:0,freshness:0,price:0};
 for(const x of raw){
  if(String(x.bookmaker||'').toLowerCase()!=='draftkings'){rejected.book++;continue}
  if(String(x.period||'FULL').toUpperCase()!=='FULL'){rejected.period++;continue}
  const market=PROP_MAP[String(x.market_key||'')];if(!market){rejected.market++;continue}
  const game=games.length?matchEspnGame(x,games):null;if(!game){rejected.game++;continue}
  const player=clean(x.player||x.player_name,100),line=quoteNumber(x.line);if(!player||!Number.isFinite(line)||line<0){rejected.playerLine++;continue}
  const updatedAt=propIso(x);if(!updatedAt||!freshQuote(updatedAt)){rejected.freshness++;continue}
  const age=Number(x.age_seconds);if(Number.isFinite(age)&&age>900){rejected.freshness++;continue}
  const base={gameId:game.id,gameKickoff:game.kickoff,playerId:stablePlayerId(player,x.team||''),player,team:clean(x.team||'',40),market,line,book:'DraftKings',provider:'ParlayAPI',status:'active',updatedAt,providerEventId:clean(x.canonical_event_id||x.event_id,80)};
  let added=0;const over=quoteNumber(x.over_price),under=quoteNumber(x.under_price);
  if(validAmerican(over)){props.push({...base,side:'OVER',price:over});added++}
  if(validAmerican(under)){props.push({...base,side:'UNDER',price:under});added++}
  if(!added)rejected.price++;
 }
 const accepted={receiving:props.filter(x=>x.market==='receiving_yards'||x.market==='receptions').length,rushing:props.filter(x=>x.market==='rushing_yards').length,passing:props.filter(x=>x.market==='passing_yards'||x.market==='completions').length};
 const stage=gameMapError?'game_map_degraded':recovery.used?'provider_recovered':raw.length?'healthy':'no_draftkings_rows';
 return json({ok:true,sport,source:'DraftKings via ParlayAPI',fetchedAt:new Date().toISOString(),providerRows:raw.length,matchedProps:props.length,rejected,diagnostics:{stage,gameMapError,providerSport,configuredMarkets:configured,requestedMarkets:markets,availableMarkets:discovery.markets,discovery:{marketsOk:discovery.marketsOk,marketsStatus:discovery.marketsStatus,coverageOk:discovery.coverageOk,coverageStatus:discovery.coverageStatus,errors:discovery.errors},recovery,pages,providerMarketRows:marketRows,acceptedSelections:accepted,providerState:clean(attempt.providerState||discovery.providerState||'',1800)},props});
}

const SGO_MARKET_MAP={passing_yards:'passing_yards',passing_completions:'completions',rushing_yards:'rushing_yards',receiving_yards:'receiving_yards',receiving_receptions:'receptions'};
function sgoPlayerName(odd,event){const id=String(odd?.statEntityID||''),ep=event?.players?.[id]||{};const full=[ep.firstName||ep?.names?.firstName,ep.lastName||ep?.names?.lastName].filter(Boolean).join(' '),candidates=[odd?.statEntity?.name,odd?.statEntity?.displayName,odd?.playerName,odd?.player?.name,ep.name,ep.displayName,ep?.names?.display,full];return clean(candidates.find(Boolean)||'',100)}
function sgoTeamName(side,event){const t=event?.teams?.[side]||event?.[`${side}Team`]||{};return clean(t?.names?.long||t?.names?.medium||t?.names?.short||t?.name||t?.displayName||t?.teamName||(typeof t==='string'?t:''),100)}
async function sportsGameOddsProps(reqUrl,env,sport,games,deadline){
 if(!env.SGO_API_KEY)return{ok:false,configured:false,stage:'fallback_not_configured',status:503,error:'SportsGameOdds fallback secret is not configured.',props:[]};
 const league=sport==='cfb'?'NCAAF':'NFL',u=new URL('https://api.sportsgameodds.com/v2/events');
 u.searchParams.set('leagueID',league);u.searchParams.set('oddsAvailable','true');u.searchParams.set('bookmakerID','draftkings');u.searchParams.set('includeOpposingOdds','true');u.searchParams.set('includeAltLines','false');u.searchParams.set('limit',sport==='cfb'?'100':'32');
 let r;try{r=await fetch(u,{headers:{'x-api-key':String(env.SGO_API_KEY).trim(),Accept:'application/json'},signal:requestSignal(deadline)})}catch(e){return{ok:false,configured:true,stage:'fallback_fetch',status:502,error:clean(e?.message||e,200),props:[]}}
 if(!r.ok)return{ok:false,configured:true,stage:'fallback_http',status:r.status,error:`SportsGameOdds HTTP ${r.status}`,props:[]};
 let d;try{d=await r.json()}catch{return{ok:false,configured:true,stage:'fallback_parse',status:r.status,error:'SportsGameOdds returned invalid JSON.',props:[]}}
 const events=Array.isArray(d)?d:Array.isArray(d?.data)?d.data:Array.isArray(d?.events)?d.events:[];const gameMapError=null;
 const props=[],rejected={period:0,market:0,game:0,player:0,book:0,price:0};
 for(const event of events){const home=sgoTeamName('home',event),away=sgoTeamName('away',event),game=games.length?matchEspnGame({home_team:home,away_team:away,startsAt:event?.status?.startsAt??event?.startTime},games):null;if(!game){rejected.game++;continue}
  const odds=event?.odds&&typeof event.odds==='object'?Object.values(event.odds):[];
  for(const odd of odds){if(String(odd?.periodID||'game').toLowerCase()!=='game'){rejected.period++;continue}const market=SGO_MARKET_MAP[String(odd?.statID||'').toLowerCase()];if(!market){rejected.market++;continue}const entity=String(odd?.statEntityID||'');if(!entity||['all','home','away'].includes(entity.toLowerCase())){rejected.player++;continue}const player=sgoPlayerName(odd,event);if(!player){rejected.player++;continue}
   const dk=odd?.byBookmaker?.draftkings||odd?.byBookmaker?.DraftKings;if(!dk||dk.available===false){rejected.book++;continue}const side=String(odd?.sideID||'').toUpperCase();if(!['OVER','UNDER'].includes(side)){rejected.market++;continue}const line=quoteNumber(dk.overUnder??dk.spread),price=quoteNumber(dk.odds),updatedAt=dk.lastUpdatedAt||null;if(!Number.isFinite(line)||line<0||!validAmerican(price)||!freshQuote(updatedAt)){rejected.price++;continue}props.push({gameId:game.id,gameKickoff:game.kickoff,playerId:entity,player,team:'',market,line,book:'DraftKings',provider:'SportsGameOdds',status:'active',updatedAt:new Date(updatedAt).toISOString(),providerEventId:clean(event?.eventID||'',80),side,price})
  }
 }
 return{ok:true,configured:true,stage:props.length?'fallback_healthy':'fallback_no_rows',status:200,source:'DraftKings via SportsGameOdds',providerRows:events.length,props,rejected,diagnostics:{stage:props.length?'fallback_healthy':'fallback_no_rows',provider:'SportsGameOdds',league,eventCount:events.length,matchedProps:props.length,gameMapError}};
}
const PROP_CATEGORIES={passing:['passing_yards','completions'],rushing:['rushing_yards'],receiving:['receiving_yards','receptions']};
function pairedPropGroups(rows){
 const groups=new Map();
 for(const row of Array.isArray(rows)?rows:[]){
  if(row.book!=='DraftKings'||!row.gameId||!row.playerId||!freshQuote(row.updatedAt)||!validAmerican(row.price)||!['OVER','UNDER'].includes(row.side))continue;
  const k=[row.gameId,row.playerId,row.market,row.line,row.provider].join('|'),group=groups.get(k)||{};
  const old=group[row.side],t=Date.parse(row.updatedAt);
  if(!old||t>Date.parse(old.row.updatedAt))group[row.side]={row,ambiguous:false};
  else if(t===Date.parse(old.row.updatedAt)&&row.price!==old.row.price)old.ambiguous=true;
  groups.set(k,group);
 }
 return [...groups.values()].filter(g=>g.OVER&&g.UNDER&&!g.OVER.ambiguous&&!g.UNDER.ambiguous&&Math.abs(Date.parse(g.OVER.row.updatedAt)-Date.parse(g.UNDER.row.updatedAt))<=180000).map(g=>[g.OVER.row,g.UNDER.row]);
}
function pairedCoverage(groups){return Object.fromEntries(Object.entries(PROP_CATEGORIES).map(([k,markets])=>[k,groups.filter(g=>markets.includes(g[0].market)).length]))}
const fallbackRequests=new Map(),fallbackTtl=300000;
async function cachedFallback(reqUrl,env,sport,games,deadline){
 if(!env.SGO_API_KEY)return sportsGameOddsProps(reqUrl,env,sport,games,deadline);
 const key=[sport,reqUrl.searchParams.get('season'),propSeasonType(reqUrl),reqUrl.searchParams.get('week')].join('|'),prior=fallbackRequests.get(key);
 if(prior&&prior.until>Date.now())return prior.promise;
 for(const [k,v] of fallbackRequests)if(v.until<=Date.now())fallbackRequests.delete(k);
 if(fallbackRequests.size>=32)fallbackRequests.delete(fallbackRequests.keys().next().value);
 const promise=(async()=>{
  const cache=globalThis.caches?.default,cacheKey=new URL('/__prop_fallback_v097',reqUrl.origin);cacheKey.searchParams.set('slate',key);
  if(cache){try{const hit=await cache.match(cacheKey.toString());if(hit)return await hit.json()}catch{}}
  const result=await sportsGameOddsProps(reqUrl,env,sport,games,deadline);
  if(cache){try{await cache.put(cacheKey.toString(),new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=300'}}))}catch{}}
  return result;
 })();
 fallbackRequests.set(key,{until:Date.now()+fallbackTtl,promise});
 return promise;
}
async function resilientFootballProps(reqUrl,env,sport='nfl'){
 const season=Number(reqUrl.searchParams.get('season')),week=Number(reqUrl.searchParams.get('week')),deadline=Date.now()+10000,budget={deadline,remaining:14};
 let games;try{games=await espnGameMap(season,week,sport,propSeasonType(reqUrl),deadline)}catch(e){return json({ok:false,sport,stage:'slate_verification',error:'Schedule identity could not be verified; no odds requested.',props:[]},502)}
 if(!games.length)return json({ok:true,sport,source:'none',fetchedAt:new Date().toISOString(),props:[],diagnostics:{stage:'no_upcoming_games',pairedCoverage:{passing:0,rushing:0,receiving:0}}});
 const primary=await parlayFootballProps(reqUrl,env,sport,games,budget),body=await primary.json().catch(()=>({})),primaryRows=Array.isArray(body.props)?body.props:[],primaryGroups=pairedPropGroups(primaryRows),coverage=pairedCoverage(primaryGroups),missing=Object.keys(coverage).filter(k=>!coverage[k]);
 const primaryFailed=!primary.ok,primaryEmpty=primary.ok&&!primaryRows.length,partialEnabled=String(env.SGO_PARTIAL_FALLBACK||'')==='1';
 const wantsFallback=primaryFailed||primaryEmpty||(partialEnabled&&missing.length>0),tryFallback=wantsFallback&&deadline-Date.now()>=800;
 let fb=null,fill=[];
 if(tryFallback){fb=await cachedFallback(reqUrl,env,sport,games,deadline);if(fb.ok){fill=pairedPropGroups(fb.props).filter(g=>missing.some(k=>PROP_CATEGORIES[k].includes(g[0].market))).flat()}}
 const rows=[...primaryRows,...fill],status=primaryFailed&&!fill.length?502:200;
 const fallback={configured:!!env.SGO_API_KEY,partialEnabled,attempted:tryFallback,stage:fb?.stage||(wantsFallback?'deadline_exhausted':!missing.length?'not_needed':'partial_opt_in_required'),status:fb?.status||null,error:fb?.error||null,addedSelections:fill.length};
 const primarySummary={ok:primary.ok,stage:body.stage||body.diagnostics?.stage||null,status:body.providerStatus||primary.status};
 return json({...body,...(fill.length?{error:undefined,stage:undefined}:{}),ok:status===200,sport,source:fill.length?(primaryRows.length?'DraftKings via ParlayAPI + SportsGameOdds':'DraftKings via SportsGameOdds'):body.source,props:rows,matchedProps:rows.length,fetchedAt:body.fetchedAt||new Date().toISOString(),diagnostics:{...(body.diagnostics||{}),stage:fill.length?(primaryRows.length?'partial_fallback_active':'fallback_active'):(missing.length&&primary.ok&&primaryRows.length?'partial_coverage':primarySummary.stage),primary:primarySummary,primaryPairedCoverage:coverage,pairedCoverage:pairedCoverage(pairedPropGroups(rows)),missingCategories:Object.entries(pairedCoverage(pairedPropGroups(rows))).filter(([,v])=>v===0).map(([k])=>k),fallback}},status);
}
const propSlateJobs=new Map(),PROP_SUCCESS_TTL=120000,PROP_ERROR_TTL=45000;
async function cachedPropSlate(reqUrl,env,sport,ctx){
 const key=[sport,Number(reqUrl.searchParams.get('season')),propSeasonType(reqUrl),Number(reqUrl.searchParams.get('week')),!!env.PROP_API_KEY,!!env.SGO_API_KEY,String(env.SGO_PARTIAL_FALLBACK||'')==='1'].join('|'),now=Date.now();
 let entry=propSlateJobs.get(key);
 if(!entry||entry.expires<=now){
  for(const [k,v] of propSlateJobs)if(v.expires<=now)propSlateJobs.delete(k);
  if(propSlateJobs.size>=32)propSlateJobs.delete(propSlateJobs.keys().next().value);
  entry={expires:now+15000,promise:null};
  entry.promise=(async()=>{
   const cache=globalThis.caches?.default,cacheKey=new URL('/__prop_slate_v099',reqUrl.origin);cacheKey.searchParams.set('key',key);
   if(cache)try{const hit=await cache.match(cacheKey.toString());if(hit){const stored=await hit.json();if(stored.expires>Date.now()){entry.expires=stored.expires;return {...stored,cache:'edge'}}}}catch{}
   const response=await resilientFootballProps(reqUrl,env,sport),body=await response.json(),ttl=response.ok?PROP_SUCCESS_TTL:PROP_ERROR_TTL;
   const stored={status:response.status,body,expires:Date.now()+ttl},cacheWrite=cache?cache.put(cacheKey.toString(),new Response(JSON.stringify(stored),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age='+Math.floor(ttl/1000)}})).catch(()=>{}):null;
   entry.expires=stored.expires;if(cacheWrite){if(ctx?.waitUntil)ctx.waitUntil(cacheWrite);else await cacheWrite}
   return {...stored,cache:'origin'};
  })().catch(e=>{entry.expires=Date.now()+PROP_ERROR_TTL;return{status:502,body:{ok:false,sport,stage:'worker_unhandled',error:'Prop request unavailable.',props:[]},expires:entry.expires,cache:'origin'}});
  propSlateJobs.set(key,entry);
 }else{
  const cached=await entry.promise;return propCachedResponse(cached,'isolate');
 }
 const result=await entry.promise;return propCachedResponse(result,result.cache);
}
function propCachedResponse(entry,cache){
 const body=entry.body,rows=(Array.isArray(body.props)?body.props:[]).filter(r=>freshQuote(r.updatedAt)&&Date.parse(r.gameKickoff)>Date.now()),coverage=pairedCoverage(pairedPropGroups(rows)),expired=(body.props?.length||0)-rows.length;
 return json({...body,props:rows,matchedProps:rows.length,diagnostics:{...(body.diagnostics||{}),pairedCoverage:coverage,missingCategories:Object.keys(coverage).filter(k=>!coverage[k]),serverCache:cache,expiredSelections:expired}},entry.status);
}
export default{async fetch(req,env,ctx){const id=crypto.randomUUID().slice(0,8),url=new URL(req.url);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method==='GET'&&url.pathname==='/binding-check')return json({ok:true,version:VERSION,environment:'production-runtime',bindings:{AI:!!env.AI,PROP_API_KEY:typeof env.PROP_API_KEY==='string'&&env.PROP_API_KEY.length>0,SGO_API_KEY:typeof env.SGO_API_KEY==='string'&&env.SGO_API_KEY.length>0,AI_SHARED_SECRET:typeof env.AI_SHARED_SECRET==='string'&&env.AI_SHARED_SECRET.length>0},propPolicy:{partialFallbackEnabled:String(env.SGO_PARTIAL_FALLBACK||'')==='1',cacheSeconds:120},note:'Boolean presence only; secret values are never returned.'});
 if(req.method==='GET'&&(url.pathname==='/nfl-props'||url.pathname==='/cfb-props')){const propSport=url.pathname==='/cfb-props'?'cfb':'nfl';const season=Number(url.searchParams.get('season')),week=Number(url.searchParams.get('week'));if(!url.searchParams.get('season')||!url.searchParams.has('week')||url.searchParams.get('week').trim()===''||!Number.isInteger(season)||season<new Date().getUTCFullYear()-1||season>new Date().getUTCFullYear()||!Number.isInteger(week)||week<(propSport==='cfb'?0:1)||week>30||!['1','2','3'].includes(url.searchParams.get('seasonType')||'2'))return json({ok:false,stage:'invalid_slate',error:'A valid season, week and seasonType are required.',props:[]},400);try{return await cachedPropSlate(url,env,propSport,ctx)}catch(e){return json({ok:false,sport:propSport,stage:'worker_unhandled',error:clean(e?.message||e,500),props:[]},502)}}
 if(env.AI_SHARED_SECRET&&(req.headers.get('X-DCC-Secret')||'')!==env.AI_SHARED_SECRET)return json({error:'Unauthorized',stage:'auth',requestId:id},401);
 if(req.method==='GET'){
  if(url.searchParams.get('diagnostic')==='1'){if(!env.AI)return json({ok:false,version:VERSION,stage:'binding',requestId:id,message:'Workers AI binding AI is missing.'},500);try{const t=Date.now(),r=await env.AI.run(MODEL,{messages:[{role:'user',content:'Reply with exactly OK.'}],max_tokens:8,temperature:0});return json({ok:true,version:VERSION,provider:'Cloudflare Workers AI',model:MODEL,stage:'inference',inferenceMs:Date.now()-t,requestId:id,message:'Zero-cost Workers AI connectivity test passed.',sample:clean(modelText(r),80),responseShape:responseShape(r)})}catch(e){return json({ok:false,version:VERSION,stage:'inference',requestId:id,message:clean(e?.message||e,500),zeroCost:true,paidFallback:false},503)}}
  return json({ok:true,version:VERSION,provider:'Cloudflare Workers AI',model:MODEL,aiBindingConfigured:!!env.AI,contract:'one-row-per-game-v3',zeroCost:true,paidFallback:false});
 }
 if(req.method!=='POST')return json({error:'POST only',stage:'routing',requestId:id},405);
 let b;try{b=JSON.parse(await req.text())}catch{return json({error:'Invalid JSON',stage:'request',requestId:id},400)}
 if(b?.action==='post_probe')return json({ok:true,stage:'post_reached',requestId:id,version:VERSION,message:'Browser POST route reached Worker.'});
 if(!env.AI)return json({error:'Workers AI binding missing',stage:'binding',requestId:id},500);
 const s=b?.snapshot;if(!s?.games?.length)return json({error:'Snapshot is missing games',stage:'request',requestId:id},400);
 if(s.games.length>4)return json({error:'Batch too large',stage:'request',requestId:id,message:'AI stabilization contract accepts at most 4 games per batch.'},413);
 const sport=String(s.sport||'nfl').toLowerCase()==='cfb'?'cfb':'nfl';const compact={sport,season:s.season,week:s.week,games:s.games.map(g=>({id:String(g.id),away:g.away,home:g.home,market:g.market,opening:g.opening,consensus:g.consensus,movement:g.movement||null,teamContext:g.teamContext||null,contextMeta:g.contextMeta||null,quantFair:g.quantFair||null}))};
 const system=`You are a conservative ${sport==='cfb'?'college football':'NFL'} market second-opinion analyst. Use ONLY the supplied snapshot. DraftKings is the only actionable sportsbook. Spreads and totals only.
Never claim or infer injuries, weather, projections, matchup facts, opening-line movement, sources, or prices not explicitly supplied.
You MAY use teamContext when supplied. It contains descriptive results from up to three PRIOR completed regular-season weeks: games, record, average points for/against, average scoring margin, and rest days. Treat it as a small-sample descriptive signal, not a projection or proof of team quality. A supplied quantFair is deterministic context only; challenge it rather than copying it, and never label BET when your own fair line shows zero or negative edge. For college football, describe reasons in plain football terms (recent scoring, scoring margin, rest, or market context) rather than using internal labels such as QuantFair.
You MAY use movement only when it is non-null and derived from prior local DraftKings snapshots. Null movement or null opening means unavailable, not zero.
A null opening value means opening data is unavailable. Current market equal to consensus is not evidence of an edge by itself. A BET should require multiple supplied signals that coherently support the same side; otherwise prefer LEAN or PASS.
PASS freely. If supplied fields do not establish a defensible edge, PASS and state that the supplied market data does not establish an edge.
OUTPUT CONTRACT: Return exactly ONE line for EACH supplied GAME_ID and nothing else. Never return both SPREAD and TOTAL for the same game. Choose the single strongest SPREAD or TOTAL angle, or PASS.
GAME_ID | DECISION | MARKET | SIDE | CONFIDENCE | FAIR_LINE | EDGE | REASON | RISK | EXPLANATION
DECISION: BET, LEAN, PASS. MARKET: SPREAD or TOTAL. SIDE: HOME/AWAY for spread; OVER/UNDER for total. CONFIDENCE: integer 0-100; PASS must be 0.
For an actionable SPREAD, FAIR_LINE is YOUR fair spread for the SELECTED SIDE, using the wager's sign. Example: if DraftKings offers AWAY -10 and you estimate AWAY -12.5, FAIR_LINE=-12.5 and EDGE=2.5. If DraftKings offers HOME +7 and you estimate HOME +4, FAIR_LINE=4 and EDGE=3.
For OVER, EDGE=FAIR_LINE-current total. For UNDER, EDGE=current total-FAIR_LINE. EDGE must be positive and mathematically match FAIR_LINE versus the supplied market. If you cannot support a numeric fair line and positive edge, PASS.
For PASS, MARKET, SIDE, FAIR_LINE, EDGE, REASON, RISK, and EXPLANATION may be N/A; GAME_ID, PASS, and confidence 0 are sufficient.
Keep REASON to at most 12 words, RISK to at most 6 words, and EXPLANATION to at most 12 words. Complete every GAME_ID before adding detail. Do not use the pipe character inside a field.
Do not use JSON, markdown, headings, or commentary.`;
 try{
  const t=Date.now(),r=await env.AI.run(MODEL,{messages:[{role:'system',content:system},{role:'user',content:'Review these games without forcing bets. Complete every GAME_ID.\n'+JSON.stringify(compact)}],temperature:0,max_completion_tokens:720,chat_template_kwargs:{enable_thinking:false}});
  let raw=modelText(r),a=buildAnalysis(raw,s),retryUsed=false,retryShape='';
  const missing=a.bets.filter(x=>x._fallback).map(x=>String(x.gameId));
  if(missing.length){
   retryUsed=true;const retryGames=compact.games.filter(g=>missing.includes(String(g.id))),retrySnapshot={...s,games:s.games.filter(g=>missing.includes(String(g.id)))};
   const retrySystem=system+'\nRECOVERY: Return only the missing GAME_ID rows listed by the user. Be extremely concise. PASS is preferable to unsupported math.';
   const rr=await env.AI.run(MODEL,{messages:[{role:'system',content:retrySystem},{role:'user',content:'Missing rows only:\n'+JSON.stringify({season:compact.season,week:compact.week,games:retryGames})}],temperature:0,max_completion_tokens:360,chat_template_kwargs:{enable_thinking:false}});
   const retryRaw=modelText(rr);retryShape=responseShape(rr);raw=raw+'\n'+retryRaw;a=buildAnalysis(raw,s);
  }
  const inferenceMs=Date.now()-t;
  return json({analysis:a,meta:{requestId:id,stage:'contract_complete',contract:'one-row-per-game-v3',inferenceMs,provider:'Cloudflare Workers AI',model:MODEL,zeroCost:true,paidFallback:false,batchIndex:Number(b.batchIndex)||0,batchCount:Number(b.batchCount)||1,candidateCount:s.games.length,parsedCount:a.bets.filter(x=>!x._fallback).length,retryUsed,retryShape,responseShape:responseShape(r),rawSample:clean(raw,1600)}});
 }catch(e){return json({error:'Workers AI analysis unavailable',stage:'inference',requestId:id,message:clean(e?.message||e,500),zeroCost:true,paidFallback:false},503)}
}};
