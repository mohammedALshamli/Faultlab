# FaultLab — Open-Source Software & Infrastructure Assurance Platform

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

**FaultLab** is an open-source Software & Infrastructure Assurance Platform built for vibe coders and minimal-cost production teams. Every finding carries **severity, measured evidence, EN/AR fix, cost impact, and retest state** — never bare pass/fail, and never presenting modeled predictions as measured numbers.

See [LICENSE](LICENSE) (Apache-2.0) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Fixed Architecture Stack

| Path | Stack | Responsibility |
|---|---|---|
| `crates/faultlab-contracts` | **Rust** | Single-source shared contracts (`Finding`, `ResourceUsage`, `StreamTick`, `IntakeRunRecord`, `AssuranceReport`, `SbomSummary`, `QaExecutionResult`, `TimelineEvent`) mirrored 1:1 in `apps/web/src/contracts.ts` |
| `apps/api` | **Rust (Axum + Tokio + SQLite)** | Control Plane REST API, SQLite persistence (`data/faultlab.db`), SSE `/api/v1/stream`, Prometheus `/metrics`, Dokploy explicit approval gate, QR device pairing registry |
| `apps/runner` | **Rust** (static `musl` binary) | Hardened isolated container runner (`--read-only`, `--cap-drop=ALL`, `--network=none`, CPU/RAM/PIDs/timeout limits) |
| `engines/` | **Python 3.12+** (FastAPI service) | Decoupled QA, Security, Analysis, Load/Failure, Cost, Deployment, Migration, Fault Injection, Repurposed Device & Bilingual EN/AR WeasyPrint PDF services — **never imports Rust code** |
| `apps/web` | **React + TypeScript (strict) + Vite + TailwindCSS** | 7-screen interactive EN/AR (`RTL↔LTR`) Obsidian dashboard wired live to Rust API + SSE |
| `deploy/observability` | **Prometheus + Grafana + Loki** | Minimal-cost self-hosted observability compose (`<= 576 MB` combined RAM limits) scraping `/metrics` |
| `tests/e2e` | **Playwright-Python** | End-to-end Chromium verification across all 7 live screens + live Rust API + live Python engines |

## Honest Implementation Status (Built & Tested vs. Planned)

### Day 1 — Core Path (Items 1–8)
| # | Module | Status | Verified Behavior & Honest Notes |
|---|---|---|---|
| 1 | **Apache-2.0 `LICENSE`, `CONTRIBUTING.md`, Honest `README.md`** | **Built & Verified** | Complete license, contributor guide, and built-vs-planned matrix. |
| 2 | **Green CI Pipeline (`.github/workflows/ci.yml`)** | **Built & Verified** | Runs `cargo fmt --check`, `clippy -D warnings`, `cargo test`, `ruff`, `mypy --strict`, `pytest`, `tsc --noEmit`, `eslint`, `vite build`, Playwright E2E, and Docker image size reporting. |
| 3 | **GitHub Intake + SQLite Persistence** | **Built & Verified** | Clones repository at exact pinned commit SHA (`git clone` + `git checkout --detach`), detects Node/Python/Rust/Go/Docker/Compose/Postgres/Redis/Terraform, persists runs & replay timelines in SQLite across restarts. |
| 4 | **Security Engine** | **Built & Verified** | Secrets scanner (redacted evidence), dependency CVE scanner, Terraform/Dockerfile Checkov checks (runs `checkov` CLI when installed + built-in Checkov rules), and CycloneDX 1.5 SBOM generation. |
| 5 | **QA Engine & Isolated Runner** | **Built & Verified** | Executes target `pytest` suites inside hardened Docker container when daemon is reachable (transparent `isolated_subprocess_fallback` otherwise), meters real per-test CPU/RAM/duration, and detects flaky tests via automatic reruns. |
| 6 | **Docker / CI Validation Engine** | **Built & Verified** | Static Dockerfile + CI YAML validation plus live `docker build` → `docker run` → HTTP health probe → `docker stats` metering when Docker daemon is available (honestly reports `docker_daemon_unavailable_on_host` when absent). |
| 7 | **Bilingual EN/AR PDF Assurance Report** | **Built & Verified** | Generates real EN (LTR) & AR (full RTL) PDFs via **WeasyPrint** on Linux/Docker (verified in CI; Playwright Chromium PDF fallback on Windows hosts missing GTK DLLs), strictly separating `MEASURED`/`STATIC_ANALYSIS` from `PREDICTED`, with computed Design Verdict. |
| 8 | **Web: Intake & Report Screens + Live SSE** | **Built & Verified** | Interactive React screens wired live to Rust API + SSE with one-click EN/AR PDF download and live Retest workflow. |

