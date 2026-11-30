# Phase 6.5: Storage Workload Report
## MotherWood Toys | Stage G Staging Bucket Workload & Security Test

**Date:** 2026-11-29  
**Target:** `motherwood-toys-staging` / `motherwood_media_staging` (`fileSecurity: true`, 2 synthetic 10,248-byte PNG files, 100% cleaned up).

| Operation | File Type | Status | Size | Latency (ms) |
|---|---|---:|---:|---:|
| `storage.createFile()` | Public `prd-p65-*` (`Role.any()`) | `201` | 10,248 B | 684.99 |
| `storage.createFile()` | Private `ref-p65-*` (`[]`) | `201` | 10,248 B | 448.61 |
| Anonymous HTTP `GET /view` | Public `prd-p65-*` | **`200`** | 10,248 B | — |
| Anonymous HTTP `GET /view` | Private `ref-p65-*` | **`404`** | — | — |
| Server SDK `getFileDownload()` | Private `ref-p65-*` | **`200`** | 10,248 B | 224.23 |
| `storage.deleteFile()` (cleanup) | Both synthetic files | **`204`** | — | — |

