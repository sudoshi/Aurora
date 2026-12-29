# Synthetic performance measurements

Measured 2026-12-29 on a shared development host. The beta runs PostgreSQL 17, Redis, PHP-FPM, Reverb and nginx in separate containers. These are local regression baselines. There was no external peer, PACS, remote inference, mobile radio or production database in the measurement.

## Five concurrent browsers

Run `scripts/beta.sh baseline` in the [local fixture project](../deployment/beta.md) after it has settled. Use a quiet interval between repeated runs because the authenticated account has a request budget. The [Playwright scenario](../../e2e/tests/baseline.spec.ts) checks real HTTP responses, WebSocket frames and rendered messages separately. In the final release rehearsal it produced the following sample.

| Observation | Samples | Median | p95 | Maximum |
|---|---:|---:|---:|---:|
| Study list HTTP | 30 | 197 ms | 506 ms | 553 ms |
| Message frame at a receiver | 20 | 176 ms | 208 ms | 208 ms |
| Message visible at a receiver | 20 | 296 ms | 421 ms | 426 ms |

Four earlier five-client runs gave p95 ranges of 296–550 ms for study requests, 68–233 ms for delivery and 90–393 ms for rendering. Keep the sample size and context with any comparison. No timing here is a service guarantee. The separate HTTPS check verifies real subscription and typing across the TLS proxy without submitting messages or running a load test on the hosted site.

## Storage stall during rehearsal

On 2026-12-29 from approximately 17:38 to 17:46 UTC, one rehearsal encountered severe write delays on the shared host. PostgreSQL showed waits for WAL synchronization and queued transactions. Several one-second disk samples showed mean write waits of 2.7 to 4.4 seconds. The five PHP workers filled, administrative page loads timed out and dependent actions also failed. No axe rule failure was reported for those timeouts. A separate read-only site probe still returned 200. Its result could not establish that writes would complete on time.

Write latency then fell below one millisecond in subsequent samples. The fixture services recovered. The same application and tests passed on a fresh project on the same host, without relaxing assertions or changing durability settings. The cause of the storage stall is unconfirmed. See the [monitoring procedure](../deployment/beta-monitoring.md) if symptoms recur.

## Query budgets

Increasing the fixture from two rows to ten previously raised case-list queries from 7 to 15, patient search from 4 to 12 and the odyssey worklist from 6 to 14. Loading category inputs for the page in one query keeps counts constant. The API keeps those extra condition rows out of serialized patient data. Tests cover case, profile, messaging, study and genomic paths, including pagination and filters.

A separate synthetic PostgreSQL study used 250,000 variants, 202,000 messages and 100,000 notes. Warm-cache `EXPLAIN ANALYZE` measurements informed the indexes. These figures refer to individual statements.

| Query | Before | After | Change |
|---|---:|---:|---|
| Upload variant page | 1.3 ms | 0.09 ms | Source type, source ID and descending ID |
| Upload variant count | 14.3 ms | 0.15 ms | Same index |
| Current channel page | 2.0 ms | 0.10 ms | Active top-level messages by channel and descending ID |
| Earlier channel page | 1.1 ms | 0.11 ms | Same index with cursor |
| Visit notes | 14.9 ms | 0.10 ms | Non-null visit ID |
| Exact gene lookup | 36 ms | 0.5 ms | Case-insensitive equality with a matching expression index |

## Large histories

The [profile measurements and reproduction steps](patient-profile.md) use up to 50,000 measurements and 20,000 variants. A complete manual response came to 28.7 MB. The scoped first response with 300 events per domain came to about 1 MB and used about 6 MB of PHP memory. A user can load older data explicitly. The browser test also verifies all 327 CSV events are downloadable when only 300 are visible.

Large full-history requests, especially with standards projections, can exceed the runtime memory budget. Do not expand every page automatically. Before increasing concurrency, capture site-specific request, worker, memory, database and browser measurements with approved synthetic fixtures.
