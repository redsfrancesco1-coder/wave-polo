import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parsePage, loadOfficial } from '../netlify/server/fin.mjs';
import { validateGroup } from './validate-national-fin.mjs';

const sources = JSON.parse(await readFile(new URL('../public/data/national-sources.json', import.meta.url), 'utf8'));
const path = 'public/data/fin-national.json';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const threeHours = 3 * 60 * 60 * 1000;
const oneHour = 60 * 60 * 1000;

export async function downloadGroup(source, {fetcher = fetch, wait = pause} = {}) {
  const pageResponse = await fetcher(source.sourceUrl, {headers:{'User-Agent':'WAVE-POLO/3.5 (public FIN results reader)'}, signal:AbortSignal.timeout(17000),redirect:'error'});
  if (!pageResponse.ok) throw new Error('Pagina FIN non disponibile');
  const page = parsePage(await pageResponse.text(), source);
  const rounds = page.rounds.map(r=>r.number).sort((a,b)=>a-b);
  const ranking = await loadOfficial({view:'classifica',round:rounds[0],competition:source,page,fetcher});
  const fixtures = [];
  for (const round of rounds) {
    await wait(500);
    const data = await loadOfficial({view:'calendario',round,competition:source,page,fetcher});
    fixtures.push(...data.fixtures);
  }
  const group={...source,season:'2026/27',checkedAt:new Date().toISOString(),standings:ranking.standings,fixtures,rounds};
  validateGroup(group,source);
  return group;
}

async function main() {
  let previous={groups:{},attempts:{}};
  try { const data=JSON.parse(await readFile(path,'utf8')); if(data.schema===1&&data.season==='2026/27')previous=data; } catch {}
  const groups={},attempts={};
  for (const source of sources) {
    const old=previous.groups?.[source.id];
    try { if(old){validateGroup(old,source);groups[source.id]=old;} } catch {}
    const previousAttempt=previous.attempts?.[source.id];
    const elapsed=Date.now()-Date.parse(groups[source.id]?.checkedAt);
    const retryElapsed=Date.now()-Date.parse(previousAttempt?.at);
    if (!process.env.FIN_FORCE && (elapsed<threeHours || (previousAttempt?.ok===false && retryElapsed<oneHour))) {
      if(previousAttempt)attempts[source.id]=previousAttempt;
      continue;
    }
    try {
      const fresh=await downloadGroup(source);
      if(groups[source.id]) {
        const byId=new Map(fresh.fixtures.map(g=>[g.id,g]));
        if(groups[source.id].fixtures.some(g=>g.status==='disputata'&&byId.get(g.id)?.status!=='disputata'))throw new Error('Risultati già verificati assenti nel nuovo feed');
      }
      groups[source.id]=fresh;
      attempts[source.id]={at:new Date().toISOString(),ok:true};
      console.log(source.id+': '+fresh.standings.length+' squadre, '+fresh.fixtures.length+' partite');
    } catch (error) {
      attempts[source.id]={at:new Date().toISOString(),ok:false};
      console.warn('FIN '+source.id+': '+error.message+' — mantengo solo eventuali dati già verificati');
    }
    await pause(500);
  }
  const snapshot={schema:1,season:'2026/27',groups,attempts,checkedAt:new Date().toISOString()};
  await mkdir('public/data',{recursive:true});
  await writeFile(path+'.tmp',JSON.stringify(snapshot,null,2)+'\n');
  await rename(path+'.tmp',path);
  console.log('Gironi nazionali disponibili: '+Object.keys(groups).length+'/'+sources.length);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main();
