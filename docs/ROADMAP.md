# FaultLab — Engineering Roadmap, Prioritization Waves & Decision Log

> **Purpose:** Actionable, milestone-driven execution plan uniting FaultLab's MVP stages (**MVP A → MVP D → Multi-Cloud Expansion**), the **6 Prioritization Waves (Section 19.17)**, the **Web/DevOps/QA/Observability foundation**, measurable **Exit Evidence**, **Risk Controls**, and **Recommended Resolutions for Team Decisions #9–#42**.

---

## 1. Visual Delivery Roadmap

```mermaid
flowchart LR
    P0["Phase 0 (W1-W3): Web, Docker, CI/CD, IaC & Observability Skeleton"]
    P1["Phase 1 / MVP A (W4-W8): Core Assurance, Metering, SBOM, DB Harness & EN/AR Reports"]
    P2["Phase 2 / MVP B (W9-W13): Independent QA, L1 Compose Deploy, Guided/Expert & USD/LYD Cost"]
    P3["Phase 3 / MVP C (W14-W18): L2/L3 IaC + Checkov, K8s/Swarm, OTel/Loki & Backup RTO/RPO"]
    P4["Phase 4 / MVP D (W19-W24): L4 Real VPS/Multi-VPS, Ansible/CIS, Vault/Falco, MCP & FortiGate"]
    P5["Phase 5 / Expansion 1 (W25-W32): AWS Adapter + EKS Stack, VMware Migration & Win/ARM/BareMetal"]
    P6["Phase 6 / Expansion 2 (W33-W42): Azure, GCP, Alibaba Cloud, Automated DR & Cross-Cloud"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

---

## 2. Detailed Phase-by-Phase Execution Plan

### Phase 0 — Engineering & DevOps Foundation (Weeks 1–3)
**Objective:** Establish a production-grade engineering platform before writing assurance features so every PR ships through automated testing, container security, IaC, and observability.

- **Web & Data Foundation:**
  - Scaffold monorepo (`apps/web`, `apps/api`, `apps/runner`, `packages/contracts`, `infra/`).
  - Node.js 22 (TypeScript) Control Plane API with OpenAPI 3.1, Pino structured JSON logging, `/health/live`, `/health/ready`, `/metrics`.
  - React 18 (TypeScript + Vite + TailwindCSS) shell with EN/AR i18n RTL/LTR switcher and Keycloak OIDC authentication.
  - PostgreSQL 16 core migrations (UUIDv7, monthly partitioning scaffolding, audit hash chain) + Redis 7 + MinIO local S3.
- **DevOps, QA & Observability Foundation:**
  - Multi-stage non-root `Dockerfile` for `web`, `api`, `runner` + segmented `docker-compose.yml` (`cp_net` vs `exec_net`).
  - GitHub Actions CI (`ci.yml`) + `Jenkinsfile` parity: Lint/Typecheck → **Jest** (React) + **Mocha/Chai + Supertest + Testcontainers** (Node.js) → **Cypress** E2E smoke → Checkov/Trivy scan → Digest push.
  - Terraform AWS `dev` environment modules (VPC, ALB, EC2/RDS/Redis/S3/IAM) validated via Checkov.
  - Local Observability stack (`docker-compose.observability.yml`): **Prometheus, Grafana, Alertmanager, ELK Stack (Elasticsearch/Logstash/Kibana), OpenTelemetry Collector**.
  - Lock **Signed Scoped Job & Runner Capability Contract** (`os`, `arch`, `hardware_class`, `isolation_tier`) for Linux/Windows/ARM64/Bare Metal Day-1 readiness.
- **Exit Evidence:** Pushing a PR triggers full green CI (Jest + Mocha/Chai + Cypress + Trivy + Checkov), deploys to dev via Terraform, and streams metrics to Grafana and JSON logs to Kibana.

---

### Phase 1 — MVP A: Core Assurance & Wave 1 Foundation (Weeks 4–8)
**Maps to:** *MVP A + Wave 1 (Foundation / Early MVP)*

- **Deliverables:**
  - **Stage 1 (Intake & Discovery):** GitHub repo clone (pinned commit SHA) & presigned ZIP upload; auto-detection for Node.js, Python/Django/FastAPI, Dockerfiles, PostgreSQL/MongoDB, env var references.
  - **Isolated Linux Execution Plane:** Rootless container sandbox with strict `cgroups v2` (CPU/RAM/PID/disk/timeout), read-only rootfs, egress proxy allowlist, and zero Control Plane network route.
  - **Stages 2–5:** Linting/Semgrep SAST, CycloneDX SBOM (`syft`/`trivy`), CVE scanning, Gitleaks secret redaction, isolated build + unit/integration test execution.
  - **QA Resource Consumption Metering (19.1):** Sidecar collector recording CPU time/peak, RAM RSS/peak/OOM, stage/test wall-clock duration, and runner hardware metadata on every run.
  - **Database Migration Harness (19.7):** Disposable PostgreSQL container testing migration ordering, risky DDL/locks, forward + rollback validation, and synthetic data integrity.
  - **Incident Evidence Timeline Skeleton (19.13):** Synchronized stage/log/metric event timeline with SHA-256 artifact checksums.
  - **Bilingual Report Schema (19.15):** Multi-dimensional assessment JSON + Web & PDF export in English (LTR) and Arabic (RTL prose + `<bdi dir="ltr">` technical tokens).
- **Exit Evidence:** A submitted AI-built containerized web+DB repo completes Stages 1–5 end-to-end inside an isolated sandbox, meters CPU/RAM/time, catches seeded secrets/CVEs/bad migrations, and outputs validated EN & AR RTL PDF reports.

---

### Phase 2 — MVP B: QA Depth, L1 Isolated Deployment & Guided/Expert UX (Weeks 9–13)
**Maps to:** *MVP B + Wave 2 (Operational Assurance — Part 1)*

- **Deliverables:**
  - **Stage 6 (Independent QA):** Automated negative/boundary REST API tests, broken-authorization checks, Cypress browser flow checks, and mutation-oriented test verification.
  - **Stage 7 & 8 (L1 Local Deployment & Runtime Checks):** Rootless BuildKit image build → Trivy immutable-digest scan → Cosign signing & provenance attestation → Policy Gate with time-limited owned exceptions (19.6) → Ephemeral Docker Compose deployment, startup/DB health checks, HTTP security headers & port exposure checks.
  - **Stage 9 (Bounded Performance & Resilience):** Configurable `k6` load profiles + controlled container-kill recovery test with before/during/after telemetry capture.
  - **Guided Mode & Advisors:**
    - 4-step Guided Mode wizard recommending Single VPS vs Multi-VPS vs Managed Cloud with transparent trade-offs.
    - **Cost Advisor in USD & Libyan Dinar (LYD) (19.8):** Low/Typical/High scenarios + dated FX rates with Official / Market / Custom user override.
    - **Object Storage Advisor (19.3):** Workload-driven comparison of **Cloudflare R2 vs Amazon S3 vs Backblaze B2** with editable pricing/egress assumptions.
- **Exit Evidence:** FaultLab catches 100% of a 10-defect seeded benchmark app (auth bypass, secret leak, SQL injection/bad migration, missing header, OOM leak, slow query) in a disposable L1 environment, measures p95 latency under `k6`, and generates clear USD/LYD hosting trade-offs.

---

### Phase 3 — MVP C: Infrastructure Foundations (L2/L3), IaC & Deep Observability (Weeks 14–18)
**Maps to:** *MVP C + Wave 2 (Operational Assurance — Part 2)*

- **Deliverables:**
  - **Level 3 IaC & Emulation:** `terraform fmt/validate/plan` + **Checkov** normalized findings + LocalStack selected service emulation + **Human Approval Gate** bound to exact `plan_sha256`.
  - **Level 2 Local Orchestration:** `k3d` / `kind` Kubernetes and Docker Swarm multi-node scheduling, service discovery, and pod-kill resilience experiments.
  - **Ansible Deployment & CIS Baseline (19.9 / 19.10):** Safe `--check --diff` configuration & OS CIS Benchmark read-only assessment roles.
  - **Backup Restore Verification & RTO/RPO Harness (19.3):** Automated clean-room restore of DB/files with checksum verification and timed RTO/RPO reporting.
  - **Workload Observability Stack (20.1 / 20.4):** Ephemeral **Prometheus + Grafana + Loki + Grafana Alloy + OpenTelemetry** deployed alongside benchmark workloads (`Simple Starter`, `Google Online Boutique`, `OpenTelemetry Demo`), metering observability overhead separately.
- **Exit Evidence:** `Online Boutique` and `OpenTelemetry Demo` deploy on local `k3d`, produce full OTel traces/Prometheus metrics/Loki logs correlated into an Incident Failure Timeline, pass Checkov/Trivy policy gates, and verify automated DB backup restoration with measured RTO/RPO.

---

### Phase 4 — MVP D: Real VPS / Multi-VPS (L4) & Security Specialization (Weeks 19–24)
**Maps to:** *MVP D + Wave 3 (Security Specialization)*

- **Deliverables:**
  - **Level 4 Real VPS & Multi-VPS Workflow:** Secure user-owned Linux VPS onboarding (SSH bastion / WireGuard), Terraform + Ansible approved provisioning/configuration, multi-node failure testing, scheduled Drift Detection, mandatory TTL Reaper cleanup & immutable audit chain.
  - **HashiCorp Vault, Falco & CIS Remediation (19.10 / 19.11):** Dynamic short-lived credentials, key rotation resilience testing, Falco runtime anomaly alerts correlated into run timelines, approved CIS hardening roles, and Keycloak + IAM least-privilege auditing.
  - **AI Agent & MCP Security Module (19.4):** MCP server/tool inventory, connector least-privilege audit, direct/indirect prompt-injection, exfiltration & confused-deputy scenario test suite with explicit residual-risk disclosures.
  - **FortiGate Firewall Config Analyzer (19.5):** Version-aware read-only parser flagging any-to-any, shadowed/unused rules, management-plane exposure, and traffic-matching simulation.
  - **Cloud Network Security Module (19.12):** Static VPC/VLAN/SG/ACL/VPN/DNS/TLS chain auditing + strictly authorized active connectivity checks.
- **Exit Evidence:** An approved multi-VPS deployment executes end-to-end with zero orphaned resources, Vault rotates credentials mid-test without downtime, Falco alerts correlate onto the Incident Timeline, and FortiGate + MCP test fixtures produce accurate `confirmed`/`likely` findings.

---

### Phase 5 — Cloud Expansion 1 (AWS) & Infrastructure Lifecycle (Weeks 25–32)
**Maps to:** *Expansion AWS + Wave 4 (Infrastructure Lifecycle)*

- **Deliverables:**
  - **Level 5 AWS Provider Adapter:** Isolated sandbox AWS account onboarding (STS AssumeRole + External ID + Session Policy), EC2/VPC/RDS/S3/EKS workflows, adapted **AWS EKS Monitoring Stack** (`Prometheus + Grafana + Loki + Grafana Alloy`), AWS IAM wildcard/escalation auditor, strict budget caps & TTL auto-destroy.
  - **VMware → Proxmox VE / ZStack Migration Engine (19.2):** VM inventory, compatibility & blocker scoring, orchestrated disk conversion & network/storage mapping, post-migration boot/service/data assurance, and checkpointed rollback readiness.
  - **Multi-Platform Runner Fleet Activation (19.14):** Native **ARM64** runners, dedicated **Windows** runners (PowerShell/Event Logs/Windows services), and **Bare Metal** inventory/assessment adapters using the Day-1 Capability Contract.
- **Exit Evidence:** Repeatable AWS EC2/VPC and EKS assurance runs execute with enforced cost ceilings and 100% automated teardown; a test VMware VM completes inventory → Proxmox VE conversion → post-migration validation; ARM64 & Windows capability-routed jobs execute natively.

---

### Phase 6 — Multi-Cloud Expansion (Azure, GCP, Alibaba Cloud) & Advanced Platform (Weeks 33–42)
**Maps to:** *Expansion Azure/GCP/Alibaba + Waves 5 & 6*

- **Deliverables:**
  - **Microsoft Azure Adapter:** Terraform AzureRM, VMs, VNet, Entra ID IAM audit, Azure Database, AKS.
  - **Google Cloud Adapter:** Terraform Google, GCE, VPC, WIF/IAM audit, Cloud SQL, GKE.
  - **Alibaba Cloud (Aliyun) Adapter (20.2):** `terraform-provider-alicloud`, `terraform-alicloud-modules`, `aliyun-cli`, `acr-login`, `ack-set-context` for ECS/VPC/OSS/ACR/ACK with explicit capability parity matrix.
  - **Wave 6 Advanced Platform:** Scheduled approved DR drills across regions, deeper AI agent/MCP behavioral suites, cross-cloud cost/performance benchmark comparisons, Policy-as-Code (OPA/Rego) enterprise bundles, and advanced cross-team Incident Package exports.
- **Exit Evidence:** Equivalent core assurance workflows execute identically against AWS, Azure, GCP, and Alibaba Cloud adapters while accurately surfacing provider-specific IAM/networking differences and USD/LYD comparative reports.

---

## 3. Explicit "Not in MVP A/B" Boundaries (Scope Protection)

To keep early delivery focused and bulletproof (Section 12.1), the following are **strictly deferred** past MVP B:
- Simultaneous full multi-cloud provisioning across AWS, Azure, GCP, and Alibaba Cloud.
- Claiming full local emulation of every proprietary cloud service.
- Autonomous production deployments or auto-remediation without explicit human approval.
- Predictive AI infrastructure auto-sizing prior to collecting real empirical run baselines.
- Rebuilding replacements for Terraform, Ansible, Kubernetes, Prometheus, Grafana, or ELK.

---

## 4. Seeded-Defect Benchmark Matrix (Demonstrable Value Proof)

Before MVP B exits, FaultLab must achieve **100% detection recall** across a curated benchmark fixture repository containing realistic AI-generated defects:

| # | Seeded Defect Category | FaultLab Stage | Expected Evidence |
|---|---|---|---|
| 1 | Hardcoded API key / DB password in repo | Stage 4 (Secrets) | Redacted file/line finding; secret never echoed in logs/report. |
| 2 | Known Critical CVE in npm/pip dependency & base image | Stage 3 & 7 (Trivy/SBOM) | CVE ID, installed vs fixed version, CycloneDX entry, Policy Gate fail. |
| 3 | Broken IDOR / missing auth check on REST endpoint | Stage 6 (Independent API QA) | Reproducible HTTP request/response showing unauthorized access. |
| 4 | Missing input validation causing 500 crash on boundary input | Stage 6 (Negative QA) | Stack trace + request payload + Incident Timeline link. |
| 5 | Destructive DB migration dropping column without rollback | Stage 6 (DB Migration Harness) | Flagged unsafe DDL + failed rollback simulation proof. |
| 6 | Unencrypted public S3 / `0.0.0.0/0` SSH in Terraform | Stage 7/L3 (Checkov) | `CKV_AWS_*` finding blocking approval gate until fixed or excepted. |
| 7 | Memory leak / unbounded heap under load | Stage 9 (k6 + Resource Meter) | Rising RAM RSS curve, OOM event, before/during/after timeline. |
| 8 | Missing HTTP security headers & debug mode enabled | Stage 8 (Runtime Check) | Header audit report + exact reverse-proxy/app remediation. |
| 9 | Container crash without health check / restart recovery | Stage 9 (Resilience) | Measured downtime + failed readiness probe evidence. |
| 10 | Broken RTL rendering on Arabic technical remediation block | Platform Self-QA (Cypress) | Caught by FaultLab's own CI RTL layout test suite. |

---

## 5. Risk Register & Mitigation Controls

| Risk | Severity | Engineering Mitigation |
|---|---|---|
| **Sandbox Escape / Malicious Build Script** | Critical | Dedicated Execution VPC/subnet, rootless non-privileged containers → gVisor/Firecracker microVMs, no host Docker socket, egress proxy blocking IMDS & RFC1918, Falco alerting, security penetration testing before public launch. |
| **Runaway Cloud / VPS Costs** | High | Mandatory `ttl_expires_at` tagging, 5-minute independent TTL Reaper, per-org monthly USD budgets, pre-apply cost diff, mandatory human approval on all L4/L5 provisioning. |
| **Scope Creep Across 20+ Modules** | High | Strict adherence to MVP A→D gates and Waves 1–6; pluggable module interfaces ensure specialist modules (VMware, FortiGate, MCP) never destabilize the core pipeline. |
| **False Confidence from Local Emulation** | High | Every finding & report prominently displays `fidelity_level` (`L1`–`L5`), `emulated` vs `native` badges, and explicit "Untested Areas" section. |
| **Observability Distorting Performance Metrics** | Medium | Meter collector sidecars separately from target app containers; document runner specs and forbid comparing incomparable environments. |
| **FX / Pricing Staleness in USD/LYD Advisor** | Medium | Stamp `pricing_date` and `fx_rate_date` on every calculation; support Official, Market, and Custom User-Entered LYD rates with stale-data warnings (> 7 days). |

---

## 6. Architecture Decision Records — Resolving Team Decisions (#9–#42)

This table provides concrete, opinionated engineering resolutions for every open discussion item raised in Sections 14, 19.18, and 20.6 of the FaultLab Concept Document:

| ID | Team Question (Summary) | Recommended Engineering Decision (ADR) |
|---|---|---|
| **#9** | Initial target audience? | **Carefully bounded hybrid:** Guided Mode for AI-assisted builders/small teams + Expert Mode CLI/YAML/Plan inspection on the exact same engine. |
| **#10** | First end-to-end project profile? | **Containerized Web App + REST API + PostgreSQL/MongoDB** (Node.js/React & Python/Django-FastAPI first). |
| **#11** | Initial execution model? | **FaultLab-managed isolated Linux workers first** (MVP A–C); hybrid BYO VPS/Cloud targets introduced in MVP D. |
| **#12** | First real deployment target? | **Stop at L1 isolated Docker Compose for MVP A/B**, L2/L3 in MVP C, then **single user-owned Linux VPS** in MVP D. |
| **#13** | Initial orchestration target? | **Docker Compose baseline** first; add `k3d`/Kubernetes and Docker Swarm in MVP C after core pipeline stability. |
| **#14** | Essential initial QA depth? | **API, negative/boundary, authz, and Cypress browser tests** in MVP B; mutation testing and chaos in MVP B/C. |
| **#15** | Public cloud adapter order? | **AWS first** (Phase 5), then **Azure**, **GCP**, and **Alibaba Cloud** (Phase 6) behind one normalized adapter contract. |
| **#16, #26, #35** | Read-only vs Human Approval boundary? | **Auto in disposable sandbox:** discovery, SAST, Trivy, Checkov, `terraform plan`, Ansible `--check`, FortiGate/CIS read-only audit. **Mandatory Human Approval:** `terraform apply/destroy` (L4/L5), Ansible apply, image push/promotion, cluster context change, public exposure, DR drills, VM cutover. |
| **#17** | Demonstrable success criteria? | **100% recall on the 10-defect Seeded Benchmark Matrix** (§4 above) + reproducible EN/AR evidence reports. |
| **#18** | Mandatory vs optional CPU/RAM/Time metrics? | **Mandatory on every run** (host/cgroup CPU time, peak CPU, RAM RSS/peak, OOM count, wall-clock stage duration); per-process profiling optional. |
| **#19** | VMware migration initial scope? | **Assessment, compatibility matrix & runbook first** (Phase 5a), followed by checkpointed Proxmox VE / ZStack conversion orchestration (Phase 5b). |
| **#20** | R2 / S3 / B2 comparison model? | Parametric workload profiles (storage GB, egress GB, Class A/B ops, retention) backed by **versioned JSON pricing catalogs** refreshed monthly + user editable overrides. |
| **#21** | AI Agent / MCP threat model? | Adopt **OWASP Top 10 for LLM & Agentic Applications** (direct/indirect prompt injection, excessive agency, tool poisoning, secret exfiltration, confused deputy). |
| **#22** | Initial FortiGate support? | **FortiOS 7.0 / 7.2 / 7.4** CLI text config exports (`show full-configuration`) via version-aware parser; read-only review only. |
| **#23** | Supply-chain formats? | **CycloneDX 1.5 JSON** (primary, SPDX exportable), **Cosign** (Sigstore keyless/KMS), **SLSA v1.0 Provenance**, and **OPA/JSON Policy Gates**. |
| **#24** | Initial DB engines & migration frameworks? | **PostgreSQL 16** first (Prisma, Knex, TypeORM, Alembic, Flyway, raw SQL); MySQL/MongoDB added in Wave 4. |
| **#25** | USD/LYD FX rate sourcing & overrides? | Store **CBL Official Rate** (scheduled dated refresh) + **Market Reference** (dated manual/feed) + **Org/Run Custom Override**; always label source & date. |
| **#27** | Linux CIS, Falco & Vault targets? | **Ubuntu 22.04/24.04 LTS & Debian 12** CIS Level 1 Server first; Falco default container/host ruleset; Vault AppRole/JWT dynamic leases. |
| **#28** | Keycloak vs Cloud IAM? | **Keycloak default** for FaultLab platform auth/RBAC (replaceable via OIDC interface); **cloud-native IAM audited separately** per provider adapter. |
| **#29** | Static vs active network security checks? | **Static IaC/config analysis by default** (VPC/SG/ACL/DNS/TLS); active connectivity/TLS probes opt-in and restricted to user-verified domains/CIDRs. |
| **#30** | Incident evidence retention, privacy & integrity? | Default **30d (Free) / 90d (Team) / 365d (Enterprise)** retention, automatic PII/secret redaction pre-storage, SHA-256 manifest verification, signed ZIP export. |
| **#31** | Day-1 Windows/ARM/Bare Metal contract fields? | Mandatory `runner_requirements: { os, arch, hardware_class, isolation_tier, allow_emulation }` in Job Envelope + capability-routed Redis queues from Phase 0. |
| **#32** | Arabic terminology & RTL QA ownership? | Maintain a versioned `i18n/glossary-ar.json` reviewed by bilingual engineers + automated **Cypress RTL layout & PDF Unicode font assertions** in CI. |
| **#33, #36** | In-runner vs Customer CI & GitHub Actions execution? | **Invoke scanner CLIs directly inside FaultLab runners** (Checkov, Trivy, Syft, Cosign) for portability; also publish thin **FaultLab GitHub Action / Jenkins helper** for customer CI integration. |
| **#34** | Isolation of credentials, kubeconfig & TF state? | Strictly scoped per `(org_id, project_id, run_id)` via Vault short-lived leases and dedicated encrypted state prefixes; **zero shared kubeconfig or cross-tenant state**. |
| **#37** | Tool & provider version pinning? | Immutable runner image digests with lockfile manifest recording exact CLI/Terraform provider/Helm chart versions into every `stage_executions.tool_versions` record. |
| **#38** | Handling unavailable tools/providers? | Circuit breaker marks stage `TOOL_UNAVAILABLE` / `PARTIAL` and explicitly lists the gap in "Untested Areas"—**never defaults to PASS**. |
| **#39** | Checkov/Trivy deduplication without losing raw output? | Deterministic `fingerprint_hash` deduplicates normalized findings in PostgreSQL while storing unmodified raw scanner JSON in S3 (`raw_artifact_uri`). |
| **#40** | Isolating observability overhead in benchmarks? | Deploy collectors in dedicated namespaces/cgroups, meter collector CPU/RAM independently (`subject_type = 'OBSERVABILITY_SIDECAR'`), and report net app resource usage. |
| **#41** | Initial Alibaba Cloud regions & parity gaps? | Start with `eu-central-1` (Frankfurt), `me-east-1` (Dubai), `ap-southeast-1` (Singapore) for ECS/VPC/OSS/ACR/ACK; expose explicit capability manifest showing gaps vs AWS. |
| **#42** | Benchmark workload governance? | Pin upstream commits for `GoogleCloudPlatform/microservices-demo` (Apache-2.0) and `open-telemetry/opentelemetry-demo` (Apache-2.0) in `tests/benchmarks/manifest.json`; verify licenses and reset synthetic state every run; drop unverified forks unless audited. |
