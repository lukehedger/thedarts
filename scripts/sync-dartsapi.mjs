#!/usr/bin/env node
/**
 * Syncs World Darts Championship 2026/27 fixtures, live scores, and results
 * from DartsAPI v1 into data/schedule.json.
 *
 * Required env:
 *   DARTSAPI_KEY   Your DartsAPI key (provided via GitHub Actions secret)
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findWorldChampionshipEvent,
  isWorldDartsChampionshipEvent,
  mergeDartsApiResults,
} from '../src/lib/dartsapi-adapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEDULE_PATH = resolve(__dirname, '../data/schedule.json');

const apiKey = process.env.DARTSAPI_KEY?.trim();
if (!apiKey) {
  console.error('Error: DARTSAPI_KEY environment variable is required.');
  process.exit(1);
}

const baseUrl = (process.env.DARTSAPI_BASE_URL?.trim() || 'https://api.dartsapi.com').replace(/\/+$/, '');
const authHeader = process.env.DARTSAPI_AUTH_HEADER?.trim() || 'Authorization';

const headers = {
  Accept: 'application/json',
  [authHeader]: authHeader.toLowerCase() === 'authorization' ? `Bearer ${apiKey}` : apiKey,
};

async function apiGet(path) {
  const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, { headers });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { ok: res.ok, status: res.status, url, json, text };
}

async function fetchPaginated(initialPath, maxPages = 5) {
  const items = [];
  let cursor = null;
  let plan = null;
  let lastStatus = 0;

  for (let page = 0; page < maxPages; page++) {
    const sep = initialPath.includes('?') ? '&' : '?';
    const path = cursor ? `${initialPath}${sep}cursor=${encodeURIComponent(cursor)}` : initialPath;
    const res = await apiGet(path);
    lastStatus = res.status;

    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        plan,
        items,
        error: res.json?.error || res.text.slice(0, 200),
      };
    }

    if (res.json?.meta?.plan) {
      plan = res.json.meta.plan;
    }

    if (Array.isArray(res.json?.data)) {
      items.push(...res.json.data);
    }

    cursor = res.json?.meta?.next_cursor || null;
    if (!cursor) break;
  }

  return { ok: true, status: lastStatus, plan, items, error: null };
}

function summarizeEvents(records) {
  const counts = new Map();
  for (const record of records) {
    const ev = record?.event;
    const label = ev
      ? `${ev.name || 'Unnamed'} [${ev.organiser || 'unknown'}/${ev.tier || 'unknown'}/${ev.event_id || 'no-id'}]`
      : 'No event metadata';
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => `${label} (${count})`);
}

async function main() {
  const baseRaw = await readFile(SCHEDULE_PATH, 'utf8');
  const baseSchedule = JSON.parse(baseRaw);

  const firstDate = baseSchedule.days[0]?.date || '2026-12-11';
  const lastDate = baseSchedule.days[baseSchedule.days.length - 1]?.date || '2027-01-03';

  let targetEventId = baseSchedule.tournament?.dartsApiEventId || null;
  let targetCompetitionId = baseSchedule.tournament?.dartsApiCompetitionId || null;

  // Discover PDC World Darts Championship event_id & competition_id once via /v1/calendar.
  if (!targetEventId) {
    const calendar = await fetchPaginated(`/v1/calendar?from=2026-12-01&to=2027-01-10`, 2);
    if (calendar.ok) {
      const found = findWorldChampionshipEvent(calendar.items);
      if (found?.event_id) {
        targetEventId = found.event_id;
        targetCompetitionId = found.competition_id || null;
        console.log(
          `[calendar] Matched World Darts Championship: ${found.name} (event=${targetEventId}, competition=${targetCompetitionId || 'none'})`
        );
      }
    } else {
      console.warn(`[calendar] HTTP ${calendar.status}:`, JSON.stringify(calendar.error));
    }
  }

  // Primary call: /v1/results (returns yesterday UTC on Free key, full tournament window on paid plans).
  const queryParams = new URLSearchParams({
    organiser: 'pdc',
    from: firstDate,
    to: lastDate,
    limit: '100',
  });
  if (targetCompetitionId) {
    queryParams.set('competition_id', targetCompetitionId);
  }

  const results = await fetchPaginated(`/v1/results?${queryParams.toString()}`, 5);
  if (!results.ok) {
    console.error(`[results] HTTP ${results.status}:`, JSON.stringify(results.error));
    process.exit(1);
  }
  console.log(`[results] HTTP ${results.status} (${results.items.length} items, plan=${results.plan || 'unknown'})`);

  const combined = [...results.items];

  // Paid plans unlock upcoming fixtures and live in-play matches automatically.
  if (results.plan && results.plan !== 'free') {
    const fixtures = await fetchPaginated(`/v1/fixtures?${queryParams.toString()}`, 5);
    if (fixtures.ok) {
      console.log(`[fixtures] HTTP ${fixtures.status} (${fixtures.items.length} items)`);
      combined.push(...fixtures.items);
    } else if (fixtures.status !== 402) {
      console.warn(`[fixtures] HTTP ${fixtures.status}:`, JSON.stringify(fixtures.error));
    }

    const live = await fetchPaginated('/v1/live', 1);
    if (live.ok) {
      console.log(`[live] HTTP ${live.status} (${live.items.length} items)`);
      combined.push(...live.items);
    } else if (live.status !== 402) {
      console.warn(`[live] HTTP ${live.status}:`, JSON.stringify(live.error));
    }
  }

  if (combined.length > 0) {
    console.log('[events]', summarizeEvents(combined).join('; '));
  }

  const wdcMatches = combined.filter((m) => isWorldDartsChampionshipEvent(m?.event, targetEventId));
  console.log(`[filter] Matched ${wdcMatches.length} of ${combined.length} records for PDC World Darts Championship`);

  const merged = mergeDartsApiResults(baseSchedule, combined, new Date().toISOString(), {
    filterWorldChampionship: true,
    targetEventId,
  });

  if (targetEventId || targetCompetitionId) {
    merged.tournament = {
      ...merged.tournament,
      ...(targetEventId ? { dartsApiEventId: targetEventId } : {}),
      ...(targetCompetitionId ? { dartsApiCompetitionId: targetCompetitionId } : {}),
    };
  }

  const daysChanged = JSON.stringify(baseSchedule.days) !== JSON.stringify(merged.days);
  const metaChanged =
    (baseSchedule.tournament?.dartsApiEventId || null) !== (merged.tournament?.dartsApiEventId || null) ||
    (baseSchedule.tournament?.dartsApiCompetitionId || null) !== (merged.tournament?.dartsApiCompetitionId || null);

  if (!daysChanged && !metaChanged) {
    console.log('No schedule changes detected; data/schedule.json left unchanged.');
    return;
  }

  await writeFile(SCHEDULE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(`Updated data/schedule.json (daysChanged=${daysChanged}, metaChanged=${metaChanged}).`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
