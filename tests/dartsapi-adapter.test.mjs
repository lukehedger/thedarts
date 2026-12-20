import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getPendingMatches } from '../src/lib/schedule.js';
import {
  areSamePlayer,
  findWorldChampionshipEvent,
  isWorldDartsChampionshipEvent,
  mergeDartsApiResults,
  normalizeDartsApiMatch,
} from '../src/lib/dartsapi-adapter.js';

const baseSchedule = JSON.parse(
  await readFile(new URL('../data/schedule.json', import.meta.url), 'utf8')
);

function scheduleWithTbdSlots() {
  const schedule = structuredClone(baseSchedule);
  const day = schedule.days.find((d) => d.date === '2026-12-20');
  for (const session of day.sessions) {
    session.matches = session.matches.map(({ order }) => ({
      order,
      status: 'tbd',
      home: { name: null, seed: null, sets: null },
      away: { name: null, seed: null, sets: null },
    }));
  }
  return schedule;
}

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
        played_on: '2026-12-20',
        started_at: '2026-12-20T13:05:00Z',
        round: 'round_2',
        winner: { name: 'Luke Humphries', score: 3 },
        loser: { name: 'Thibault Tricole', score: 0 },
        result_status: 'final',
        event: { event_id: 'ev_wdc', name: 'PDC World Darts Championship', organiser: 'pdc', tier: 'major' },
      },
    ],
  };

  const merged = mergeDartsApiResults(scheduleWithTbdSlots(), apiPayload, '2026-12-15T21:00:00Z', {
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

  // Dec 20 afternoon fills its first TBD slot without adding MODUS matches.
  const dec20Afternoon = merged.days
    .find((d) => d.date === '2026-12-20')
    .sessions.find((s) => s.period === 'afternoon');
  assert.equal(dec20Afternoon.matches[0].home.name, 'Luke Humphries');
  assert.equal(dec20Afternoon.matches[0].home.sets, 3);
  assert.equal(dec20Afternoon.matches[0].away.name, 'Thibault Tricole');
  assert.equal(dec20Afternoon.matches[0].away.sets, 0);

  // Rest days and untouched sessions remain intact.
  const dec31 = merged.days.find((d) => d.date === '2026-12-31');
  assert.equal(dec31.rest, true);

  const jan3 = merged.days.find((d) => d.date === '2027-01-03');
  assert.equal(jan3.sessions[0].note, 'The two finalists are decided on Saturday night.');
});

test('matches player name variants without confusing distinct players sharing a surname', () => {
  assert.equal(areSamePlayer('Rob Owen', 'Robert Owen'), true);
  assert.equal(areSamePlayer('David Cameron', 'Dave Cameron'), true);
  assert.equal(areSamePlayer('Sebastian Bialecki', 'Sebastian Białecki'), true);
  assert.equal(areSamePlayer('Kam Weng Cheng', 'Cheng Kam Weng'), true);
  assert.equal(areSamePlayer("William O'Connor", 'William OConnor'), true);
  assert.equal(areSamePlayer('Mike De Decker', 'Michael Dedecker'), true);

  // Distinct players sharing a surname must never match.
  assert.equal(areSamePlayer('Raymond Smith', 'Ross Smith'), false);
  assert.equal(areSamePlayer('Michael Smith', 'Ross Smith'), false);
  assert.equal(areSamePlayer('Michael Smith', 'Raymond Smith'), false);
});

