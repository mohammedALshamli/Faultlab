# FaultLab — Complete System Design

> **Tagline:** *Build it. Test it. Prove it. Deploy it.*  
> **Category:** Open-Source Software, Infrastructure & AI-System Assurance Platform (*Reliability Engineering for AI-Built Software*)  
> **Core Principle:** **Minimal Cost** — Every app or site must run at the lowest possible hosting, VPS, or cloud cost; resource consumption (`CPU/RAM`, cost per request, CI cost gates, waste detection, right-sizing to lowest passing config) is a first-class test result.  
> **Evidence Epistemology:** Measured results, static-analysis findings, and predictions are **always labeled separately**. *A clean report is evidence, never a guarantee.*  
> **Architecture Methodology:** Structured end-to-end across the 9 pillars of **Designed to Scale** (Foundations & Napkin Math → Scaling → Data & Storage → Communication → Reliability → Architecture → Security → Shipping & Observability → Whole-System HLD/LLD).  
> **Companion Documents:**  
> - [Data Model, REST APIs & Contracts (LLD)](./DATA_MODEL_AND_API.md)  
> - [DevOps, CI/CD, IaC, QA & Observability Blueprint](./DEVOPS_QA_OBSERVABILITY.md)  
> - [Phased Engineering Roadmap, 10-Week Launch Plan, Waves & ADRs](./ROADMAP.md)

---

## Table of Contents

