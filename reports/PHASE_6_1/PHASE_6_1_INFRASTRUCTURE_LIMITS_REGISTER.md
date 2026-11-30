# Phase 6.1: Infrastructure Limits Register
## MotherWood Toys | Platform Quotas, Documentation & Verification Status

**Audit Date:** 2026-11-29  
**Documentation Access Date:** 2026-11-29  
**Official Documentation Sources:**
- Vercel Docs: `https://vercel.com/docs` (Functions, Fluid Compute, Limits & Pricing)
- Appwrite Docs & Pricing: `https://appwrite.io/docs`, `https://appwrite.io/pricing` (Cloud Quotas, Rate Limits, Storage, Databases)
- Upstash Docs: `https://upstash.com/docs` (Redis Pricing, Quotas, Throughput)

> **Evidence Classification Key:**
> - **VERIFIED:** Confirmed from the current account dashboard or authoritative account-specific data.
> - **DOCUMENTED:** Confirmed from current official provider documentation (accessed 2026-11-29).
> - **OBSERVED:** Measured directly during an actual controlled test or repository inspection.
> - **UNVERIFIED:** Requires dashboard access, account-specific confirmation, or further investigation.
> - **NOT APPLICABLE:** The service or feature is not currently used.

---

## 1. Account-Specific Verification Status

No external provider dashboards (Vercel, Appwrite Cloud, Upstash) are accessible from this read-only repository environment. Therefore, **all account-specific plans, active regions, and current monthly usage/quotas are `UNVERIFIED`**. We do **not** assume whether the project runs on Vercel Hobby or Pro, Appwrite Free or Pro, or Upstash Free, Pay-As-You-Go (PAYG), or Fixed.

---

## 2. Infrastructure Limits Register

