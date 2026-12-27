import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { downloadGroup } from '../scripts/update-national-fin.mjs';
import { validateGroup } from '../scripts/validate-national-fin.mjs';
import { parsePage } from '../netlify/server/fin.mjs';
const sources=JSON.parse(await readFile(new URL('../public/data/national-sources.json',import.meta.url),'utf8'));
const source={...sources[0],teams:2,rounds:2};
const htmlFor=title=>`<title>${title}</title><div data-com="com_solrconnect" data-section="pallanuoto"><input name="itemid" value="1"><input name="solr[id_evento]" value="2"><input name="solr[id_fase]" value="3"><input name="solr[id_girone]" value="4"><div class="giornate"><a data-id="11;1;1">1</a><a data-id="12;1;2">2</a></div></div>`;
const ranking='<table><thead><tr>'+['Squadra','Punti','Penalità','G','V','N','P','GF','GS','DR'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+['A','B'].map((name,i)=>`<tr><td><a data-view="squadra" data-id="${i+1}">Test ${name}</a></td>${(i===0?[3,0,1,1,0,0,3,2,1]:[0,0,1,0,0,1,2,3,-1]).map(n=>'<td>'+n+'</td>').join('')}</tr>`).join('')+'</tbody></table>';
const games=round=>`<div class="sb_champ_table_container" data-status="${round===1?'disputata':'prevista'}" data-gara-id="m${round}"><div class="table_team first"><a class="team_name" data-id="${round}">Test Casa</a></div><div class="table_team last"><a class="team_name" data-id="${3-round}">Test Ospite</a></div><span class="date_time">Data test</span><span class="ris1">${round===1?3:0}</span><span class="ris2">${round===1?2:0}</span></div>`;
async function fixture(){
 let requests=0;
 const fetcher=async (url,options)=>{
  requests++;
  if(url===source.sourceUrl)return new Response(htmlFor(source.title));
  assert.equal(options.body.get('solr[id_girone]'),'4');
  const rank=url.includes('view=classifica');
  return Response.json({status:'OK',items:[{content_id:rank?'classifica':'giornata',content:rank?ranking:games(Number(options.body.get('giornata')))}]});
 };
 const group=await downloadGroup(source,{fetcher,wait:async()=>{}});
 assert.equal(requests,4);
 return group;
}
test('nine national source entries are distinct, official and scoped to the current season',()=>{
 assert.equal(sources.length,9);assert.equal(new Set(sources.map(s=>s.id)).size,9);
 assert.equal(new Set(sources.map(s=>s.sourceUrl)).size,9);
 for(const s of sources){assert.match(s.sourceUrl,/^https:\/\/www\.federnuoto\.it\/home\/pallanuoto\//);assert.match(s.sourceUrl,/2026-2027/);assert.equal(s.rounds,2*(s.teams-1));}
});
test('new competition parser rejects wrong titles and missing rounds',()=>{
 assert.equal(parsePage(htmlFor(source.title),source).rounds.length,2);
 assert.throws(()=>parsePage(htmlFor('Wrong title'),source),/competizione/);
 assert.throws(()=>parsePage(htmlFor(source.title),{...source,rounds:3}),/Giornate/);
});
test('mocked FIN flow imports the complete group, preserves official order, and leaves pending scores null',async()=>{
 const group=await fixture();assert.equal(group.standings[0].points,3);
 assert.equal(group.fixtures[0].homeScore,3);assert.equal(group.fixtures[1].homeScore,null);
 assert.equal(group.fixtures[1].awayScore,null);assert.equal(group.fixtures.length,2);
});
test('invalid, mismatched and partial groups are rejected',async()=>{
 const g=await fixture();
 assert.throws(()=>validateGroup({...g,id:'another'},source));
 assert.throws(()=>validateGroup({...g,fixtures:g.fixtures.slice(1)},source));
 assert.throws(()=>validateGroup({...g,fixtures:[g.fixtures[0],{...g.fixtures[1],homeScore:0,awayScore:0}]},source));
 assert.throws(()=>validateGroup({...g,fixtures:[g.fixtures[0],{...g.fixtures[1],awayTeamId:'not-a-team'}]},source));
 assert.throws(()=>validateGroup({...g,standings:[{...g.standings[0],goalDifference:999},g.standings[1]]},source));
});
