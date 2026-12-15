import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mergeDartsApiResults, normalizeDartsApiMatch } from '../src/lib/dartsapi-adapter.js';

const baseSchedule = JSON.parse(
  await readFile(new URL('../data/schedule.json', import.meta.url), 'utf8')
);

test('normalizes nested DartsAPI match objects with seeds and scores', () => {
  const normalized = normalizeDartsApiMatch({
    starts_at: '2026-12-13T12:30:00Z',
    round_name: 'Round 1',
    status: 'completed',
    order: 3,
    home_player: { name: 'Andrew Gilding', seed: 28, sets: 3 },
    away_player: { name: 'Lok Yin Lee', sets: 1 },
  });

  assert.equal(normalized.dateKey, '2026-12-13');
  assert.equal(normalized.period, 'afternoon');
  assert.equal(normalized.roundCode, 'R1');
  assert.deepEqual(normalized.match, {
    order: 3,
    status: 'final',
    home: { name: 'Andrew Gilding', seed: 28, sets: 3 },
    away: { name: 'Lok Yin Lee', seed: null, sets: 1 },
  });
});

test('merges DartsAPI fixtures into matching sessions while preserving rest days and notes', () => {
  const apiPayload = {
    data: [
      {
        startTime: '2026-12-15T19:00:00Z',
        round: 'Round 1',
        status: 'final',
        order: 1,
        player1: { fullName: 'Cristo Reyes', score: 3 },
        player2: { fullName: 'Archie Self', score: 1 },
      },
      {
        startTime: '2026-12-15T19:00:00Z',
        round: 'Round 1',
        status: 'live',
        order: 2,
        player1: { fullName: 'James Hurrell', score: 2 },
        player2: { fullName: 'Charlie Manby', score: 2 },
      },
    ],
  };

  const merged = mergeDartsApiResults(baseSchedule, apiPayload, '2026-12-15T20:15:00Z');
  assert.equal(merged.source, 'dartsapi');
  assert.equal(merged.lastSyncedAt, '2026-12-15T20:15:00Z');

  const dec15Evening = merged.days
    .find((d) => d.date === '2026-12-15')
    .sessions.find((s) => s.period === 'evening');

  assert.equal(dec15Evening.matches.length, 2);
  assert.equal(dec15Evening.matches[0].status, 'final');
  assert.equal(dec15Evening.matches[0].home.sets, 3);
  assert.equal(dec15Evening.matches[1].status, 'live');
  assert.equal(dec15Evening.matches[1].away.sets, 2);

  // Rest days and untouched sessions remain intact.
  const dec31 = merged.days.find((d) => d.date === '2026-12-31');
  assert.equal(dec31.rest, true);

  const jan3 = merged.days.find((d) => d.date === '2027-01-03');
  assert.equal(jan3.sessions[0].note, 'The two finalists are decided on Saturday night.');
});
