# FaultLab — Software & Infrastructure Assurance Platform

**FaultLab** is an open-source Software & Infrastructure Assurance Platform built for vibe coders: GitHub intake, code/QA/security checks, Docker/CI validation, load and failure testing, observability, minimal-cost VPS sizing, migration readiness, and an evidence-based bilingual (EN/AR) Assurance Report where every finding carries **severity, measured evidence, fix, cost, and retest state**.

## Tech Stack

| Path | Language & Runtime | Responsibility |
|---|---|---|
| `crates/faultlab-contracts` | **Rust** | Shared evidence-based contracts (`Finding`, `ResourceUsage`, `StreamTick`, `EngineJobRequest`, `IntakeRequest`) |
| `apps/api` | **Rust (Axum + Tokio)** | Control Plane REST API, Prometheus `/metrics`, live SSE `/api/v1/stream`, Python engine orchestration |
| `apps/runner` | **Rust** (single lightweight binary) | Isolated execution runner; enforces hardened minimal-resource containers & calls Python `engines/` over HTTP |
| `engines/` | **Python 3.12+** (separate service) | QA, Security, Analysis & Bilingual RTL PDF Report services (`FastAPI`, `Pytest`, `Playwright`, `WeasyPrint`) — **never imports Rust code** |
| `apps/web` | **React + TypeScript + Vite + TailwindCSS** | Interactive EN/AR (RTL↔LTR) dashboard talking to Rust API over REST + SSE; contract types mirrored once in `apps/web/src/contracts.ts` |
| `tests/e2e` | **Playwright-Python** | End-to-end Chromium verification against React web app + live Rust API + live Python engines |

## Current Implementation Status (Built vs. Planned)

### Web Screens (`apps/web`)
| # | Screen | Status | Details |
|---|---|---|---|
| 01 | **GitHub Intake & Assurance** | **Built & Verified** | Live EN/AR (RTL↔LTR) intake form, vulnerable/hardened presets, Dockerfile & CI analysis via Rust API → Python engine, minimal-cost VPS sizing, measured QA resource usage, evidence cards, and live Retest workflow. |
| 02 | **Scale Lab** | Planned | Placeholder route in navigation; not built yet. |
| 03 | **Run Replay** | Planned | Placeholder route in navigation; not built yet. |
| 04 | **Observability & SVG Charts** | Planned | Placeholder route in navigation (live SSE heartbeat & SVG sparkline active in shell); full dashboards not built yet. |
| 05 | **Minimal-Cost VPS Sizing** | Planned | Placeholder route in navigation; full calculator not built yet. |
| 06 | **Security & Migration** | Planned | Placeholder route in navigation; not built yet. |
| 07 | **Assurance Report (EN/AR)** | Planned | Placeholder route in navigation; full report viewer & PDF export not built yet. |

### Python Engines (`engines/`) & Runner (`apps/runner`)
| Component | Status | Details |
|---|---|---|
| **Analysis & Retest Engine (`engines/faultlab_engines/analysis`)** | **Built & Verified** | Real Dockerfile validation (`FL-DOCKER-*`), CI workflow checks (`FL-CI-*`), minimal-cost VPS tiering, `tracemalloc`/CPU resource accounting, and live finding retesting (`/v1/analysis/intake`, `/v1/analysis/retest`). |
| **QA Engine (`engines/faultlab_engines/qa`)** | Planned | Scaffold endpoint wired; Pytest/Playwright workload runner not built yet. |
| **Security Engine (`engines/faultlab_engines/security`)** | Planned | Scaffold endpoint wired; Checkov, Ansible, FortiGate & AI/MCP analyzers not built yet. |
| **Reports Engine (`engines/faultlab_engines/reports`)** | Planned | Bilingual EN/AR RTL HTML scaffold wired; WeasyPrint PDF generation not built yet. |
| **Isolated Runner (`apps/runner`)** | Scaffold Verified | Single static Rust binary (`musl` + `scratch`), host capability detection & hardened container command builder; container job loop not built yet. |

## Local Verification Commands

```bash
# Rust formatting, strict clippy & tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# React + TypeScript web checks & production build
cd apps/web && npm ci && npm run typecheck && npm run lint && npm run build

# Python engines lint, strict typecheck & unit tests
ruff check --config engines/pyproject.toml engines tests/e2e
mypy --config-file engines/pyproject.toml engines/faultlab_engines
pytest engines/tests -v

# Playwright end-to-end tests (with uvicorn on :8000 and faultlab-api on :4000)
pytest tests/e2e -v
```
