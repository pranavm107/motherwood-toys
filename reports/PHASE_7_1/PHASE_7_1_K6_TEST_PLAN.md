# Phase 7.1: k6 Test Plan & Load Profiles
## MotherWood Toys | Progressive Stages (10 to 10,000 VUs)

**Date:** 2026-11-29  
**Execution Status:** **NOT EXECUTED** (requires explicit approval & staging/quota readiness).

| Stage | `LOAD_TEST_STAGE` | Target VUs | Ramp-Up | Hold | Ramp-Down | Approval Gate |
|---|---|---:|---|---|---|---|
| Smoke | `smoke` | 10 | 15 s | 30 s | 15 s | `LOAD_TEST_STAGING_CONFIRMED=true` |
| Baseline | `baseline` | 50 | 30 s | 2 m | 30 s | `LOAD_TEST_STAGING_CONFIRMED=true` |
| Stage 1 | `stage1` | 100 | 1 m | 3 m | 30 s | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 2 | `stage2` | 250 | 1 m | 3 m | 30 s | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 3 | `stage3` | 500 | 2 m | 5 m | 1 m | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 4 | `stage4` | 1,000 | 2 m | 5 m | 1 m | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 5 | `stage5` | 2,500 | 3 m | 5 m | 1 m | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 6 | `stage6` | 5,000 | 5 m | 5 m | 2 m | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |
| Stage 7 | `stage7` | 10,000 | 5 m | 5 m | 2 m | `+ LOAD_TEST_LARGE_SCALE_APPROVED=true` |

