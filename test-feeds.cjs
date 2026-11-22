const assert=require('node:assert/strict');
const {heroes,comps,patch,shortCount,percentage,compTier}=require('./update-data.cjs');
const cards=[{id:'HERO_A',name:'Alpha'},{id:'HERO_B',name:'Bravo'},{id:'MINION_A',name:'Minion A'},{id:'MINION_B',name:'Minion B'}];
const heroStats={heroStats:[
 {heroCardId:'HERO_A',dataPoints:1250,totalOffered:5000,totalPicked:1000,averagePosition:3.5},
 {heroCardId:'HERO_B',dataPoints:100,totalOffered:400,totalPicked:20,averagePosition:3.1}
]};
const ranked=heroes(heroStats,cards);
assert.deepEqual(ranked.map(x=>x.id),['HERO_B','HERO_A']);assert.equal(ranked[0].rank,1);assert.equal(ranked[1].pick,20);assert.equal(ranked[1].games,'1.3k');
const compStats={compStats:[{archetype:'beast_deathrattle',dataPoints:2000,averagePlacement:3.2,placementDistribution:[{rank:1,totalMatches:20},{rank:2,totalMatches:30},{rank:5,totalMatches:50}],heroStats:[{finalBoards:[{finalComp:{board:[{cardID:'MINION_A'},{cardID:'MINION_A'},{cardID:'MINION_B'}]}}]}]}]};
const list=comps(compStats,cards);assert.equal(list.length,1);assert.equal(list[0].name,'Beast Deathrattle');assert.equal(list[0].tier,'S');assert.equal(list[0].first,20);assert.equal(list[0].top4,50);assert.deepEqual(list[0].core,['MINION_A','MINION_B']);
assert.equal(shortCount(15000),'15k');assert.equal(percentage([{rank:1,totalMatches:1},{rank:2,totalMatches:3}],x=>x.rank===1),25);assert.equal(compTier(3.51),'B');
assert.throws(()=>heroes({},cards));assert.throws(()=>comps({},cards));assert.throws(()=>patch('<html>Changed source</html>'));
const p=patch('var stickyBlogList = [{"title":"1.2.3 Patch Notes","publish":1000,"id":1,"slug":"test"}];');assert.equal(p.version,'1.2.3');
console.log('14 Firestone feed adapter assertions passed.');
