import { mkdir, writeFile, rename } from 'node:fs/promises';
import { loadOfficial } from '../netlify/server/fin.mjs';

// Keep the previous published snapshot if any request fails.
const ranking = await loadOfficial({ view: 'classifica', round: Number(process.env.WAVE_ROUND || '7') });
if (ranking.status !== 'available' || !ranking.standings.length) throw new Error('Classifica FIN non disponibile');
const rounds = [...ranking.rounds].sort((a,b) => a-b);
if (!rounds.length) throw new Error('Nessuna giornata FIN');
const fixtures = [];
const ids = new Set();
for (const round of rounds) {
  await new Promise(resolve => setTimeout(resolve, 750));
  const games = await loadOfficial({ view: 'calendario', round });
  if (games.status !== 'available' || !games.fixtures.length || games.round !== round) throw new Error(`Giornata ${round} non verificata`);
  for (const game of games.fixtures) {
    if (ids.has(game.id)) throw new Error(`Partita duplicata: ${game.id}`);
    ids.add(game.id);
    fixtures.push(game);
  }
  console.log(`Giornata ${round}: ${games.fixtures.length} partite`);
}
const snapshot = { ...ranking, rounds, fixtures, results: fixtures.filter(f => f.status === 'disputata'), checkedAt: new Date().toISOString() };
await mkdir('public/data', { recursive: true });
const path = 'public/data/fin-a1-maschile.json';
await writeFile(`${path}.tmp`, JSON.stringify(snapshot, null, 2) + '\n');
await rename(`${path}.tmp`, path);
console.log(`FIN: ${rounds.length} giornate, ${fixtures.length} partite, ${snapshot.results.length} risultati`);
