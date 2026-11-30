# Phase 7.3: Connectivity Results
## MotherWood Toys | Single-Request `GET` Probes on Preview URL

**Date:** 2026-11-29  
**Target:** `https://motherwood-toys-git-main-pranav-agneesh-ms-projects.vercel.app`  
**Methodology:** Single `GET` request per endpoint (`redirect: "manual"`, 10 s timeout). Zero load tests executed.

| Endpoint | HTTP Status | Response Time (ms) | Content-Type | `X-Request-ID` | `x-vercel-cache` | Observed Response |
|---|---:|---:|---|---|---|---|
| `/` | **`302`** | 1,008.46 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` (`Protected by Vercel Authentication`) |
| `/products/koala-swing` | **`302`** | 445.89 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` |
| `/api/settings` | **`302`** | 303.41 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` |
| `/api/instagram` | **`302`** | 81.66 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` |
| `/api/workshops` | **`302`** | 340.01 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` |
| `/api/health/appwrite` | **`302`** | 303.03 | `text/plain` | `none` | `none` | Redirect to `https://vercel.com/sso-api?...` |

