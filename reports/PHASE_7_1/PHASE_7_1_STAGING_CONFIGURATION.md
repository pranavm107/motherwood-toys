# Phase 7.1: Staging Configuration Requirements
## MotherWood Toys | Required Environment & Isolation Setup

**Date:** 2026-11-29  
*(Variable names only; zero secret values included.)*

1. **Vercel Preview / Staging Deployment Environment Variables:**
   - `NEXT_PUBLIC_APPWRITE_ENDPOINT` (`https://sgp.cloud.appwrite.io/v1`)
   - `NEXT_PUBLIC_APPWRITE_PROJECT_ID` (`motherwood-toys-staging`)
   - `APPWRITE_API_KEY` (staging project API key only)
   - `APPWRITE_DATABASE_ID` (`motherwood-database-staging`)
   - `APPWRITE_IMAGES_BUCKET_ID` (`motherwood_media_staging`)
   - `NEXT_PUBLIC_SITE_URL` (staging Preview URL)
   - `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` (**must** point to a dedicated staging Upstash DB; if unavailable on Free plan, do not run write/login load tests)
2. **k6 Runner Environment Variables:**
   - `STAGING_BASE_URL`, `LOAD_TEST_STAGING_CONFIRMED=true`, `LOAD_TEST_STAGE`, `LOAD_TEST_MAX_VUS`, `LOAD_TEST_LARGE_SCALE_APPROVED` (for >50 VUs), `LOAD_TEST_ALLOW_WRITES`, `LOAD_TEST_WORKSHOP_ID`, `LOAD_TEST_ADMIN_EMAIL`, `LOAD_TEST_ADMIN_PASSWORD`.

