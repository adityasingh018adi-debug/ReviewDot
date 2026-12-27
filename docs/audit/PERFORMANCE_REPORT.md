# ReviewDot — Performance Report

## Measured (local production build, `npm run build`)

| Route | Route JS | First load JS |
|---|---|---|
| shared by all | — | 103 kB |
| `/app` (dashboard) | 0.2 kB | 120 kB |
| `/r/[code]` (customer scan) | 12.1 kB | 154 kB |
| marketing pages | ~0.2–6 kB | ~106–150 kB |

The scan page is server-rendered and resolves the campaign before any JavaScript runs, so first paint does not wait for the bundle. 154 kB is acceptable on 4G. framer-motion is the largest share and could be dropped from the scan flow if field measurements show slow phones.

## Architecture review

| Area | Status |
|---|---|
| Aggregation | In Postgres (0006 onwards); nothing counts rows in the browser |
| Pagination | Keyset (`created_at, id`) on the feedback lists, never offset |
| Indexes | Present on the hot paths (see [DATABASE_AUDIT.md](DATABASE_AUDIT.md)) |
| Server rendering | Dashboard `force-dynamic` (correct: per-user, date-relative); marketing pages static |
| Caching | Static assets immutable; `/r/*` `no-store` (correct) |
| Background work | Email in `after()`, never blocking the response |
| Images | Few raster images; no `next/image` concerns found |
| AI latency | No timeout (M6); the customer waits up to the SDK default on a hang |

## Not yet measured (M8)

No load or volume test exists. Nothing in this report claims ReviewDot performs at 100 organizations, 1,000 outlets or 100,000 feedback rows until this is run.

### Proposed test plan (synthetic data, local or staging only, never production)

1. `supabase/perf/seed.sql`: `generate_series` builds 100 organizations, 1,000 outlets, 5,000 QR codes, 500,000 scans and 100,000 feedback rows spread over 365 days.
2. `EXPLAIN (ANALYZE, BUFFERS)` on every reporting function for a large organization (100 outlets) and a 90-day range. Target: < 150 ms each.
3. The feedback list first page and the 50th page by keyset. Target: < 50 ms.
4. A scan-path load test with k6 or autocannon against a staging deployment: 50 concurrent scans per second for 2 minutes. Targets: p95 < 400 ms, zero errors.
5. Record results in `TEST_RESULTS.md`, and add indexes only where a plan shows a sequential scan on a large table.
