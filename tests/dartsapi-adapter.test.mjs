import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  findWorldChampionshipEvent,
  isWorldDartsChampionshipEvent,
  mergeDartsApiResults,
  normalizeDartsApiMatch,
} from '../src/lib/dartsapi-adapter.js';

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

test('normalizes DartsAPI v1 winner/loser result records', () => {
  const normalized = normalizeDartsApiMatch({
    match_id: 'mt_123',
    played_on: '2026-12-14',
    started_at: '2026-12-14T19:15:00Z',
    round: 'round_1',
    winner: { player_id: 'pl_1', name: 'Cor Dekker', score: 3 },
    loser: { player_id: 'pl_2', name: 'Chris Dobey', score: 2 },
    result_status: 'final',
    event: {
      event_id: 'ev_WDC27',
      name: 'PDC World Darts Championship',
      organiser: 'pdc',
      tier: 'major',
      date: '2026-12-11',
    },
  });

  assert.equal(normalized.dateKey, '2026-12-14');
  assert.equal(normalized.period, 'evening');
  assert.equal(normalized.roundCode, 'R1');
  assert.deepEqual(normalized.match, {
    order: 1,
    status: 'final',
    home: { name: 'Cor Dekker', seed: null, sets: 3 },
    away: { name: 'Chris Dobey', seed: null, sets: 2 },
  });
});

test('filters strictly to PDC World Darts Championship events', () => {
  const events = [
    { event_id: 'ev_1', name: 'MODUS Super Series, 14 Dec 2026', organiser: null, tier: 'other' },
    { event_id: 'ev_2', name: 'JDC World Championship', organiser: 'pdc_affiliate', tier: 'junior' },
    { event_id: 'ev_3', name: 'World Championship - Boys', organiser: 'wdf', tier: 'wdf_platinum' },
    { event_id: 'ev_4', name: 'PDC World Darts Championship', organiser: 'pdc', tier: 'major' },
  ];

  assert.equal(isWorldDartsChampionshipEvent(events[0]), false);
  assert.equal(isWorldDartsChampionshipEvent(events[1]), false);
  assert.equal(isWorldDartsChampionshipEvent(events[2]), false);
  assert.equal(isWorldDartsChampionshipEvent(events[3]), true);
  assert.equal(findWorldChampionshipEvent(events)?.event_id, 'ev_4');
});

test('merges DartsAPI v1 results in place while preserving seeds, order, and other matches', () => {
  const apiPayload = {
    data: [
      {
        match_id: 'mt_modus',
        played_on: '2026-12-15',
        started_at: '2026-12-15T19:00:00Z',
        winner: { name: 'Trina Gulliver', score: 3 },
        loser: { name: 'Lorraine Hyde', score: 2 },
        result_status: 'final',
        event: { event_id: 'ev_modus', name: 'MODUS Super Series, 15 Dec 2026', organiser: null, tier: 'other' },
      },
      {
        match_id: 'mt_wdc_1',
        played_on: '2026-12-15',
        started_at: '2026-12-15T20:10:00Z',
        round: 'round_1',
        // Away player upset: Joe Hunt beat Jonny Clayton [5] 3-2
        winner: { name: 'Joe Hunt', score: 3 },
        loser: { name: 'Jonny Clayton', score: 2 },
        result_status: 'final',
        event: { event_id: 'ev_wdc', name: 'PDC World Darts Championship', organiser: 'pdc', tier: 'major' },
      },
      {
        match_id: 'mt_wdc_2',
        played_on: '2026-12-14',
        started_at: '2026-12-14T13:05:00Z',
        round: 'round_1',
        winner: { name: 'Luke Humphries', score: 3 },
        loser: { name: 'Thibault Tricole', score: 0 },
        result_status: 'final',
        event: { event_id: 'ev_wdc', name: 'PDC World Darts Championship', organiser: 'pdc', tier: 'major' },
      },
    ],
  };

  const merged = mergeDartsApiResults(baseSchedule, apiPayload, '2026-12-15T21:00:00Z', {
    filterWorldChampionship: true,
    targetEventId: 'ev_wdc',
  });

  assert.equal(merged.source, 'dartsapi');
  assert.equal(merged.lastSyncedAt, '2026-12-15T21:00:00Z');

  // Dec 15 evening still has all 4 scheduled matches; match #3 keeps Jonny Clayton [5] on the left.
  const dec15Evening = merged.days
    .find((d) => d.date === '2026-12-15')
    .sessions.find((s) => s.period === 'evening');
  assert.equal(dec15Evening.matches.length, 4);
  const claytonMatch = dec15Evening.matches[2];
  assert.equal(claytonMatch.status, 'final');
  assert.equal(claytonMatch.home.name, 'Jonny Clayton');
  assert.equal(claytonMatch.home.seed, 5);
  assert.equal(claytonMatch.home.sets, 2);
  assert.equal(claytonMatch.away.name, 'Joe Hunt');
  assert.equal(claytonMatch.away.sets, 3);

  // Dec 14 afternoon fills its first TBD slot without adding MODUS matches.
  const dec14Afternoon = merged.days
    .find((d) => d.date === '2026-12-14')
    .sessions.find((s) => s.period === 'afternoon');
  assert.equal(dec14Afternoon.matches[0].home.name, 'Luke Humphries');
  assert.equal(dec14Afternoon.matches[0].home.sets, 3);
  assert.equal(dec14Afternoon.matches[0].away.name, 'Thibault Tricole');
  assert.equal(dec14Afternoon.matches[0].away.sets, 0);

  // Rest days and untouched sessions remain intact.
  const dec31 = merged.days.find((d) => d.date === '2026-12-31');
  assert.equal(dec31.rest, true);

  const jan3 = merged.days.find((d) => d.date === '2027-01-03');
  assert.equal(jan3.sessions[0].note, 'The two finalists are decided on Saturday night.');
});
