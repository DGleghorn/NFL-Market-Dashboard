# D.I.L.D.O. v0.9.6 — Focused Props release

A static GitHub Pages research dashboard for NFL, CFB, NBA and PGA. The frozen football model weights and thresholds are unchanged. No wager is approved; model scores are heuristics, not calibrated probabilities.

## Daily use
- Tap Refresh to pull new market data; it no longer restores a stale daily pin. The first live football refresh of the day starts AI context in the background. Later refreshes update markets without repeating AI automatically. The original daily pin remains available in the research ticket's market watch.
- Open Top Props for up to six strongest research signals per category: strong model-backed gaps first, then no-projection market leans at 65% or higher no-vig implied probability. Neither is a calibrated win probability or approved wager. Low-strength, one-sided and duplicate player markets are hidden. Missing, stale, unmatched or invalid prices are excluded. The feed depends on the existing Cloudflare Worker and its configured providers; no new paid provider is required.
- Under More, Capture Pregame Research only accepts fresh regular-season observations with complete opponent-adjusted context. Grade Completed Games verifies the archived matchup and observed pregame line. Export learning journal and full storage backups periodically.
- The postseason schedule can be displayed, but model context and new evidence capture are deliberately withheld outside the regular season until validated.

## Maintenance
GitHub Pages serves the repository root. The PWA cache and manifest are versioned together. Existing local data and IndexedDB keys are preserved. The existing Cloudflare Worker is not redeployed by a frontend release.

## Tests
Run `node tests/logic.cjs` (dependency-free Node regression suite).
To run the phone-width browser smoke test, install Playwright and its Chromium browser using `npm install --no-save playwright` and `npx playwright install chromium`, then `node tests/smoke.cjs`. It serves the repo locally and intercepts external API calls with synthetic fixtures. Live-provider health and physical iPhone behavior require separate verification.