### Day 2 — Full Platform Modules (Items 9–16)
| # | Module | Status | Verified Behavior & Honest Notes |
|---|---|---|---|
| 9 | **Load/Failure, Waterfall & Scale Lab** | **Built & Verified** | Real concurrent HTTP ramp + runnable `k6` script generation, real socket-level Timing Waterfall (`DNS`, `TCP connect`, `TLS`, `TTFB`, `Download`), live SIGKILL-to-200OK recovery drill, and 4-stage `PREDICTED` Scale Lab bottleneck model (`DB → Cache → LB → Queue`). |
| 10 | **Observability & Synced Run Replay** | **Built & Verified** | Prometheus + Grafana + Loki compose stack (`deploy/observability/`) + SQLite incident evidence timeline + Run Replay screen with Play/Step/Speed controls synchronizing Topology, Sequence, and Evidence Inspector. |
| 11 | **VPS Sizing & Minimal-Cost Engine** | **Built & Verified** | Budget / Recommended / Growth tiers from measured data, USD & LYD cost per request & per 1M requests, waste detection, and CI Cost Gate (`ALLOW`/`WARN`/`BLOCK`, CLI-callable). |
| 12 | **Deployment Intelligence** | **Built & Verified** | Free Hosting Advisor (Cloudflare/Vercel/Firebase/Self-Hosted), Dokploy Compose/env generator with SQLite-enforced **explicit single-approval gate** (HTTP 403 without approval; zero paid API calls), Backup Advisor (R2/B2/S3) with **live tested SQLite restore SHA-256 drill**, and Firebase FCM v1 validator. |
| 13 | **Specialist Security + NISSA/CBL** | **Built & Verified** | 7 real analyzers (FortiGate `.conf`, AI-Agent/MCP JSON, IAM/Keycloak, Cloud Network VPC/VPN/DNS/TLS, SQL zero-downtime migration safety, Container Image Signing Policy Gate) mapped to **Libyan NISSA** & **Central Bank of Libya (CBL)** controls. |
| 13b | **AWS Local Emulation (`aws/aws-emulator`)** | **Built & Verified** | Official `aws/aws-emulator` (`v1.0.1391`) in `deploy/emulators/docker-compose.emulators.yml` with `--telemetry off`, deploys real S3 + Lambda + DynamoDB sample app (`fixtures/aws_sample_app/`), reports official per-service fidelity scores (`S3: 88.6%`, `Lambda: 86.1%`, `DynamoDB: 95.3%`) & unsupported APIs inside the EN/AR Assurance Report labeled **`SIMULATED`** (never production measurement & never security evidence). |
| 13d | **Floci Multi-Cloud Emulators (AWS/Azure/GCP/OCI)** | **Built & Verified** | Zero-LocalStack open-source Floci family (`floci:4566`, `floci-az:4577`, `floci-gcp:4588`, `floci-oci:4599`) + Azurite (`:10000`) with real Azure & GCP fixtures and passing live container CI tests; all outputs labeled **`SIMULATED`**. |
| 14 | **Migration Readiness (VMware → Proxmox / ZStack)** | **Built & Verified** | Evaluates NSX/vSAN/RDM/Snapshots/Windows VirtIO/FT blockers, sizes N+1 Proxmox VE or ZStack cluster, builds phased waves, and computes 3-year Broadcom license savings (USD & LYD). |
| 15 | **Visual Fault Injection** | **Built & Verified** | Declarative fault catalog where one definition produces (1) runnable execution command + Toxiproxy rule, (2) `PREDICTED` topology propagation map, and (3) bilingual EN/AR explanation + Prometheus alert expression. |
| 16 | **Repurposed Device Server (QR Pairing)** | **Built & Verified** | Pure-Python ISO/IEC 18004 scannable inline SVG QR pairing backed by SQLite, real host hardware probe, SMART/battery-as-UPS assessment, role recommendation, and Linux/Docker/80%-battery auto-config bundle. |

