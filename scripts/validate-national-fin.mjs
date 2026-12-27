// Validation independent of the scraper, so invalid data can never replace a complete group.
export function validateGroup(group, source) {
  const fail=message=>{throw new Error(message)};
  if(group?.season!=='2026/27'||group.id!==source.id||group.sourceUrl!==source.sourceUrl||!Number.isFinite(Date.parse(group.checkedAt)))fail('Identità, stagione o data FIN non valida');
  const rows=group.standings;
  const fields=['points','penalty','played','won','drawn','lost','goalsFor','goalsAgainst','goalDifference'];
  if(!Array.isArray(rows)||rows.length!==source.teams)fail('Classifica incompleta');
  const ids=new Set();
  for(const r of rows){
    if(!r.teamId||ids.has(r.teamId)||typeof r.name!=='string'||!r.name.trim()||!fields.every(k=>Number.isSafeInteger(r[k]))||['played','won','drawn','lost','goalsFor','goalsAgainst'].some(k=>r[k]<0)||r.played!==r.won+r.drawn+r.lost||r.goalDifference!==r.goalsFor-r.goalsAgainst)fail('Classifica FIN incoerente');
    ids.add(r.teamId);
  }
  if(!Array.isArray(group.rounds)||group.rounds.length!==source.rounds||new Set(group.rounds).size!==source.rounds||group.rounds.some(n=>!Number.isInteger(n)||n<1||n>source.rounds))fail('Giornate incompleta');
  if(!Array.isArray(group.fixtures)||group.fixtures.length!==source.rounds*source.teams/2)fail('Calendario incompleto');
  const fixtureIds=new Set(), roundTeams=new Map(), pairs=new Set();
  for(const g of group.fixtures){
    if(!g.id||fixtureIds.has(g.id)||!group.rounds.includes(g.round)||!ids.has(g.homeTeamId)||!ids.has(g.awayTeamId)||g.homeTeamId===g.awayTeamId||typeof g.status!=='string'||!g.status)fail('Partita FIN incoerente');
    if(g.status==='disputata'?[g.homeScore,g.awayScore].some(n=>!Number.isSafeInteger(n)||n<0):g.homeScore!==null||g.awayScore!==null)fail('Risultato FIN incoerente');
    const teams=roundTeams.get(g.round)||new Set();
    if(teams.has(g.homeTeamId)||teams.has(g.awayTeamId))fail('Squadra duplicata nella giornata');
    teams.add(g.homeTeamId);teams.add(g.awayTeamId);roundTeams.set(g.round,teams);
    fixtureIds.add(g.id);
    // One home/away pairing per regular season.
    const pair=JSON.stringify([g.homeTeamId,g.awayTeamId]);if(pairs.has(pair))fail('Accoppiamento duplicato');pairs.add(pair);
  }
  if([...roundTeams.values()].some(t=>t.size!==source.teams)||roundTeams.size!==source.rounds)fail('Giornata incompleta');
  return group;
}