| Infrastructure | Limit or Metric | Value & Unit | Applicable Plan | Type (Hard Limit / Quota / Estimate / Observed) | Source URL & Access Date | Verification Status | Account-Specific Verification Requirement |
|---|---|---|---|---|---|---|---|
| **Vercel** | Account Plan | Unknown (Hobby vs. Pro vs. Enterprise) | Account-level | Plan Tier | Repository inspection (`vercel.json` absent); `https://vercel.com/docs` (2026-11-29) | **UNVERIFIED** | Confirm active plan in Vercel Dashboard -> Team/Project Settings -> Billing. |
| **Vercel** | Function Concurrency (Platform Ceiling) | Hobby & Pro: autoscaling up to **30,000 concurrent executions**; Enterprise: **100,000+ concurrent executions**. *Platform limit only — not a capacity guarantee for MotherWood Toys.* | Hobby / Pro / Enterprise | Hard Platform Limit | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Account behavior **UNVERIFIED**) | Verify Fluid Compute status and concurrent execution metrics in Vercel Dashboard. |
| **Vercel** | Execution Duration (Fluid Compute) | Hobby: max **300 s**; Pro: max **800 s**; Enterprise: max **800 s**. No `maxDuration` export in repo. | Hobby / Pro / Enterprise | Hard Limit (per plan) | `https://vercel.com/docs` (2026-11-29); codebase scan | **DOCUMENTED** (Effective plan cap **UNVERIFIED**) | Confirm Fluid Compute is enabled and check plan tier in Vercel Dashboard. |
| **Vercel** | Execution Duration (Non-Fluid Compute) | Separate legacy serverless limits apply if Fluid Compute is disabled (plan-dependent lower caps; e.g., Hobby 60 s, Pro 300 s, Enterprise 900 s). | Hobby / Pro / Enterprise | Hard Limit (per plan) | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Account setting **UNVERIFIED**) | Verify whether Fluid Compute is enabled on the production project. |
| **Vercel** | Function Memory | Hobby: up to 2 GB; Pro/Enterprise: up to 4 GB | Hobby / Pro / Enterprise | Hard Limit (per plan) | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Project setting **UNVERIFIED**) | Check Project Settings -> Functions -> Function Memory. |
| **Vercel** | Function Invocations | Hobby: 1,000,000 invocations/mo, 4 hrs Active CPU, 360 GB-hrs; Pro: usage/credit-based | Hobby / Pro | Monthly Quota | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Usage -> Serverless Functions in Vercel Dashboard. |
| **Vercel** | Fast Data Transfer (CDN Bandwidth) | Hobby: 100 GB/mo; Pro: credit/on-demand (~$0.15/GB overage) | Hobby / Pro | Monthly Quota | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Usage -> Fast Data Transfer in Vercel Dashboard. |
| **Vercel** | Fast Origin Transfer | Hobby: 10 GB/mo; Pro: credit/on-demand | Hobby / Pro | Monthly Quota | `https://vercel.com/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Usage -> Fast Origin Transfer in Vercel Dashboard. |
| **Vercel** | Deployment Region | `bom1` noted in historical Phase 5.2 report | Project-level | Historically Observed | `reports/PHASE_5_2_PERFORMANCE_COMPARISON.md:6` | **OBSERVED** (Current setting **UNVERIFIED**) | Confirm Production Function Region in Vercel Project Settings -> Functions. |
| **Appwrite** | Subscription Plan | Unknown (Free vs. Pro) | Account-level | Plan Tier | `https://appwrite.io/docs`, `https://appwrite.io/pricing` (2026-11-29) | **UNVERIFIED** | Confirm active plan in Appwrite Cloud Console -> Organization -> Billing. |
| **Appwrite** | API Bandwidth | Free: **5 GB/month**; Pro: **2 TB/month** | Free / Pro | Monthly Quota | `https://appwrite.io/pricing`, `https://appwrite.io/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Project -> Usage -> Bandwidth in Appwrite Console. |
| **Appwrite** | Storage Quota | Free: **2 GB**; Pro: **150 GB** | Free / Pro | Total / Monthly Quota | `https://appwrite.io/pricing`, `https://appwrite.io/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Project -> Usage -> Storage (`motherwood_media` bucket). |
| **Appwrite** | Database Reads | Free: **500,000/month**; Pro: **1,750,000/month**. *Counted by returned rows, not simply API request count.* | Free / Pro | Monthly Quota | `https://appwrite.io/pricing`, `https://appwrite.io/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Project -> Usage -> Databases in Appwrite Console. |
| **Appwrite** | Database Writes | Free: **250,000/month**; Pro: **750,000/month** | Free / Pro | Monthly Quota | `https://appwrite.io/pricing`, `https://appwrite.io/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check Project -> Usage -> Databases in Appwrite Console. |
| **Appwrite** | Quota Exhaustion & Inactivity | Free: **projects freeze when resource limits are reached** and **pause after one week of inactivity**. Pro: overage billing applies. | Free / Pro | Plan Behavior | `https://appwrite.io/docs`, `https://appwrite.io/pricing` (2026-11-29) | **DOCUMENTED** (Plan **UNVERIFIED**) | Confirm plan tier and billing/overage alerts in Appwrite Console. |
| **Appwrite** | API Rate Limits | Client SDKs: strict hourly route rate limits (HTTP `429`); Server SDK (`APPWRITE_API_KEY`): exempt from client abuse limits | All Cloud Plans | Hard Platform Limit | `https://appwrite.io/docs` (2026-11-29) | **DOCUMENTED** | Confirm whether any client-side SDK calls remain active in browser flows. |
| **Appwrite** | Project Endpoint & Region | `https://sgp.cloud.appwrite.io/v1` (Singapore) | Project-level | Observed Config | `.env.example:2`, `next.config.mjs:32,47` | **OBSERVED** | Confirm production `NEXT_PUBLIC_APPWRITE_ENDPOINT` matches `sgp.cloud.appwrite.io`. |
| **Upstash** | Subscription Plan | Unknown (Free vs. Pay-As-You-Go vs. Fixed). Actively integrated in `src/lib/rateLimit.js`. | Account-level | Plan Tier | `https://upstash.com/docs` (2026-11-29); `src/lib/rateLimit.js:2-3` | **UNVERIFIED** | Confirm active plan in Upstash Console -> Database -> Details/Billing. |
| **Upstash** | Monthly Command Allowance | Free: 500,000 commands/mo; PAYG: $0.20 per 100,000 commands; Fixed: unlimited commands (flat tier) | Free / PAYG / Fixed | Monthly Quota / Billing | `https://upstash.com/docs` (2026-11-29) | **DOCUMENTED** (Account quota **UNVERIFIED**) | Confirm active plan and monthly command usage in Upstash Console. |
| **Upstash** | Throughput (Plan Ceiling vs. Measured) | Published plan ceiling: up to **10,000 commands/sec** (Free & PAYG; tier-dependent on Fixed). *Documented plan ceiling only — MotherWood Toys has NOT demonstrated 10,000 commands/sec in measured application throughput.* | Free / PAYG / Fixed | Documented Platform Ceiling | `https://upstash.com/docs` (2026-11-29) | **DOCUMENTED** (App throughput **NOT TESTED**) | Confirm database tier and region latency in Upstash Console. |
| **Upstash** | Bandwidth & Storage | Free: 10 GB/mo bandwidth, 250 MB storage; PAYG: 200 GB free bandwidth, 1 GB free storage (up to 100 GB); Fixed: tier-dependent | Free / PAYG / Fixed | Monthly Quota | `https://upstash.com/docs` (2026-11-29) | **DOCUMENTED** (Account usage **UNVERIFIED**) | Check bandwidth, storage, and whether a monthly spending budget cap is set (which rate-limits on breach). |
| **Application** | Appwrite Read Timeout | `5,000 ms` (session/health), `8,000 ms` (cachedPublic/adminRead/login) | Application-wide | Observed Hard Config | `src/lib/appwrite/readTimeout.js:16-21`, `adminLogin.js:13` | **OBSERVED** | N/A (enforced in code; note `node-appwrite@32.3.0` lacks `AbortSignal`). |
| **Application** | Payload & Upload Limits | `16 KB` (workshop reg JSON), `32 KB` (enquiry JSON), `5 MB` (`MAX_MEDIA_FILE_BYTES`) | Application-wide | Observed Hard Config | `src/app/api/workshops/[id]/registrations/route.js:50`, `enquiries/route.js:83`, `storage.js:10` | **OBSERVED** | N/A (enforced in code). |

---

## 3. Distinguishing Platform Limits, Quotas & Application Throughput

1. **Vercel Concurrency (`30,000` Hobby/Pro, `100,000+` Enterprise):** These are Vercel platform autoscaling ceilings, **not** a capacity guarantee for MotherWood Toys. Effective concurrency is constrained by downstream Appwrite/Upstash latency, regional capacity, and plan quotas.
2. **Appwrite Database Reads (Row-Based Metering):** Appwrite counts database reads by **returned rows**, not simply by API request count. Therefore, unindexed or broad queries (e.g., `Query.limit(100)` or `health.js` omitting `Query.limit(1)`) consume proportionally more read quota than single-row lookups.
3. **Upstash Throughput (`10,000 commands/sec` ceiling):** Published plan throughput is a Redis tier ceiling, not measured end-to-end MotherWood Toys application throughput.