test('deduplicates alias variants for the same match on scheduled and TBD days', () => {
  const apiPayload = {
    data: [
      // Exact reproduction of Dec 16 afternoon duplicate: both canonical and alias records
      {
        match_id: 'mt_owen_1',
        played_on: '2026-12-16',
        started_at: '2026-12-16T13:15:00Z',
        round: 'round_1',
        winner: { name: 'Rob Owen', score: 3 },
        loser: { name: 'David Cameron', score: 0 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      {
        match_id: 'mt_owen_2',
        played_on: '2026-12-16',
        started_at: '2026-12-16T13:15:00Z',
        round: 'round_1',
        winner: { name: 'Robert Owen', score: 3 },
        loser: { name: 'Dave Cameron', score: 0 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      // Surname typo on one opponent must still match in place rather than append
      {
        match_id: 'mt_doets_typo',
        played_on: '2026-12-16',
        started_at: '2026-12-16T14:00:00Z',
        round: 'round_1',
        winner: { name: 'Kevin Doets', score: 3 },
        loser: { name: 'David Herburg', score: 0 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      // Duplicate alias records arriving on a TBD day must consume only one TBD slot
      {
        match_id: 'mt_r2_a',
        played_on: '2026-12-20',
        started_at: '2026-12-20T13:30:00Z',
        round: 'round_2',
        winner: { name: 'Rob Owen', score: 3 },
        loser: { name: 'Kevin Doets', score: 1 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      {
        match_id: 'mt_r2_b',
        played_on: '2026-12-20',
        started_at: '2026-12-20T13:30:00Z',
        round: 'round_2',
        winner: { name: 'Robert Owen', score: 3 },
        loser: { name: 'Kevin Doets', score: 1 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      // Overlapping non-final fixture for the same TBD match must not downgrade or duplicate
      {
        match_id: 'mt_r2_live',
        played_on: '2026-12-20',
        started_at: '2026-12-20T13:30:00Z',
        round: 'round_2',
        home_player: { name: 'Rob Owen', sets: 1 },
        away_player: { name: 'Kevin Doets', sets: 0 },
        status: 'live',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
      // Late-night UTC midnight rollover (Dec 16 evening match stamped as Dec 17)
      {
        match_id: 'mt_midnight',
        played_on: '2026-12-17',
        started_at: '2026-12-17T00:05:00Z',
        round: 'round_1',
        winner: { name: 'Niko Springer', score: 3 },
        loser: { name: 'Tom Bissell', score: 2 },
        result_status: 'final',
        event: { event_id: 'ev_N0V4RZ', name: 'World Championship', organiser: 'pdc', tier: 'majors' },
      },
    ],
  };

  const merged = mergeDartsApiResults(scheduleWithTbdSlots(), apiPayload, '2026-12-20T15:00:00Z', {
    filterWorldChampionship: true,
    targetEventId: 'ev_N0V4RZ',
  });

  const dec16Afternoon = merged.days
    .find((d) => d.date === '2026-12-16')
    .sessions.find((s) => s.period === 'afternoon');
  assert.equal(dec16Afternoon.matches.length, 4);
  assert.equal(dec16Afternoon.matches[1].home.name, 'Rob Owen');
  assert.equal(dec16Afternoon.matches[1].away.name, 'David Cameron');
  assert.equal(dec16Afternoon.matches[1].home.sets, 3);
  assert.equal(dec16Afternoon.matches[1].away.sets, 0);

  const dec17Afternoon = merged.days
    .find((d) => d.date === '2026-12-17')
    .sessions.find((s) => s.period === 'afternoon');
  const dec17Evening = merged.days
    .find((d) => d.date === '2026-12-17')
    .sessions.find((s) => s.period === 'evening');
  assert.equal(dec17Afternoon.matches.length, 4);
  assert.equal(dec17Evening.matches.length, 4);

  const dec20Afternoon = merged.days
    .find((d) => d.date === '2026-12-20')
    .sessions.find((s) => s.period === 'afternoon');
  assert.equal(dec20Afternoon.matches.length, 4);
  assert.equal(dec20Afternoon.matches[0].home.name, 'Rob Owen');
  assert.equal(dec20Afternoon.matches[0].home.sets, 3);
  assert.equal(dec20Afternoon.matches[0].away.name, 'Kevin Doets');
  assert.equal(dec20Afternoon.matches[0].away.sets, 1);
  assert.equal(dec20Afternoon.matches[0].status, 'final');
  assert.equal(dec20Afternoon.matches[1].status, 'tbd');
});

test('places a pending pairing in its reported session without losing the displaced pairing', () => {
  const schedule = {
    days: ['2026-12-22', '2026-12-23'].map((date, index) => ({
      date,
      roundCode: 'R2',
      sessions: [{
        period: 'evening',
        matches: [{
          order: 1, status: 'scheduled', sessionPending: true,
          home: { name: index ? 'Wessel Nijman' : 'Gary Anderson', seed: index ? 11 : 18, sets: null },
          away: { name: index ? 'Max Hopp' : 'Michael Smith', seed: null, sets: null },
        }],
      }],
    })),
  };
  const result = {
    started_at: '2026-12-22T19:15:00Z',
    winner: { name: 'Max Hopp', score: 3 },
    loser: { name: 'Wessel Nijman', score: 2 },
  };
  const merged = mergeDartsApiResults(schedule, [result]);
  assert.deepEqual(merged.days[0].sessions[0].matches, [{
    order: 1, status: 'final',
    home: { name: 'Wessel Nijman', seed: 11, sets: 2 },
    away: { name: 'Max Hopp', seed: null, sets: 3 },
  }]);
  assert.deepEqual(getPendingMatches(merged.days, 'R2'), schedule.days[0].sessions[0].matches);
  assert.deepEqual(mergeDartsApiResults(merged, [result]).days, merged.days);
});

test('data/schedule.json contains no duplicate matches in any day', () => {
  for (const day of baseSchedule.days) {
    if (day.rest) continue;
    const seen = [];
    for (const session of day.sessions) {
      for (const match of session.matches) {
        if (!match.home?.name || !match.away?.name) continue;
        for (const prev of seen) {
          const isDup =
            (areSamePlayer(prev.home.name, match.home.name) && areSamePlayer(prev.away.name, match.away.name)) ||
            (areSamePlayer(prev.home.name, match.away.name) && areSamePlayer(prev.away.name, match.home.name));
          assert.equal(
            isDup,
            false,
            `Duplicate match on ${day.date}: ${prev.home.name} v ${prev.away.name} and ${match.home.name} v ${match.away.name}`
          );
        }
        seen.push(match);
      }
    }
  }
});
