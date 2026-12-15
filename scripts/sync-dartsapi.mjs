#!/usr/bin/env node
/**
 * Syncs World Darts Championship 2026/27 fixtures and results from DartsAPI
 * into data/schedule.json without ever storing API keys in source code.
 *
 * Required env:
 *   DARTSAPI_KEY         Your DartsAPI key (e.g. da_live_...)
 *
 * Optional env:
 *   DARTSAPI_BASE_URL    API base URL (default: https://api.dartsapi.com/v1)
 *   DARTSAPI_ENDPOINT    Endpoint path or full URL for fixtures/matches
 *                        (default: /tournaments/world-darts-championship-2026-27/matches)
 *   DARTSAPI_AUTH_HEADER Header name for auth (default: Authorization with "Bearer <key>";
 *                        set to e.g. X-API-Key to send raw key)
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractMatchList, mergeDartsApiResults } from '../src/lib/dartsapi-adapter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SCHEDULE_PATH = resolve(__dirname, '../data/schedule.json');

const apiKey = process.env.DARTSAPI_KEY?.trim();
if (!apiKey) {
  console.error('Error: DARTSAPI_KEY environment variable is required.');
  console.error('Usage: DARTSAPI_KEY=da_live_... npm run sync');
  process.exit(1);
}

const baseUrl = (process.env.DARTSAPI_BASE_URL?.trim() || 'https://api.dartsapi.com/v1').replace(/\/+$/, '');
const endpoint = process.env.DARTSAPI_ENDPOINT?.trim() || '/tournaments/world-darts-championship-2026-27/matches';
const authHeader = process.env.DARTSAPI_AUTH_HEADER?.trim() || 'Authorization';

const url = /^https?:\/\//i.test(endpoint)
  ? endpoint
  : `${baseUrl}/${endpoint.replace(/^\/+/, '')}`;

const headers = {
  Accept: 'application/json',
  [authHeader]: authHeader.toLowerCase() === 'authorization' ? `Bearer ${apiKey}` : apiKey,
};

async function logDocumentationHint() {
  try {
    const res = await fetch('https://dartsapi.com/documentation', {
      headers: { Accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
    });
    const html = await res.text();
    const cleaned = html
      .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<(br|p|div|li|h[1-6]|tr|pre|section|code)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    const lines = cleaned
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean);
    console.error('\n--- DartsAPI documentation reference (HTTP ' + res.status + ') ---');
    console.error(lines.join('\n').slice(0, 20000));
    console.error('--- End documentation reference ---\n');
  } catch (docErr) {
    console.error('Could not fetch DartsAPI documentation:', docErr.message || docErr);
  }
}

async function main() {
  const baseRaw = await readFile(SCHEDULE_PATH, 'utf8');
  const baseSchedule = JSON.parse(baseRaw);

  console.log(`Fetching schedule & results from ${url} ...`);
  let response;
  try {
    response = await fetch(url, { headers });
  } catch (err) {
    await logDocumentationHint();
    throw err;
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    await logDocumentationHint();
    throw new Error(`DartsAPI request failed with HTTP ${response.status}: ${body.slice(0, 300)}`);
  }

  const payload = await response.json();
  const count = extractMatchList(payload).length;
  const merged = mergeDartsApiResults(baseSchedule, payload);

  await writeFile(SCHEDULE_PATH, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
  console.log(`Synced ${count} matches into data/schedule.json at ${merged.lastSyncedAt}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
