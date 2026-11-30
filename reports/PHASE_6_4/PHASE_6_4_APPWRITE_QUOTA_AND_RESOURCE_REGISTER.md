# Phase 6.4: Appwrite Quota and Resource Register
## MotherWood Toys | Published Limits vs. Unverified Account Usage

**Audit Date:** 2026-11-29  
**Documentation Access Date:** 2026-11-29 (`https://appwrite.io/docs`, `https://appwrite.io/pricing`)

---

## 1. Appwrite Cloud Quotas & Verification Status

| Resource | Free Plan (Published) | Pro Plan (Published) | Actual Account Plan & Consumption |
|---|---|---|---|
| **API Bandwidth** | 5 GB/month | 2 TB/month | **UNVERIFIED: Account-specific usage requires dashboard confirmation.** |
| **Storage** | 2 GB | 150 GB | **UNVERIFIED: Account-specific usage requires dashboard confirmation.** |
| **Database Reads** | 500,000/month *(counted by returned rows)* | 1,750,000/month *(counted by returned rows)* | **UNVERIFIED: Account-specific usage requires dashboard confirmation.** |
| **Database Writes** | 250,000/month | 750,000/month | **UNVERIFIED: Account-specific usage requires dashboard confirmation.** |
| **Quota Exhaustion & Inactivity** | Free projects freeze when limits are reached and pause after 1 week of inactivity | Overage billing applies | **UNVERIFIED** |

---

## 2. Capacity Modelling Assumptions
- **Current Usage:** Minimal dataset (3 records, 2 files verified in staging); cached public APIs minimize Appwrite reads.
- **Moderate / High Growth Bottleneck:** On Free tier, **Database Reads (500k returned rows/mo)** and **API Bandwidth (5 GB/mo)** are the first bottlenecks if uncached endpoints or large admin scans run frequently. Confirming Pro tier before Phase 6.5 load testing is mandatory.

