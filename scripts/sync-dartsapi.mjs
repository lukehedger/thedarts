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
import { mergeDartsApiResults } from '../src/lib/dartsapi-adapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEDULE_PATH = resolve(__dirname, '../data/schedule.json');

const apiKey = process.env.DARTSAPI_KEY?.trim();
if (!apiKey) {
  console.error('Error: DARTSAPI_KEY environment variable is required.');
  process.exit(1);
}

const baseUrl = (process.env.DARTSAPI_BASE_URL?.trim() || 'https://api.dartsapi.com').replace(/\/+$/, '');
const authHeader = process.env.DARTSAPI_AUTH_HEADER?.trim() || 'Authorization';
const debug = process.env.DARTSAPI_DEBUG === 'true' || process.env.DARTSAPI_DEBUG === '1';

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

function summarize(label, res) {
  const data = res.json?.data;
  const count = Array.isArray(data) ? data.length : (data ? 1 : 0);
  console.log(`[${label}] HTTP ${res.status} (${count} items)`);
  if (!res.ok) {
    console.log('  error:', JSON.stringify(res.json?.error || res.text.slice(0, 300)));
    return;
  }
  if (res.json?.meta) {
    console.log('  meta:', JSON.stringify(res.json.meta));
  }
  if (Array.isArray(data)) {
    console.log('  sample[0..2]:', JSON.stringify(data.slice(0, 3), null, 2));
  } else if (data) {
    console.log('  data:', JSON.stringify(data, null, 2).slice(0, 2000));
  }
}

async function logManualSections() {
  try {
    const res = await fetch('https://dartsapi.com/documentation/manual.md');
    if (!res.ok) return;
    const md = await res.text();
    const sections = md.split(/(?=^##\s+)/m);
    for (const sec of sections) {
      const heading = sec.split('\n')[0] || '';
      if (/results|fixtures|live|calendar|editions|major-editions|order-of-merit|pagination|authentication/i.test(heading)) {
        console.log('\n=== MANUAL SECTION ===\n' + sec.slice(0, 3500));
      }
    }
  } catch (err) {
    console.error('Could not fetch manual.md:', err.message);
  }
}

async function main() {
  const baseRaw = await readFile(SCHEDULE_PATH, 'utf8');
  const baseSchedule = JSON.parse(baseRaw);

  const usage = await apiGet('/v1/usage');
  summarize('usage', usage);

  const calendar = await apiGet('/v1/calendar?from=2026-12-01&to=2027-01-10');
  summarize('calendar', calendar);

  const majorEditions = await apiGet('/v1/major-editions/2026');
  summarize('major-editions/2026', majorEditions);

  const majorEditions2027 = await apiGet('/v1/major-editions/2027');
  summarize('major-editions/2027', majorEditions2027);

  const fixtures = await apiGet('/v1/fixtures?limit=50');
  summarize('fixtures', fixtures);

  const results = await apiGet('/v1/results?from=2026-12-11&to=2027-01-03&limit=50');
  summarize('results', results);

  const yesterday = await apiGet('/v1/results/yesterday?limit=50');
  summarize('results/yesterday', yesterday);

  const live = await apiGet('/v1/live');
  summarize('live', live);

  if (debug) {
    await logManualSections();
    return;
  }

  const combined = [
    ...(Array.isArray(results.json?.data) ? results.json.data : []),
    ...(Array.isArray(yesterday.json?.data) ? yesterday.json.data : []),
    ...(Array.isArray(fixtures.json?.data) ? fixtures.json.data : []),
    ...(Array.isArray(live.json?.data) ? live.json.data : []),
  ];

  if (combined.length > 0) {
    const merged = mergeDartsApiResults(baseSchedule, combined);
    await writeFile(SCHEDULE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
    console.log(`Merged ${combined.length} raw records into data/schedule.json`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
