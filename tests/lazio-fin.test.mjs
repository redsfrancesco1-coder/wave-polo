import test from 'node:test';
import assert from 'node:assert/strict';
import {categoryOf,makeMeta,parseGroup,parseDate,validateGroup} from '../scripts/update-lazio-fin.mjs';
const m=makeMeta('juniores','17','Juniores Fem.le');
const raw={title:m.title,rankHeaders:['Pos','Squadra','Pti','V','P','N','G','Gf','Gs','Dr'],ranks:[['1','Squadra A','3','1','0','0','1','8','3','5'],['2','Squadra B','-1','0','1','0','1','3','8','-5']],matches:[
 {round:'1° Giornata',teams:'',detail:'',score:''},
 {round:'',teams:'Squadra A - Squadra B',detail:'09 dicembre 2026 20:30 - Impianto test [a tavolino]',score:'8 - 3'},
 {round:'2° Giornata',teams:'',detail:'',score:''},
 {round:'',teams:'Squadra B - Squadra A',detail:'13 gennaio 2027 20:45 - Impianto test',score:'-'}
]};
test('Lazio maps regional and age categories without mixing genders or Sardegna',()=>{
 assert.equal(categoryOf('juniores','Juniores Fem.le'),'u18-f');
 assert.equal(categoryOf('ragazzi','Ragazze'),'u14-f');
 assert.equal(categoryOf('ragazzi','Ragazzi misti'),'u14-x');
 assert.equal(categoryOf('cadetti','Cadetti A'),'u20-m');
 assert.equal(categoryOf('senior','B Fem.le - C.R. Lazio gir 4'),'b-f');
 assert.equal(categoryOf('senior','C Mas.le - C.R. Sardegna gir 6'),null);
});
test('Lazio preserves real standings, negative penalties, future blanks and official score status',()=>{
 const g=parseGroup(raw,m);
 assert.equal(g.standings[1].points,-1);
 assert.equal(g.fixtures[0].homeScore,8);
 assert.match(g.fixtures[0].status,/a tavolino/);
 assert.equal(g.fixtures[1].awayScore,null);
 assert.equal(g.fixtures[1].date,'13 gennaio 2027');
 assert.equal(validateGroup(g),true);
});
test('Lazio rejects stale season, malformed rank and mislabeled group',()=>{
 assert.throws(()=>parseDate('9 dicembre 2025 20:00 - Test'),/fuori stagione/);
 assert.throws(()=>parseGroup({...raw,title:'Altro girone'},m),/Titolo/);
 assert.throws(()=>parseGroup({...raw,ranks:[['1','A','3','1','0','0','1','8','3','0']]},m),/Classifica/);
});

test('Lazio conserva le partite della fonte quando PG non coincide con V + N + P, segnalandolo',()=>{
 const g=parseGroup({...raw,ranks:[['1','Squadra A','6','2','2','0','3','38','34','4']]},m);
 assert.equal(g.standingsWarning,true);
 assert.equal(g.standings[0].played,3);
 assert.equal(g.standings[0].lost,2);
 assert.equal(g.fixtures.length,2);
 assert.equal(validateGroup(g),true);
 assert.throws(()=>validateGroup({...g,standingsWarning:false}),/anomalia non segnalata/);
});
