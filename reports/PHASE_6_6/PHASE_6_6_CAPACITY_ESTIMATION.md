# Phase 6.6: Capacity Estimation
## MotherWood Toys | Conservative Operating Boundaries & Unvalidated Planning Estimates

**Assessment Date:** 2026-11-29

---

## 1. Mandatory Capacity Statement

> **"MotherWood Toys has demonstrated successful controlled local-to-staging behavior up to 20 virtual users. The available evidence does not establish a production maximum concurrent-user capacity or validate 10,000+ concurrent users."**

---

## 2. Measured vs. Estimated Operating Boundaries

| Layer / Condition | Evidence Classification | Observed / Estimated Boundary |
|---|---|---|
| **Local Next.js Cached `GET` Routes** | **Measured (Local Staging)** | **20 VUs** sustained `442.49` active RPS over `4.42 s` (`163.08` 12s-window RPS; `P95 = 36.32 ms`, `0%` errors) and `10 VUs` sustained `19.03` active RPS over `20.49 s` (`P95 = 34.82 ms`). |
| **Remote Appwrite Cloud Staging DB/Storage** | **Measured (Staging Cloud)** | Direct uncached `getRow` (`P50 = 216.01 ms`, `P95 = 355.86 ms`), `listRows` (`P50 = 116.78 ms`), `createRow` (`avg = 162.99 ms`), `getFileDownload` (`224.23 ms`). |
| **Vercel Deployed Serverless & Edge CDN** | **Unknown / Untested** | No concurrency load test executed against deployed Vercel infrastructure. |
| **Live Upstash Redis Rate-Limit Path** | **Unknown / Untested** | Production Redis isolated; write-path concurrency untested. |
| **Unvalidated Planning Estimate (Current Free Tiers)** | **Unvalidated Estimate** | Assuming Edge/Next.js caching absorbs >90% of public reads and traffic stays within Free-tier monthly caps (`500k` Appwrite rows, `500k` Upstash cmds, `100 GB` Vercel bandwidth), the current architecture is suited for **low-to-moderate organic traffic**, **not** high-concurrency spikes or 10,000+ concurrent users without tier upgrades and cloud load validation. |

