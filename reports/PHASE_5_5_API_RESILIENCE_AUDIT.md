# MotherWood Toys — Phase 5 Stage 5.5.1: API Resilience Audit

**Project:** MotherWood Toys  
**Stage:** 5.5.1 – External Service Reliability and API Resilience (Read-Only Audit)  
**Baseline Commit:** `14e7a1e77007a5b273e2a33ff1216f60bf484e9b` (`main`)  
**Audit Date:** 29 November 2026

---

## 1. Executive Summary

This audit evaluates the resilience of all MotherWood Toys API routes and external service integrations (Appwrite Cloud, Upstash Redis/Ratelimit, and Google Drive OAuth2). Existing security controls (Phase 1–4) and caching/query optimizations (Stages 5.2–5.4) are strong and must be preserved. Key gaps identified are missing explicit timeouts on admin login (`P5-05`), lack of native timeout/cancellation in `node-appwrite@32.3.0` (`P5-06`), Appwrite `5xx` error misclassification on login (`P5-07`), lack of jitter/timeouts in Google Drive backup retries (`P5-08`), and absence of a uniform structured JSON logger (`P5-10`).

---

## 2. Findings Summary

### Finding P5-05 — Missing Explicit Timeout & Timeout Error Differentiation on Admin Login
- **Severity:** Medium
- **Affected Files:** [login/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/auth/login/route.js#L83-L120), [AdminLoginClient.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminLoginClient.js#L38-L64)
- **Evidence:** `POST /api/admin/auth/login` calls `fetch("${appwriteConfig.endpoint}/account/sessions/email", ...)` without `signal: AbortSignal.timeout(...)`. On timeout/network abort, the outer `catch` returns HTTP `500` (`"Unable to complete sign in."`). `AdminLoginClient.js` also issues `fetch("/api/admin/auth/login", ...)` without a client-side timeout.
- **Potential Impact:** If Appwrite stalls, login requests hang until Vercel's serverless timeout; transient timeouts are indistinguishable from internal errors.
- **Recommended Remediation:** Add `signal: AbortSignal.timeout(8000)` to the Appwrite login `fetch()`, return HTTP `504` (`"Authentication timed out. Please try again."`) on `TimeoutError`/`AbortError`, and add a `12000ms` `AbortSignal.timeout` in `AdminLoginClient.js`. Preserve `submitting` lock, `HttpOnly`/`Secure`/`SameSite=Lax` cookies, `isAuthorizedAdmin()`, CSRF, and `admin_login` rate limiting.
- **Implementation Required:** Yes (Stage 5.5.2).
- **Regression Risks:** Low; must ensure cookies are still only set after `appwriteRes.ok` and `isAuthorizedAdmin(user).allowed`.

### Finding P5-07 — Appwrite `5xx` Transient Errors Misclassified as `400` on Admin Login
- **Severity:** Low
- **Affected File:** [login/route.js](file:///Users/pranavagneesh/motherwood-toys/src/app/api/admin/auth/login/route.js#L104-L119)
- **Evidence:** `const status = appwriteRes.status === 429 ? 429 : appwriteRes.status === 401 ? 401 : 400;` maps Appwrite `500`/`502`/`503`/`504` responses to HTTP `400` with `"Invalid email or password."`.
- **Potential Impact:** Administrators receive misleading credential-error messages during Appwrite outages.
- **Recommended Remediation:** Map `appwriteRes.status >= 500` to HTTP `503` with `"Authentication service is temporarily unavailable."` without leaking Appwrite payload details.
- **Implementation Required:** Yes (Stage 5.5.2).
- **Regression Risks:** Minimal; `401` and `429` behavior remain identical.

