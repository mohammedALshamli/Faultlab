# Vendored Local Cloud Emulators (Pinned Full-Source Submodules)

All 7 open-source local cloud emulators are pinned as exact immutable Git submodule commits (`160000` gitlinks in `.gitmodules`) and recorded with their exact release tags, commit SHAs, and verbatim preserved license texts in `vendor/VERSIONS.json` and `vendor/LICENSES/`.

> **Why pinned Git submodules?** `aws/aws-emulator` alone is a >2.1 GB upstream repository containing 380 Rust service crates. Pinning exact immutable commit SHAs via `.gitmodules` guarantees reproducible, auditable full-source checkouts without breaking GitHub repository push limits or slowing CI builds.

## Pinned Inventory

| # | Tool | Upstream Repository | Release Tag | Exact Pinned Commit SHA | License(s) Preserved | Port |
|---|---|---|---|---|---|---|
| 1 | **AWS Emulator (Official)** | `aws/aws-emulator` | `v1.0.1391` | `dabbeb2765490831c12bced635461158e359050a` | `CC0-1.0` + `vendor/` `Apache-2.0` + `NOTICE` | `9297` |
| 2 | **Floci (AWS)** | `floci-io/floci` | `2.7.0` | `a1562d0e8111a25ada205dfd7b045fffd899b664` | `MIT` | `4566` |
| 3 | **Floci AZ (Azure)** | `floci-io/floci-az` | `0.20.0` | `56c5d113e5909019d7d0a995642130bcaccfbebc` | `MIT` | `4577` |
| 4 | **Floci GCP (Google Cloud)** | `floci-io/floci-gcp` | `0.16.0` | `ab2a2a8722fb3461c57eeb08271634261e5e049d` | `MIT` | `4588` |
| 5 | **Floci OCI (Oracle Cloud)** | `floci-io/floci-oci` | `0.9.1` | `e1aa667e3e4a753b767a4b449e627f9c8944c43c` | `MIT` | `4599` |
| 6 | **Azure Azurite** | `Azure/Azurite` | `v3.38.0` | `f049fde4517aa76917266dc637ff525f8990210b` | `MIT` | `10000` |
| 7 | **Firebase Emulator Suite** | `firebase/firebase-tools` | `v16.0.1` | `d6c5cc868ce754ef4dbf7ffc391696410bfcce1b` | `MIT` (verbatim upstream LICENSE) | `4000` |

## Hydrating Full Vendored Source Locally

```bash
# Hydrate all 7 pinned repositories at exact commit SHAs (shallow full tree)
bash scripts/hydrate_vendors.sh

# Or hydrate a single tool, e.g. floci-az
git submodule update --init --depth 1 vendor/floci-az
```

## Non-Negotiable Safety & Licensing Rules
- **NO LocalStack** (community edition sunset March 2026; requires auth token).
- **Telemetry OFF** (`--telemetry off` and `EMULATOR_TELEMETRY=off` on `aws/aws-emulator`).
- **SIMULATED ONLY**: Every check executed against any local emulator MUST carry `evidence_kind: "SIMULATED"` and is **strictly prohibited** from being used as production measurement or security-test evidence (per official AWS Emulator guidance).
