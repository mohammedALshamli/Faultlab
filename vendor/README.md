# Vendored Open-Source Local Cloud Emulators (`vendor/`)

FaultLab vendors open-source local cloud emulation tools directly inside `vendor/<tool>/` with **zero nested `.git/` directories**, **all original `LICENSE` and `NOTICE` files preserved verbatim in place** (and archived in `vendor/LICENSES/`), and a single reproducible update command ([`../vendor-update.sh`](../vendor-update.sh)).

> **Attribution & Non-Ownership Notice:** None of the code under `vendor/` is authored by FaultLab. All copyrights, trademarks, and license terms belong strictly to the upstream projects listed below and in the repository root [`../NOTICE`](../NOTICE).

## Vendored Tools Inventory

| # | Tool | Source URL | Pinned Version (Tag / Commit SHA) | License(s) Preserved | Sync Date | Vendored Size (Files) | Exact Update Command |
|---|---|---|---|---|---|---|---|
| 1 | **AWS Emulator (Official)** | https://github.com/aws/aws-emulator | `v1.0.1391` (`dabbeb2765490831c12bced635461158e359050a`) | `CC0-1.0` (`vendor/aws-emulator/LICENSE`) **+** `Apache-2.0` (`vendor/aws-emulator/vendor/LICENSE` & `NOTICE`) | `2026-12-25` | `3.30 MB` (`90` files — full core, router, embedded & all 8 Apache-2.0 framework crates; see Pruned Log below) | `./vendor-update.sh aws-emulator` (or `./vendor-update.sh --full-aws aws-emulator` on >100 GB Linux host) |
| 2 | **Floci (AWS)** | https://github.com/floci-io/floci | `2.7.0` (`a1562d0e8111a25ada205dfd7b045fffd899b664`) | `MIT` (`vendor/floci/LICENSE`) | `2026-12-25` | `159.22 MB` (`11,179` files) | `./vendor-update.sh floci` |
| 3 | **Floci AZ (Azure)** | https://github.com/floci-io/floci-az | `0.20.0` (`56c5d113e5909019d7d0a995642130bcaccfbebc`) | `MIT` (`vendor/floci-az/LICENSE`) | `2026-12-25` | `18.66 MB` (`1,565` files) | `./vendor-update.sh floci-az` |
| 4 | **Floci GCP (Google Cloud)** | https://github.com/floci-io/floci-gcp | `0.16.0` (`ab2a2a8722fb3461c57eeb08271634261e5e049d`) | `MIT` (`vendor/floci-gcp/LICENSE`) | `2026-12-25` | `14.44 MB` (`1,280` files) | `./vendor-update.sh floci-gcp` |
| 5 | **Floci OCI (Oracle Cloud)** | https://github.com/floci-io/floci-oci | `0.9.1` (`e1aa667e3e4a753b767a4b449e627f9c8944c43c`) | `MIT` (`vendor/floci-oci/LICENSE`) | `2026-12-25` | `8.32 MB` (`916` files) | `./vendor-update.sh floci-oci` |
| 6 | **Azure Azurite** | https://github.com/Azure/Azurite | `v3.38.0` (`f049fde4517aa76917266dc637ff525f8990210b`) | `MIT` (`vendor/azurite/LICENSE`) | `2026-12-25` | `7.23 MB` (`623` files) | `./vendor-update.sh azurite` |
| 7 | **Firebase Emulator Suite (`firebase-tools`)** | https://github.com/firebase/firebase-tools | `v16.0.1` (`d6c5cc868ce754ef4dbf7ffc391696410bfcce1b`) | `MIT` (`vendor/firebase-tools/LICENSE`; Apache-2.0 emulator components noted upstream) | `2026-12-25` | `16.84 MB` (`2,110` files) | `./vendor-update.sh firebase-tools` |

**Total vendored source on disk:** `17,763` files / `228.01 MB` (zero files > 10 MB, zero nested `.git/` directories).

---

## Pruned Non-Source & Oversized Items Log (`vendor/PRUNED_LOG.json`)

