# Contributing to FaultLab

Thank you for helping build **FaultLab** — an open-source, minimal-cost Software & Infrastructure Assurance Platform.

## Core Principles

1. **Evidence over bare pass/fail**: Every finding returned by any engine MUST obey `crates/faultlab-contracts` (`Finding`: `id`, `domain`, `severity`, `evidence_kind`, `measured_evidence`, `fix_en`, `fix_ar`, `estimated_cost_usd`, `retest_state`).
2. **Honest labeling**: Separate **Measured** (`MEASURED`), **Static Analysis** (`STATIC_ANALYSIS`), and **Predicted / Modeled** (`PREDICTED`) outputs explicitly. Never present simulated or mocked numbers as live measurements.
3. **Minimal-cost by design**: Keep container images lean, default to low-RAM/low-CPU sizing, and never trigger paid infrastructure steps without explicit user approval and visible cost preview.
4. **Bilingual EN/AR parity**: Every user-facing screen, fix recommendation, and report must work identically in English (`LTR`) and Arabic (`RTL`), using `<bdi dir="ltr">` for technical identifiers, commands, and metrics.
5. **Fixed architecture boundaries**:
   - `crates/faultlab-contracts` — Shared Rust contracts (mirrored 1:1 in `apps/web/src/contracts.ts` and `engines/faultlab_engines/models.py`).
   - `apps/api` — Rust (Axum + Tokio) Control Plane API + SSE + SQLite persistence.
   - `apps/runner` — Lightweight static Rust isolated runner (hardened container limits).
   - `engines/` — Decoupled Python 3.12+ services (QA, Security, Analysis, Reports) — never imports Rust code.
   - `apps/web` — React + TypeScript (strict) + Vite + TailwindCSS.

## Local Development Setup

### Prerequisites
- Rust stable toolchain (`rustfmt`, `clippy`)
- Python 3.12+ (`pip install -e "engines[dev]"`)
- Node.js 22+ (`cd apps/web && npm ci`)
- Playwright Chromium (`playwright install chromium`)
- Docker (optional locally; verified in CI for container tests and image builds)

### Required Verification Before Opening a Pull Request

Every PR must pass all checks below locally and in GitHub Actions (`.github/workflows/ci.yml`):

```bash
# 1. Rust formatting, strict clippy, and unit/integration tests
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# 2. Python lint, strict typecheck, and engine tests
ruff check --config engines/pyproject.toml engines tests/e2e
mypy --config-file engines/pyproject.toml engines/faultlab_engines
pytest engines/tests -v

# 3. Web strict TypeScript, ESLint, and Vite production build
cd apps/web && npm ci && npm run typecheck && npm run lint && npm run build

# 4. Playwright end-to-end tests against live Python engines + Rust API + React dist
pytest tests/e2e -v
```

## Pull Request Checklist

- [ ] No module or screen claimed complete without automated test coverage proving it.
- [ ] All contract changes synchronized across `crates/faultlab-contracts`, `engines/faultlab_engines/models.py`, and `apps/web/src/contracts.ts`.
- [ ] `README.md` Built vs. Planned table updated honestly.
- [ ] Zero paid cloud calls executed during tests or CI.
- [ ] Code licensed under Apache-2.0 (`LICENSE`).
