import { getPendingMatches } from './schedule.js';

const ROUND_CODE_MAP = [
  [/^final$|the\s+final/i, 'Final', 'Final', 13],
  [/semi/i, 'SF', 'Semi-Finals', 11],
  [/quarter/i, 'QF', 'Quarter-Finals', 9],
  [/round[\s_-]*4|fourth|last[\s_-]*16|^r4$/i, 'R4', 'Round 4', 7],
  [/round[\s_-]*3|third|last[\s_-]*32|^r3$/i, 'R3', 'Round 3', 7],
  [/round[\s_-]*2|second|last[\s_-]*64|^r2$/i, 'R2', 'Round 2', 5],
  [/round[\s_-]*1|first|last[\s_-]*96|^r1$/i, 'R1', 'Round 1', 5],
];

function parseNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const SPECIAL_CHAR_MAP = {
  ł: 'l',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  þ: 'th',
};

const GIVEN_NAME_GROUPS = [
  ['rob', 'robbie', 'robby', 'bob', 'bobby', 'robert'],
  ['dave', 'davy', 'davey', 'david', 'dawid'],
  ['mike', 'mikey', 'mick', 'micky', 'mickey', 'michael', 'micheal'],
  ['chris', 'christopher', 'kristopher'],
  ['jim', 'jimmy', 'jamie', 'james'],
  ['cam', 'cameron'],
  ['tom', 'tommy', 'thomas'],
  ['dan', 'danny', 'daniel'],
  ['matt', 'matty', 'matthew'],
  ['joe', 'joey', 'joseph', 'josef'],
  ['josh', 'joshua'],
  ['jon', 'jonny', 'johnny', 'john', 'jonathan', 'johnathan'],
  ['greg', 'gregory'],
  ['steve', 'stevie', 'stephen', 'steven'],
  ['rich', 'richie', 'ritchie', 'rick', 'ricky', 'richard'],
  ['ben', 'benny', 'benjamin'],
  ['alex', 'alexander', 'aleksander', 'aleksandr'],
  ['will', 'willie', 'willy', 'bill', 'billy', 'william'],
  ['fred', 'freddie', 'freddy', 'frederick', 'frederik'],
  ['andy', 'andrew'],
  ['pete', 'peter'],
  ['nick', 'nicky', 'nico', 'niko', 'nicholas', 'nicolas', 'nikolas'],
  ['tony', 'anthony', 'antony'],
  ['sam', 'sammy', 'samuel'],
  ['pat', 'paddy', 'patrick'],
  ['ed', 'eddie', 'eddy', 'ted', 'teddy', 'edward'],
  ['max', 'maximilian'],
  ['jeff', 'jeffrey', 'geoff', 'geoffrey'],
  ['brad', 'bradley'],
  ['gabe', 'gabriel'],
  ['ray', 'raymond'],
  ['charlie', 'chas', 'chuck', 'charles'],
  ['mal', 'malcolm'],
  ['lukas', 'lucas'],
  ['ken', 'kenny', 'kenneth'],
  ['phil', 'phill', 'philip', 'phillip'],
  ['tim', 'timmy', 'timothy'],
  ['ron', 'ronnie', 'ronny', 'ronald'],
  ['don', 'donnie', 'donny', 'donald'],
  ['gary', 'garry'],
  ['alan', 'allan', 'allen'],
  ['daryl', 'darryl'],
  ['vicky', 'vicki', 'victoria'],
  ['rudie', 'rudy', 'rudolf'],
  ['nath', 'nate', 'nathan', 'nathaniel'],
  ['seb', 'sebastian'],
  ['cal', 'callan'],
  ['wes', 'wessel', 'wesley'],
  ['harry', 'harold'],
  ['marty', 'martin'],
  ['bernie', 'bernard'],
  ['daz', 'darren'],
  ['gezzy', 'gerwyn'],
  ['si', 'simon'],
  ['stu', 'stuart'],
  ['terry', 'terence', 'terrence'],
  ['vince', 'vincent'],
  ['jermain', 'jermaine'],
];

