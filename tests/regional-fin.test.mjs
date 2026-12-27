import test from 'node:test';
import assert from 'node:assert/strict';
import {parseIndex,parseGroup,categoryOf,validateGroup} from '../scripts/update-regional-fin.mjs';
const catalog='<h1>Campionati Regionali Pallanuoto 2026-2027</h1><p>Campionati trovati: 2</p><table><tr class="campionato-header-row"><td colspan="2">Ragazzi (M/F)</td></tr><tr class="clickable-row" onclick="window.location=\'PN-Incontri.php?CMPid=100\';"><td>Qualificazioni</td><td>Girone 1</td></tr><tr class="clickable-row" onclick="window.location=\'PN-Incontri.php?CMPid=101\';"><td></td><td>Girone 2</td></tr></table>';
const row=(rank,name,points,pg,v,n,p,gf,gs,dr)=>'<tr><td>'+rank+'. '+name+'</td>'+[points,pg,v,n,p,gf,gs,dr].map(x=>'<td>'+x+'</td>').join('')+'</tr>';
const table=(headers,rows)=>'<table><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr>'+rows+'</table>';
const match=(a,b,score,status)=>'<tr><td><div class="fw-bold">'+a+' <span>—</span> '+b+'</div><div class="small">Piscina test</div></td><td>15:00</td><td>12/12/2026</td><td><span title="'+status+'">'+score+'</span></td><td>-</td></tr>';
const group='<h5>Ragazzi (M/F) - Qualificazioni - Girone 1</h5><p>Stagione: 2026-2027</p>'+table(['Squadra','Punti','G','V','N','P','GF','GS','Diff'],row(1,'A',3,1,1,0,0,2,0,'+2')+row(2,'B',0,1,0,0,1,0,2,'-2'))+table(['Incontro / Impianto','Orario','Data Gara','Risultato','Arbitro'],'<tr class="giornata-header-row"><td colspan="5">1ª Giornata (Andata)</td></tr>'+match('A','B','2 - 0','Stato: Omologato CRL')+'<tr class="giornata-header-row"><td colspan="5">1ª Giornata (Ritorno)</td></tr>'+match('B','A','da disputare','Stato: Prevista'));
test('discover all announced groups and keep official category and phase',()=>{
 const groups=parseIndex(catalog);assert.equal(groups.length,2);assert.equal(groups[1].phase,'Qualificazioni');assert.equal(groups[0].category,'u14-x');
 assert.equal(categoryOf('Juniores A preliminary round (M)'),'u18-m');assert.equal(categoryOf('Cadetti (M)'),'u20-m');assert.equal(categoryOf('Serie B (F)'),'b-f');
 assert.throws(()=>parseIndex(catalog.replace('trovati: 2','trovati: 3')),/incompleto/);
});
test('calendar, rankings, official score and unplayed match',()=>{
 const data=parseGroup(group,parseIndex(catalog)[0]);
 assert.equal(data.standings[0].goalDifference,2);assert.equal(data.fixtures[0].awayScore,0);assert.equal(data.fixtures[0].status,'Omologato CRL');assert.equal(data.fixtures[1].homeScore,null);
 assert.throws(()=>parseGroup(group.replace('Stagione: 2026-2027','Stagione: 2025-2026'),parseIndex(catalog)[0]),/Stagione/);
 assert.throws(()=>validateGroup({...data,standings:[{...data.standings[0],goalDifference:99}]}),/Classifica/);
});
