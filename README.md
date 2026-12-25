# FaultLab — Software & Infrastructure Assurance Platform

**FaultLab** is an open-source Software & Infrastructure Assurance Platform built for vibe coders: GitHub intake, code/QA/security checks, Docker/CI validation, load and failure testing, observability, minimal-cost VPS sizing, migration readiness, and an evidence-based bilingual (EN/AR) Assurance Report where every finding carries **severity, measured evidence, fix, cost, and retest state**.

## Exact Stack (No React, No TypeScript)

| Path | Language & Runtime | Responsibility |
|---|---|---|
| `crates/faultlab-contracts` | **Rust** (Native + `wasm32`) | Shared evidence-based contracts (`Finding`, `ResourceUsage`, `StreamTick`, `EngineJobRequest`) |
| `apps/api` | **Rust (Axum + Tokio)** | Control Plane REST API, Prometheus `/metrics`, live SSE `/api/v1/stream` |
| `apps/runner` | **Rust** (single lightweight binary) | Isolated execution runner; enforces hardened minimal-resource containers & calls Python `engines/` over HTTP |
| `engines/` | **Python 3.12+** (separate service) | QA (`pytest`, `playwright`), Security (`checkov`, `ansible`, FortiGate, AI/MCP), Analysis & Bilingual RTL PDF Reports (`WeasyPrint`) — **never imports Rust code** |
| `apps/web` | **Leptos (Rust/WASM) + TailwindCSS** | 7 interactive screens (Intake, Scale Lab, Run Replay, Observability SVG, VPS Sizing, Security/Migration, Assurance Report EN/AR RTL↔LTR) |
| `tests/e2e` | **Playwright-Python** | End-to-end browser verification against live Rust API + compiled Leptos WASM app |

## Scaffold Verification Commands

```bash
# Rust formatting, strict clippy, unit & integration tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p faultlab-web --target wasm32-unknown-unknown -- -D warnings
cargo test --workspace

# Leptos WASM + TailwindCSS build
cd apps/web && trunk build --release

# Python engines lint, strict typecheck & tests
ruff check engines tests/e2e
mypy engines/faultlab_engines
pytest engines/tests

# Playwright end-to-end tests
pytest tests/e2e -v
```
