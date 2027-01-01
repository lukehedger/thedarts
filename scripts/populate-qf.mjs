import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { getMatchWinner } from '../src/lib/schedule.js';

const path = new URL('../data/schedule.json', import.meta.url);
const schedule = JSON.parse(await readFile(path, 'utf8'));
const qfIndex = schedule.days.findIndex((day) => day.roundCode === 'QF');
const played = schedule.days.slice(0, qfIndex).filter((day) => !day.rest)
  .flatMap((day) => day.sessions.flatMap((session) => session.matches));

// Players still unbeaten after Round 4, keyed by name with their last known seed.
const survivors = new Map();
const losers = new Set();
for (const match of played) {
  const winner = getMatchWinner(match);
  assert.ok(winner, 'Round 4 must be complete before populating the Quarter-Finals');
  const player = match[winner];
  losers.add(match[winner === 'home' ? 'away' : 'home'].name);
  const seed = player.seed ?? survivors.get(player.name)?.seed ?? null;
  survivors.set(player.name, { name: player.name, seed, sets: null });
}
losers.forEach((name) => survivors.delete(name));

// 1 January in order of play, afternoon followed by evening.
const pairs = [
  ['Alan Soutar', 'Ryan Joyce'],
  ['Gary Anderson', 'Ross Smith'],
  ['Luke Humphries', 'Andrew Gilding'],
  ['Luke Littler', 'Rob Cross'],
];
assert.deepEqual(pairs.flat().sort(), [...survivors.keys()].sort());
const fixtures = schedule.days[qfIndex].sessions.flatMap((session) => session.matches);
assert.equal(fixtures.length, pairs.length);
if (fixtures.every((match) => match.status === 'tbd')) {
  fixtures.forEach((match, i) => {
    const [home, away] = pairs[i];
    match.status = 'scheduled';
    match.home = survivors.get(home);
    match.away = survivors.get(away);
  });
  await writeFile(path, `${JSON.stringify(schedule, null, 2)}\n`);
} else {
  assert.deepEqual(fixtures.map(({ home, away }) => [home.name, away.name]), pairs);
  console.log('Quarter-Finals already match the order of play; schedule left unchanged.');
}
