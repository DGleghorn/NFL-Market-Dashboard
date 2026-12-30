// Dependency-free mocked provider and Worker regression tests. No API calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
global.crypto=require('node:crypto').webcrypto;
(async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../ai-analyst-worker.js'),'utf8');
 const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 let mode='partial',fallbackCalls=0,phase=null,clock=()=>new Date().toISOString();
 const base={event_id:'e',home_team:'Home',away_team:'Away',bookmaker:'draftkings',period:'FULL',player:'Receiver',team:'HOM',line:50.5,over_price:-110,under_price:-110};
 const market=(key,extra={})=>({...base,market_key:key,snapshot_time:clock(),...extra});
 const odd=(statID,side,extra={})=>({statID,periodID:'game',sideID:side,statEntityID:'player2',playerName:'Runner',byBookmaker:{draftkings:{overUnder:40.5,odds:side==='over'?-110:100,lastUpdatedAt:clock(),...extra}}});
 global.fetch=async input=>{
  const url=new URL(input);
  if(url.hostname==='site.api.espn.com'){phase=url.searchParams.get('seasontype');return Response.json({events:[{id:'1',competitions:[{competitors:[{homeAway:'home',team:{displayName:'Home'}},{homeAway:'away',team:{displayName:'Away'}}]}]}]})}
  if(url.hostname==='parlay-api.com'){
   if(url.pathname.endsWith('/markets'))return Response.json(['player_rec_yds','player_rush_yds','player_pass_yds']);
   if(url.pathname.endsWith('/coverage'))return Response.json({});
   if(mode==='failure')return Response.json({error:'unavailable'},{status:502});
   return Response.json(mode==='complete'?[market('player_rec_yds'),market('player_rush_yds'),market('player_pass_yds')]:mode==='invalid'?[market('player_rec_yds',{over_price:null,under_price:0}),market('player_rush_yds',{snapshot_time:new Date(Date.now()-901000).toISOString()}),market('player_pass_yds',{snapshot_time:new Date(Date.now()+61000).toISOString()})]:[market('player_rec_yds')]);
  }
  if(url.hostname==='api.sportsgameodds.com'){
   fallbackCalls++;
   if(mode==='failure')return Response.json({error:'unavailable'},{status:503});
   return Response.json({data:[{eventID:'sgo',teams:{home:{name:'Home'},away:{name:'Away'}},odds:{one:odd('rushing_yards','over'),two:odd('rushing_yards','under'),three:odd('receiving_yards','over'),four:odd('receiving_yards','under'),five:odd('passing_yards','over',{odds:null}),six:odd('passing_yards','under')}}]});
  }
  throw Error('Unexpected URL '+url);
 };
 const env={PROP_API_KEY:'fixture',SGO_API_KEY:'fixture'};
 const request=async(week,extra={})=>{const r=await worker.fetch(new Request('https://test.invalid/nfl-props?season=2026&week='+week+'&seasonType=3'),{...env,...extra});return{status:r.status,...await r.json()}};
 const partial=await request(1);
 assert.equal(phase,'3');assert.equal(partial.diagnostics.stage,'partial_coverage');assert.deepEqual(partial.diagnostics.pairedCoverage,{passing:0,rushing:0,receiving:1});assert.equal(fallbackCalls,0);
 const merged=await request(1,{SGO_PARTIAL_FALLBACK:'1'});assert.equal(merged.diagnostics.stage,'partial_fallback_active');assert.deepEqual(merged.diagnostics.pairedCoverage,{passing:0,rushing:1,receiving:1});assert.equal(merged.props.length,4);assert.equal(fallbackCalls,1);
 await request(1,{SGO_PARTIAL_FALLBACK:'1'});assert.equal(fallbackCalls,1,'fallback cached');
 mode='complete';const full=await request(2,{SGO_PARTIAL_FALLBACK:'1'});assert.equal(full.props.length,6);assert.equal(fallbackCalls,1,'no fallback on full coverage');
 mode='invalid';const invalid=await request(3,{SGO_API_KEY:''});assert.equal(invalid.props.length,0);
 mode='failure';const failed=await request(4);assert.equal(failed.status,502);assert.equal(failed.props.length,0);
 const bad=await worker.fetch(new Request('https://test.invalid/nfl-props?season=2026&week=0'),env);assert.equal(bad.status,400);
 console.log('PASS: postseason mapping, category coverage, opt-in partial fallback, source isolation, fallback cache, complete feed, malformed/stale/future prices, provider outage, invalid slate');
})().catch(e=>{console.error(e);process.exitCode=1});
