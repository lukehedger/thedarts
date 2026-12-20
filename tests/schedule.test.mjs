import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  findNextPlayingDay,
  findNextUpSessionId,
  formatDayHeading,
  formatDayMeta,
  formatSessionMeta,
  formatSessionTime,
  getMatchWinner,
  getPillMeta,
  getSessionBadge,
  resolveInitialDay,
} from '../src/lib/schedule.js';

const schedule = JSON.parse(
  await readFile(new URL('../data/schedule.json', import.meta.url), 'utf8')
);

test('formats day headings and pill metadata accurately', () => {
  assert.equal(formatDayHeading('2026-12-15'), 'Tuesday 15 December');
  assert.equal(formatDayHeading('2026-12-13'), 'Sunday 13 December');
  assert.equal(formatDayHeading('2027-01-03'), 'Sunday 3 January');

  assert.deepEqual(getPillMeta('2026-12-15'), {
    weekday: 'TUE',
    dayOfMonth: '15',
    monthShort: 'DEC',
    monthIndex: 11,
  });
  assert.deepEqual(getPillMeta('2027-01-01'), {
    weekday: 'FRI',
    dayOfMonth: '1',
    monthShort: 'JAN',
    monthIndex: 0,
  });
});

test('formats session start times cleanly in 24-hour format', () => {
  assert.equal(formatSessionTime('2026-12-15T12:30:00Z', 'UTC'), '12:30');
  assert.equal(formatSessionTime('2026-12-15T19:00:00Z', 'UTC'), '19:00');
  assert.equal(formatSessionTime('2027-01-03T20:00:00Z', 'UTC'), '20:00');
  assert.equal(formatSessionTime('2027-01-01T00:00:00Z', 'UTC'), '00:00');
});

test('round two contains every round one winner exactly once with the original seed', () => {
  const matches = (round) => schedule.days
    .filter((day) => day.roundCode === round)
    .flatMap((day) => day.sessions.flatMap((session) => session.matches));
  const winners = matches('R1').map((match) => match[getMatchWinner(match)]);
  const entrants = matches('R2').flatMap((match) => [match.home, match.away]);
  const byName = (players) => players.map(({ name, seed }) => ({ name, seed }))
    .sort((a, b) => a.name.localeCompare(b.name));
  assert.equal(entrants.length, 64);
  assert.deepEqual(byName(entrants), byName(winners));
});

test('computes NEXT UP, FINAL RESULTS, and LIVE session badges', () => {
  const dec19 = schedule.days.find((d) => d.date === '2026-12-19');
  const dec20 = structuredClone(schedule.days.find((d) => d.date === '2026-12-20'));
  for (const match of dec20.sessions[0].matches) match.status = 'scheduled';
  const nextUpId = findNextUpSessionId([dec19, dec20], new Date('2026-12-20T09:00:00Z'));
  assert.equal(nextUpId, '2026-12-20-afternoon');

  assert.deepEqual(getSessionBadge(dec19.sessions[1], nextUpId), {
    label: 'FINAL RESULTS',
    variant: 'final',
  });
  assert.deepEqual(getSessionBadge(dec20.sessions[0], nextUpId), {
    label: 'NEXT UP',
    variant: 'next-up',
  });

  const dec13 = schedule.days.find((d) => d.date === '2026-12-13');
  assert.deepEqual(getSessionBadge(dec13.sessions[0], nextUpId), {
    label: 'FINAL RESULTS',
    variant: 'final',
  });

  const liveSession = {
    id: 'live-test',
    matches: [{ status: 'live', home: { sets: 2 }, away: { sets: 1 } }],
  };
  assert.deepEqual(getSessionBadge(liveSession, nextUpId), {
    label: 'LIVE',
    variant: 'live',
  });
});

test('computes match winner only for final matches with valid set scores', () => {
  assert.equal(
    getMatchWinner({ status: 'final', home: { sets: 3 }, away: { sets: 0 } }),
    'home'
  );
  assert.equal(
    getMatchWinner({ status: 'final', home: { sets: 2 }, away: { sets: 3 } }),
    'away'
  );
  assert.equal(
    getMatchWinner({ status: 'scheduled', home: { sets: null }, away: { sets: null } }),
    null
  );
  assert.equal(
    getMatchWinner({ status: 'live', home: { sets: 2 }, away: { sets: 1 } }),
    null
  );
});

test('pluralizes day and session metadata cleanly', () => {
  const dec15 = schedule.days.find((d) => d.date === '2026-12-15');
  assert.equal(formatDayMeta(dec15, 24, '2026-12-15'), '8 matches in 2 sessions · day 5 of 24 · today');

  const jan3 = schedule.days.find((d) => d.date === '2027-01-03');
  assert.equal(formatDayMeta(jan3, 24, '2026-12-15'), '1 match in 1 session · day 24 of 24');
  assert.equal(formatSessionMeta(jan3.sessions[0]), 'Final · 1 match · Best of 13 sets');

  const dec31 = schedule.days.find((d) => d.date === '2026-12-31');
  assert.equal(formatDayMeta(dec31, 24, '2026-12-15'), 'Rest day · day 21 of 24');
  assert.equal(findNextPlayingDay(schedule.days, '2026-12-31')?.date, '2027-01-01');
});

test('resolves initial day with deep-link override and tournament clamping', () => {
  assert.equal(resolveInitialDay(schedule.days, '2026-12-15'), '2026-12-15');
  assert.equal(resolveInitialDay(schedule.days, '2026-12-15', '2027-01-03'), '2027-01-03');
  assert.equal(resolveInitialDay(schedule.days, '2026-12-01'), '2026-12-11');
  assert.equal(resolveInitialDay(schedule.days, '2027-02-01'), '2027-01-03');
});
