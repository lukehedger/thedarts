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