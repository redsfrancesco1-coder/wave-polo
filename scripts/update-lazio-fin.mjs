import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';

export const season='2026/27';
const file='public/data/fin-lazio.json', sixHours=21600000;
export const sources={
 cadetti:'https://www.finlazio.it/pn-cadetti/',
 juniores:'https://www.finlazio.it/pn-juniores/',
 allievi:'https://www.finlazio.it/pn-allievi/',
 ragazzi:'https://www.finlazio.it/pn-ragazzi/',
 esordienti:'https://www.finlazio.it/pn-esordienti/',
 senior:'https://www.finlazio.it/reg-li-senior/'
};
// Public result frames linked by the season 2026/27 FIN Lazio category pages.
export const resultFrames={
 cadetti:'https://ac.1x2db.it/framer/finlazio-cat-Cadetti/frame.html',
 juniores:'https://ac.1x2db.it/framer/finlazio-cat-Juniores/frame.html',
 allievi:'https://ac.1x2db.it/framer/finlazio-cat-Allievi/frame.html',
 ragazzi:'https://ac.1x2db.it/framer/finlazio-cat-Ragazzi/frame.html',
 esordienti:'https://ac.1x2db.it/framer/finlazio-cat-Esordienti/frame.html',
 senior:'https://ac.1x2db.it/framer/finlazio-rs/frame.html'
};
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const ensure=(test,message)=>{if(!test)throw Error(message);};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const numeric=s=>{const t=norm(s);ensure(/^[+-]?\d+$/.test(t),'Valore non numerico: '+t);const n=Number(t);ensure(Number.isSafeInteger(n),'Valore fuori intervallo');return n;};
export function categoryOf(section,title){
 const t=norm(title).toLowerCase();
 if(section==='senior'){
  if(/sardegna|altro comitato/.test(t))return null;
  if(/^b\b.*(?:fem|femmin)/.test(t))return 'b-f';
  if(/^c\b.*(?:mas|masch)/.test(t))return 'c-m';
  if(/promozione/.test(t))return 'promo-m';
  return null;
 }
 if(section==='esordienti')return 'u12-x';
 const ages={cadetti:'u20',juniores:'u18',allievi:'u16',ragazzi:'u14'};
 const gender=/\bm\s*\/\s*f\b|\bmisto\b|\bmisti\b/.test(t)?'x':/fem|ragazze|allieve|cadette/.test(t)?'f':'m';
 return ages[section]&& (gender!=='x'||section==='ragazzi') ? ages[section]+'-'+gender : null;
}
export function makeMeta(section,id,title){
 const category=categoryOf(section,title);
 if(!category)return null;
 ensure(sources[section]&&/^\d+$/.test(String(id))&&norm(title),'Girone non riconosciuto');
 return {id:'laz-'+section+'-'+id,region:'Lazio',category,title:norm(title),phase:'',group:'',sourceUrl:sources[section]};
}
export function validMeta(m){
 const match=String(m?.id??'').match(/^laz-(cadetti|juniores|allievi|ragazzi|esordienti|senior)-(\d+)$/);
 return Boolean(match&&m.region==='Lazio'&&m.sourceUrl===sources[match[1]]&&m.category&&m.category===categoryOf(match[1],m.title)&&m.title&&typeof m.phase==='string'&&typeof m.group==='string');
}
const months=['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
export function parseDate(raw){
 const value=norm(raw), match=value.match(/^(\d{1,2})\s+([a-zà]+)\s+(\d{4})(?:\s+(\d{1,2}:\d{2}))?(?:\s*-\s*(.*))?$/i);
 if(!match){ensure(!/\b20\d{2}\b/.test(value),'Data non riconosciuta: '+value);return {date:'',time:'',venue:value};}
 const [,day,month,y,time='',venue='']=match, m=months.indexOf(month.toLowerCase()), year=Number(y), d=Number(day);
 ensure(m!==-1&&((year===2026&&m>=8)||(year===2027&&m<=7)),'Data fuori stagione: '+value);
 const date=new Date(Date.UTC(year,m,d));
 ensure(date.getUTCMonth()===m&&date.getUTCDate()===d&&(!time||/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)),'Data non valida: '+value);
 return {date:day.padStart(2,'0')+' '+month+' '+y,time,venue};
}
export function parseGroup(raw,meta,checkedAt=new Date().toISOString()){
 ensure(validMeta(meta)&&norm(raw.title)===meta.title,'Titolo girone non corrispondente');
 const standings=[],fixtures=[];
 if(raw.rankHeaders.length){
  ensure(raw.rankHeaders.map(s=>norm(s).toLowerCase()).join('|')==='pos|squadra|pti|v|p|n|g|gf|gs|dr','Colonne classifica non riconosciute');
  for(const cells of raw.ranks){
   if(cells.length===1)continue;
   ensure(cells.length===10&&norm(cells[1]),'Riga classifica non riconosciuta');
   numeric(cells[0]);
   const [points,won,lost,drawn,played,goalsFor,goalsAgainst,goalDifference]=cells.slice(2).map(numeric);
   standings.push({name:norm(cells[1]),points,played,won,drawn,lost,goalsFor,goalsAgainst,goalDifference});
  }
 }
 let round='';
 for(const row of raw.matches){
  if(row.round){round=norm(row.round);continue;}
  if(!norm(row.teams)&&!norm(row.detail)&&!norm(row.score))continue;
  if(/\bripos[ao]\b|turno di riposo/i.test(row.teams))continue;
  ensure(round&&norm(row.teams),'Riga calendario non riconosciuta');
  const label=norm(row.teams), candidates=[];
  for(const a of standings){const prefix=a.name+' - ';if(label.startsWith(prefix)){const b=label.slice(prefix.length);if(standings.some(t=>t.name===b))candidates.push([a.name,b]);}}
  const pair=candidates.length===1?candidates[0]:label.split(/\s+[-–—]\s+/);
  ensure(pair.length===2&&pair[0]&&pair[1]&&pair[0]!==pair[1],'Squadre non riconosciute: '+label);
  const score=norm(row.score), result=score.match(/^(\d+)\s*[-–:]\s*(\d+)$/);
  let status=result?'Risultato pubblicato FIN':score&&score!=='-'&&score!=='–'?score:'Da disputare / esito non pubblicato';
  if(/a tavolino/i.test(row.detail))status=result?'Risultato a tavolino FIN':status;
  fixtures.push({round,home:pair[0],away:pair[1],...parseDate(row.detail),homeScore:result?Number(result[1]):null,awayScore:result?Number(result[2]):null,status});
 }
 const group={...meta,season,checkedAt,standings,fixtures,standingsWarning:standings.some(t=>t.played!==t.won+t.drawn+t.lost)};
 validateGroup(group);return group;
}
export function validateGroup(g){
 ensure(validMeta(g)&&g.season===season&&Number.isFinite(Date.parse(g.checkedAt))&&Array.isArray(g.standings)&&Array.isArray(g.fixtures)&&(g.standings.length||g.fixtures.length),'Gruppo Lazio senza dati validi');
 const fields=['points','played','won','drawn','lost','goalsFor','goalsAgainst','goalDifference'];
 ensure(new Set(g.standings.map(t=>t.name)).size===g.standings.length&&g.standings.every(t=>t.name&&fields.every(k=>Number.isSafeInteger(t[k]))&&fields.slice(1,-1).every(k=>t[k]>=0)&&t.goalDifference===t.goalsFor-t.goalsAgainst),'Classifica incoerente');
 ensure(Boolean(g.standingsWarning)===g.standings.some(t=>t.played!==t.won+t.drawn+t.lost),'Classifica incoerente: anomalia non segnalata');
 const keys=g.fixtures.map(f=>JSON.stringify([f.round,f.home,f.away]));
 ensure(new Set(keys).size===keys.length&&g.fixtures.every(f=>f.round&&f.home&&f.away&&f.home!==f.away&&['date','time','venue','status'].every(k=>typeof f[k]==='string')&&(f.homeScore===null&&f.awayScore===null||Number.isSafeInteger(f.homeScore)&&Number.isSafeInteger(f.awayScore)&&f.homeScore>=0&&f.awayScore>=0)),'Calendario incoerente');
 return true;
}
async function readPrevious(){
 try{const d=JSON.parse(await readFile(file,'utf8'));if(d.schema===1&&d.season===season&&Array.isArray(d.catalog)&&d.catalog.every(validMeta))return d;}catch{}
 return {schema:1,season,checkedAt:'',catalog:[],groups:{},attempts:{},sections:{}};
}
function due(old){return process.env.FIN_LAZIO_FORCE||!old.catalog.length||Date.now()-Date.parse(old.checkedAt)>=sixHours||!Number.isFinite(Date.parse(old.checkedAt));}
async function readDom(page){
 return page.evaluate(()=>{
  const text=e=>e?.textContent?.trim()??'';
  const tbl=document.querySelector('table.standingstable');
  return {
   title:text(document.querySelector('#selectedChampionship')),
   rankHeaders:tbl?[...tbl.querySelectorAll('tr:first-child th')].map(text):[],
   ranks:tbl?[...tbl.querySelectorAll('tr')].slice(1).map(r=>[...r.querySelectorAll('td')].map(text)).filter(r=>r.length):[],
   matches:[...document.querySelectorAll('#calendario table.matchtable tr')].slice(1).map(r=>({
    round:text(r.querySelector('.match-head-day')),teams:text(r.querySelector('.match strong')),
    detail:text(r.querySelector('.match_datelocation')),score:text(r.querySelector('td.score'))
   }))
  };
 });
}
async function readSection(browser,section,source,previous,catalog,groups,attempts,sections){
 const page=await browser.newPage({locale:'it-IT'});
 const old=previous.catalog.filter(m=>m.id.startsWith('laz-'+section+'-'));
 const keep=m=>{const g=previous.groups?.[m.id];if(g&&g.title===m.title&&g.category===m.category){try{validateGroup(g);groups[m.id]=g;}catch{}}};
 try{
  await page.goto(source,{waitUntil:'domcontentloaded',timeout:30000});
  ensure((await page.locator('article').first().innerText()).includes('Campionati 2026-2027'),'Pagina della stagione attuale non identificata');
  // Some browser environments receive the season page without its embedded
  // iframe. Use the exact public result URL advertised by that FIN page.
  const iframe=page.locator('iframe[src*="ac.1x2db.it/framer/"]').first();
  const linked=await iframe.count()?await iframe.getAttribute('src'):null;
  const u=new URL(resultFrames[section]);
  ensure(!linked||new URL(linked,source).href===u.href,'Collegamento FIN cambiato: verificare la nuova fonte');
  await page.goto(u.href,{waitUntil:'domcontentloaded',timeout:30000});
  await page.locator('#groupInclude li[id] a').first().waitFor({state:'attached',timeout:15000});
  const items=await page.locator('#groupInclude li[id] a').evaluateAll(els=>els.map(e=>({id:e.parentElement.id,title:e.textContent.trim()})));
  ensure(items.length>0&&items.length<=120&&new Set(items.map(x=>x.id)).size===items.length,'Elenco gironi incompleto');
  const metas=items.map(x=>makeMeta(section,x.id,x.title)).filter(Boolean);
  ensure(metas.length,'Nessun girone riconosciuto');
  catalog.push(...metas);
  for(const m of metas){
   keep(m);
   try{
    const id=m.id.split('-').pop();
    const selected=await page.locator('#selectedChampionship').textContent({timeout:3000}).catch(()=>null);
    if(norm(selected)!==m.title){
     if(!await page.locator('#groupInclude').isVisible())await page.getByText('Seleziona Campionato',{exact:true}).click({timeout:8000});
     await page.locator('#groupInclude li[id="'+id+'"] a').click({timeout:8000});
    }
    await page.waitForFunction(title=>document.querySelector('#selectedChampionship')?.textContent.trim()===title&&Boolean(document.querySelector('table.standingstable, #calendario table.matchtable')),m.title,{timeout:10000});
    await pause(250);
    const fresh=parseGroup(await readDom(page),m);
    if(groups[m.id]){
     const scores=new Map(fresh.fixtures.map(f=>[JSON.stringify([f.round,f.home,f.away]),f.homeScore]));
     ensure(!groups[m.id].fixtures.some(f=>f.homeScore!==null&&scores.get(JSON.stringify([f.round,f.home,f.away]))==null),'Risultato precedente non più presente');
    }
    groups[m.id]=fresh;attempts[m.id]={ok:true};
    console.log(m.id+' '+m.title+': '+fresh.standings.length+' squadre, '+fresh.fixtures.length+' gare, '+fresh.fixtures.filter(f=>f.homeScore!==null).length+' risultati'+(fresh.standingsWarning?' · anomalia PG dalla fonte FIN':''));
   }catch(e){attempts[m.id]={ok:false};console.warn(m.id+' '+m.title+': '+e.message);}
   await pause(300);
  }
  sections[section]={ok:true,count:metas.length};
 }catch(e){console.warn('Lazio '+section+': '+e.message);sections[section]={ok:false,count:old.length};catalog.push(...old);for(const m of old){keep(m);attempts[m.id]={ok:false};}}
 finally{await page.close();}
}
async function main(){
 const previous=await readPrevious();
 if(process.argv.includes('--needs-update')){process.exitCode=due(previous)?0:1;return;}
 if(!due(previous)){console.log('Feed Lazio verificato nelle ultime 6 ore');return;}
 const require=createRequire(join(process.env.WAVE_PLAYWRIGHT_PATH||process.cwd(),'package.json'));
 const {chromium}=require('playwright');
 const browser=await chromium.launch({channel:process.env.WAVE_CHROME_CHANNEL||'chrome',headless:true});
 const catalog=[],groups={},attempts={},sections={};
 try{for(const [section,source] of Object.entries(sources))await readSection(browser,section,source,previous,catalog,groups,attempts,sections);}finally{await browser.close();}
 ensure(Object.keys(groups).length,'Nessun girone Lazio importato: non sostituisco il feed');
 const snapshot={schema:1,season,checkedAt:new Date().toISOString(),catalog,groups,attempts,sections};
 await mkdir('public/data',{recursive:true});await writeFile(file+'.tmp',JSON.stringify(snapshot,null,2)+'\n');await rename(file+'.tmp',file);
 console.log('Lazio: '+Object.keys(groups).length+'/'+catalog.length+' gironi con dati verificati; '+Object.values(sections).filter(s=>s.ok).length+'/'+Object.keys(sources).length+' categorie raggiunte');
 if(process.env.FIN_LAZIO_STRICT)ensure(Object.values(sections).every(s=>s.ok)&&Object.values(attempts).every(s=>s.ok),'Importazione Lazio parziale: verifica necessaria');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