const GIVEN_NAME_CANONICAL = new Map();
for (const group of GIVEN_NAME_GROUPS) {
  const canonical = group[group.length - 1];
  for (const variant of group) {
    GIVEN_NAME_CANONICAL.set(variant, canonical);
  }
}

export function normalizePlayerKey(name) {
  if (!name || typeof name !== 'string') return '';
  return name
    .toLowerCase()
    .replace(/[łøđðßæœþ]/g, (ch) => SPECIAL_CHAR_MAP[ch] || ch)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function areEquivalentFirstNames(firstA, firstB) {
  if (firstA === firstB) return true;
  const canonA = GIVEN_NAME_CANONICAL.get(firstA) ?? firstA;
  const canonB = GIVEN_NAME_CANONICAL.get(firstB) ?? firstB;
  if (canonA === canonB) return true;
  const [short, long] = firstA.length <= firstB.length ? [firstA, firstB] : [firstB, firstA];
  if (short.length >= 3 && long.startsWith(short)) return true;
  if (short.length === 1 && long.startsWith(short)) return true;
  return false;
}

function isTokenSuffix(shorter, longer) {
  if (shorter.length === 0 || shorter.length >= longer.length) return false;
  const offset = longer.length - shorter.length;
  for (let i = 0; i < shorter.length; i++) {
    if (shorter[i] !== longer[offset + i]) return false;
  }
  return true;
}

export function areSamePlayer(nameA, nameB) {
  const keyA = normalizePlayerKey(nameA);
  const keyB = normalizePlayerKey(nameB);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;

  const tokensA = keyA.split(' ');
  const tokensB = keyB.split(' ');
  if (tokensA.length < 2 || tokensB.length < 2) return false;

  if (
    tokensA.length === tokensB.length &&
    [...tokensA].sort().join(' ') === [...tokensB].sort().join(' ')
  ) {
    return true;
  }

  const restA = tokensA.slice(1);
  const restB = tokensB.slice(1);
  const surnameA = restA.join(' ');
  const surnameB = restB.join(' ');
  const sameSurname =
    surnameA === surnameB ||
    surnameA.replace(/ /g, '') === surnameB.replace(/ /g, '') ||
    (tokensA[tokensA.length - 1] === tokensB[tokensB.length - 1] &&
      (isTokenSuffix(restA, restB) || isTokenSuffix(restB, restA)));

  if (!sameSurname) return false;
  return areEquivalentFirstNames(tokensA[0], tokensB[0]);
}

export function isWorldDartsChampionshipEvent(event, targetEventId = null) {
  if (!event || typeof event !== 'object') return false;
  if (targetEventId && event.event_id && event.event_id === targetEventId) {
    return true;
  }

  const name = String(event.name ?? '').toLowerCase();
  const organiser = String(event.organiser ?? '').toLowerCase();
  const tier = String(event.tier ?? '').toLowerCase();

  if (!name.includes('world') || !name.includes('championship')) {
    return false;
  }

  if (/\b(jdc|wdf|bdo|boys|girls|youth|junior|women|ladies|seniors|wheelchair|paradarts|cup)\b/.test(name)) {
    return false;
  }

  if (['wdf', 'bdo', 'jdc'].includes(organiser)) {
    return false;
  }

  if (['junior', 'youth', 'women', 'wdf_platinum'].includes(tier)) {
    return false;
  }

  if (organiser === 'pdc' || name.includes('pdc') || name.includes('world darts championship')) {
    return true;
  }

  // Fallback for "World Championship" events with major/premier tier in Dec-Jan
  return tier === 'major' || tier === 'majors' || tier === 'premier' || tier === 'pdc_major' || tier === 'televised';
}

export function findWorldChampionshipEvent(calendarItems = []) {
  if (!Array.isArray(calendarItems)) return null;
  return calendarItems.find((item) => isWorldDartsChampionshipEvent(item)) ?? null;
}

function normalizeStatus(rawStatus, homeSets, awaySets, homeName, awayName) {
  const s = String(rawStatus ?? '').toLowerCase().trim();
  if (['final', 'finished', 'completed', 'complete', 'ended', 'ft', 'walkover', 'retired'].includes(s)) {
    return 'final';
  }
  if (['live', 'in_progress', 'inprogress', 'playing', 'ongoing', 'active'].includes(s)) {
    return 'live';
  }
  if (typeof homeSets === 'number' && typeof awaySets === 'number') {
    return 'final';
  }
  if (!homeName && !awayName) {
    return 'tbd';
  }
  return 'scheduled';
}

function extractPlayerFromObject(candidate, fallbackRaw, side) {
  if (typeof candidate === 'string') {
    const sets = parseNumberOrNull(
      fallbackRaw?.[`${side}_sets`] ??
      fallbackRaw?.[`${side}Sets`] ??
      fallbackRaw?.[`${side}_score`] ??
      fallbackRaw?.[`${side}Score`] ??
      fallbackRaw?.score?.[side]
    );
    const seed = parseNumberOrNull(fallbackRaw?.[`${side}_seed`] ?? fallbackRaw?.[`${side}Seed`]);
    return {
      name: candidate.trim() || null,
      seed,
      sets,
    };
  }

  const nameRaw =
    candidate?.name ??
    candidate?.full_name ??
    candidate?.fullName ??
    (candidate?.first_name && candidate?.last_name
      ? `${candidate.first_name} ${candidate.last_name}`
      : null);

  const name = typeof nameRaw === 'string' && nameRaw.trim() && !/^tbd$/i.test(nameRaw.trim())
    ? nameRaw.trim()
    : null;

  const seed = parseNumberOrNull(
    candidate?.seed ??
    candidate?.seeding ??
    fallbackRaw?.[`${side}_seed`] ??
    fallbackRaw?.[`${side}Seed`]
  );

  const sets = parseNumberOrNull(
    candidate?.sets ??
    candidate?.score?.sets ??
    candidate?.score ??
    fallbackRaw?.[`${side}_sets`] ??
    fallbackRaw?.[`${side}Sets`] ??
    fallbackRaw?.[`${side}_score`] ??
    fallbackRaw?.[`${side}Score`] ??
    fallbackRaw?.score?.[side]
  );

  return { name, seed, sets };
}

function extractPlayers(raw) {
  // DartsAPI v1 /v1/results and /v1/results/yesterday shape: { winner, loser }
  if (raw?.winner && raw?.loser) {
    return {
      home: extractPlayerFromObject(raw.winner, raw, 'winner'),
      away: extractPlayerFromObject(raw.loser, raw, 'loser'),
      fromWinnerLoser: true,
    };
  }

  // DartsAPI v1 /v1/fixtures and /v1/live shape or generic home/away shapes
  const homeCandidate =
    raw?.home ??
    raw?.home_player ??
    raw?.homePlayer ??
    raw?.player_a ??
    raw?.player1 ??
    raw?.player_1 ??
    raw?.players?.[0];

  const awayCandidate =
    raw?.away ??
    raw?.away_player ??
    raw?.awayPlayer ??
    raw?.player_b ??
    raw?.player2 ??
    raw?.player_2 ??
    raw?.players?.[1];

  const home = extractPlayerFromObject(homeCandidate, raw, 'home');
  const away = extractPlayerFromObject(awayCandidate, raw, 'away');

  // Handle array-based scores like scores: [3, 1]
  if (home.sets === null && Array.isArray(raw?.scores)) {
    home.sets = parseNumberOrNull(raw.scores[0]);
  }
  if (away.sets === null && Array.isArray(raw?.scores)) {
    away.sets = parseNumberOrNull(raw.scores[1]);
  }

  return { home, away, fromWinnerLoser: false };
}

function extractIsoTimestamp(raw) {
  const value =
    raw?.startsAt ??
    raw?.starts_at ??
    raw?.started_at ??
    raw?.start_time ??
    raw?.startTime ??
    raw?.scheduled_at ??
    raw?.scheduledAt ??
    raw?.date_time ??
    raw?.datetime;

  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function extractDateKey(raw, isoTimestamp) {
  const explicitDate = raw?.played_on ?? raw?.date ?? raw?.event?.date;
  if (typeof explicitDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(explicitDate)) {
    return explicitDate.slice(0, 10);
  }
  if (isoTimestamp) {
    return isoTimestamp.slice(0, 10);
  }
  return null;
}

function inferPeriod(raw, isoTimestamp) {
  const explicit = String(raw?.session ?? raw?.period ?? raw?.session_type ?? '').toLowerCase();
  if (explicit.includes('afternoon')) return 'afternoon';
  if (explicit.includes('evening') || explicit.includes('night')) return 'evening';
  if (isoTimestamp) {
    const hour = new Date(isoTimestamp).getUTCHours();
    // Afternoon starts ~12:30 UTC (can overrun past 17:00); evening starts ~19:00 UTC (can run past midnight)
    return hour >= 10 && hour < 18 ? 'afternoon' : 'evening';
  }
  return null;
}

function inferRound(raw) {
  const label = String(raw?.roundName ?? raw?.round_name ?? raw?.round?.name ?? raw?.round ?? '').trim();
  for (const [pattern, code, name, bestOfSets] of ROUND_CODE_MAP) {
    if (pattern.test(label)) {
      return {
        roundCode: code,
        roundName: name,
        bestOfSets: parseNumberOrNull(raw?.bestOfSets ?? raw?.best_of_sets ?? raw?.best_of) ?? bestOfSets,
      };
    }
  }
  return {
    roundCode: null,
    roundName: label || null,
    bestOfSets: parseNumberOrNull(raw?.bestOfSets ?? raw?.best_of_sets ?? raw?.best_of),
  };
}

export function extractMatchList(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const key of ['matches', 'fixtures', 'events', 'games', 'data', 'results']) {
    if (Array.isArray(payload[key])) return payload[key];
    if (payload[key] && typeof payload[key] === 'object') {
      for (const nested of ['matches', 'fixtures', 'events', 'items']) {
        if (Array.isArray(payload[key][nested])) return payload[key][nested];
      }
    }
  }
  return [];
}

export function normalizeDartsApiMatch(raw, index = 0) {
  const startsAt = extractIsoTimestamp(raw);
  const dateKey = extractDateKey(raw, startsAt);
  const { home, away, fromWinnerLoser } = extractPlayers(raw);
  const status = normalizeStatus(
    raw?.result_status ?? raw?.status ?? raw?.state,
    home.sets,
    away.sets,
    home.name,
    away.name
  );
  const period = inferPeriod(raw, startsAt);
  const round = inferRound(raw);
  const order = parseNumberOrNull(raw?.order ?? raw?.match_order ?? raw?.session_order);

  return {
    matchId: raw?.match_id ?? raw?.id ?? null,
    dateKey,
    startsAt,
    period,
    roundCode: round.roundCode,
    roundName: round.roundName,
    bestOfSets: round.bestOfSets,
    fromWinnerLoser,
    sortIndex: order ?? index + 1,
    match: {
      order: order ?? index + 1,
      status,
      home,
      away,
    },
  };
}

function lastToken(name) {
  const key = normalizePlayerKey(name);
  if (!key) return '';
  const parts = key.split(' ');
  return parts[parts.length - 1];
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function areSimilarOpponent(nameA, nameB) {
  if (areSamePlayer(nameA, nameB)) return true;
  const lastA = lastToken(nameA);
  const lastB = lastToken(nameB);
  if (!lastA || !lastB) return false;
  if (lastA === lastB) return true;
  const minLen = Math.min(lastA.length, lastB.length);
  if (minLen >= 4) {
    const maxDist = minLen >= 6 ? 2 : 1;
    if (levenshtein(lastA, lastB) <= maxDist) return true;
  }
  return false;
}

function hasSameFinalScore(existing, incoming, direction) {
  if (existing?.status !== 'final' || incoming?.status !== 'final') return false;
  const srcHome = direction === 'swapped' ? incoming.away : incoming.home;
  const srcAway = direction === 'swapped' ? incoming.home : incoming.away;
  return (
    typeof existing.home?.sets === 'number' &&
    typeof existing.away?.sets === 'number' &&
    existing.home.sets === srcHome?.sets &&
    existing.away.sets === srcAway?.sets
  );
}

function samePair(existingMatch, incomingMatch) {
  const eHome = existingMatch?.home?.name;
  const eAway = existingMatch?.away?.name;
  const iHome = incomingMatch?.home?.name;
  const iAway = incomingMatch?.away?.name;

  if (!eHome || !eAway || !iHome || !iAway) return null;
  if (areSamePlayer(eHome, iHome) && areSamePlayer(eAway, iAway)) return 'direct';
  if (areSamePlayer(eHome, iAway) && areSamePlayer(eAway, iHome)) return 'swapped';
  return null;
}

function samePairLoose(existingMatch, incomingMatch) {
  const eHome = existingMatch?.home?.name;
  const eAway = existingMatch?.away?.name;
  const iHome = incomingMatch?.home?.name;
  const iAway = incomingMatch?.away?.name;

  if (!eHome || !eAway || !iHome || !iAway) return null;

  if (
    (areSamePlayer(eHome, iHome) && areSimilarOpponent(eAway, iAway)) ||
    (areSamePlayer(eAway, iAway) && areSimilarOpponent(eHome, iHome)) ||
    (hasSameFinalScore(existingMatch, incomingMatch, 'direct') &&
      (areSamePlayer(eHome, iHome) || areSamePlayer(eAway, iAway)))
  ) {
    return 'direct';
  }

  if (
    (areSamePlayer(eHome, iAway) && areSimilarOpponent(eAway, iHome)) ||
    (areSamePlayer(eAway, iHome) && areSimilarOpponent(eHome, iAway)) ||
    (hasSameFinalScore(existingMatch, incomingMatch, 'swapped') &&
      (areSamePlayer(eHome, iAway) || areSamePlayer(eAway, iHome)))
  ) {
    return 'swapped';
  }

  const eHomeLast = lastToken(eHome);
  const eAwayLast = lastToken(eAway);
  const iHomeLast = lastToken(iHome);
  const iAwayLast = lastToken(iAway);
  if (eHomeLast.length >= 4 && eAwayLast.length >= 4) {
    if (eHomeLast === iHomeLast && eAwayLast === iAwayLast) return 'direct';
    if (eHomeLast === iAwayLast && eAwayLast === iHomeLast) return 'swapped';
  }

  return null;
}

function findMatchingMatchInDay(day, incomingMatch) {
  for (const session of day.sessions ?? []) {
    for (let i = 0; i < session.matches.length; i++) {
      const direction = samePair(session.matches[i], incomingMatch);
      if (direction) return { session, index: i, direction };
    }
  }
  for (const session of day.sessions ?? []) {
    for (let i = 0; i < session.matches.length; i++) {
      const direction = samePairLoose(session.matches[i], incomingMatch);
      if (direction) return { session, index: i, direction };
    }
  }
  return null;
}

function findMatchingMatchInAdjacentDays(days, dayIndex, incomingMatch) {
  for (const offset of [-1, 1]) {
    const adjacent = days[dayIndex + offset];
    if (!adjacent || adjacent.rest) continue;
    for (const session of adjacent.sessions ?? []) {
      for (let i = 0; i < session.matches.length; i++) {
        const direction = samePair(session.matches[i], incomingMatch);
        if (direction) return { session, index: i, direction };
      }
    }
  }
  return null;
}

function dayContainsPlayer(day, playerName) {
  if (!playerName) return false;
  for (const session of day.sessions ?? []) {
    for (const match of session.matches ?? []) {
      if (areSamePlayer(match.home?.name, playerName) || areSamePlayer(match.away?.name, playerName)) {
        return true;
      }
    }
  }
  return false;
}

function applyMatchUpdate(existing, incoming, direction) {
  const srcHome = direction === 'swapped' ? incoming.away : incoming.home;
  const srcAway = direction === 'swapped' ? incoming.home : incoming.away;

  // Never downgrade a final match back to live/scheduled/tbd.
  const keepExistingFinal = existing.status === 'final' && incoming.status !== 'final';
  const status = keepExistingFinal ? 'final' : incoming.status;

  return {
    order: existing.order,
    status,
    home: {
      name: existing.home?.name || srcHome.name,
      seed: existing.home?.seed ?? srcHome.seed ?? null,
      sets: keepExistingFinal
        ? (existing.home?.sets ?? srcHome.sets ?? null)
        : (srcHome.sets ?? existing.home?.sets ?? null),
    },
    away: {
      name: existing.away?.name || srcAway.name,
      seed: existing.away?.seed ?? srcAway.seed ?? null,
      sets: keepExistingFinal
        ? (existing.away?.sets ?? srcAway.sets ?? null)
        : (srcAway.sets ?? existing.away?.sets ?? null),
    },
  };
}

function placePendingMatch(days, day, item) {
  const session = day.sessions.find((s) =>
    (!item.period || s.period === item.period) && s.matches.some((m) => m.sessionPending)
  );
  if (!session) return false;

  const pending = getPendingMatches(days, day.roundCode);
  const hit = findMatchingMatchInDay({ sessions: [{ matches: pending }] }, item.match);
  if (!hit) return false;

  // Draw order is not play order. Keep the displaced pairing available for the next sync.
  const index = session.matches.findIndex((m) => m.sessionPending);
  const slot = session.matches[index];
  const fixture = pending[hit.index];
  const updated = applyMatchUpdate(fixture, item.match, hit.direction);
  fixture.home = slot.home;
  fixture.away = slot.away;
  session.matches[index] = { ...updated, order: slot.order };
  return true;
}

const STATUS_PRIORITY = { final: 3, live: 2, scheduled: 1, tbd: 0 };

function deduplicateIncomingByMatchId(items) {
  const byId = new Map();
  const result = [];
  for (const item of items) {
    if (!item.matchId) {
      result.push(item);
      continue;
    }
    const existingIdx = byId.get(item.matchId);
    if (existingIdx === undefined) {
      byId.set(item.matchId, result.length);
      result.push(item);
      continue;
    }
    const existing = result[existingIdx];
    const incomingRank = STATUS_PRIORITY[item.match.status] ?? 0;
    const existingRank = STATUS_PRIORITY[existing.match.status] ?? 0;
    if (incomingRank > existingRank) {
      result[existingIdx] = item;
    }
  }
  return result;
}

export function mergeDartsApiResults(
  baseSchedule,
  apiPayload,
  syncedAt = new Date().toISOString(),
  { filterWorldChampionship = false, targetEventId = null, seedByPlayer = null } = {}
) {
  const cloned = structuredClone(baseSchedule);
  const allRawMatches = extractMatchList(apiPayload);
  const rawMatches = filterWorldChampionship
    ? allRawMatches.filter((m) => isWorldDartsChampionshipEvent(m?.event, targetEventId))
    : allRawMatches;

  if (rawMatches.length === 0) {
    cloned.lastSyncedAt = syncedAt;
    return cloned;
  }

  const byDay = new Map();
  rawMatches.forEach((raw, idx) => {
    const normalized = normalizeDartsApiMatch(raw, idx);
    if (!normalized.dateKey) return;
    if (!normalized.match.home.name && !normalized.match.away.name) return;

    if (seedByPlayer) {
      const hSeed = seedByPlayer.get(normalizePlayerKey(normalized.match.home.name));
      const aSeed = seedByPlayer.get(normalizePlayerKey(normalized.match.away.name));
      if (normalized.match.home.seed === null && typeof hSeed === 'number') {
        normalized.match.home.seed = hSeed;
      }
      if (normalized.match.away.seed === null && typeof aSeed === 'number') {
        normalized.match.away.seed = aSeed;
      }
    }

    if (!byDay.has(normalized.dateKey)) {
      byDay.set(normalized.dateKey, []);
    }
    byDay.get(normalized.dateKey).push(normalized);
  });

  for (let dayIdx = 0; dayIdx < cloned.days.length; dayIdx++) {
    const day = cloned.days[dayIdx];
    if (day.rest) continue;
    const rawDayIncoming = byDay.get(day.date);
    if (!rawDayIncoming || rawDayIncoming.length === 0) continue;

    const dayIncoming = deduplicateIncomingByMatchId(rawDayIncoming);

    // Sort chronologically when timestamps exist, otherwise preserve explicit order.
    dayIncoming.sort((a, b) => {
      if (a.startsAt && b.startsAt && a.startsAt !== b.startsAt) {
        return a.startsAt.localeCompare(b.startsAt);
      }
      return a.sortIndex - b.sortIndex;
    });

    const unmatched = [];

    // Pass 1: match incoming records against existing named fixtures in any session of this day.
    for (const item of dayIncoming) {
      if (placePendingMatch(cloned.days, day, item)) continue;
      const hit = findMatchingMatchInDay(day, item.match);
      if (hit) {
        hit.session.matches[hit.index] = applyMatchUpdate(
          hit.session.matches[hit.index],
          item.match,
          hit.direction
        );
      } else {
        unmatched.push(item);
      }
    }

    // Pass 2: fill TBD slots (or append) in the inferred session for unmatched records,
    // re-checking against already-placed matches to prevent duplicate entries.
    for (const item of unmatched) {
      const sameDayHit = findMatchingMatchInDay(day, item.match);
      if (sameDayHit) {
        sameDayHit.session.matches[sameDayHit.index] = applyMatchUpdate(
          sameDayHit.session.matches[sameDayHit.index],
          item.match,
          sameDayHit.direction
        );
        continue;
      }

      const adjacentHit = findMatchingMatchInAdjacentDays(cloned.days, dayIdx, item.match);
      if (adjacentHit) {
        adjacentHit.session.matches[adjacentHit.index] = applyMatchUpdate(
          adjacentHit.session.matches[adjacentHit.index],
          item.match,
          adjacentHit.direction
        );
        continue;
      }

      const preferredSession = item.period
        ? day.sessions.find((s) => s.period === item.period)
        : null;
      const anyTbdSession = day.sessions.find((s) => s.matches.some((m) => m.status === 'tbd'));

      const targetSession =
        (preferredSession?.matches.some((m) => m.status === 'tbd') ? preferredSession : null) ??
        anyTbdSession ??
        preferredSession ??
        day.sessions[0];

      if (!targetSession) continue;

      const tbdIndex = targetSession.matches.findIndex((m) => m.status === 'tbd');
      if (tbdIndex !== -1) {
        targetSession.matches[tbdIndex] = {
          ...item.match,
          order: targetSession.matches[tbdIndex].order,
        };
      } else if (
        !dayContainsPlayer(day, item.match.home?.name) &&
        !dayContainsPlayer(day, item.match.away?.name)
      ) {
        targetSession.matches.push({
          ...item.match,
          order: targetSession.matches.length + 1,
        });
      }
    }
  }

  cloned.lastSyncedAt = syncedAt;
  cloned.source = 'dartsapi';
  return cloned;
}
