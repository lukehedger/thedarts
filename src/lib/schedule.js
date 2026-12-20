const WEEKDAYS_SHORT = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function parseIsoDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function getLocalDateKey(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDayHeading(dateStr) {
  const date = parseIsoDate(dateStr);
  const weekday = WEEKDAYS_LONG[date.getUTCDay()];
  const day = date.getUTCDate();
  const month = MONTHS_LONG[date.getUTCMonth()];
  return `${weekday} ${day} ${month}`;
}

export function getPillMeta(dateStr) {
  const date = parseIsoDate(dateStr);
  return {
    weekday: WEEKDAYS_SHORT[date.getUTCDay()],
    dayOfMonth: String(date.getUTCDate()),
    monthShort: MONTHS_SHORT[date.getUTCMonth()],
    monthIndex: date.getUTCMonth(),
  };
}

export function formatSessionTime(startsAt, timeZone) {
  const date = new Date(startsAt);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }
  const options = {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  if (timeZone) {
    options.timeZone = timeZone;
  }
  return new Intl.DateTimeFormat('en-GB', options).format(date);
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function getMatchWinner(match) {
  if (!match || match.status !== 'final') return null;
  const homeSets = match.home?.sets;
  const awaySets = match.away?.sets;
  if (typeof homeSets !== 'number' || typeof awaySets !== 'number') return null;
  if (homeSets > awaySets) return 'home';
  if (awaySets > homeSets) return 'away';
  return null;
}

export function getPendingMatches(days, roundCode) {
  return days
    .filter((day) => day.roundCode === roundCode)
    .flatMap((day) => day.sessions.flatMap((session) => session.matches))
    .filter((match) => match.sessionPending);
}

export function getSessionState(session) {
  const matches = session.matches ?? [];
  if (matches.length === 0) return 'scheduled';

  const hasLive = matches.some((m) => m.status === 'live');
  if (hasLive) return 'live';

  const finalCount = matches.filter((m) => m.status === 'final').length;
  if (finalCount === matches.length) return 'final';
  if (finalCount > 0) return 'partial';

  return 'scheduled';
}

export function findNextUpSessionId(days, now = new Date()) {
  const nowMs = now.getTime();
  let firstFutureNotFinal = null;
  let firstNotFinal = null;

  for (const day of days) {
    for (const session of day.sessions ?? []) {
      const state = getSessionState(session);
      if (state === 'live') {
        return null;
      }
      if (state === 'final') {
        continue;
      }
      const startMs = Date.parse(session.startsAt);
      if (!firstNotFinal) {
        firstNotFinal = session.id;
      }
      if (!Number.isNaN(startMs) && startMs >= nowMs) {
        firstFutureNotFinal = session.id;
        return firstFutureNotFinal;
      }
    }
  }

  return firstFutureNotFinal ?? firstNotFinal;
}

export function getSessionBadge(session, nextUpSessionId) {
  const state = getSessionState(session);
  if (state === 'live') {
    return { label: 'LIVE', variant: 'live' };
  }
  if (state === 'final') {
    return { label: 'FINAL RESULTS', variant: 'final' };
  }
  if (session.id === nextUpSessionId) {
    return { label: 'NEXT UP', variant: 'next-up' };
  }
  return null;
}

export function formatSessionMeta(session) {
  const count = (session.matches ?? []).length;
  const parts = [session.roundName, pluralize(count, 'match', 'matches')];
  if (session.bestOfSets) {
    parts.push(`Best of ${session.bestOfSets} sets`);
  }
  return parts.join(' · ');
}

export function formatDayMeta(day, totalDays, todayKey) {
  if (day.rest) {
    const parts = ['Rest day', `day ${day.dayNumber} of ${totalDays}`];
    if (day.date === todayKey) parts.push('today');
    return parts.join(' · ');
  }

  const sessions = day.sessions ?? [];
  const matches = sessions.flatMap((s) => s.matches ?? []);
  const totalMatches = matches.length;
  const finalMatches = matches.filter((m) => m.status === 'final').length;
  const liveMatches = matches.filter((m) => m.status === 'live').length;

  const parts = [
    `${pluralize(totalMatches, 'match', 'matches')} in ${pluralize(sessions.length, 'session', 'sessions')}`,
    `day ${day.dayNumber} of ${totalDays}`,
  ];

  if (day.date === todayKey) {
    parts.push('today');
  } else if (liveMatches > 0) {
    parts.push('live');
  } else if (totalMatches > 0 && finalMatches === totalMatches) {
    parts.push('all results in');
  } else if (finalMatches > 0) {
    parts.push(`${finalMatches} of ${totalMatches} results in`);
  }

  return parts.join(' · ');
}

export function resolveInitialDay(days, todayKey, requestedDate = null) {
  if (requestedDate && days.some((d) => d.date === requestedDate)) {
    return requestedDate;
  }
  if (days.some((d) => d.date === todayKey)) {
    return todayKey;
  }
  if (days.length === 0) return null;
  if (todayKey < days[0].date) return days[0].date;
  if (todayKey > days[days.length - 1].date) return days[days.length - 1].date;
  return days[0].date;
}

export function getTodayTarget(days, todayKey) {
  if (days.some((d) => d.date === todayKey)) {
    return todayKey;
  }
  return null;
}

export function findNextPlayingDay(days, currentDate) {
  return days.find((d) => d.date > currentDate && !d.rest) ?? null;
}
