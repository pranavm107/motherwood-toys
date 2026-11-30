# Phase 6.6: Bottleneck and Risk Register
## MotherWood Toys | Consolidated Prioritized Risk Register

**Assessment Date:** 2026-11-29

| Risk ID | Description | Severity | Evidence | Potential Business Impact | Recommended Mitigation | Mandatory Before Scaling? |
|---|---|---|---|---|---|---|
| **R-01** | Production storage bucket `motherwood_media` `fileSecurity` remains unverified | **HIGH** | Phase 6.4 Prod Inspection (`401` missing `buckets.read`) | If `false` (like staging was), public images fail or private `ref-` files risk exposure if bucket perms change | Manually verify `fileSecurity: true` in Appwrite Console | **YES** |
| **R-02** | Appwrite account-specific quota & usage remain unverified | **HIGH** | `CLOUD_QUOTA_VERIFICATION_REGISTER.md` | Free tier (`500k` rows/mo, `5 GB` bandwidth) freezes on limit or pauses after 7d inactivity | Check Appwrite Console usage; upgrade to Pro before traffic growth | **YES** |
| **R-03** | Vercel account-specific usage & limits remain unverified | **HIGH** | `CLOUD_QUOTA_VERIFICATION_REGISTER.md` | Hobby `1M` invocations / `100 GB` bandwidth cap could throttle or incur blocks | Check Vercel Dashboard usage; upgrade to Pro before scaling | **YES** |
| **R-04** | Upstash account-specific usage & limits remain unverified | **HIGH** | `CLOUD_QUOTA_VERIFICATION_REGISTER.md` | Free `500K` cmds/mo exhaustion triggers fail-closed `503` on all public writes & admin login | Check Upstash Console; upgrade to PAYG/Fixed before scaling | **YES** |
| **R-05** | No live staging Upstash throughput benchmark | **HIGH** | Phase 6.5 isolated Redis (`UPSTASH_REDIS_REST_*` unset) | Write-path latency & fail-closed behavior under concurrent Redis load unmeasured | Provision staging Upstash DB & benchmark write path | **YES** |
| **R-06** | No deployed Vercel staging load test | **HIGH** | Phase 6.5 ran on local `next start -p 3100` | Vercel serverless cold starts, Fluid Compute scaling & Edge CDN behavior under load unmeasured | Provision Vercel Preview/Staging deployment & run cloud load tests | **YES** |
| **R-07** | No concurrency testing beyond 20 VUs | **HIGH** | Phase 6.5 capped at 20 VUs | Saturation point & failure modes at 100–10,000+ VUs unknown | Progressive cloud load tests (100 -> 250 -> 500 -> 1k -> 10k VUs) | **YES** |
| **R-08** | No multi-hour endurance test | **MEDIUM** | Phase 6.5 Stage E ran 20 s (`390` reqs) | Memory leaks, connection drift, or cache-churn issues over hours unknown | Run multi-hour endurance test on paid staging tiers | **YES** |
| **R-09** | Appwrite remote DB/storage latency (`~110–225 ms` uncached) | **MEDIUM** | Phase 6.4 & 6.5 (`sgp.cloud.appwrite.io`) | Cache misses & uncached writes experience `110–355 ms` upstream RTT | Maximize Edge/Next.js caching; monitor cache hit ratio | No (mitigated for reads) |
| **R-10** | `Promise.race` timeout does not cancel underlying Appwrite SDK request | **MEDIUM** | `readTimeout.js:6-10`, Phase 6.5 Stage H4 | Lingering sockets accumulate in warm containers during Appwrite slowdowns | Monitor `node-appwrite` for `AbortSignal` support | No |
| **R-11** | Admin authenticated success-path (`200`) latency unbenchmarked | **LOW** | Phase 6.3 & 6.5 (only `401` unauth probed) | Admin UX latency under larger datasets unmeasured | Benchmark authenticated admin routes in cloud staging | No |
| **R-12** | Request ID & duration telemetry coverage incomplete (`11/30` routes have `X-Request-ID`) | **MEDIUM** | Phase 6.3 Observability Report | Incomplete per-route & dependency timing diagnostics during load tests | Expand `X-Request-ID` & `durationMs` + dependency timing across routes | **YES** (before large-scale tests) |
| **R-13** | Mobile homepage LCP (`4.7 s` lab) above `2.5 s` target | **MEDIUM** | Phase 6.2 Lighthouse Slow 4G lab run | Slower perceived mobile load on 4G connections | Enable AVIF in `next.config.mjs` & measure real-user RUM | No |
| **R-14** | Real-user INP has not been measured | **MEDIUM** | Phase 6.2 (lab TBT `10 ms` only) | Field interaction latency across real devices unknown | Enable Vercel Speed Insights / RUM | No |
| **R-15** | Admin search/pagination limitations & 1,000-row bounded scan | **LOW** | `enquiries.js:307-309`, `products.js:368-420` | Substring search misses records >1,000 rows | Add Appwrite `fulltext` indexes + `Query.search` when tables exceed 1,000 rows | No (until >1k rows) |

