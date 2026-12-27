import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].split('render();refreshOfficialFeed();if(location.protocol')[0];
function app() {
  let payload, requests=0;
  const content={innerHTML:'',insertAdjacentHTML(_,value){this.innerHTML=value+this.innerHTML}};
  const nav={innerHTML:''}, selector={value:'0'};
  const context={location:{protocol:'http:'},document:{getElementById(id){return {content,nav,'league-select':selector}[id]??null},querySelectorAll(){return []}},localStorage:{getItem(){return '[]'}},fetch:async url=>{requests++;const data=payload?.byFile?payload.byFile.find(([key])=>String(url).includes(key))?.[1]:payload;return {ok:!!data,json:async()=>data}},console};
  const api=runInNewContext(script+`
    ({nationalSources,refreshNationalFeed,nationalData,nationalSelection,refreshRegionalFeed,regionalGroups,setRegion(v){regionalSelection=v},fixtures:a1Fixtures,standings,refreshOfficialFeed,calendarPage,statsPage,teamProfile,finRankingNotice,
    show(t,l=0){tab=t;selectedLeague=l;selectedTeam=null;selectedPlayer=null;render()},
    state(){return {feedStatus,feedError,finRanking,feedUpdated}}})`, context);
  return {api,content,requests:()=>requests,set(d){payload=d}};
}
function syntheticFeed(api) {
  // Synthetic protocol fixture based on the existing archive; never served to users.
  const standings=api.standings.map(([name,points,played,won,drawn,lost,goalsFor,goalsAgainst],i)=>({name,teamId:String(i+1),points,played,won,drawn,lost,goalsFor,goalsAgainst,goalDifference:goalsFor-goalsAgainst}));
  standings[0].points+=3;
  const ids=new Map(standings.map(r=>[r.name,r.teamId]));
  const fixtures=Object.entries(api.fixtures).flatMap(([round,games])=>games.map((g,i)=>({round:Number(round),id:round+'-'+i,homeTeamId:ids.get(g.home),awayTeamId:ids.get(g.away),status:g.status==='finale'?'disputata':'prevista',homeScore:g.homeScore??null,awayScore:g.awayScore??null,dateLabel:'Data di test'})));
  return {status:'available',season:'2026/27',checkedAt:new Date().toISOString(),standings,fixtures};
}
test('one verified feed supplies calendar, official matches, standings and team statistics', async()=>{
  const {api,content,requests,set}=app();
  const data=syntheticFeed(api); set(data);
  await Promise.all([api.refreshOfficialFeed(),api.refreshOfficialFeed()]);
  assert.equal(requests(),1);
  assert.equal(api.state().feedStatus,'feed');
  assert.equal(api.standings[0][1],data.standings[0].points);
  api.show('Partite');
  assert.match(content.innerHTML,/Partite e risultati/);
  assert.match(content.innerHTML,/Data di test/);
  assert.match(content.innerHTML,/Archivio personale/);
  assert.doesNotMatch(content.innerHTML,/Sincronizzazione dei risultati FIN non è ancora attiva/i);
  api.show('Classifiche');assert.match(content.innerHTML,/Fonte FIN/);
  assert.match(api.statsPage(),/Fonte FIN/);
  assert.match(api.teamProfile(api.standings[0][0]),/Fonte FIN/);
});
test('incomplete or older feed cannot replace previously verified data',async()=>{
  const {api,set}=app();
  const data=syntheticFeed(api); set(data); await api.refreshOfficialFeed();
  const before=api.state().feedUpdated;
  set({...data,checkedAt:new Date(Date.now()+1000).toISOString(),fixtures:data.fixtures.slice(1)});
  await api.refreshOfficialFeed();
  assert.equal(api.state().feedUpdated,before);
  assert.match(api.state().feedError,/incompleto/);
  set({...data,checkedAt:'2026-01-01T00:00:00Z'});
  await api.refreshOfficialFeed();
  assert.equal(api.state().feedUpdated,before);
  assert.match(api.state().feedError,/precedente/);
});
test('other competitions cannot display the A1 male archive',()=>{
  const {api,content}=app();api.show('Partite',4);
  assert.match(content.innerHTML,/Serie B/);
  assert.doesNotMatch(content.innerHTML,/Partite e risultati/);
});

