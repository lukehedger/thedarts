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

export function normalizePlayerKey(name) {
  if (!name || typeof name !== 'string') return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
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
    // Afternoon starts ~12:30 UTC (finishes ~16:30); evening starts ~19:00 UTC (can run past midnight)
    return hour >= 10 && hour < 17 ? 'afternoon' : 'evening';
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

function samePair(existingMatch, incomingMatch) {
  const eHome = normalizePlayerKey(existingMatch.home?.name);
  const eAway = normalizePlayerKey(existingMatch.away?.name);
  const iHome = normalizePlayerKey(incomingMatch.home?.name);
  const iAway = normalizePlayerKey(incomingMatch.away?.name);

  if (!eHome || !eAway || !iHome || !iAway) return null;
  if (eHome === iHome && eAway === iAway) return 'direct';
  if (eHome === iAway && eAway === iHome) return 'swapped';
  return null;
}

function applyMatchUpdate(existing, incoming, direction) {
  const srcHome = direction === 'swapped' ? incoming.away : incoming.home;
  const srcAway = direction === 'swapped' ? incoming.home : incoming.away;

  // Never downgrade a final match back to scheduled/tbd.
  const status =
    existing.status === 'final' && incoming.status !== 'final'
      ? 'final'
      : incoming.status;

  return {
    order: existing.order,
    status,
    home: {
      name: existing.home?.name || srcHome.name,
      seed: existing.home?.seed ?? srcHome.seed ?? null,
      sets: srcHome.sets ?? existing.home?.sets ?? null,
    },
    away: {
      name: existing.away?.name || srcAway.name,
      seed: existing.away?.seed ?? srcAway.seed ?? null,
      sets: srcAway.sets ?? existing.away?.sets ?? null,
    },
  };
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

  for (const day of cloned.days) {
    if (day.rest) continue;
    const dayIncoming = byDay.get(day.date);
    if (!dayIncoming || dayIncoming.length === 0) continue;

    // Sort chronologically when timestamps exist, otherwise preserve explicit order.
    dayIncoming.sort((a, b) => {
      if (a.startsAt && b.startsAt && a.startsAt !== b.startsAt) {
        return a.startsAt.localeCompare(b.startsAt);
      }
      return a.sortIndex - b.sortIndex;
    });

    const unmatched = [];

    // Pass 1: match incoming records directly against existing named fixtures in any session of this day.
    for (const item of dayIncoming) {
      let matched = false;
      for (const session of day.sessions) {
        for (let i = 0; i < session.matches.length; i++) {
          const direction = samePair(session.matches[i], item.match);
          if (direction) {
            session.matches[i] = applyMatchUpdate(session.matches[i], item.match, direction);
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
      if (!matched) {
        unmatched.push(item);
      }
    }

    // Pass 2: fill TBD slots (or append) in the inferred session for unmatched records.
    for (const item of unmatched) {
      let targetSession = item.period
        ? day.sessions.find((s) => s.period === item.period)
        : null;

      if (!targetSession) {
        targetSession =
          day.sessions.find((s) => s.matches.some((m) => m.status === 'tbd')) ??
          day.sessions[0];
      }
      if (!targetSession) continue;

      const tbdIndex = targetSession.matches.findIndex((m) => m.status === 'tbd');
      if (tbdIndex !== -1) {
        targetSession.matches[tbdIndex] = {
          ...item.match,
          order: targetSession.matches[tbdIndex].order,
        };
      } else {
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
