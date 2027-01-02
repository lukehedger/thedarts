import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { getMatchWinner } from '../src/lib/schedule.js';

const path = new URL('../data/schedule.json', import.meta.url);
const schedule = JSON.parse(await readFile(path, 'utf8'));
const sfIndex = schedule.days.findIndex((day) => day.roundCode === 'SF');
const quarterFinals = schedule.days.find((day) => day.roundCode === 'QF')
  .sessions.flatMap((session) => session.matches);

// Quarter-Final winners keyed by name with their seed.
const survivors = new Map();
for (const match of quarterFinals) {
  const winner = getMatchWinner(match);
  assert.ok(winner, 'Quarter-Finals must be complete before populating the Semi-Finals');
  const { name, seed } = match[winner];
  survivors.set(name, { name, seed: seed ?? null, sets: null });
}

// 2 January evening session in order of play.
const pairs = [
  ['Ross Smith', 'Ryan Joyce'],
  ['Luke Littler', 'Luke Humphries'],
];
assert.deepEqual(pairs.flat().sort(), [...survivors.keys()].sort());
const fixtures = schedule.days[sfIndex].sessions.flatMap((session) => session.matches);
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
  console.log('Semi-Finals already match the order of play; schedule left unchanged.');
}
