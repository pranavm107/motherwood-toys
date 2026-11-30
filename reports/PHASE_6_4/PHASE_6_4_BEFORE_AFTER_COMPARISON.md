# Phase 6.4: Before-and-After Comparison
## MotherWood Toys | Phase 6.4 Staging & Audit Delta

**Audit Date:** 2026-11-29

---

## 1. Summary of Measurable Outcomes
Because Phase 6.4 was an audit, staging validation, and capacity-modelling phase (building on Phase 6.3's implemented database/caching optimizations without modifying production code):
- **Staging DB & Storage Baselines Established:** First empirical Appwrite Cloud (`sgp`) latencies measured in `motherwood-toys-staging` (`getRow` P50 `117.74 ms`, `listRows` P50 `109.42–129.32 ms`, `createRow` P50 `140.77 ms`, `getFileDownload` `301.48 ms`).
- **Previously Unverified Staging Bucket Defect Found:** Discovered `fileSecurity: false` on `motherwood_media_staging`, explaining why anonymous public-file `GET` returned `401` despite per-file `Role.any()` permissions.
- **Large-Dataset (1k–50k) Benchmarks:** Deferred pending Appwrite Cloud plan/quota verification (`UNVERIFIED`).

