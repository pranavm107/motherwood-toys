# Admin Login Redirect & Session Navigation Fix Report

**Project:** MotherWood Toys  
**Date:** 2026-11-30  
**Environment:** Next.js 16.4.6 App Router (`cacheComponents: true`) + Appwrite Admin Session Auth  

---

## 1. Root Cause

1. **Missing post-login redirect in [AdminLoginClient.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminLoginClient.js):**  
   After `submitAdminLogin({ email, password })` succeeded, `AdminLoginClient` only called `setSessionUser(result.user)` and `setPassword("")`, rendering the `"Administrator Session Active"` view on `/admin/login` without navigating to `/admin`.
2. **No server-side or client-side redirect for already-authenticated admins on `/admin/login`:**  
   - [src/app/admin/layout.js](file:///Users/pranavagneesh/motherwood-toys/src/app/admin/layout.js) skipped `requireAdminSessionFromCookies(cookieStore)` whenever `pathname === "/admin/login"`.
   - `AdminLoginClient`'s initial `GET /api/admin/auth/session` check also set `sessionUser` and rendered `"Administrator Session Active"` instead of redirecting to `/admin`.
3. **Router cache invalidation on sign-out:**  
   [AdminShell.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminShell.js) called `router.replace("/admin/login")` after `performAdminSignOut`, without `router.refresh()` to clear Next.js's client Router Cache.

---

## 2. Files Changed

- [src/app/admin/layout.js](file:///Users/pranavagneesh/motherwood-toys/src/app/admin/layout.js)  
  - Updated `AdminAuthGate` to run `requireAdminSessionFromCookies(cookieStore)` for `/admin/login` as well: if `auth.ok` is true, it immediately executes `redirect("/admin")` server-side before rendering the login page; if `auth.ok` is false, it renders `<AdminShell>{children}</AdminShell>` without a redirect loop.
  - Preserved `redirect("/admin/login")` for all other `/admin/*` routes when `!auth.ok`.
- [src/components/AdminLoginClient.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminLoginClient.js)  
  - Added `useRouter()` + `redirectingRef` guard to prevent duplicate redirects.
  - Added `getSafeAdminRedirectPath(target)` to permit only internal `/admin*` paths (rejecting `//`, `://`, `\`, and `/admin/login`).
  - After `submitAdminLogin` succeeds (cookie already set by `/api/admin/auth/login`), clears `password` and calls `router.replace("/admin")` + `router.refresh()`.
  - If initial `/api/admin/auth/session` check finds a valid admin session (client fallback), immediately redirects to `/admin` without flashing the login form or `"Administrator Session Active"`.
- [src/components/AdminShell.js](file:///Users/pranavagneesh/motherwood-toys/src/components/AdminShell.js)  
  - Added `router.refresh()` alongside `router.replace(target)` in `handleSignOut` so client Router Cache is invalidated after cookie cleanup.

---

## 3. Redirect & Session Behaviour

| Scenario | Behaviour |
| --- | --- |
| **A. Successful login** | `POST /api/admin/auth/login` sets HttpOnly/Secure/SameSite cookie; `AdminLoginClient` calls `router.replace("/admin")` + `router.refresh()` once (`redirectingRef` prevents duplicates). |
| **B. Already authenticated admin visits `/admin/login`** | `AdminAuthGate` verifies session server-side via `requireAdminSessionFromCookies` and executes `redirect("/admin")` immediately (no login form flash). |
| **C. Invalid / expired session** | Visiting `/admin/login` renders the login form cleanly (`200`, `private, no-store`, no loop). Visiting `/admin` or `/admin/*` redirects to `/admin/login` via `proxy.js` (missing cookie) or `AdminAuthGate` + `AdminShell` (invalid/expired cookie). |
| **D. Sign out** | `performAdminSignOut` calls `POST /api/admin/auth/logout` (clears cookies), clears `adminUser`, and executes `router.replace("/admin/login")` + `router.refresh()`. Combined with `Cache-Control: private, no-store` in `src/proxy.js`, browser back navigation cannot expose protected admin content. |

---

## 4. Security Verification

- Server-side session verification (`requireAdminSessionFromCookies`) remains authoritative on all protected `/admin` routes and `/admin/login`.
- HttpOnly, Secure, SameSite cookie settings, CSRF Origin verification (`verifyAdminCsrfOrigin`), and strict nonce-based CSP in `src/proxy.js` are completely preserved.
- No Appwrite API keys, session tokens, or `.env.local` values are exposed.
- `getSafeAdminRedirectPath` rejects external URLs, protocol-relative URLs (`//`), and backslashes.

---

## 5. Tests, Lint & Build Results

- **Auth & Security Test Suites** (`node --test tests/phase5-5-login-resilience.test.mjs tests/phase8-1-batch-b-security.test.mjs tests/phase8-2-batch-b-reliability.test.mjs`): **24 / 24 passed** (`0` failed).
- **ESLint (`npm run lint`):** **0 errors** (12 pre-existing warnings).
- **Production Build (`npm run build`):** **Exited with code 0** — all 42/42 routes compiled and built cleanly.
- **HTTP Verification (`next start` on port `3098`):**
  - `GET /admin/login` (unauthenticated): `200`, `Cache-Control: private, no-store`
  - `GET /admin` (unauthenticated): `307` -> `/admin/login`
  - `GET /admin/workshops` (unauthenticated): `307` -> `/admin/login`
  - `GET /admin/login` (expired cookie): `200`, `Cache-Control: private, no-store` (no redirect loop)

