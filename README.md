# World Darts Championship 2026/27 Schedule PWA

A dark-mode, offline-capable Progressive Web App (PWA) for the World Darts Championship 2026/27 schedule and results at Alexandra Palace, London.

## Features

- **24-day schedule carousel** (11 December 2026 to 3 January 2027) with today indicator, rest days, `JAN` month divider, keyboard arrow navigation, and `Jump to today` shortcut.
- **Session & match views** for Afternoon and Evening sessions with `NEXT UP`, `LIVE`, and `FINAL RESULTS` badges, player seeding chips, set score pills, and winner/loser hierarchy.
- **Local time display** automatically converts ISO UTC session times to the viewer's local timezone.
- **Installable PWA** with `manifest.webmanifest`, icons (including maskable + iOS touch icon), and an offline-capable Service Worker (`sw.js`) using network-first caching for `data/schedule.json`.
- **Zero runtime dependencies** — ready to serve directly from GitHub Pages (`main` branch, `/` root).

## Local Development & Tests

```bash
# Run unit tests
npm test

# Serve locally on http://localhost:4173
npm run serve
```

## Syncing Results from DartsAPI

API keys are never committed to source code. To refresh `data/schedule.json` from [DartsAPI](https://dartsapi.com/documentation):

```bash
DARTSAPI_KEY="your_api_key" npm run sync
```

You can override the endpoint or authentication header to match the exact path in the DartsAPI documentation:

```bash
DARTSAPI_KEY="your_api_key" \
DARTSAPI_BASE_URL="https://api.dartsapi.com/v1" \
DARTSAPI_ENDPOINT="/tournaments/world-darts-championship-2026-27/matches" \
DARTSAPI_AUTH_HEADER="Authorization" \
npm run sync
```

For automated periodic updates via GitHub Actions, add `DARTSAPI_KEY` as a repository secret (`Settings → Secrets and variables → Actions`) and run `npm run sync` on a schedule before deploying.

## Deploying with GitHub Pages

This repository is structured as a static site at the root (`/` with `.nojekyll`) using relative paths so it works at `https://<user>.github.io/<repo>/`:

1. Open **Settings → Pages** in GitHub.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.