1. [Foundations: Problem, Scope & Non-Functional Requirements](#1-foundations-problem-scope--non-functional-requirements)
2. [Back-of-the-Envelope Capacity Estimation (Napkin Math)](#2-back-of-the-envelope-capacity-estimation-napkin-math)
3. [High-Level Design (HLD) — Four-Plane Trust-Separated Architecture](#3-high-level-design-hld--four-plane-trust-separated-architecture)
4. [End-to-End Request Lifecycle & The 10-Stage Assurance Pipeline](#4-end-to-end-request-lifecycle--the-10-stage-assurance-pipeline)
5. [Dual Experience Modes: Guided Mode vs. Expert Mode](#5-dual-experience-modes-guided-mode-vs-expert-mode)
6. [CloudLab: Five Fidelity Levels & Multi-Cloud Provider Adapters](#6-cloudlab-five-fidelity-levels--multi-cloud-provider-adapters)
7. [Expanded Assurance Capabilities (Modular Engine Design)](#7-expanded-assurance-capabilities-modular-engine-design)
8. [Scaling Architecture: Evolution from Single-Host MVP to Multi-Cloud Scale](#8-scaling-architecture-evolution-from-single-host-mvp-to-multi-cloud-scale)
9. [Communication Patterns & Asynchronous Orchestration](#9-communication-patterns--asynchronous-orchestration)
10. [Security, Zero-Trust Sandbox Isolation & Policy Governance](#10-security-zero-trust-sandbox-isolation--policy-governance)
11. [Reliability, Fault Tolerance & Cost Guardrails](#11-reliability-fault-tolerance--cost-guardrails)
12. [Observability, Resource Metering & Evidence Continuity](#12-observability-resource-metering--evidence-continuity)
13. [Key Architectural Trade-offs](#13-key-architectural-trade-offs)

---

## 1. Foundations: Problem, Scope & Non-Functional Requirements

### 1.1 The Problem FaultLab Solves
AI-assisted and "vibe-coded" software accelerates prototyping, but frequently ships with hidden defects: missing input validation, broken authorization, committed secrets, unsafe transitive dependencies, brittle database migrations, unverified Docker/IaC configurations, and untested runtime behavior. Meanwhile, traditional DevOps and QA toolchains are fragmented across linters, SAST scanners, Terraform wrappers, container build pipelines, load generators, and monitoring dashboards—leaving beginners overwhelmed and experts without unified evidence continuity.

### 1.2 Core Product Goal & Three-Pillar Proposition
FaultLab's overarching goal is to act as an **all-in-one, non-invasive software reliability lab & benchmark** across three core pillars — **Testing (Benchmarking), Deploying, and Estimating** — **without requiring any code rewrite** of the user's application, and accompanied by **visual architecture & deployment diagrams (`+ PIC`)**:

1. **Testing (Benchmark-Style Assurance — Without Any Code Rewrite):**
   - **Virtual System Design & Recommendation (`+ PIC`):** Automatically infers and renders a visual system diagram of the submitted application with concrete architectural improvements.
   - **"How It Works" Auto-Explainer & Repo Documentation:** Generates clear plain-language (EN/AR) explanations of how the codebase works plus missing repository/API documentation.
   - **Security & Database Assurance:** Full security scanning (SAST, secrets, CVEs, IaC) plus **Database Query Testing** (`EXPLAIN ANALYZE`, N+1 detection, missing index checks, slow query benchmarks) and migration safety.
   - **Backend, API, Browser & Performance Testing:** Automated API tests (`Postman / Newman`, Supertest), browser E2E (`Playwright` / `Cypress`), unit/integration (`Pytest` / `Jest` / `Mocha`), and load benchmarks (`k6`).
   - **UI/UX "Anti-AI" Craft Audit (`+ PIC`):** Reviews rendered UI screenshots & DOM structure to detect generic AI-generated aesthetics and provide concrete layout, typography, hierarchy, and UX recommendations so apps do not look AI-generated.
   - **Actionable Findings & Remediation:** Every finding explains *what broke*, *where*, and *exact steps to solve it* (plus pipeline validation).
2. **Deploying (`+ PIC` Visual Topology):**
   - **Flexible Targets:** Microservices, Single/Multi-VPS (**Linux**, **Windows**, **Local / Repurposed Server**), **Custom VPS Configuration**, **Dokploy** (and self-hosted PaaS alternatives), **Kubernetes** (`kind`/`k3d`/EKS), and **AWS testing / simulation** (`LocalStack`, **AWS SAM**, sandbox accounts).
   - **Zero-Rewrite Packaging & Branch Previews:** Synthesizes or validates `Dockerfile` / deployment folders automatically and supports isolated **`dev` branch** preview deployments with live **Observation** and **Security Scanning**.
3. **Estimating (Capacity, Money & Team):**
   - **Server Capacity & Overall Specifications:** Concrete vCPU, RAM, storage IOPS, and network specs sized from benchmark evidence.
   - **Money — Run vs. Production:** Separates ongoing **Run / Dev-Test** budget from **Production** hosting cost (in **USD & LYD**).
   - **Team Number Estimation:** Estimates required team size and engineering roles (e.g., solo developer vs. backend/DevOps/QA split) to sustainably operate the recommended architecture.

```
Understand Application ("How It Works" + Visual System Diagram, Zero Code Rewrite)
        ──► Test & Benchmark (Security, Backend/API, DB Queries, UI/UX Anti-AI Audit, Perf)
        ──► Estimate (Server Capacity & Specs, Run vs. Production Cost USD/LYD, Team Size)
        ──► Validate & Deploy (Dockerfile/Folder, Dev Branch, Dokploy/VPS/Linux/Win/Local, K8s, AWS Sim)
        ──► Observe Telemetry & Produce Repo Docs + Bilingual (EN/AR) Visual Reports (+ PIC)
```

### 1.3 Strict Non-Goals & Canonical Safety Principles
**Non-Goals (Scope Boundaries):**
- **Not a cloud provider replacement** (does not replace AWS, Azure, GCP, Alibaba Cloud, Proxmox, or ZStack).
- **Not a replacement for Terraform, Ansible, Kubernetes, Prometheus, Grafana, or ELK** — it orchestrates, validates, normalizes, and correlates them.
- **Not educational text** — lessons and games from reference sources enter **only as runnable test scenarios**, never as static textbook prose.
- **Not an autonomous production deployer** — mutating or paid actions strictly require policy checks and explicit human approval.

**Five Non-Negotiable Safety Principles:**
1. **Connected repositories are untrusted and executed in isolation** (never on the Control Plane).
2. **No unrestricted cloud credentials ever reach user code.**
3. **Paid resources require explicit approval with estimated cost shown first** (stopping before any paid step).
4. **Temporary infrastructure is cleaned up and the cleanup is verified.**
5. **Simulated results are never presented as production measurements** — every finding and report separates *Measured*, *Static Analysis*, and *Predicted* outputs with explicit `L1`–`L5` fidelity labels and untested areas.

### 1.4 Core Technology Stack (Web Platform & Delivery)

| Layer | Technology Choice | Rationale |
|---|---|---|
| **Frontend Web App** | **React 18 + TypeScript + Vite + TailwindCSS** | Component modularity, strong typing, native RTL/LTR bilingual (EN/AR) layout switching, fast SPA delivery via CDN/Nginx. |
| **Backend Control Plane API** | **Node.js 22 LTS + TypeScript (Fastify / Express Modular Monolith)** | High-concurrency async I/O for REST APIs, SSE/WebSocket live log streaming, rich OpenAPI/JSON Schema ecosystem, unified TS types across FE/BE. |
| **Primary Relational Store** | **PostgreSQL 16 (Multi-AZ RDS in cloud)** | ACID transactions for approval gates, RBAC, run state machines, audit logs, and normalized findings; `JSONB` for flexible tool payloads without losing relational integrity. |
| **Queue, Cache & Real-Time Bus** | **Redis 7 (BullMQ + Streams + Pub/Sub)** | Sub-millisecond caching, distributed rate limiting, reliable job queues with retries/DLQ, and real-time stage/log fan-out to WebSocket gateways. |
| **Immutable Evidence & Artifact Store** | **S3-Compatible Object Storage (MinIO local; AWS S3 / Cloudflare R2 / Backblaze B2)** | Stores zipped source snapshots, SBOMs, raw Checkov/Trivy/k6 outputs, container build logs, incident bundles, and EN/AR PDF reports with SHA-256 checksums. |
| **Identity & Access (IAM)** | **Keycloak (OIDC / OAuth2 / RBAC)** | Multi-tenant org/project identity, SSO, MFA, service accounts, short-lived JWTs; complemented by cloud-native IAM auditing. |
| **Secrets & Dynamic Creds** | **HashiCorp Vault (or AWS Secrets Manager + STS)** | Dynamic, TTL-bounded credentials for runners and cloud adapters; zero static long-lived secrets in DB or logs. |
| **Containerization & IaC** | **Docker (Multi-stage), Docker Compose, Terraform, Ansible** | Reproducible container builds, declarative cloud provisioning, and idempotent OS/CIS hardening. |
| **CI/CD & QA (For FaultLab & Target Workloads)** | **GitHub Actions (+ Jenkinsfile parity), Jest, Mocha/Chai, Pytest, Postman/Newman, Playwright & Cypress, k6** | Automated unit/integration, API collections, headless browser & RTL/UI-UX visual audits, and load benchmarks across polyglot target apps. |
| **AWS & Cloud Emulation** | **LocalStack + AWS SAM + kind / k3d + Docker Swarm** | Local serverless/AWS emulation (`AWS SAM`, `LocalStack`) and multi-node container orchestration testing before real cloud spend. |
| **AI & Future ML Layer** | **LLM Integration (Code Explainer, Repo Docs, UI/UX & Remediation Advisor) → Future ML (Workload Prediction & Anomaly Detection)** | LLM accelerates non-invasive repo understanding, documentation, and UX audits; ML workload/anomaly models activate only after empirical run telemetry baselines are collected. |
| **Observability (Dual Stack)** | **Prometheus + Grafana + Alertmanager + ELK Stack (Elasticsearch, Logstash/Filebeat, Kibana) + Loki/Alloy + OpenTelemetry** | Metrics, centralized platform/audit log search (ELK), lightweight ephemeral test-workload log shipping (Loki/Alloy), and distributed trace correlation. |

> **Stack Note (Early Discussion vs. Finalized Control Plane):** Early architecture discussions also proposed **Python + FastAPI** with **Celery + Redis** for backend orchestration. The Control Plane API is currently standardized on **Node.js 22 LTS + TypeScript + BullMQ** (shared contracts with React TS), while **Python (`Pytest`, `Checkov`, ML/AI analysis workers)** remains a first-class Execution Plane worker runtime so both ecosystems compose cleanly.

### 1.5 Non-Functional Requirements (SLOs & Engineering Targets)

| Dimension | Target SLO | Engineering Enforcement |
|---|---|---|
| **Control Plane Availability** | **99.9%** (`<= 8.76 h/yr` downtime) | Stateless API replicas behind ALB, Multi-AZ PostgreSQL RDS, Redis replication, health probes. |
| **API Latency (Sync Reads/Writes)** | `p50 < 80 ms`, `p95 < 250 ms`, `p99 < 600 ms` | Indexed queries, Redis read-through cache, strict pagination, zero heavy compute on API threads. |
| **Job Dispatch Latency** | `< 2 s` from submission to runner claim (warm pool) | Pre-warmed ephemeral runner pool + BullMQ priority lanes (`fast-static` vs `heavy-cloudlab`). |
| **Live Telemetry / Log Delay** | `< 1.5 s` end-to-end to browser UI | Runner stream → Collector → Redis Pub/Sub → WebSocket/SSE gateway. |
| **Sandbox Security Isolation** | **Zero** Control Plane compromise; **Zero** cross-tenant leakage | Dedicated Execution Plane, rootless non-privileged containers (`gVisor`/Firecracker for high risk), strict cgroups/seccomp/AppArmor, egress proxy allowlist, per-job ephemeral credentials. |
| **Evidence Integrity & Retention** | 100% SHA-256 verified artifacts; configurable 30–365 day retention | Write-once object storage keys, immutable run revision bindings, tamper-evident audit log hashes. |
| **Cost Containment** | 0 orphaned cloud/VPS resources past TTL | Mandatory `ttl_expires_at` reaper daemon, per-org budget caps, pre-apply cost estimator, approval gates. |

---

## 2. Back-of-the-Envelope Capacity Estimation (Napkin Math)

Following the *Designed to Scale* foundations methodology, we size the system across two concrete operating horizons: **Stage 1 (MVP / Early Production)** and **Stage 2 (Growth / Multi-Team SaaS)**.

### 2.1 Traffic & Workload Assumptions

| Metric | Stage 1: MVP / Team Scale | Stage 2: Growth SaaS Scale |
|---|---|---|
| Active Organizations / Teams | 50 | 2,000 |
| Active Developers / Engineers | 500 | 25,000 |
| Assurance Pipeline Runs / Day | 200 runs/day | 15,000 runs/day |
| Peak Concurrency Multiplier | 4× average | 5× average |
| Average Pipeline Stages per Run | 6 stages (MVP) | 10 stages + experiments |
| Average Execution Time per Run | 4 minutes | 8 minutes |
| Raw Evidence & Artifacts per Run | 15 MB (logs, SBOM, scan JSON, PDF) | 40 MB (+ traces, load dumps, screenshots) |
| Structured Findings per Run | ~80 rows | ~250 rows |
| Telemetry Samples per Run (1 s interval) | 240 data points × 20 series = 4,800 samples | 480 × 50 series = 24,000 samples |

### 2.2 Compute, Throughput & Storage Calculations

1. **API Request Rate (QPS):**
   - Stage 1: `200 runs/day` + UI polling/navigation (~50 req/user/day) ≈ `25,000 req/day` → **< 1 QPS avg**, **~15 QPS peak**. Easily served by **2× stateless Node.js API containers** (1 vCPU, 1 GB RAM each) for HA.
   - Stage 2: `15,000 runs/day` + `25,000 users × 80 req/day` ≈ `2M req/day` → **~23 QPS avg**, **~150–300 QPS peak** + ~3,000 concurrent WebSocket/SSE streams. Served by **6–10× stateless Node.js replicas** behind ALB + Redis Pub/Sub adapter.

2. **Execution Worker Concurrency Sizing:**
   - Formula: `Concurrent Jobs = (Runs/Day × Avg Duration Seconds) / 86,400 × Peak Factor`
   - Stage 1: `(200 × 240) / 86,400 × 4 ≈ 2.2` → **4–6 isolated worker slots** (2× `4 vCPU / 8 GB RAM` runner nodes).
   - Stage 2: `(15,000 × 480) / 86,400 × 5 ≈ 417` concurrent jobs → Auto-scaled Execution Plane pools (Kubernetes/EC2 Spot + On-Demand across Linux x86_64, ARM64, Windows pools; ~120 worker nodes at 4 jobs/node).

3. **Relational Database (PostgreSQL) Storage (1-Year Horizon):**
   - Stage 1: `200 runs/day × 365 = 73,000 runs/yr`. `73k × 80 findings = 5.84M rows` (~2 KB/row incl. indexes) ≈ **~12 GB/year** → Single Multi-AZ `db.t4g.medium` (100 GB GP3 SSD) has massive headroom.
   - Stage 2: `15,000 runs/day × 365 = 5.475M runs/yr`. `5.475M × 250 findings = 1.37B rows` (~2.7 TB/year).
     - **Design Implication:** Partition `findings`, `stage_executions`, `audit_events`, and `resource_telemetry_summaries` monthly by `created_at` (PostgreSQL declarative range partitioning) from Day 1, and enforce lifecycle archival to Parquet/S3 after 90 days!

4. **Object Storage (S3 / R2 / B2) & Bandwidth:**
   - Stage 1: `200 × 15 MB × 365` ≈ **1.1 TB/year** (~$16–$25/mo on S3/R2).
   - Stage 2: `15,000 × 40 MB × 365` ≈ **219 TB/year** raw → gzip/zstd compression (~5:1 on JSON/logs) brings hot+warm storage to **~45 TB/year** (~$675/mo on R2 with $0 egress, vs ~$1,035/mo + egress on S3).

5. **Observability Storage (Prometheus + ELK / Loki):**
   - Stage 1: ~200 MB/day structured logs (~6 GB/mo in ELK with 30-day retention) + ~15 GB Prometheus TSDB.
   - Stage 2: ~15 GB/day platform/audit logs in ELK (ILM hot→warm→delete policy) + VictoriaMetrics/Thanos or Prometheus remote-write for long-term run comparisons.

---

## 3. High-Level Design (HLD) — Four-Plane Trust-Separated Architecture

FaultLab enforces a **strict Four-Plane Architecture** separating trusted governance from untrusted code execution, cloud/infrastructure adapters, and immutable telemetry/evidence collection.

```mermaid
flowchart TB
    subgraph Users["Users & External Triggers"]
        WebUser["Web User (Guided Mode / Expert Mode, EN & AR)"]
        GitHook["Git Webhooks (GitHub / GitLab / CI Triggers)"]
        CLI["FaultLab CLI / CI Action"]
    end

    subgraph Edge["Edge & Ingress Layer"]
        CDN["CDN / Static Edge (React SPA & Bilingual Assets)"]
        WAF["WAF + Rate Limiter + TLS Termination (ALB / Nginx)"]
    end

    subgraph ControlPlane["PLANE 1: CONTROL PLANE (Trusted — Zero Untrusted Code Execution)"]
        API["Node.js REST API + WebSocket/SSE Gateway"]
        Auth["Keycloak OIDC + RBAC + Audit Service"]
        Intake["Project Intake & Stack Discovery Service"]
        Orch["Workflow Orchestrator (DAG / Saga Engine)"]
        Policy["Policy, Approval & Budget Guardrail Engine"]
        Advisor["Recommendation & Cost Advisor (USD / LYD + R2/S3/B2)"]
        Report["Report Engine (EN/AR RTL-LTR Web & PDF)"]
        PG[("PostgreSQL 16 (Primary + Read Replica)")]
        Redis[("Redis 7 (BullMQ Queue, Cache, Pub/Sub)")]
        Vault["HashiCorp Vault (Short-Lived Dynamic Secrets)"]
    end

    subgraph ExecPlane["PLANE 2: ISOLATED EXECUTION & ASSURANCE PLANE (Untrusted Sandbox Boundary)"]
        Router["Capability-Aware Runner Scheduler (Linux / ARM64 / Windows / Bare Metal)"]
        subgraph Sandbox["Ephemeral Sandboxed Worker (cgroups + seccomp + gVisor/Firecracker + Egress Proxy)"]
            StaticMod["Static, Supply-Chain & Config Scanners (SAST, Trivy, Checkov, SBOM, Cosign)"]
            QAMod["Build, Unit/Int, API, Cypress E2E, Mutation & DB Migration Harness"]
            SecMod["Specialist Analyzers (AI/MCP Security, FortiGate Analyzer, CIS, Falco)"]
            ExpMod["Load (k6), Chaos/Resilience, Backup/RTO/RPO & VM Migration Runners"]
            Meter["Sidecar Resource Meter (CPU, RAM, Wall-Clock, Efficiency)"]
        end
    end

    subgraph AdapterPlane["PLANE 3: ENVIRONMENT & PROVIDER ADAPTER LAYER"]
        LocalAdp["L1-L2 Local Adapter (Docker Compose / Swarm / k3d / kind)"]
        EmulAdp["L3 IaC & Emulation Adapter (Terraform Plan / Checkov / LocalStack)"]
        VPSAdp["L4 VPS & Virtualization Adapter (SSH-Bastion / Ansible / Proxmox / ZStack / Bare Metal)"]
        CloudAdp["L5 Multi-Cloud Adapters (AWS / Azure / GCP / Alibaba Cloud + R2/S3/B2)"]
    end

    subgraph EvidencePlane["PLANE 4: TELEMETRY, EVIDENCE & OBSERVABILITY FOUNDATION"]
        OTel["OpenTelemetry Collector (Traces + Metrics + Logs)"]
        Prom["Prometheus + Grafana + Alertmanager"]
        ELK["ELK Stack (Elasticsearch + Logstash + Kibana) & Loki/Alloy"]
        ObjStore[("Immutable Object Storage (S3 / R2 / B2 — Artifacts, SBOMs, SHA-256 Bundles)")]
        Timeline["Incident Evidence & Failure Timeline Correlator"]
    end

    WebUser --> CDN
    WebUser --> WAF
    GitHook --> WAF
    CLI --> WAF
    WAF --> API

    API --> Auth
    API --> Intake
    API --> Orch
    API --> Advisor
    API --> Report
    Orch --> Policy
    Orch --> Redis
    API --> PG
    Orch --> PG
    Policy --> PG
    Orch -.->|"Mint Scoped TTL Creds"| Vault

    Redis -->|"Signed Scoped Job Envelope"| Router
    Router --> Sandbox

    Sandbox -->|"Approved Operations Only"| LocalAdp
    Sandbox -->|"Plan & Validate"| EmulAdp
    Sandbox -->|"Approved Provision / Hardening"| VPSAdp
    Sandbox -->|"Approved Cloud Ops"| CloudAdp

    Sandbox --> OTel
    Meter --> OTel
    Sandbox -->|"Presigned Upload (Write-Once)"| ObjStore
    OTel --> Prom
    OTel --> ELK
    Prom --> Timeline
    ELK --> Timeline
    ObjStore --> Timeline
    Timeline --> Report
```

### Key Architectural Boundary: Why Control Plane ≠ Execution Plane
> **Non-Negotiable Rule:** *The Control Plane must never execute `npm install`, `pip install`, `docker build`, `terraform apply`, user tests, or repository hooks inside its own process or network trust zone.*

1. The Control Plane only parses metadata safely, persists state, evaluates policies, and emits a **Cryptographically Signed, Scoped Job Envelope** into Redis/BullMQ.
2. Execution Workers live in an isolated network segment (separate VPC/VLAN/subnet with no access to Control Plane DB, Keycloak admin, or Vault root).
3. Workers authenticate with **job-scoped ephemeral tokens** and upload artifacts exclusively through **time-limited presigned S3/R2 URLs** (write-once per `run_id/stage_id`).

---

## 4. End-to-End Request Lifecycle & The 10-Stage Assurance Pipeline

### 4.1 Step-by-Step Request Flow (Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    actor User as Developer / DevOps User
    participant UI as React SPA (Guided / Expert)
    participant API as Node.js Control Plane API
    participant Policy as Policy & Approval Engine
    participant Q as Redis / BullMQ
    participant Worker as Isolated Ephemeral Runner
    participant Adapter as CloudLab / Provider Adapter
    participant Ev as Telemetry & Evidence Store

    User->>UI: Submit Git Repo or ZIP + Select Mode & Profile
    UI->>API: POST /api/v1/runs (Idempotency-Key + JWT)
    API->>API: Validate RBAC, Quota & Create Run (status=QUEUED)
    API->>Q: Enqueue Stage 1 (Intake & Discovery) signed job
    API-->>UI: 202 Accepted (run_id + SSE stream URL)
    UI->>API: Open SSE/WS /api/v1/runs/:id/stream

    Q->>Worker: Claim Stage 1 Job (Linux runner)
    Worker->>Worker: Clone repo at immutable commit SHA in sandbox
    Worker->>Ev: Upload discovery manifest + CPU/RAM telemetry
    Worker->>API: Signed callback: Stage 1 COMPLETED (stack, DB, IaC detected)
    API-->>UI: Stream event: Stack detected + Infra/Cost Recommendation (USD/LYD)

    User->>UI: Confirm Run Plan (stages 2-9, target fidelity level)
    UI->>API: POST /api/v1/runs/:id/start

    loop Modular Stages 2-8 (Static -> SBOM -> Secrets -> Build/Test -> Independent QA -> Ephemeral Deploy -> Runtime)
        API->>Q: Enqueue signed stage job with strict CPU/RAM/TTL limits
        Q->>Worker: Execute inside fresh disposable sandbox
        Worker->>Ev: Stream OTel traces, Prom metrics, structured logs & artifacts
        Worker->>API: Emit Normalized Findings + Resource Metering Summary
        API-->>UI: Real-time progress, findings & resource consumption
    end

    alt Stage Requires Real Infrastructure / Terraform Apply / Destructive Experiment
        API->>Policy: Evaluate Policy Gates (Checkov, Trivy, Cost Cap, RBAC)
        Policy-->>API: Status = AWAITING_APPROVAL (Attach Terraform Plan + Cost Diff)
        API-->>UI: Prompt Human Approval Gate (Plan diff + Estimated USD/LYD)
        User->>UI: Explicitly Approve Action (Audit Logged)
        UI->>API: POST /api/v1/approvals/:id/approve
        API->>Q: Enqueue Approved Provision/Deploy/Experiment Job + Short-Lived Vault Token
        Q->>Worker: Execute via Provider Adapter (VPS / AWS / Azure / GCP / Alibaba)
        Worker->>Adapter: Provision, Configure (Ansible), Deploy, Health Check, Observe
        Adapter-->>Worker: Runtime Telemetry + Verification Evidence
    end

    Worker->>Adapter: Teardown temporary resources & revoke ephemeral creds (TTL Reaper backup)
    API->>Ev: Correlate Incident Timeline + Compute Multi-Dimensional Assessment
    API->>Ev: Generate Bilingual EN/AR Web & PDF Report (SHA-256 Checksummed)
    API-->>UI: Run COMPLETED + Evidence-Backed Release Report Ready
```

### 4.2 The 10 Modular Assurance Stages

Every stage implements a standard **Stage Contract**: `(Inputs, Environment Fidelity Label, Tool & Pinned Version, Resource Metrics [CPU/RAM/Duration], Normalized Findings, Raw Artifact URIs, Explicit Limitations/Skipped Checks)`.

| # | Stage | Primary Checks & Tooling | Output Evidence |
|---|---|---|---|
| **1** | **Project Discovery & Intake** | Git clone (pinned commit SHA) or ZIP unpack; detect languages, frameworks, DBs, ports, Dockerfiles, Terraform/Ansible/K8s/MCP configs, env var references. | `discovery.json`, immutable source snapshot hash, stack profile. |
| **2** | **Code Quality & Static Analysis** | Language-appropriate linters, typecheckers, SAST (Semgrep, ESLint, Bandit, Sonar rules). | Normalized SAST findings with file/line/rule/severity. |
| **3** | **Dependency & Supply-Chain** | Generate CycloneDX/SPDX SBOM (`syft`/`trivy`), CVE vulnerability scan, license check, unpinned dependency flags. | `sbom.cdx.json`, CVE list with fixed versions, provenance metadata. |
| **4** | **Secrets & Configuration Checks** | Secret scanning (`gitleaks`/`trivy`), debug flags, insecure defaults, missing required env vars. **Secrets are redacted and never printed.** | Redacted finding locations + remediation steps. |
| **5** | **Build & Test Execution** | Clean container build + execute project's own unit & integration tests (e.g., Jest, Mocha/Chai, Pytest) with CPU/RAM/time metering. | JUnit/JSON test report, build logs, slow-test breakdown. |
| **6** | **Independent QA & Behavioral** | Go beyond developer tests: negative/boundary API tests, authorization bypass checks, Cypress/Playwright browser flows, mutation-oriented checks, DB migration harness. | Independent test results, screenshots, mutation score, DB invariant proof. |
| **7** | **Isolated Deployment** | Build immutable container image (digest-pinned), Trivy image scan, Cosign sign (optional/policy), deploy to ephemeral L1/L2/L3/L4/L5 environment, verify health & DB connectivity. | Image digest, Trivy/Checkov gate result, startup latency, health logs. |
| **8** | **Runtime & Security Checks** | Safe scoped runtime probes: exposed ports, HTTP security headers, TLS chain, CIS Linux baseline, Falco anomaly correlation, FortiGate/network config checks, AI/MCP prompt-injection checks (when applicable). | Runtime security findings + Falco/telemetry correlation. |
| **9** | **Performance & Resilience** | Bounded, authorized `k6` load tests + controlled fault injection (container kill, latency injection, DB failover, backup/restore RTO/RPO drills). | p50/p95/p99 latency, throughput, saturation curves, recovery time proof. |
| **10** | **Evidence-Based Release Assessment** | Policy Gate evaluation (allow time-limited exceptions), multi-dimensional scoring (no misleading single number), Incident Failure Timeline correlation, EN/AR bilingual report generation. | Final Release Verdict (`PASS` / `CONDITIONAL` / `FAIL`), EN/AR Web & PDF reports, checksummed bundle. |

---

## 5. Dual Experience Modes: Guided Mode vs. Expert Mode

Both modes run on the **exact same Control Plane, Pipeline Engine, Policy Gates, and Evidence Schema** — never forked codebases.

```mermaid
flowchart LR
    Shared["Shared FaultLab Engine (Project Model, Policy Gates, Runner Contracts, Telemetry & Evidence)"]

    subgraph Guided["Guided Mode (Beginners & Small Teams)"]
        G1["Auto-Detected Stack & Simple Workload Questionnaire"]
        G2["Explainable Hosting Options (Single VPS vs Multi-VPS vs Cloud)"]
        G3["Transparent Cost Estimate (USD & LYD)"]
        G4["Plain-Language EN/AR Summary & Top Prioritized Fixes"]
    end

    subgraph Expert["Expert Mode (Developers, SRE & DevOps Engineers)"]
        E1["Full Provider, Region, Instance, VPC/Subnet & Orchestration Controls"]
        E2["BYO VPS / Multi-VPS / Swarm / K8s / Proxmox / ZStack Targets"]
        E3["Raw Terraform Plans, Ansible Playbooks, Checkov/Trivy Policy Rules"]
        E4["Custom k6 Profiles, Chaos Scenarios, Raw OTel Traces & Incident Bundles"]
    end

    Guided --> Shared
    Expert --> Shared
```

| Capability | Guided Mode | Expert Mode |
|---|---|---|
| **Onboarding** | Connect Git repo / ZIP → guided 4-step wizard (traffic, budget, availability, region). | Direct YAML/UI pipeline config, runner capability selectors, custom IaC & test suites. |
| **Infrastructure Selection** | Recommends 2–3 ranked options with clear trade-offs & USD/LYD monthly ranges. | Direct selection of provider adapter, instance types, multi-node topology, Terraform modules. |
| **Safety & Approvals** | Safe sandbox defaults; explicit plain-language confirmation before any real provisioning. | Plan diff inspection (`terraform plan`, Ansible `--check`), policy exception workflow, RBAC approvers. |
| **Reporting** | Executive summary (EN & Arabic RTL), top risks first, concrete copy-paste fixes. | Full multi-dimensional matrix, raw scanner JSON, Prometheus/Grafana snapshots, ELK/Loki query links, incident timeline export. |

---

## 6. CloudLab: Five Fidelity Levels & Multi-Cloud Provider Adapters

### 6.1 Progressive Fidelity Model
FaultLab enforces honesty about environment fidelity: every run and finding permanently records its `fidelity_level` and explicit caveats.

| Level | Environment | Technologies | What It Proves | Explicit Limitation |
|---|---|---|---|---|
| **L1** | **Local Application Sandbox** | Docker Compose, isolated containers, ephemeral DBs | Build, startup, health checks, service-to-service connectivity, functional & DB migration tests | Does not reproduce real cloud networking, managed services, or production scale. |
| **L2** | **Local Multi-Node Orchestration** | Docker Swarm, `k3d` / `kind` (Kubernetes) | Pod/service scheduling, service discovery, K8s manifests/Helm charts, pod kill recovery | Differs from managed EKS/AKS/GKE/ACK control planes, IAM, and cloud load balancers. |
| **L3** | **IaC Validation & Emulation** | `terraform fmt/validate/plan`, Checkov, OPA/Conftest, LocalStack | Syntax, planned resource graph, security policy compliance, selected AWS API emulation | A passing plan or LocalStack test is not proof of real cloud IAM, quotas, or latency. |
| **L4** | **Real VPS / Multi-VPS** | User-owned Linux VPS (SSH bastion / WireGuard), Ansible, Docker/Swarm/K8s | Real OS networking, disk/CPU/RAM saturation, multi-node failover, CIS hardening | Requires authorized user infrastructure, strict cleanup, and SSH/key security. |
| **L5** | **Managed Public Cloud** | AWS, Azure, GCP, Alibaba Cloud (EC2/EKS, VM/AKS, GCE/GKE, ECS/ACK, RDS/CloudSQL) | Real cloud IAM, VPC/ACL routing, managed DBs, autoscaling, real ingress & cloud costs | Incurs real billing; strictly gated by approval, budget caps, and TTL auto-destroy. |

### 6.2 Provider-Neutral Adapter Architecture (Without False Feature Parity)

```mermaid
flowchart TB
    Core["FaultLab Core (Normalized Infra Model: Compute | Network | Storage | Identity | K8s | Monitoring)"]

    Core --> Contract["Provider Adapter Interface (Capability Matrix + Plan + Apply + Health + Cost + Teardown)"]

    Contract --> A1["Local / VPS / Bare Metal Adapter (Docker Compose, Swarm, k3d, Ansible, Proxmox, ZStack)"]
    Contract --> A2["AWS Adapter (Terraform AWS, EC2, VPC, RDS, S3, EKS, IAM, CloudWatch/EKS-Monitoring)"]
    Contract --> A3["Azure Adapter (Terraform AzureRM, VMs, VNet, Entra ID, Azure DB, AKS)"]
    Contract --> A4["GCP Adapter (Terraform Google, GCE, VPC, IAM, Cloud SQL, GKE)"]
    Contract --> A5["Alibaba Cloud Adapter (terraform-provider-alicloud, ECS, VPC, OSS, ACR, ACK, aliyun-cli)"]

    A1 -.-> CapNote["Each adapter declares exact supported capabilities & provider-specific gaps"]
```

**Design Principle:** The core speaks normalized interfaces (`provision_network`, `provision_compute`, `provision_k8s`, `export_cost_inputs`, `destroy_by_run_id`), while every adapter publishes a **Capability Declaration Manifest** (`supported`, `partial`, `unsupported`) and allows provider-specific escape hatches (e.g., AWS IRSA vs. Azure Workload Identity vs. Alibaba Cloud RAM/ACR/ACK context) so real operational differences are never hidden.

---

## 7. Expanded Assurance Capabilities (Modular Engine Design)

All Section 19 & Section 20 capabilities from the FaultLab specification are integrated into the **Execution & Assurance Plane** as pluggable, version-pinned **Assurance Modules** sharing the same Runner Contract, Telemetry Metering, Policy Gate, and Normalized Findings Schema:

| Module | Architecture & Workflow Integration | Safety & Honesty Guardrails |
|---|---|---|
| **19.1 QA Resource Metering & Minimal-Cost Right-Sizing** | Mandatory sidecar/cgroups collector on every QA, build, deploy, and load run capturing per-test CPU/RAM usage, peak/saturation, OOM events, wall-clock duration, **cost per request**, **waste detection**, **CI cost gates**, and **right-sizing to the lowest passing configuration** (Budget, Recommended, Growth-ready). | Records runner specs, limits, and observability overhead separately; blocks cross-run comparisons when hardware/workload baselines differ; labels measured vs. predicted sizing explicitly. |
| **19.2 VMware → Proxmox VE / ZStack Migration** | 4-phase engine: (1) Source inventory (OS, arch, disks, NICs, deps) → (2) Compatibility & blocker matrix → (3) Orchestrated disk/image conversion & target VM/network/storage mapping → (4) Post-migration assurance (boot, services, data integrity, perf, rollback readiness). | Never claims universal 1-click migration; requires checkpoints, rollback plan, and approval before cutover. |
| **19.3 Backup, Object Storage (R2/S3/B2) & Recovery Testing** | (a) Workload-driven storage advisor comparing **Cloudflare R2, Amazon S3, and Backblaze B2** (storage, Class A/B requests, egress, API, immutability) with dated/editable pricing tables; (b) Automated clean-room restore verification with checksums; (c) Actual **RTO & RPO** measurement & bounded DR drills. | "Backup succeeded" ≠ "restorable"; DR drills require explicit scope & human approval. |
| **19.4 AI Agent, MCP Security & Code Provenance** | Inventories MCP servers/tools/provenance; checks **AI-generated code provenance**; audits file/shell/repo/browser/API connectors for least privilege; runs scenario suites for direct/indirect prompt injection, secret exfiltration, unsafe tool-chaining, confused-deputy, and policy override resistance. | Explicitly states scenario tests cannot prove absolute immunity; documents tested models, tools, prompts, and residual risk. |
| **19.5 FortiGate Firewall Analyzer** | Version-aware parser for FortiGate configuration exports (interfaces, zones, objects, policies, NAT, VPN, routing); flags any-to-any rules, shadowed/duplicate/unused rules, management-plane exposure, missing logging/security profiles, and evaluates user traffic scenarios. | Read-only configuration analysis by default; labels findings `confirmed`, `likely`, or `manual_validation_required`; never auto-pushes firewall edits. |
| **19.6 Software Supply Chain Assurance** | End-to-end chain: SBOM generation (CycloneDX/SPDX) → SLSA Build Provenance → Immutable-digest `Trivy` image & SCA scan → `Cosign` image signing & verification → Signed Attestations → Policy Gate (distinguishing CVEs from policy violations with time-limited owned exceptions) → Controlled Artifact Promotion (`test → staging → prod`). | Scans pre-push and again by immutable `@sha256` digest pre-deploy; never trusts mutable `:latest` tags. |
| **19.7 Database Integrity, Migration & Query Testing** | Analyzes migration order & flags risky DDL (table drops, lock-heavy alters); executes migrations on disposable DBs with synthetic data; runs **Database Query Testing** (`EXPLAIN ANALYZE`, N+1 query detection, missing index hints, slow-query thresholds); verifies rollback, lock duration, and backup/restore checksums. | Never executes destructive migration or load-query tests against production databases; clearly labels synthetic vs production-scale timing estimates. |
| **19.8 Estimation Engine (Capacity, Free Hosting, Run vs. Production Cost USD/LYD & Team Size)** | Four-part minimal-cost intelligence: (1) **Free Hosting Advisor** picking **Firebase, Vercel, or Cloudflare** by project type; (2) **VPS & Server Capacity Sizing** from measured results (**Budget**, **Recommended**, **Growth-ready** vCPU/RAM/IOPS/bandwidth); (3) **Money — Run (Dev/Test) vs. Production** pricing with Low/Typical/High scenarios and **USD → LYD** dated FX rates (Official / Market / Custom); (4) **Team Number Estimation** recommending engineer headcount & roles required to operate the architecture. | Every estimate stamps `pricing_date`, `fx_rate_source`, `fx_rate_date`, workload assumptions, and separates measured vs. predicted figures; always stops before any paid step and shows cost first. |
| **19.9 Deployment Intelligence (Dokploy, Terraform, Ansible, Custom VPS, Dev Branch & Firebase Notification Lab)** | Strict lifecycle: `Dockerfile/Compose & Env Synthesis (Zero Code Rewrite) → Plan → Checkov/Policy Review → Single Explicit Human Approval (Cost Shown First, Stop Before Paid Step) → Provision (Dokploy Adapter, Custom VPS, Terraform/Ansible, AWS SAM, K8s) → Dev-Branch Preview or Live Deploy → Live Verification & Observation`, plus **Firebase Notification Lab** (FCM push notification setup & delivery testing), **visual deployment topology diagram (`+ PIC`)**, and scheduled read-only **Drift Detection**. | Never forces application code rewrites; never deploys without explicit human approval; verifies live post-deploy health and clean teardown of temporary environments. |
| **19.10 Linux Hardening (CIS, Falco & Vault)** | Assesses Linux targets against OS-specific CIS Benchmark profiles; executes reviewed Ansible hardening roles (SSH, firewall, auditd, service minimization); correlates **Falco** runtime syscall alerts with test runs; integrates **HashiCorp Vault** for dynamic secrets & key-rotation tests. | Separates safe read-only CIS audit from disruptive remediation; automated CIS checks do not equal formal compliance certification. |
| **19.11 IAM, Keycloak & Key Rotation** | Keycloak handles FaultLab auth/orgs/RBAC; dedicated IAM Auditor inspects cloud-native IAM & local identities for wildcard grants, unused creds, and privilege escalation; tracks expiry/rotation evidence and tests app resilience post-rotation. | Strictly separates Human, Service, Runner, and Cloud identities; audits all privileged & break-glass actions. |
| **19.12 Cloud Network Security** | Static IaC/config audit of VPC/VLAN segmentation, security groups/ACLs, east-west exposure, VPN topologies, DNS/split-horizon, and TLS cert chains/expiry; optional authorized active connectivity verification. | Clean separation between static config checks and active probes; active checks strictly bounded to user-authorized targets. |
| **19.13 Incident Evidence & Failure Timeline** | Synchronizes timestamps across pipeline stage, deployment, alert, ELK/Loki log, Prometheus metric, and OTel trace; captures Before/During/After failure telemetry; generates safe reproduction guide, investigation checklist, and SHA-256 checksummed cross-team Incident Package. | Positioned as an engineering evidence aid (not a SIEM or legal chain-of-custody replacement). |
| **19.14 Windows, ARM64 & Bare Metal (Day-1 Contract)** | Every job, scheduler queue, artifact manifest, and metric envelope carries explicit capability labels (`os`, `arch`, `isolation`, `hw_class`). Linux x86_64 ships in MVP; Windows (PowerShell/Event Logs), native ARM64, and Bare Metal (inventory/BMC/destructive safeguards) plug in cleanly without schema rewrites. | Explicitly tags emulated (e.g., QEMU) vs native results and marks unsupported platform checks rather than silently skipping. |
| **19.15 Arabic/English Reports, NISSA/CBL Mapping & Offline Lightweight Mode** | Bilingual **EN/AR** reporting engine (`dir="rtl"` prose + `<bdi dir="ltr">` technical tokens, retest state, design verdict) with **NISSA / CBL compliance control mapping** (Libya National Information Security & Safety Authority / Central Bank of Libya) and an **Offline Lightweight Mode** for local/low-connectivity execution; validated end-to-end on a real pilot project. | Preserves exact English technical identifiers/commands; separates measured evidence, static analysis, and predictions; states explicitly that a clean report is evidence, never a guarantee. |
| **19.16 Repurposed Device Server** | Turns an old Linux PC, legacy Windows PC, or spare Android device into a private VPS-like server with **zero user commands**: (1) Agent install or **QR / pairing code** enrollment → (2) Automated assessment (OS, CPU, RAM, disk size & SMART health, battery/power, thermal, network) & role recommendation (`file_storage`, `backup_target`, `small_app_host`, `monitoring_node`) → (3) Automated provisioning (dedicated `faultlab-svc` user, rootless Docker/WSL2/native service with CPU/RAM limits, encrypted storage, zero-port **Tailscale** or **Cloudflare Tunnel**) → (4) Simple dashboard (status, free space, last backup, health alerts, **Tested Restore** button). | **Honest platform limits:** Linux is first-class; Windows uses WSL2 or native service; Android runs lightweight services only (**no native Docker**; battery, thermal & flash-wear limits apply). **Safety gates:** Single old device is never presented as a complete backup (requires/recommends 2nd copy elsewhere); old disks must pass SMART/health checks before holding important data; deploys only after one explicit human approval, stopping before any paid step; **0 public ports opened by default**. |
| **19.17 Virtual System Design, "How It Works" & Repo Documentation (`+ PIC`)** | Non-invasively inspects a repository (zero code rewrite) to generate: (1) an interactive/exportable **Virtual System Design Diagram (`+ PIC`)** with architectural recommendations; (2) a plain-language **"How It Works"** walkthrough (EN/AR); and (3) structured **Repository Documentation** (setup, env vars, API overview, architecture summary) via LLM-assisted static AST/config analysis. | Grounded strictly in parsed files, Dockerfiles, routes, and schemas — flags inferred vs. verified components so LLM explanations never hallucinate architecture. |
| **19.18 UI/UX "Anti-AI" Design Audit (`+ PIC`)** | Launches target frontend in headless **Playwright / Cypress**, captures desktop/mobile & RTL screenshots (`+ PIC`), audits typography, visual hierarchy, color restraint, spacing consistency, accessibility contrast, and generic AI-template anti-patterns, and emits actionable redesign recommendations so the product does not look AI-generated. | Separates objective accessibility/layout defects from subjective aesthetic recommendations; never overwrites user UI code automatically. |
| **19.19 Future ML Workload Prediction & Anomaly Detection** | Trains on FaultLab's own empirical run telemetry (`RESOURCE_METERING`, `k6` latency curves, DB query plans) to predict server capacity scaling thresholds, memory-leak trajectories, and abnormal CPU/latency regressions across commits. | Strictly deferred until real empirical baselines are collected across runs; never fabricates sizing predictions without measured benchmark data. |
| **19.20 Interactive Lab Layer (Scale Lab, Timing Waterfall, Run Replay, Visual Fault Catalog & Redfish 3D Rack)** | Rich interactive engineering workbench: (1) **Scale Lab** — interactive load ramp over real measurements showing the bottleneck shift from **Database → Cache → Load Balancer → Queues**, tying every breakpoint to sizing & cost recommendations; (2) **Request Timing Waterfall** — DNS, TCP connect, TLS, server processing, and download time budget per request; (3) **Run Replay** — play, step, and playback speed controls over synchronized **Topology**, **Sequence**, and **Inspector** views; (4) **Visual Fault Injection** — click-to-inject from a unified **Fault Catalog** where *one fault definition generates real execution, simulation, and explanation*; (5) **Later Phase: Redfish BMC Hardware Checks** (power, firmware, disks) with a **lightweight 3D rack view**. | Lessons/games from reference sources enter **only as runnable test scenarios**, never static educational text; simulated faults and real executions are always clearly badged apart. |
| **20.4 Benchmark Workload Library & Pilot Project** | Manifest-driven synthetic regression suite: (1) Simple Beginner Web+DB Starter App, (2) Google Online Boutique (`microservices-demo`), (3) OpenTelemetry Demo (`opentelemetry-demo`), plus a dedicated real-world pilot project validation run. | Resettable synthetic data, pinned commits/licenses, versioned performance & finding baselines. |

---

## 8. Scaling Architecture: Evolution from Single-Host MVP to Multi-Cloud Scale

Following *Designed to Scale* (Module 02 & Module 06), FaultLab avoids premature microservices bloat while ensuring zero re-architecture blockers as traffic grows:

```mermaid
flowchart LR
    subgraph Phase1["Stage 1: MVP (Modular Monolith + Isolated Workers)"]
        P1A["Nginx Reverse Proxy"]
        P1B["1-2x Node.js Modular Control Plane"]
        P1C["PostgreSQL + Redis + MinIO"]
        P1D["1-2x Isolated Docker Runner Hosts"]
        P1A --> P1B --> P1C
        P1B --> P1D
    end

    subgraph Phase2["Stage 2: Production HA (Stateless Scale + Multi-AZ)"]
        P2A["CloudFront/CDN + ALB/WAF"]
        P2B["Auto-Scaled Stateless API + Dedicated WS Gateway"]
        P2C["RDS Multi-AZ + Read Replica + ElastiCache + S3/R2"]
        P2D["Auto-Scaled Runner Pools (Static Pool vs Heavy CloudLab Pool)"]
        P2A --> P2B --> P2C
        P2B --> P2D
    end

    subgraph Phase3["Stage 3: Multi-Cloud Enterprise Scale"]
        P3A["Global Edge + Regional Control Planes"]
        P3B["Domain Services Split (Orchestrator, Telemetry Ingest, Report PDF Workers)"]
        P3C["Partitioned PG + ClickHouse/ELK Cluster + Multi-Region Object Store"]
        P3D["Heterogeneous Execution Fleet (Linux x86/ARM64, Windows, Bare Metal, BYO-Runner Agents)"]
        P3A --> P3B --> P3C
        P3B --> P3D
    end

    Phase1 -->|"Traffic > 500 runs/day"| Phase2
    Phase2 -->|"Traffic > 5,000 runs/day"| Phase3
```

### Key Scaling Decisions
1. **Stateless Control Plane Services:** Zero in-memory session or local file state on API nodes. Auth uses stateless short-lived Keycloak JWTs (with Redis revocation list); WebSocket/SSE fan-out uses Redis Pub/Sub so any node can serve any client.
2. **Modular Monolith First → Selective Extraction:** Start with clean vertical modules inside the Node.js backend (`auth`, `intake`, `orchestrator`, `policy`, `advisor`, `evidence`, `reports`). Extract CPU/IO-heavy subsystems first when load demands: (a) **PDF Report Generator**, (b) **Telemetry/Evidence Ingestor**, (c) **Workflow Orchestrator**.
3. **Two-Tier Queue & Worker Pools:** Separate **Fast Lane** (discovery, SAST, secrets, Checkov, FortiGate parse — seconds) from **Heavy Lane** (Docker build, Cypress E2E, k6 load, Terraform/CloudLab, VM migration — minutes) so long experiments never starve quick feedback loops.
4. **Database Scaling Path:**
   - Month 1–6: Single Multi-AZ PostgreSQL with proper composite indexes + connection pooling (`PgBouncer`).
   - Month 6–18: Read replicas for dashboards, report queries, and analytics + monthly declarative partitioning on `findings` and `audit_events`.
   - High Scale: Offload high-volume run telemetry/logs to ELK/Prometheus/ClickHouse & archive cold partitions to S3 Parquet.

---

## 9. Communication Patterns & Asynchronous Orchestration

| Interaction | Protocol / Pattern | Why This Pattern |
|---|---|---|
| **Frontend ↔ Backend CRUD & Actions** | **REST over HTTPS (`/api/v1/...`)** with OpenAPI 3.1 | Cacheable, standard tooling, simple RBAC & rate limiting, idempotency headers on mutating endpoints. |
| **Live Pipeline Progress & Log Tail** | **Server-Sent Events (SSE)** (primary) + **WebSockets** (interactive terminal/live telemetry charts) | SSE traverses corporate proxies cleanly with auto-reconnect (`Last-Event-ID`); WS handles bidirectional interactive sessions. |
| **Control Plane → Execution Plane** | **Async Message Queue (Redis BullMQ → NATS JetStream / AWS SQS)** | Decouples API availability from slow/untrusted jobs; enables backpressure, priority lanes, capability routing, visibility timeouts, retries, and DLQs. |
| **Execution Plane → Control Plane** | **Signed HTTP Callbacks (HMAC / mTLS) + Result Queue** | Workers never open direct DB connections; results are validated against strict JSON schemas before persistence. |
| **Worker → Object Storage** | **Direct Presigned PUT URLs (S3/R2/B2)** | Offloads megabytes/gigabytes of SBOMs, logs, screenshots, and archives away from the Node.js Control Plane memory/bandwidth. |
| **Multi-Stage Lifecycle & Cleanup** | **Orchestration Saga Pattern** | Every provisioning step registers a compensating teardown step (`destroy_sandbox`, `terraform_destroy`, `revoke_vault_lease`) executed deterministically on failure, cancellation, or timeout. |

---

## 10. Security, Zero-Trust Sandbox Isolation & Policy Governance

### 10.1 Defense-in-Depth Sandbox Architecture

```mermaid
flowchart TB
    subgraph CPNet["VPC / VLAN A: Control Plane Network (Private)"]
        API["Control Plane API & Orchestrator"]
        DB[("PostgreSQL + Redis + Vault")]
    end

    subgraph FW["Strict Network Policy / Security Group Boundary (No Inbound from Sandbox to DB/Vault)"]
        Queue["Job Queue Broker + Signed Callback Gateway"]
    end

    subgraph RunnerNet["VPC / VLAN B: Isolated Execution Zone (Zero-Trust)"]
        Host["Hardened Linux Runner Host (CIS L2 + Falco Daemon)"]
        subgraph Container["Ephemeral Job Sandbox (gVisor / Kata / Firecracker or Rootless Docker)"]
            Limits["cgroups v2 Limits (CPU Quota, RAM Max, PIDs Max, Ephemeral Disk Quota, Hard Timeout)"]
            FS["Read-Only Root FS + tmpfs /work + Dropped All Linux Capabilities"]
            UserCode["Untrusted Repo Build / Test / Scan Process (Non-Root UID)"]
        end
        Egress["Egress HTTP/DNS Proxy (Default-Deny; Explicit Allowlist: Registries, Git, Presigned S3)"]
    end

    API --> Queue
    Queue -->|"Pull Job Only"| Host
    Host --> Container
    UserCode --> Egress
    UserCode -.->|"BLOCKED: Metadata 169.254.169.254, RFC1918 Private Nets, Control Plane DB"| FW
```

### 10.2 Non-Negotiable Security Controls
1. **No Privileged Containers & No Host Docker Socket Mounts (`/var/run/docker.sock`):** Container image builds inside untrusted runs use rootless **BuildKit / Kaniko / Podman** or dedicated ephemeral DinD microVMs (Firecracker/Kata) — never mounting the host Docker daemon.
2. **Metadata & SSRF Blocking:** Execution subnet explicitly blocks cloud instance metadata (`169.254.169.254`, `fd00:ec2::254`) and RFC 1918 internal Control Plane CIDRs at both host iptables/nftables and VPC security group layers.
3. **Ephemeral Short-Lived Credentials:**
   - Cloud credentials via AWS STS AssumeRole (external ID, session policy, 15–60 min TTL), Azure Workload Identity, GCP WIF, or Alibaba STS — minted by Vault/Control Plane only after approval gates pass.
   - Zero production database or app secrets passed into test jobs; synthetic/sanitized fixtures enforced.
4. **Secret Redaction Pipeline:** Output streams pass through a real-time regex/entropy redactor before writing to ELK, Loki, Object Storage, or SSE streams.
5. **Policy-as-Code & Approval Engine:**
   - Read-only checks (Discovery, SAST, Trivy, Checkov, `terraform plan`, FortiGate parse, CIS audit) run automatically inside disposable sandboxes.
   - Mutating / high-impact actions (`terraform apply`, `terraform destroy` on user infra, Ansible hardening apply, public exposure, load tests > threshold, DR drills, VM cutover) enter `AWAITING_APPROVAL` and require an authorized RBAC approver signature with immutable audit record.

---

## 11. Reliability, Fault Tolerance & Cost Guardrails

| Failure Mode | Resilience Mechanism |
|---|---|
| **API Node Crash** | Stateless replicas behind ALB health check (`/health/live`, `/health/ready`); zero active runs lost (state persisted in PostgreSQL + Redis). |
| **Worker Crash / OOM Mid-Run** | BullMQ stalled-job lock expiry detects dead worker within 30 s; marks stage `INFRA_INTERRUPTED` (distinct from `TEST_FAILED`), triggers compensating cleanup, and retries idempotent stages (max 2 retries with exponential backoff + jitter). |
| **Infinite Build / Fork Bomb / Disk Fill** | Strict per-stage hard wall-clock timeout, cgroup `pids.max=256`, CPU/RAM limits, ephemeral disk quota (10 GB default), automatic SIGTERM → 10 s → SIGKILL. |
| **Orphaned Cloud / VPS Resources (Cost Blowup)** | Every provisioned resource is tagged (`faultlab_run_id`, `faultlab_org_id`, `faultlab_ttl_expires_at`). Independent **TTL Reaper Cron Service** runs every 5 minutes to terminate expired sandboxes and alert owners before/after teardown. |
| **Duplicate Webhook / Double-Click Approval** | Mandatory `Idempotency-Key` header stored in Redis/PostgreSQL (`unique(org_id, idempotency_key)`) prevents duplicate runs or double provisioning. |
| **External Scanner / Cloud API Outage** | Circuit breaker per external integration + explicit `PARTIAL_RUN / TOOL_UNAVAILABLE` status in final report (never silently treated as "passed"). |
| **Database Failure** | RDS PostgreSQL Multi-AZ synchronous standby failover (< 60 s), automated daily snapshots + PITR (Point-in-Time Recovery), tested monthly via FaultLab's own RTO/RPO harness. |

---

## 12. Observability, Resource Metering & Evidence Continuity

FaultLab operates a **Dual-Scope Observability Architecture**:
1. **Platform Observability (Monitoring FaultLab Itself):**
   - **Prometheus + Grafana + Alertmanager:** Scrapes Node.js API metrics (`http_request_duration_seconds`, queue depth, active workers, error rate), PostgreSQL/Redis exporters, and runner node metrics.
   - **ELK Stack (Elasticsearch + Logstash/Filebeat + Kibana):** Centralized structured JSON logs across Control Plane APIs, Keycloak auth, Policy/Approval audit logs, and Runner lifecycle events for fast search, security investigation, and retention compliance.
   - **OpenTelemetry Tracing:** End-to-end `trace_id` propagated from React frontend → Node.js API → Redis Queue → Isolated Runner → Provider Adapter.
2. **Workload & Assurance Observability (Observing the User's Application Under Test):**
   - Ephemeral per-run or namespace-isolated telemetry stack (**Prometheus + Grafana + Grafana Alloy/Loki + OpenTelemetry**, modeled on the AWS EKS monitoring reference stack with **Grafana Alloy** replacing deprecated Promtail).
   - **Observability Overhead Isolation:** Sidecar collector CPU/RAM is metered separately from the target application's containers so monitoring overhead never distorts QA resource benchmarks.
   - **Evidence Continuity Chain:** Every metric series, log line, trace span, scanner output, and artifact carries canonical correlation labels:
     `{ org_id, project_id, run_id, stage_id, commit_sha, fidelity_level, runner_arch }`
     enabling one-click **Incident Failure Timeline** reconstruction (Before / During / After failure).

---

## 13. Key Architectural Trade-offs

| Decision | Chosen Approach | Alternative Rejected | Trade-off & Justification |
|---|---|---|---|
| **Primary Database** | **PostgreSQL 16 (+ JSONB)** | MongoDB | FaultLab's core workflows (RBAC, approval state machines, relational findings deduplication, audit trails, budget ledgers) demand strict ACID joins & constraints; `JSONB` gives schema flexibility for raw scanner payloads without losing SQL integrity. |
| **Initial Backend Topology** | **Modular Monolith (Node.js TS) + Isolated Execution Plane** | Day-1 Microservices | Avoids distributed network/deployment overhead for a lean team while strictly isolating untrusted execution; clear module boundaries allow seamless extraction later. |
| **Logging Stack** | **ELK Stack (Platform/Audit) + Loki/Alloy (Ephemeral Workload Logs)** | Single ELK for everything | Satisfies enterprise full-text audit/security log analytics (ELK) while keeping ephemeral CloudLab/K8s test environments lightweight and low-overhead (Loki/Alloy). |
| **Multi-Cloud Abstraction** | **Provider Adapters + Capability Manifests** | Lowest-Common-Denominator Wrapper | Preserves real provider differences (IAM, EKS/AKS/GKE/ACK, pricing, quotas) instead of faking parity that breaks in production. |
| **Execution Sandbox** | **Rootless Docker/BuildKit (MVP) → gVisor / Firecracker MicroVMs (Multi-Tenant Prod)** | Standard Privileged Docker / DinD | Eliminates container-escape risks from malicious AI-generated repos or supply-chain build scripts; slight cold-start overhead (~1–2 s) mitigated by warm worker pools. |
| **Scoring Model** | **Multi-Dimensional Evidence Verdict + Untested Areas** | Single opaque 0–100 score | Prevents dangerous false confidence; teams see exact risk across Security, Reliability, Supply Chain, Performance, Infrastructure, and Recovery. |