test('national group selection is independent, unavailable data is labelled, and regional sources are explicit',async()=>{
 const {api,content,set}=app();
 const source=api.nationalSources.find(s=>s.id==='bm-1');
 const teams=Array.from({length:source.teams},(_,i)=>'t'+i);
 const standings=teams.map((id,i)=>({teamId:id,name:'Test squadra '+i,points:0,penalty:0,played:0,won:0,drawn:0,lost:0,goalsFor:0,goalsAgainst:0,goalDifference:0}));
 const fixtures=[];const ring=[...teams];
 for(let r=1;r<=source.teams-1;r++){for(let i=0;i<source.teams/2;i++){const a=ring[i],b=ring[ring.length-1-i];for(const [round,homeTeamId,awayTeamId] of [[r,a,b],[r+source.teams-1,b,a]])fixtures.push({id:round+'-'+i,round,homeTeamId,awayTeamId,status:'prevista',homeScore:null,awayScore:null,dateLabel:'Test data'});}ring.splice(1,0,ring.pop());}
 const group={...source,season:'2026/27',checkedAt:new Date().toISOString(),standings,fixtures,rounds:Array.from({length:source.rounds},(_,i)=>i+1)};
 api.show('Classifiche',4);assert.match(content.innerHTML,/In attesa/);
 set({schema:1,season:'2026/27',groups:{'bm-1':group}});await api.refreshNationalFeed();
 assert.match(content.innerHTML,/Test squadra 0/);
 api.show('Calendario',4);assert.match(content.innerHTML,/Test data/);assert.match(content.innerHTML,/match-score">—/);
 api.nationalSelection[4]='bm-2';api.show('Classifiche',4);assert.match(content.innerHTML,/In attesa/);assert.doesNotMatch(content.innerHTML,/Test squadra 0/);
 api.show('Classifiche',8);assert.match(content.innerHTML,/In attesa del primo aggiornamento verificato/);
 api.show('Preferiti',4);assert.match(content.innerHTML,/I tuoi preferiti/);
});

test('regional feed displays mixed U14 matches and preserves absence of results',async()=>{
 const {api,content,set}=app();
 const m={id:'lom-100',region:'Lombardia',category:'u14-x',title:'Ragazzi (M/F)',phase:'Qualificazioni',group:'Girone 1',sourceUrl:'https://portale.federnuoto.lombardia.it/PN/PN-Incontri.php?CMPid=100'};
 const r={name:'Squadra test A',points:0,played:0,won:0,drawn:0,lost:0,goalsFor:0,goalsAgainst:0,goalDifference:0};
 const f={round:'1ª giornata',home:'Squadra test A',away:'Squadra test B',date:'Data test',time:'15:00',venue:'Impianto test',homeScore:null,awayScore:null,status:'Da disputare'};
 set({schema:1,season:'2026/27',catalog:[m],groups:{[m.id]:{...m,season:'2026/27',checkedAt:new Date().toISOString(),standings:[r,{...r,name:f.away}],fixtures:[f]}}});
 api.setRegion('Lombardia');api.show('Calendario',17);await api.refreshRegionalFeed();
 assert.match(content.innerHTML,/Ragazzi \(M\/F\)/);
 assert.match(content.innerHTML,/Squadra test A/);
 assert.match(content.innerHTML,/match-score">—/);
 api.show('Classifiche',10);assert.match(content.innerHTML,/Squadra test A/);
 api.setRegion('Lazio');api.show('Calendario',10);
 assert.match(content.innerHTML,/Calendari Lazio già importati/);assert.doesNotMatch(content.innerHTML,/Squadra test A/);
});

test('Lazio and Lombardia feeds coexist and display separate verified results',async()=>{
 const {api,content,set}=app();
 const lm={id:'lom-100',region:'Lombardia',category:'u18-m',title:'Juniores (M)',phase:'Prima fase',group:'Girone 1',sourceUrl:'https://portale.federnuoto.lombardia.it/PN/PN-Incontri.php?CMPid=100'};
 const lz={id:'laz-juniores-1',region:'Lazio',category:'u18-m',title:'Juniores B gir A',phase:'',group:'',sourceUrl:'https://www.finlazio.it/pn-juniores/'};
 const feed=(m,team)=>({schema:1,season:'2026/27',catalog:[m],groups:{[m.id]:{...m,season:'2026/27',checkedAt:new Date().toISOString(),standings:[],fixtures:[{home:team,away:'Squadra test B',round:'1ª',date:'Data di test',time:'',venue:'',status:'Risultato pubblicato FIN',homeScore:5,awayScore:2}]}}});
 set({byFile:[['fin-regional.json',feed(lm,'Lombardia test')],['fin-lazio.json',feed(lz,'Lazio test')]]});
 api.setRegion('Lazio');api.show('Calendario',8);await api.refreshRegionalFeed();
 assert.match(content.innerHTML,/Lazio test/);assert.match(content.innerHTML,/5 : 2/);assert.match(content.innerHTML,/Comitato FIN Lazio/);assert.doesNotMatch(content.innerHTML,/Lombardia test/);
 api.setRegion('Lombardia');api.show('Calendario',8);assert.match(content.innerHTML,/Lombardia test/);assert.doesNotMatch(content.innerHTML,/Lazio test/);
 set({byFile:[['fin-regional.json',feed(lm,'Lombardia test')]]});await api.refreshRegionalFeed();api.setRegion('Lazio');api.show('Calendario',8);assert.match(content.innerHTML,/Lazio test/);assert.match(content.innerHTML,/ultimo dato valido/);
});

test('Lazio mostra dati originali con avviso di incongruenza partite',async()=>{
 const {api,content,set}=app();
 const m={id:'laz-allievi-106',region:'Lazio',category:'u16-m',title:'Allievi Naz 1a Fase gir B',phase:'',group:'',sourceUrl:'https://www.finlazio.it/pn-allievi/'};
 const g={...m,season:'2026/27',checkedAt:new Date().toISOString(),standingsWarning:true,standings:[{name:'Squadra di test',points:6,played:3,won:2,drawn:0,lost:2,goalsFor:38,goalsAgainst:34,goalDifference:4}],fixtures:[]};
 set({byFile:[['fin-lazio.json',{schema:1,season:'2026/27',catalog:[m],groups:{[m.id]:g}}]]});
 api.setRegion('Lazio');api.show('Classifiche',9);await api.refreshRegionalFeed();
 assert.match(content.innerHTML,/Squadra di test/);assert.match(content.innerHTML,/Classifica FIN da verificare/);
});
