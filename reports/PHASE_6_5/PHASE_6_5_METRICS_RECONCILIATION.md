# Phase 6.5: Benchmark Metrics Reconciliation
## MotherWood Toys | RPS Methodology, Request Accounting & Statistical Verification

**Reconciliation Date:** 2026-11-29  
**Mode:** Documentation & measurement-audit only (zero new load tests executed; zero code or infrastructure modifications).

---

## 1. Benchmark Scripts Inspected
- **Campaign 1 (`task-421`):** Inline Node.js `fetch()` load harness (`runPool(vus, durationMs, label)`) executing Stage B (`20` warm + `1` cold per route across 7 routes) and Stage C (`C1`–`C4`) with a `globalTotal < 4500` cap.
- **Campaign 2 (`task-425`):** Inline Node.js `fetch()` load harness (`runPool(vus, durationMs, paceMs, label)`) executing Stage D (`D-Baseline`, `D-Ramp`, `D-Spike`, `D-Peak`, `D-Recovery`) and Stage E (`E-Sustained`).
- **Stage H Live Checks:** 2 direct `fetch()` calls against `http://localhost:3100` (`POST /api/enquiries`, `POST /api/workshops/bad!!id/registrations`).

---

## 2. RPS Calculation Methodology & Stage C4 Reconciliation

In `runPool()`, all concurrent workers shared the same `tStart = performance.now()` and `endAt = Date.now() + durationMs` window. Requests were counted upon completion (`samples.push(await hit(url))`), and RPS was calculated as:
```text
elapsedSec = (performance.now() - tStart) / 1000
reportedRPS = samples.length / elapsedSec
```

- **Why Stage C4 reported `442.49 RPS` instead of `163.08 RPS`:**
  - Stage C4 was configured with a `12.00 s` window, **but** Campaign 1 enforced `globalTotal < 4500`.
  - Prior to C4, Stage B (`147`) + C1 (`164`) + C2 (`1,300`) + C3 (`932`) had already consumed `2,543` requests.
  - C4 therefore stopped early after **`1,957` requests** (`2,543 + 1,957 = 4,500`) at **`~4.4227 seconds`** into its 12 s window.
  - **Active-generation RPS:** `1,957 / 4.4227 s = 442.49 RPS` (accurate for the 4.42 s active burst).
  - **Configured-window RPS (if divided by 12 s):** `1,957 / 12.00 s = 163.08 RPS`.
- **Stage D Peak (20 VUs):** `296` requests over `~3.20 s` actual active duration (`3.00 s` window + final `200 ms` pacing cycle) -> `92.43` active RPS (`98.67` over 3.00 s).
- **Stage E Sustained (10 VUs):** `390` requests over `~20.49 s` actual active duration (`20.00 s` window + final `500 ms` pacing cycle) -> `19.03` active RPS (`19.50` over 20.00 s).

---

## 3. Reconciled Request Counts

| Run / Campaign | Breakdown | Total Requests | Per-Campaign `≤5,000` Ceiling |
|---|---|---:|---|
| **Campaign 1 (`task-421`)** | Stage B (`7 x 21 = 147`) + Stage C (`164 + 1,300 + 932 + 1,957 = 4,353`) | **4,500** | **Respected** (`4,500 ≤ 5,000`) |
| **Campaign 2 (`task-425`)** | Stage D (`10 + 65 + 130 + 296 + 13 = 514`) + Stage E (`390`) | **904** | **Respected** (`904 ≤ 5,000`) |
| **Stage H Live HTTP** | Scenario 2 (`1`) + Scenario 5 (`1`) | **2** | Separate 2-request failure check |
| **Combined Across All Runs** | `4,500 + 904 + 2` | **5,406** | *Combined total across separate runs exceeded 5,000 by 406 requests* |

---

## 4. Percentile & Statistical Calculation Verification
- **Methodology:** `avg`, `min`, `max`, `p50`, `p95`, `p99`, and `errRatePct` were computed directly from **individual request timings** (`samples.map(s => s.ms).sort((a, b) => a - b)`) using **zero-based floor-index percentile selection**: `d[Math.floor((d.length - 1) * q)]`. *(Note: This differs slightly from the conventional nearest-rank formula `d[Math.ceil(d.length * q) - 1]`, which can select one index higher on small/non-divisible sample sizes.)* No percentiles were derived from aggregated stage averages, and original benchmark values are preserved without recalculation.
- **Unavailable Raw Data:** The stage-level JSON summaries are preserved in `.system_generated/tasks/task-421.log` and `task-425.log`, while the raw individual per-request latency sample arrays are **unavailable** (not persisted to disk).

---

## 5. Corrections Applied
Updated `PHASE_6_5_PROGRESSIVE_CONCURRENCY_REPORT.md`, `PHASE_6_5_TRAFFIC_SPIKE_REPORT.md`, `PHASE_6_5_SUSTAINED_TRAFFIC_REPORT.md`, `PHASE_6_5_RESOURCE_CONSUMPTION_REPORT.md`, `PHASE_6_5_BEFORE_AFTER_COMPARISON.md`, and `PHASE_6_5_FINAL_SUMMARY.md` to:
1. Show both **Active-Generation RPS** and **Configured-Window RPS**, plus **Actual Active Duration** vs. **Configured Window**.
2. Explicitly document Campaign 1 (`4,500`), Campaign 2 (`904`), Stage H (`2`), and combined total (`5,406`).
3. Explicitly exclude Vercel Edge capacity, live Upstash throughput, and 10,000+ concurrent-user claims.

---

## 6. Confirmations
- **No new load tests executed:** Confirmed.
- **Production and staging infrastructure unmodified:** Confirmed (no code, schema, bucket, or config changes).
- **Git work preserved:** Confirmed via `git status --short`.