Only non-source artifacts (nested `.git/` metadata, build caches, `node_modules/`, `target/`, and files/suites exceeding GitHub/CI disk budgets) were pruned during vendoring. Every single pruned path is recorded below and in [`PRUNED_LOG.json`](PRUNED_LOG.json):

| Tool | Pruned Path | Size Pruned | Reason |
|---|---|---|---|
| `aws-emulator` | `.git/` | `16.00 MB` | Nested Git metadata removed (no embedded `.git` dirs) |
| `aws-emulator` | `issues/` (`35,932` files) | `~75.00 MB` | Upstream issue-tracker markdown docs (not source code) |
| `aws-emulator` | `core/router/tests/` (`3,145` files) | `64.66 MB` | Large upstream integration test fixtures exceeding CI/repo budget |
| `aws-emulator` | `services/` (`463` generated AWS service crates, `89,075` files) | `~1,850.00 MB` | Upstream `aws/aws-emulator` repo is `2.15 GB` (`128,242` files) and per AWS's own `README.md` compiling all 463 service crates requires **>100 GB free disk for `target/`** (exceeding both GitHub's 1 GB recommended repo ceiling and GitHub Actions `ubuntu-latest`'s ~14–25 GB disk). All 8 Apache-2.0 core runtime/server/engine/smithy/telemetry crates (`vendor/aws-emulator/vendor/`), `core/router/src/`, `core/embedded/`, `Cargo.toml`, `Cargo.lock`, and **both** `CC0-1.0` + `Apache-2.0` + `NOTICE` files are vendored verbatim and compiled/tested directly in CI (`deploy/emulators/aws-emulator.Dockerfile` Stage 1). Run `./vendor-update.sh --full-aws aws-emulator` on a >100 GB Linux workstation to hydrate all 463 crates. |
| `floci` | `.git/` | `34.45 MB` | Nested Git metadata removed |
| `floci` | `.mvn/` | `0.00 MB` | Maven wrapper cache dir pruned during initial sync (Docker build uses system `maven`) |
| `floci-az` | `.git/` | `4.49 MB` | Nested Git metadata removed |
| `floci-az` | `.mvn/` | `0.00 MB` | Maven wrapper cache dir pruned during initial sync (Docker build uses system `maven`) |
| `floci-gcp` | `.git/` | `3.33 MB` | Nested Git metadata removed |
| `floci-gcp` | `.mvn/` | `0.00 MB` | Maven wrapper cache dir pruned during initial sync (Docker build uses system `maven`) |
| `floci-oci` | `.git/` | `2.14 MB` | Nested Git metadata removed |
| `floci-oci` | `.mvn/` | `0.00 MB` | Maven wrapper cache dir pruned during initial sync (Docker build uses system `maven`) |
| `azurite` | `.git/` | `1.39 MB` | Nested Git metadata removed |
| `firebase-tools` | `.git/` | `4.59 MB` | Nested Git metadata removed |

---

## Updating Vendored Tools (Manual Only — Never Auto-Updated in CI)

```bash
# Sync ALL 7 tools to their latest GitHub release tags and inspect git diff
./vendor-update.sh

# Sync a single tool to its latest release tag
./vendor-update.sh floci-az

# Re-sync cleanly to the exact pinned versions in vendor/VERSIONS.json
./vendor-update.sh --pinned
```

## Non-Negotiable Safety, Telemetry & Licensing Rules
1. **NO LocalStack** (community edition sunset March 2026; requires auth token).
2. **Telemetry OFF** (`--telemetry off` and `EMULATOR_TELEMETRY=off` enforced in `deploy/emulators/aws-emulator.Dockerfile` and `deploy/emulators/docker-compose.emulators.yml`).
3. **SIMULATED ONLY**: Every check executed against any vendored local emulator carries `evidence_kind: "SIMULATED"`, is **never** presented as production measurements, and is **strictly rejected** as security-test evidence (`assert_not_security_evidence`).
4. **Zero Cloud Accounts & Zero Paid Steps**: All builds and checks run 100% locally at `$0.00`.