### Notebook & Concept Doc Gap-Closure Modules (Items 1–17)
| # | Capability | Status | Verified Behavior & Honest Scope |
|---|---|---|---|
| 1 | **UI/UX "Not Look AI" Recommender** | **Built & Verified** | Playwright Chromium screenshots + computed CSS/DOM token audit flagging generic AI gradients/emojis/buzzwords, accessibility, and RTL issues with severity, screenshot evidence, and specific fixes (`target_rewritten=False`). |
| 2 | **Database Query Testing (SQLite + PostgreSQL)** | **Built & Verified** | Live SQLite `EXPLAIN QUERY PLAN` + timing measurements + PostgreSQL `EXPLAIN (ANALYZE, FORMAT JSON)` analyzer detecting full scans, missing indexes, slow queries, and N+1 bursts with automatic isolated index retest (`PASSED_RETEST`). |
| 3 | **Read-Only Target Documentation Generator** | **Built & Verified** | Generates EN/AR `README`, `ARCHITECTURE` (Mermaid), `API_REFERENCE`, and `RUNBOOK` purely as artifacts (`target_modified=False`; never overwrites target repo). |
| 4 | **Dev Branch Workflow & Promotion Gate** | **Built & Verified** | Compares `dev` vs `main` Assurance Runs (new regressions, resolved issues, USD/LYD cost delta, Design Verdict) and outputs `APPROVE_PROMOTION` / `HOLD_FOR_FIXES` / `BLOCK_PROMOTION`. |
| 5 | **Kubernetes Testing (k3d/kind + Helm/Manifests)** | **Built & Verified** | Audits manifests/Helm for CPU/RAM limits, liveness/readiness probes, non-root `securityContext`, wildcard RBAC, and `NetworkPolicy`, detects local `k3d`/`kind`/`kubectl`/`helm`, and separates `STATIC_ANALYSIS` from `PREDICTED` sizing. |
| 6 | **Custom Minimal-Cost VPS Config Generator** | **Built & Verified** | Generates complete Compose, Caddy/Nginx reverse proxy, UFW/Windows Firewall, systemd/Task Scheduler, and SHA-256 backup cron bundles for Linux, Windows, and local servers. |
| 7 | **AWS & Multi-Cloud Local Simulation** | **Built & Verified** | Vendored official `aws/aws-emulator` (`--telemetry off`) + Floci AWS/Azure/GCP/OCI + Azurite + Firebase Emulator Suite; `SIMULATED` labels, fidelity scores & unsupported APIs; live container CI green at `$0.00`. |
| 8 | **Real Playwright Screenshots in Report & README** | **Built & Verified** | Real Chromium PNG screenshots embedded directly in EN/AR WeasyPrint Assurance Report PDFs and live FaultLab screenshots below. |
| 9 | **Explicit Project Estimation (Team, Server, Money)** | **Built & Verified** | Explicit `PREDICTED` sections with assumptions & ranges: team headcount/roles, staging vs production server specs, and QA run cost (`$0.00`) vs production monthly/annual cost in USD & LYD. |
| 10 | **Guided Mode + Expert Mode** | **Built & Verified** | Two distinct UI experiences (`Guided` streamlined vibe-coder flow vs `Expert` raw Terraform/commit-pin/JSON inspector) over one shared Rust API + Python engine foundation. |
| 11 | **ZIP Upload Intake** | **Built & Verified** | Secure `.zip` intake alongside GitHub (`/api/v1/intake/zip` + React file picker) with zip-slip traversal protection, 25 MB/500-file caps, and SQLite persistence (`source_mode=zip_upload`). |
| 12 | **Terraform + Ansible Deployment Engine** | **Built & Verified** | Plan review, policy checks, state-vs-desired drift detection, EN/AR rollback notes, and SQLite-enforced explicit approval gate (HTTP 403 → HTTP 200 dry-run; zero remote cloud execution). |
| 13 | **Alibaba Cloud Adapter (`alicloud`, ACK)** | **Built & Verified** | Common provider interface (`AWS`/`Azure`/`GCP`/`OCI`/`Alibaba Cloud`) generating `aliyun/alicloud` ACK HCL with all local emulation & parity gaps surfaced transparently (`GAP-ALICLOUD-01..03`). |
| 14 | **Benchmark Workload Library** | **Built & Verified** | Real manifests in `benchmarks/online-boutique/` & `benchmarks/opentelemetry-demo/` with smoke, k6 load, and fault-injection failure profiles. |
| 15 | **Linux Hardening (CIS + Falco + Vault)** | **Built & Verified** | CIS `sshd_config`/`sysctl.conf` scoring, Falco runtime syscall alert analysis + minimal rule generation, and Vault policy/TTL/dynamic rotation/audit checks. |
| 16 | **Runner Capability Contracts (Windows, ARM64, Bare Metal)** | **Built & Verified** | Rust `RunnerCapabilities` & `evaluate_target_capability` declaring labels for `linux/amd64`, `linux/arm64`, `windows/amd64`, and `bare_metal` with explicit structured `UnsupportedTargetReport`s while execution stays Linux-first. |
| 17 | **Mutation Testing & Docker Swarm Multi-Node** | **Built & Verified** | Real AST mutant generator running live `pytest` per mutant to measure Mutation Score + Docker Swarm `docker-stack.yml` quorum/encrypted-overlay/rollback/limits validator. |

