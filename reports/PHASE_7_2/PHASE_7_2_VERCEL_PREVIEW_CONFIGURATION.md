# Phase 7.2: Vercel Preview Configuration
## MotherWood Toys | Staging Deployment & Environment Requirements

**Date:** 2026-11-29  
**Vercel Preview Deployment Status:** **PENDING** *(Vercel CLI not installed locally; no Preview URL deployed or verified in this phase.)*

---

## 1. Required Vercel Preview Environment Variables (Names Only)

| Variable Name | Required Preview Target | Notes |
|---|---|---|
| `NEXT_PUBLIC_APPWRITE_ENDPOINT` | `https://sgp.cloud.appwrite.io/v1` | Appwrite Singapore endpoint |
| `NEXT_PUBLIC_APPWRITE_PROJECT_ID` | `motherwood-toys-staging` | Must **not** equal production project ID |
| `APPWRITE_API_KEY` | Staging API key | Must belong to `motherwood-toys-staging` |
| `APPWRITE_DATABASE_ID` | `motherwood-database-staging` | Staging TablesDB |
| `APPWRITE_IMAGES_BUCKET_ID` | `motherwood_media_staging` | Staging bucket (`fileSecurity: true`) |
| `NEXT_PUBLIC_SITE_URL` | Vercel Preview `https://...` URL | Preview origin |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Dedicated staging Upstash DB | **Not yet provisioned** (Free Upstash allows 1 DB); keep write/login load tests disabled |

