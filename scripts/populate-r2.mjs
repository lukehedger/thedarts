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

// 20–23 December in order of play, afternoon followed by evening.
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
  ['Daryl Gurney', 'Mensur Suljovic'],
  ['Niels Zonneveld', 'Paolo Nebrida'],
  ['Danny Noppert', 'Justin Hood'],
  ['Stephen Bunting', 'Lukas Wenig'],
  ['Dirk van Duijvenbode', 'Raymond van Barneveld'],
  ['Gary Anderson', 'Michael Smith'],
  ['Gian van Veen', 'Henry Coates'],
  ['Ross Smith', 'Rob Owen'],
  ['Niko Springer', 'Ryuta Arihara'],
  ['Ryan Joyce', 'Nitin Kumar'],
  ['Raymond Smith', 'Alan Soutar'],
  ['Luke Woodhouse', 'Man Lok Leung'],
  ['Wessel Nijman', 'Max Hopp'],
  ['Ryan Searle', 'Cam Crabtree'],
  ['Michael van Gerwen', 'Keane Barry'],
  ['Damon Heta', 'Dave Chisnall'],
];
assert.deepEqual(pairs.flat().sort(), [...winners.keys()].sort());
const fixtures = matches('R2');
assert.equal(fixtures.length, pairs.length);
if (fixtures.every((match) => match.status === 'tbd')) {
  fixtures.forEach((match, i) => {
    const [home, away] = pairs[i];
    match.status = 'scheduled';
    match.home = winners.get(home);
    match.away = winners.get(away);
  });
  await writeFile(path, `${JSON.stringify(schedule, null, 2)}\n`);
} else {
  assert.ok(fixtures.every((match) => !match.sessionPending), 'Round 2 has unassigned fixtures');
  assert.deepEqual(fixtures.map(({ home, away }) => [home.name, away.name]), pairs);
  console.log('Round 2 already matches the order of play; schedule left unchanged.');
}
