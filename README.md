# D.I.L.D.O. v0.9.7 — Data Integrity & Prop Coverage

A static GitHub Pages research dashboard for NFL, CFB, NBA and PGA. The frozen football model weights and thresholds are unchanged. No wager is approved; model scores are heuristics, not calibrated probabilities.

## Daily use
- Tap Refresh to pull new market data; it no longer restores a stale daily pin. The first live football refresh of the day starts AI context in the background. Later refreshes update markets without repeating AI automatically. The original daily pin remains available in the research ticket's market watch.
- Open Top Props for up to six strongest research signals per category: strong model-backed gaps first, then no-projection market leans at 65% or higher no-vig implied probability. Neither is a calibrated win probability or approved wager. Low-strength, one-sided and duplicate player markets are hidden. Missing, stale, unmatched or invalid prices are excluded. The Props header counts fresh paired passing, rushing and receiving markets, separately from qualifying signals. A zero indicates a coverage gap, not a recommendation to lower the threshold. Quotes must be current (at most 15 minutes old), from the same provider and within three minutes of each other; conflicting same-time prices, expired quotes and cached/failed feeds are withheld. Visible Props refreshes at most every five minutes in the background; reopening or manual refresh may refresh sooner. The feed depends on the existing Cloudflare Worker and its configured providers; no new paid provider is required.
- Under More, Capture Pregame Research only accepts fresh regular-season observations with complete opponent-adjusted context. Grade Completed Games verifies the archived matchup and observed pregame line. Export learning journal and full storage backups periodically.
- The postseason schedule can be displayed, but model context and new evidence capture are deliberately withheld outside the regular season until validated.

## Maintenance
GitHub Pages serves the repository root. The PWA cache and manifest are versioned together. Existing local data and IndexedDB keys are preserved. The existing Cloudflare Worker is not redeployed by a frontend release.

## Worker upgrade
The updated `ai-analyst-worker.js` is ready for deployment to the existing Worker, retaining the AI binding and secret names. It maps postseason weeks correctly, rejects incomplete or stale DraftKings quotes, and reports paired category coverage. Existing full-outage fallback remains available. To enable recovery of missing categories when the primary provider is only partially available, first confirm that the configured SportsGameOdds plan has adequate free quota, then set the Worker variable `SGO_PARTIAL_FALLBACK=1`. Default: off, to avoid additional provider usage. Fallback fetches are cached for five minutes per sport/season/phase/week where supported; this is best-effort, not a global quota guarantee. No new provider or subscription is required. Verify the live `/binding-check` version and actual prop responses after deploying. GitHub Pages does not deploy the Cloudflare Worker automatically.

## Tests
Run `node tests/logic.cjs` and `node tests/worker.cjs` (dependency-free Node regression suites, mocked provider responses).
To run the phone-width browser smoke test, install Playwright and its Chromium browser using `npm install --no-save playwright` and `npx playwright install chromium`, then `node tests/smoke.cjs`. It serves the repo locally and intercepts external API calls with synthetic fixtures. Live-provider health and physical iPhone behavior require separate verification.
