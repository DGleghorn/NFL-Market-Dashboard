# Connect the existing Cloudflare Worker

The GitHub Pages frontend and Cloudflare Worker are separate deployments. The Worker is `nfl-market-dashboard`, configured in repository root `wrangler.jsonc` with `main: ai-analyst-worker.js`. The v0.9.9 Worker source identifies itself as `dcc-ai-worker-v0.9.9-production-reliability`. The preceding Workers Builds deployment from the main branch was verified; no repeat connection is necessary when that integration remains healthy.

## One-time setup (no desktop tooling required)

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com/) and select the account that owns the existing `nfl-market-dashboard` Worker.
2. In **Workers & Pages**, open **nfl-market-dashboard** (do not create a new Worker). Under Settings confirm the existing Workers AI binding is called `AI`; preserve existing runtime secrets, especially `PROP_API_KEY` and `SGO_API_KEY` if configured. Do not copy secret values into GitHub, chat, or build settings.
3. Open **Settings → Builds → Connect**. Authorize the GitHub integration only for `DGleghorn/NFL-Market-Dashboard` if repository-specific access is offered.
4. Use these settings:
   - Production branch: `main`
   - Root directory: repository root (leave blank/default or `/`)
   - Build command: blank
   - Deploy command: `npx wrangler deploy`
   - Worker name: `nfl-market-dashboard`
5. Save/connect. If Cloudflare offers to run the build immediately, do so; otherwise a subsequent push to `main` triggers the build. The exact buttons may differ with dashboard version.
6. Check the build and deployment status. Keep the old deployed version available for rollback until verification succeeds. Do not upgrade a paid plan or enable additional paid services.

Optional: to avoid unnecessary builds for frontend-only changes, configure build watch paths after the first successful deployment to include `ai-analyst-worker.js` and `wrangler.jsonc`. If a package manifest is added later, also include it and its lockfile.

## Verify after deployment

Open [binding-check](https://nfl-market-dashboard.daltongleghorn03.workers.dev/binding-check). The returned JSON should report:

- `version: dcc-ai-worker-v0.9.9-production-reliability`
- `bindings.AI: true`
- `bindings.PROP_API_KEY: true` if the primary provider is configured
- `bindings.SGO_API_KEY: true` if the fallback provider is configured

The endpoint reports Boolean presence only, not secret values.

Then refresh the [dashboard](https://dgleghorn.github.io/NFL-Market-Dashboard/) and review NFL Top Props coverage. Empty categories can still be a provider availability issue.

## Optional partial coverage fallback

Leave `SGO_PARTIAL_FALLBACK` unset unless you confirm the existing SportsGameOdds account has sufficient free API quota. Only then, under the existing Worker's **Settings → Variables and Secrets**, add a plaintext runtime variable named `SGO_PARTIAL_FALLBACK` with value `1` and deploy. This attempts to fill only missing paired-market categories and caches fallback requests for five minutes per slate where supported; caching is best effort rather than a global quota guarantee. No paid provider is added. Existing full-outage fallback continues without this flag. The Worker also validates slate identity and future-kickoff availability before requesting props, bounds upstream requests, and caches whole responses for two minutes (45 seconds for failures). Reused prices retain their original freshness requirements. Never assume cached results are a universal quota guarantee.

Official documentation: [Connect an existing Worker to Git](https://developers.cloudflare.com/workers/ci-cd/builds/), [Build configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [Runtime variables](https://developers.cloudflare.com/workers/configuration/environment-variables/).