## Live Playwright Screenshots (Captured from Built React Dashboard)

| Intake & Assurance (EN · LTR) | Intake & Assurance (AR · RTL) | Scale Lab |
|---|---|---|
| ![FaultLab Intake EN](docs/screenshots/intake-en.png) | ![FaultLab Intake AR RTL](docs/screenshots/intake-ar-rtl.png) | ![FaultLab Scale Lab](docs/screenshots/scale-lab.png) |

## أدوات مفتوحة منسوخة

يضم مستودع FaultLab نسخاً كاملة من الكود المصدري لسبع أدوات محاكاة سحابية محلية مفتوحة المصدر داخل المجلد [`vendor/`](vendor/README.md) (مع حفظ جميع ملفات التراخيص الأصلية وإشعارات الحقوق في مكانها، وتوثيق كل أداة في [`NOTICE`](NOTICE) و[`vendor/README.md`](vendor/README.md) و[`vendor/VERSIONS.json`](vendor/VERSIONS.json)).

> **إخلاء مسؤولية وإسناد صريح:** الكود المنسوخ داخل مجلد `vendor/` **ليس من عمل أو تأليف FaultLab** بأي حال من الأحوال؛ جميع الحقوق الفكرية والعلامات التجارية والتراخيص تعود بالكامل لمشاريعها الأصلية ومساهميها. يقتصر دور FaultLab على تنسيق تشغيل هذه الأدوات محلياً في وضع المحاكاة (`SIMULATED`) مع تعطيل التتبع (`--telemetry off`) وبدون أي حسابات سحابية أو خطوات مدفوعة.

نشكر جميع فرق ومجتمعات المشاريع المفتوحة التالية على جهودهم الرائعة:

| # | المشروع | الرابط المصدر | النسخة المثبتة | الترخيص الأصلي |
|---|---|---|---|---|
| 1 | **AWS Emulator (Official)** | [github.com/aws/aws-emulator](https://github.com/aws/aws-emulator) | `v1.0.1391` (`dabbeb276549`) | `CC0-1.0` (الجذر) + `Apache-2.0` (`vendor/` مع `NOTICE`) |
| 2 | **Floci (AWS)** | [github.com/floci-io/floci](https://github.com/floci-io/floci) | `2.7.0` (`a1562d0e8111`) | `MIT` |
| 3 | **Floci AZ (Azure)** | [github.com/floci-io/floci-az](https://github.com/floci-io/floci-az) | `0.20.0` (`56c5d113e590`) | `MIT` |
| 4 | **Floci GCP (Google Cloud)** | [github.com/floci-io/floci-gcp](https://github.com/floci-io/floci-gcp) | `0.16.0` (`ab2a2a8722fb`) | `MIT` |
| 5 | **Floci OCI (Oracle Cloud)** | [github.com/floci-io/floci-oci](https://github.com/floci-io/floci-oci) | `0.9.1` (`e1aa667e3e4a`) | `MIT` |
| 6 | **Azure Azurite** | [github.com/Azure/Azurite](https://github.com/Azure/Azurite) | `v3.38.0` (`f049fde4517a`) | `MIT` |
| 7 | **Firebase Emulator Suite (`firebase-tools`)** | [github.com/firebase/firebase-tools](https://github.com/firebase/firebase-tools) | `v16.0.1` (`d6c5cc868ce7`) | `MIT` (وفق ملف `LICENSE` الأصلي، مع مكونات محاكاة مرخصة بـ `Apache-2.0`) |

لتحديث الأدوات المنسوخة يدوياً إلى أحدث إصدار (ولا يُشغَّل تلقائياً في CI أبداً):
```bash
./vendor-update.sh           # تحديث كل الأدوات السبع وعرض الفروقات
./vendor-update.sh floci-az  # تحديث أداة محددة فقط
```

### Future Roadmap (Planned Post-v1)
- Multi-tenant RBAC & OIDC SSO login for shared team workspaces.
- Live remote Dokploy webhook execution after explicit user approval & configured endpoint secret.
- Continuous scheduled background re-scans & Slack/Telegram/FCM webhook dispatch.

## Local Verification Commands

```bash
# 1. Rust formatting, strict clippy & unit/integration tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# 2. Python engines lint, strict typecheck & unit/integration tests
ruff check --config engines/pyproject.toml engines tests/e2e
mypy --config-file engines/pyproject.toml engines/faultlab_engines
pytest engines/tests -v

# 3. React + TypeScript web strict checks & production build
cd apps/web && npm ci && npm run typecheck && npm run lint && npm run build

# 4. Playwright end-to-end tests across all 7 live screens
pytest tests/e2e -v
```
