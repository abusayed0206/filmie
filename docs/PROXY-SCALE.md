# Store Nanocrowd proxy capacity

Baseline at d4ffdfe, December 2026. **Keep this a small opt-in pilot.** Hundreds of independently enrolled installs exceed the current registry. A million requests in a day exceeds Free even with every response cached. Paid capacity alone cannot establish that the upstream will allow this traffic.

## Release gates

1. Replace manual enrollment before wider distribution. The owner uploads the whole compact KEYS mapping as one secret. A missing install gets 401 before cache access. The Rust key ID is 16 hex characters and the public key is 43 base64url characters. Synthetic serialization measured 65N + 1 bytes, including 4,941 at 76, 5,071 at 78, 6,501 at 100 and 32,501 at 500. The [Worker variable limit](https://developers.cloudflare.com/workers/platform/limits/) is 5 KB on either plan, so budget about 76 keys conservatively. Use a revocable per-install registry with controlled issuance, abuse limits and a clear unenrolled UI. Include registry lookups in a new cost estimate. Never distribute a shared signing key.
2. Establish permission, redistribution and caching terms, and an agreed upstream budget before expansion. [The integration](NANOCROWD.md) uses an undocumented guest API. No verified quota, availability commitment or block probability is known. Concentrated misses, token churn and synchronized retries can provoke throttling or refusal. Keep Store defaults off, retain local fallback, and stop refreshes on sustained refusal. Honor Retry-After, use jitter and a shared cooldown across paths, cap aggregate attempts including token calls and provide an operator shutoff. Sharing by path alone cannot bound distinct misses.
3. Budget nonce storage and measure CPU, memory, object duration and SQL row counters in an authorized staging environment. Verify aggregate hit, refusal and refresh counts within privacy commitments. Reassess coordination costs and failure behavior after shared refresh changes.

## Reproduction and evidence

Run from the root with Node (tested with v26.13.1).

```sh
node scripts/nanocrowd-proxy/scale.mjs
node --test proxy/test/worker.test.js
```

Measured locally at baseline, all 13 Worker tests passed with fake bindings and mock upstream, including overlapping requests sharing a fetch. No live proxy or upstream traffic. The following counts are deterministic simulations, with no measured production throughput, latency, isolate placement or cache retention.

### Workload

[App code](../src-tauri/src/nanocrowd.rs) builds a weekly ratings index in five batches of five tiers, requiring at least 22 successes. Assume an enabled, enrolled, locally cold install also needs the catalog and one matched title. That makes 27 requests over seven synchronized stages, with first-stage demand of 500 or 2,500 requests. Local hits can eliminate calls, while multiple candidates and card fallback can increase them. Disabled installs send zero.

[Baseline Worker](../proxy/src/worker.js) shares in-flight work per isolate. Model four stable isolates per location, users assigned round-robin, all stage arrivals preceding completion and successful cache writes visible by the next stage. Each region represents one [independent Cache API location](https://developers.cloudflare.com/workers/runtime-apis/cache/). Assume no eviction and all waves inside one hour (tier/title TTL one hour, catalog six). Hot means every path prefilled everywhere. Cold starts empty. No budget or enrollment caps are applied to demand tables.

Cells below count upstream **data fetches** before retries. Each pair gives same title / unique title per user. Isolated models four isolates per location, regional assumes perfect sharing within each location, shared assumes a global cache and one refresh per path. Without any sharing, cold first-wave demand equals inbound requests. Fully hot demand is zero upstream in every row.

| Users | Locations | Inbound | Isolated | Regional | Shared |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 1 | 2,700 | 108 / 204 | 27 / 126 | 27 / 126 |
| 100 | 5 | 2,700 | 540 / 620 | 135 / 230 | 27 / 126 |
| 500 | 1 | 13,500 | 108 / 604 | 27 / 526 | 27 / 526 |
| 500 | 5 | 13,500 | 540 / 1,020 | 135 / 630 | 27 / 526 |

### One million inbound requests

Forty successive cohorts of 500 fresh installs in five locations each request 25 tiers, one catalog and 24 title records. Same means everyone visits the same sequence. Mixed assigns 80% that sequence and 20% distinct titles. Unique is a synthetic high-cardinality bound that may exceed the real catalog. Every hot variant produced one million hits and zero upstream calls.

| Cold start | Edge hits | Isolated | Regional | Shared |
| --- | ---: | ---: | ---: | ---: |
| Same | 975,000 | 1,000 | 250 | 50 |
| Mixed | 881,400 | 96,904 | 96,250 | 96,050 |
| Unique | 507,000 | 480,520 | 480,130 | 480,026 |

Mixed with persistent upstream 429 produced 132,160 isolated data attempts and 503 responses to all clients. Persistent data 403 with successful token issuance doubled attempts to 264,320 and returned 502 after one retry (401 behaves similarly). These stress cases force the entire trace despite failures. Real clients may stop before title lookup or repeat failed index builds. Failed jobs leave no cache entry. Token requests are extra, typically one per active cold isolate while valid, potentially up to one per data attempt under repeated invalidation. Token endpoint failure itself can prevent data calls. These counts exclude any new cooldown logic.

The [configured](../proxy/wrangler.jsonc) 300 requests per key per minute is [approximate and location-specific](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). An exact one-minute model admits all 13,500 calls from 500 keys. A hypothetical single key admits 300 in one location or 1,500 across five, leaving 13,200 or 12,000 local 429s. All 13,500 fresh signatures still reach nonce storage before the limiter.

## Plan and cost sensitivity

[Workers limits](https://developers.cloudflare.com/workers/platform/limits/) include 100,000 requests/day and 10 ms CPU per invocation on Free, with 128 MB per isolate on both plans. Profile catalog parsing and concurrent serialization. [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) gives Free 100,000 requests, 13,000 GB-s, 5 million rows read and 100,000 rows written daily. Each valid fresh request, including hits, calls a per-key nonce object. Budget two writes for the insert including the [SQLite index](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/), and model two more when an expired entry is deleted. This suggests roughly 50,000 fresh requests/day before cleanup or 25,000 in steady turnover, subject to actual billing counters and other usage. Cleanup scans an unindexed timestamp on each call. At five requests/second per key over a 120-second window, roughly 600 rows scanned per call could exhaust reads near 8,300 sustained calls. Idle keys retain rows until another call.

[Workers Standard](https://developers.cloudflare.com/workers/platform/pricing/) starts at $5/month per account including 10M requests and 30M CPU ms, then $0.30/M requests and $0.02/M CPU ms. Paid objects include 1M requests, 400,000 GB-s, 25B reads and 50M writes monthly, then $0.15/M requests, $12.50/M GB-s, $0.001/M reads and $1/M writes with billing-unit rounding.

Assuming 2 ms Worker CPU per call, one nonce call and four writes each, otherwise unused allowances and duration, reads and storage within plan, 1M/month fits the $5 base. At 1M/day for 30 days the illustration is $5 + $6 requests + $0.60 CPU + $4.35 object requests + $70 writes = **$85.95/month**. With only two writes each that falls to $25.95. Excludes additional coordination, enrollment, upstream fees and taxes. These are sensitivity examples, not an account inspection or quote.
