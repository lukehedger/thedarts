const ROUND_CODE_MAP = [
  [/final$/i, 'Final', 'Final', 13],
  [/semi/i, 'SF', 'Semi-Finals', 11],
  [/quarter/i, 'QF', 'Quarter-Finals', 9],
  [/round\s*4|fourth|last\s*16|r4/i, 'R4', 'Round 4', 7],
  [/round\s*3|third|last\s*32|r3/i, 'R3', 'Round 3', 7],
  [/round\s*2|second|last\s*64|r2/i, 'R2', 'Round 2', 5],
  [/round\s*1|first|last\s*96|r1/i, 'R1', 'Round 1', 5],
];

function parseNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeStatus(rawStatus, homeSets, awaySets, homeName, awayName) {
  const s = String(rawStatus ?? '').toLowerCase().trim();
  if (['final', 'finished', 'completed', 'complete', 'ended', 'ft'].includes(s)) {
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

function extractPlayer(raw, side) {
  const candidate =
    raw?.[side] ??
    raw?.[`${side}_player`] ??
    raw?.[`${side}Player`] ??
    (side === 'home' ? raw?.player1 ?? raw?.player_1 ?? raw?.players?.[0] : raw?.player2 ?? raw?.player_2 ?? raw?.players?.[1]);

  if (typeof candidate === 'string') {
    const sets = parseNumberOrNull(
      raw?.[`${side}_sets`] ??
      raw?.[`${side}Sets`] ??
      raw?.[`${side}_score`] ??
      raw?.[`${side}Score`] ??
      raw?.score?.[side]
    );
    const seed = parseNumberOrNull(raw?.[`${side}_seed`] ?? raw?.[`${side}Seed`]);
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
    raw?.[`${side}_seed`] ??
    raw?.[`${side}Seed`]
  );

  const sets = parseNumberOrNull(
    candidate?.sets ??
    candidate?.score?.sets ??
    candidate?.score ??
    raw?.[`${side}_sets`] ??
    raw?.[`${side}Sets`] ??
    raw?.[`${side}_score`] ??
    raw?.[`${side}Score`] ??
    raw?.score?.[side]
  );

  return { name, seed, sets };
}

function extractIsoTimestamp(raw) {
  const value =
    raw?.startsAt ??
    raw?.starts_at ??
    raw?.start_time ??
    raw?.startTime ??
    raw?.scheduled_at ??
    raw?.scheduledAt ??
    raw?.date_time ??
    raw?.datetime ??
    raw?.date;

  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function inferPeriod(raw, isoTimestamp) {
  const explicit = String(raw?.session ?? raw?.period ?? raw?.session_type ?? '').toLowerCase();
  if (explicit.includes('afternoon')) return 'afternoon';
  if (explicit.includes('evening') || explicit.includes('night')) return 'evening';
  if (isoTimestamp) {
    const hour = new Date(isoTimestamp).getUTCHours();
    return hour < 17 ? 'afternoon' : 'evening';
  }
  return 'evening';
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
  const dateKey = startsAt ? startsAt.slice(0, 10) : (raw?.date ? String(raw.date).slice(0, 10) : null);
  const home = extractPlayer(raw, 'home');
  const away = extractPlayer(raw, 'away');
  const status = normalizeStatus(raw?.status ?? raw?.state, home.sets, away.sets, home.name, away.name);
  const period = inferPeriod(raw, startsAt);
  const round = inferRound(raw);
  const order = parseNumberOrNull(raw?.order ?? raw?.match_order ?? raw?.session_order) ?? index + 1;

  return {
    dateKey,
    startsAt,
    period,
    roundCode: round.roundCode,
    roundName: round.roundName,
    bestOfSets: round.bestOfSets,
    match: {
      order,
      status,
      home,
      away,
    },
  };
}

export function mergeDartsApiResults(baseSchedule, apiPayload, syncedAt = new Date().toISOString()) {
  const cloned = structuredClone(baseSchedule);
  const rawMatches = extractMatchList(apiPayload);
  if (rawMatches.length === 0) {
    cloned.lastSyncedAt = syncedAt;
    return cloned;
  }

  const grouped = new Map();
  rawMatches.forEach((raw, idx) => {
    const normalized = normalizeDartsApiMatch(raw, idx);
    if (!normalized.dateKey) return;
    const key = `${normalized.dateKey}:${normalized.period}`;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key).push(normalized);
  });

  for (const day of cloned.days) {
    if (day.rest) continue;

    for (const session of day.sessions) {
      const key = `${day.date}:${session.period}`;
      const incoming = grouped.get(key);
      if (!incoming || incoming.length === 0) continue;

      incoming.sort((a, b) => a.match.order - b.match.order);
      session.matches = incoming.map((item, i) => ({
        ...item.match,
        order: i + 1,
      }));

      const firstWithTime = incoming.find((i) => i.startsAt);
      if (firstWithTime?.startsAt) {
        session.startsAt = firstWithTime.startsAt;
      }
      const firstWithRound = incoming.find((i) => i.roundName);
      if (firstWithRound?.roundName) {
        session.roundName = firstWithRound.roundName;
      }
      const firstWithBestOf = incoming.find((i) => i.bestOfSets);
      if (firstWithBestOf?.bestOfSets) {
        session.bestOfSets = firstWithBestOf.bestOfSets;
      }
    }
  }

  cloned.lastSyncedAt = syncedAt;
  cloned.source = 'dartsapi';
  return cloned;
}
