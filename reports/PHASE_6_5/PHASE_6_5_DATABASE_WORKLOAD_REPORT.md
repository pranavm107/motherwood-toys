# Phase 6.5: Database Workload Report
## MotherWood Toys | Stage F Synthetic Staging Appwrite TablesDB Test

**Date:** 2026-11-29  
**Target:** `motherwood-toys-staging` / `motherwood-database-staging` (`products` table, 20 synthetic rows, 100% cleaned up).

| Operation | Sample (`n`) | Avg (ms) | P50 (ms) | P95 (ms) | Errors / Timeouts |
|---|---:|---:|---:|---:|---|
| `createRow` (synthetic seed) | 20 | 162.99 | 136.53 | 456.37 | 0 / 0 |
| `getRow` (5 concurrent) | 5 | 224.46 | 216.01 | 355.86 | 0 / 0 |
| `listRows` (indexed `published=true, displayOrder asc`, `limit=10`) | 2 | 151.82 | 116.78 | 186.87 | 0 / 0 |
| `updateRow` | 1 | 162.62 | 162.62 | 162.62 | 0 / 0 |
| `deleteRow` (cleanup) | 20 | 243.85 | 246.28 | 303.84 | 0 / 0 |

- **Total DB Operations:** 48 staging operations (well under the 1,000-op ceiling), zero production DB impact.

