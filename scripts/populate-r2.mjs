import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { getMatchWinner } from '../src/lib/schedule.js';

const path = new URL('../data/schedule.json', import.meta.url);
const schedule = JSON.parse(await readFile(path, 'utf8'));
const matches = (round) => schedule.days.filter((day) => day.roundCode === round)
  .flatMap((day) => day.sessions.flatMap((session) => session.matches));
const winners = new Map(matches('R1').map((match) => {
  const player = match[getMatchWinner(match)];
  assert.ok(player, 'Round 1 must be complete before populating Round 2');
  return [player.name, { ...player, sets: null }];
}));

// 20–21 December in session order, followed by the remaining draw in bracket order.
const pairs = [
  ['Cor Dekker', 'Ian White'],
  ['Andrew Gilding', 'Haruki Muramatsu'],
  ['Jack Drayton', 'Jeffrey de Graaf'],
  ['Joe Cullen', 'Scott Williams'],
  ['Kevin Doets', 'Connor Scutt'],
  ['Beau Greaves', 'Gabriel Clemens'],
  ['Luke Littler', 'Adam Sevada'],
  ['Jermaine Wattimena', 'Ricky Evans'],
  ["William O'Connor", 'Ritchie Edhouse'],
  ['Krzysztof Ratajski', 'Christian Perez'],
  ['Adam Gawlas', 'Charlie Manby'],
  ['Rob Cross', 'Ricardo Pietreczko'],
  ['Martin Schindler', 'Karel Sedlacek'],
  ['Joe Hunt', 'Archie Self'],
  ['Luke Humphries', 'Bradley Brooks'],
  ['Nathan Aspinall', 'Callan Rydz'],
  ['Gian van Veen', 'Henry Coates'],
  ['Daryl Gurney', 'Mensur Suljovic'],
  ['Danny Noppert', 'Justin Hood'],
  ['Gary Anderson', 'Michael Smith'],
  ['Ross Smith', 'Rob Owen'],
  ['Niels Zonneveld', 'Paolo Nebrida'],
  ['Stephen Bunting', 'Lukas Wenig'],
  ['Dirk van Duijvenbode', 'Raymond van Barneveld'],
  ['Raymond Smith', 'Alan Soutar'],
  ['Niko Springer', 'Ryuta Arihara'],
  ['Ryan Searle', 'Cam Crabtree'],
  ['Luke Woodhouse', 'Man Lok Leung'],
  ['Michael van Gerwen', 'Keane Barry'],
  ['Ryan Joyce', 'Nitin Kumar'],
  ['Wessel Nijman', 'Max Hopp'],
  ['Damon Heta', 'Dave Chisnall'],
];
assert.deepEqual(pairs.flat().sort(), [...winners.keys()].sort());
const fixtures = matches('R2');
assert.equal(fixtures.length, pairs.length);
if (fixtures.every((match) => match.status === 'tbd')) {
  fixtures.forEach((match, i) => {
    match.status = 'scheduled';
    match.home = winners.get(pairs[i][0]);
    match.away = winners.get(pairs[i][1]);
    if (i >= 16) match.sessionPending = true;
  });
  await writeFile(path, `${JSON.stringify(schedule, null, 2)}\n`);
} else {
  const actual = fixtures.map(({ home, away }) => [home.name, away.name]);
  assert.deepEqual(actual.slice(0, 16), pairs.slice(0, 16));
  assert.deepEqual(actual.slice(16).sort(), pairs.slice(16).sort());
  console.log('Round 2 already matches the draw; schedule left unchanged.');
}
