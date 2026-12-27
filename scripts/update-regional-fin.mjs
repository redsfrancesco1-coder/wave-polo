import {load} from 'cheerio';
import {readFile, mkdir, writeFile, rename} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';

export const indexUrl='https://portale.federnuoto.lombardia.it/PN/PN-ElencoCampionati.php?Stagione=2026-2027';
const base='https://portale.federnuoto.lombardia.it/PN/PN-Incontri.php?CMPid=';
const season='2026/27', file='public/data/fin-regional.json';
const normalize=s=>String(s??'').replace(/\s+/g,' ').trim();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
export function categoryOf(title) {
 const t=normalize(title).toLowerCase(), gender=t.match(/\((m\/f|m|f)\)$/)?.[1];
 const age=/^esordienti/.test(t)?'u12':/^ragazz[ie]/.test(t)?'u14':/^alliev[ie]/.test(t)?'u16':/^juniores/.test(t)?'u18':/^cadett[ie]/.test(t)?'u20':/^serie\s+c\b/.test(t)?'c':/^serie\s+b\b/.test(t)?'b':/^promozione\b/.test(t)?'promo':null;
 return age&&gender?age+'-'+(gender==='m/f'?'x':gender):null;
}
export function parseIndex(html) {
 const $=load(html);
 ensure(normalize($('body').text()).includes('Campionati Regionali Pallanuoto 2026-2027') || normalize($('body').text()).toLowerCase().includes('campionati regionali pallanuoto 2026-2027'),'Stagione regionale errata');
 const groups=[];let title='',phase='';
 $('table tr').each((_,row)=>{
  const $r=$(row), cells=$r.children('td');
  if($r.hasClass('campionato-header-row')){title=normalize(cells.text());phase='';return;}
  if(!$r.hasClass('clickable-row'))return;
  const id=$r.attr('onclick')?.match(/window\.location\s*=\s*['"]PN-Incontri\.php\?CMPid=(\d+)['"]/)?.[1];
  ensure(id&&title&&cells.length===2,'Riga campionato non riconosciuta');
  phase=normalize(cells.eq(0).text())||phase;const group=normalize(cells.eq(1).text());
  ensure(phase&&group,'Fase o girone assente');
  groups.push({id:'lom-'+id,region:'Lombardia',category:categoryOf(title)||'other',title,phase,group,sourceUrl:base+id});
 });
 const count=Number(normalize($('body').text()).match(/Campionati trovati:\s*(\d+)/i)?.[1]);
 ensure(groups.length>0&&groups.length===count&&groups.length<=100&&new Set(groups.map(g=>g.id)).size===groups.length,'Elenco regionale incompleto');
 return groups;
}
const integer=s=>{const t=normalize(s);ensure(/^[+-]?\d+$/.test(t),'Valore numerico non valido: '+t);const n=Number(t);ensure(Number.isSafeInteger(n),'Valore fuori intervallo');return n;};
export function parseGroup(html,meta,checkedAt=new Date().toISOString()) {
 const $=load(html), heading=normalize($('h5').first().text());
 ensure(normalize($('body').text()).match(/Stagione:\s*2026-2027/i),'Stagione del girone errata');
 ensure(heading.toLowerCase()===normalize([meta.title,meta.phase,meta.group].join(' - ')).toLowerCase(),'Intestazione del girone non corrispondente: '+heading);
 const standings=[],fixtures=[];let rankTable=false, calendarTable=false;
 $('table').each((_,table)=>{
  const headers=$(table).find('tr').first().children('th').map((_,x)=>normalize($(x).text()).toLowerCase()).get();
  if(headers.join('|')==='squadra|punti|g|v|n|p|gf|gs|diff'){
   rankTable=true;
   $(table).find('tr').slice(1).each((_,row)=>{
    const cells=$(row).children('td'); if(!cells.length)return;
    if(cells.length===1&&cells.eq(0).attr('colspan'))return;
    ensure(cells.length===9,'Riga classifica non riconosciuta');
    const name=normalize(cells.eq(0).text()).replace(/^\d+\.\s*/,'');
    const [points,played,won,drawn,lost,goalsFor,goalsAgainst,goalDifference]=cells.slice(1).map((_,x)=>integer($(x).text())).get();
    standings.push({name,points,played,won,drawn,lost,goalsFor,goalsAgainst,goalDifference});
   });
  }
  if(headers.slice(0,4).join('|')==='incontro / impianto|orario|data gara|risultato'){
   calendarTable=true;let round='';
   $(table).find('tr').slice(1).each((_,row)=>{
    const r=$(row),cells=r.children('td');
    if(r.hasClass('giornata-header-row')){round=normalize(cells.text());return;}
    if(!cells.length||cells.length===1&&cells.eq(0).attr('colspan'))return;
    ensure(cells.length>=4&&round,'Riga calendario non riconosciuta');
    const fixture=normalize(cells.eq(0).find('div.fw-bold').first().text()), teams=fixture.split(/\s+—\s+/);
    ensure(teams.length===2&&teams.every(Boolean)&&teams[0]!==teams[1],'Squadre incontro non riconosciute');
    const result=normalize(cells.eq(3).text()), score=result.match(/^(\d+)\s*[-–:]\s*(\d+)$/);
    const status=normalize(cells.eq(3).find('[title]').first().attr('title')).replace(/^Stato:\s*/i,'');
    const date=normalize(cells.eq(2).text()), time=normalize(cells.eq(1).text());
    fixtures.push({round,home:teams[0],away:teams[1],date,time,venue:normalize(cells.eq(0).find('div.small').first().text()),homeScore:score?Number(score[1]):null,awayScore:score?Number(score[2]):null,status:status||result||'Da definire'});
   });
  }
 });
 ensure(rankTable||calendarTable,'Nessuna tabella riconosciuta');
 const data={...meta,season,checkedAt,standings,fixtures};
 validateGroup(data);
 return data;
}
export function validateGroup(g) {
 ensure(g.region==='Lombardia'&&g.season===season&&/^lom-\d+$/.test(g.id)&&g.sourceUrl===base+g.id.slice(4)&&g.category===(categoryOf(g.title)||'other')&&g.title&&g.phase&&g.group&&Number.isFinite(Date.parse(g.checkedAt))&&Array.isArray(g.standings)&&Array.isArray(g.fixtures),'Struttura girone non valida');
 ensure(g.standings.length||g.fixtures.length,'Nessun dato ancora pubblicato');
 const fields=['points','played','won','drawn','lost','goalsFor','goalsAgainst','goalDifference'];
 ensure(new Set(g.standings.map(x=>x.name)).size===g.standings.length&&g.standings.every(x=>x.name&&fields.every(k=>Number.isSafeInteger(x[k]))&&fields.slice(1,-1).every(k=>x[k]>=0)&&x.played===x.won+x.drawn+x.lost&&x.goalDifference===x.goalsFor-x.goalsAgainst),'Classifica incoerente');
 const keys=g.fixtures.map(x=>JSON.stringify([x.round,x.home,x.away]));
 ensure(new Set(keys).size===keys.length&&g.fixtures.every(x=>x.round&&x.home&&x.away&&x.home!==x.away&&x.status&&typeof x.date==='string'&&typeof x.time==='string'&&(x.homeScore===null&&x.awayScore===null||Number.isSafeInteger(x.homeScore)&&Number.isSafeInteger(x.awayScore)&&x.homeScore>=0&&x.awayScore>=0)),'Calendario incoerente');
 return true;
}
async function download(url) {
 const r=await fetch(url,{headers:{'User-Agent':'WAVE-POLO/3.51 (public FIN results reader)'},redirect:'error',signal:AbortSignal.timeout(20000)});
 ensure(r.ok,'HTTP '+r.status); return r.text();
}
async function main(){
 let old={groups:{},catalog:[],checkedAt:''};
 try{const x=JSON.parse(await readFile(file,'utf8'));if(x.schema===1&&x.season===season)old=x;}catch{}
 if(!process.env.FIN_REGIONAL_FORCE&&Date.now()-Date.parse(old.checkedAt)<6*3600000&&old.catalog.length)return console.log('Feed regionale verificato nelle ultime 6 ore');
 const catalog=await (async()=>{try{return parseIndex(await download(indexUrl));}catch(e){if(!old.catalog.length)throw e;console.warn('Elenco FIN non disponibile: mantengo ultimo feed');return null;}})();
 if(!catalog)return;
 const groups={},attempts={};
 for(const meta of catalog){
  const previous=old.groups[meta.id];
  if(previous)try{validateGroup(previous);groups[meta.id]=previous;}catch{}
  try{
   const fresh=parseGroup(await download(meta.sourceUrl),meta);
   if(groups[meta.id]){
    const scores=new Map(fresh.fixtures.map(x=>[JSON.stringify([x.round,x.home,x.away]),x.homeScore]));
    ensure(!previous.fixtures.some(x=>x.homeScore!==null&&(scores.get(JSON.stringify([x.round,x.home,x.away]))==null)),'Risultati già pubblicati non più presenti');
   }
   groups[meta.id]=fresh; attempts[meta.id]={ok:true};console.log(meta.id+': '+fresh.standings.length+' squadre in classifica, '+fresh.fixtures.length+' gare');
  }catch(e){attempts[meta.id]={ok:false};console.warn(meta.id+' '+e.message);}
  await pause(500);
 }
 ensure(Object.keys(groups).length>0,'Nessun girone regionale importato');
 const snapshot={schema:1,season,checkedAt:new Date().toISOString(),catalog,groups,attempts};
 await mkdir('public/data',{recursive:true});await writeFile(file+'.tmp',JSON.stringify(snapshot,null,2)+'\n');await rename(file+'.tmp',file);
 console.log('Lombardia: '+Object.keys(groups).length+'/'+catalog.length+' gironi con dati verificati');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
