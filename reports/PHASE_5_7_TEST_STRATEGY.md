# MotherWood Toys — Phase 5 Stage 5.7 Test Strategy

**Project:** MotherWood Toys  
**Stage:** 5.7 – Assessment (Read-Only)

---

- **Workflow & Backup Verification:** Validate `.github/workflows/backup-appwrite.yml` YAML syntax (`on.schedule` sibling of `on.workflow_dispatch`, cron `"0 20 * * *"` preserved) and run offline `restore-appwrite.mjs --dry-run` against a synthetic encrypted fixture (never against production).
- **Observability & `requestId` Tests:** Extend `tests/phase5-5-structured-logging.test.mjs` to assert `requestId` correlation format, secondary API route `logger.error` JSON emission, and zero secret/PII leakage.
- **Smoke & Latency Script Tests:** Verify `scripts/smoke-benchmark.mjs` against local `next start` (`200` on public routes/APIs, `401` + `private, no-store` on admin APIs, `n = 5` sequential GETs, zero mutations).
- **Full Regression:** Re-run `npm run lint`, `npm run build`, `git diff --check`, and all 9 existing test suites (`63 / 63` baseline) plus new Stage 5.7 tests.

