// Public, read-only data adapters. No account credentials or game logs leave this app.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const data = path.join(root, 'data');
const decode = s => String(s ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ');
const plain = s => decode(s.replace(/<script\b[\s\S]*?<\/script>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim());
function atomic(name, value) { const p=path.join(data,name);fs.writeFileSync(p+'.tmp',JSON.stringify(value));fs.renameSync(p+'.tmp',p); }
async function get(url) {const r=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'TavernLens/1.0 (personal desktop tracker)'}});if(!r.ok)throw Error(`${new URL(url).host}: HTTP ${r.status}`);return r.text();}
async function getJson(url) { return JSON.parse(await get(url)); }
const FIRESTONE = 'https://static.zerotoheroes.com/api/bgs';
const FIRESTONE_HOME = 'https://www.firestoneapp.com/';
const shortCount = n => n >= 1000000 ? `${(n/1000000).toFixed(1)}m` : n >= 1000 ? `${(n/1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n || 0);
function heroes(stats, cards) {
 if(!Array.isArray(stats?.heroStats)) throw Error('Firestone hero statistics format changed');
 const byId = new Map(cards.map(c => [c.id, c]));
 const result = stats.heroStats.map(s => {
  const card=byId.get(s.heroCardId); if(!card || !Number.isFinite(s.averagePosition) || !s.dataPoints) return null;
  return {id:s.heroCardId,name:card.name,avg:+s.averagePosition.toFixed(2),pick:+(100*s.totalPicked/Math.max(1,s.totalOffered)).toFixed(1),games:shortCount(s.dataPoints),url:FIRESTONE_HOME};
 }).filter(Boolean).sort((a,b)=>a.avg-b.avg || b.pick-a.pick || a.name.localeCompare(b.name));
 result.forEach((hero,index)=>hero.rank=index+1);
 return result;
}
function percentage(distribution, predicate) { const total=(distribution||[]).reduce((sum,x)=>sum+(x.totalMatches||0),0); return total ? +(100*(distribution||[]).filter(predicate).reduce((sum,x)=>sum+(x.totalMatches||0),0)/total).toFixed(1) : 0; }
function compTier(avg) { return avg<=3.25?'S':avg<=3.5?'A':avg<=3.8?'B':avg<=4.1?'C':'D'; }
function coreCards(heroStats, knownCards) {
 const counts=new Map();
 for(const hero of heroStats||[]) for(const board of hero.finalBoards||[]) for(const minion of board.finalComp?.board||[]) { const id=minion.cardID; if(knownCards.has(id)) counts.set(id,(counts.get(id)||0)+1); }
 return [...counts].sort((a,b)=>b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,7).map(([id])=>id);
}
function comps(stats, cards) {
 if(!Array.isArray(stats?.compStats)) throw Error('Firestone composition statistics format changed');
 const knownCards=new Set(cards.map(c=>c.id));
 return stats.compStats.map(s=>{
  const avg=s.averagePlacement; if(!s.archetype || !Number.isFinite(avg) || !s.dataPoints) return null;
  const d=s.placementDistribution||[];
  return {name:String(s.archetype).split('_').map(w=>w ? w[0].toUpperCase()+w.slice(1) : w).join(' '),tier:compTier(avg),url:FIRESTONE_HOME,avg:+avg.toFixed(2),first:percentage(d,x=>x.rank===1),top4:percentage(d,x=>x.rank<=4),games:shortCount(s.dataPoints),core:coreCards(s.heroStats,knownCards),addons:[],build:''};
 }).filter(c=>c && c.core.length>=2).sort((a,b)=>a.avg-b.avg || a.name.localeCompare(b.name));
}
function patch(html) {
 const m=html.match(/var stickyBlogList\s*=\s*(\[[\s\S]*?\]);/);if(!m)throw Error('Official news format changed');
 const entries=JSON.parse(m[1]).filter(x=>/patch|hotfix/i.test(x.title)).sort((a,b)=>b.publish-a.publish);
 if(!entries.length)throw Error('No official patch article found');const p=entries[0];return {title:p.title,date:new Date(p.publish).toISOString(),url:`https://hearthstone.blizzard.com/en-us/news/${p.id}/${p.slug}`,version:(p.title.match(/\d+\.\d+(?:\.\d+)?/)||[])[0]||'Unknown'};
}
function liveCards(all,build,now=Date.now()) {
 const gate=require('./release-overrides.json'); if(build!==gate.build||now>=Date.parse(gate.until))return all;
 const previous=new Map(gate.previous.map(c=>[c.id,c])),unreleased=new Set(gate.unreleased);
 return all.map(c=>previous.get(c.id)||(unreleased.has(c.id)?{...c,isBattlegroundsPoolMinion:false,isBattlegroundsPoolSpell:false,isBattlegroundsHero:false}:c));
}
async function update() {
 fs.mkdirSync(data,{recursive:true});const status={checkedAt:new Date().toISOString(),errors:[]}; let cards=[], build='';
 try {
  const listing=await get('https://api.hearthstonejson.com/v1/latest/');build=listing.match(/\/v1\/(\d+)\//)?.[1];if(!build)throw Error('Card build unavailable');
  const all=liveCards(JSON.parse(await get(`https://api.hearthstonejson.com/v1/${build}/enUS/cards.json`)),build);if(!Array.isArray(all)||all.length<10000)throw Error('Incomplete card database');
  cards=all.filter(c=>c.set==='BATTLEGROUNDS'||c.battlegroundsPremiumDbfId||c.battlegroundsNormalDbfId||c.isBattlegroundsHero||c.id.startsWith('TB_Bacon')).map(c=>({id:c.id,dbfId:c.dbfId,name:c.name||c.id,text:plain(c.text||''),type:c.type,tribe:(c.races||[]).join(' / '),tier:c.techLevel||0,attack:c.attack||0,health:c.health||0,duosOnly:!!c.isBattlegroundsDuosExclusive,solosOnly:!!c.isBattlegroundsSolosExclusive,pool:!!c.isBattlegroundsPoolMinion,hero:!!c.isBattlegroundsHero,spell:!!c.isBattlegroundsPoolSpell,normal:c.battlegroundsNormalDbfId||0,premium:c.battlegroundsPremiumDbfId||0}));
  atomic('combat-cards.json',{build,cards:all});atomic('cards.json',{build,updatedAt:status.checkedAt,cards});status.cardBuild=build;
 } catch(e){status.errors.push('Cards: '+e.message);}
 try {atomic('patch.json',{...patch(await get('https://hearthstone.blizzard.com/en-us/news')),checkedAt:status.checkedAt});}catch(e){status.errors.push('Patch news: '+e.message);}
 try {
  if(!cards.length) throw Error('Card database unavailable');
  const [heroStats, compStats] = await Promise.all([getJson(`${FIRESTONE}/hero-stats/mmr-100/last-patch/overview-from-hourly.gz.json`),getJson(`${FIRESTONE}/comp-stats/last-patch/overview-from-hourly.gz.json`)]);
  const h=heroes(heroStats,cards),c=comps(compStats,cards); if(h.length<30||c.length<5)throw Error('Firestone returned incomplete Solo rankings'); c.forEach(comp=>comp.build=build);
  atomic('meta.json',{build,updatedAt:status.checkedAt,sourceAge:'Updated just now',source:'Firestone public statistics',url:FIRESTONE_HOME,retrievalUrl:`${FIRESTONE}/hero-stats/mmr-100/last-patch/overview-from-hourly.gz.json`,scope:'Solo / all ranks / current source patch',heroes:h,comps:c});
 }catch(e){status.errors.push('Rankings: '+e.message);}
 try {
  if(!cards.length) throw Error('Card database unavailable'); const h=heroes(await getJson(`${FIRESTONE}/duo/hero-stats/mmr-100/last-patch/overview-from-hourly.gz.json`),cards);
  if(h.length<30||h.some(x=>x.avg<1||x.avg>4))throw Error('Firestone returned incomplete Duos team rankings');
  atomic('meta-duos.json',{build,updatedAt:status.checkedAt,sourceAge:'Updated just now',source:'Firestone public statistics',url:FIRESTONE_HOME,retrievalUrl:`${FIRESTONE}/duo/hero-stats/mmr-100/last-patch/overview-from-hourly.gz.json`,scope:'Duos / all ranks / team placement 1–4 / current source patch',heroes:h,comps:[]});
 }catch(e){status.errors.push('Duos rankings: '+e.message);}
 atomic('update-status.json',status);console.log(JSON.stringify(status));if(status.errors.length)process.exitCode=2;
}
module.exports={heroes,comps,patch,plain,liveCards,shortCount,percentage,compTier,coreCards};
if(require.main===module)update().catch(e=>{console.error(e.message);process.exitCode=1;});
