# FaultLab — DevOps, CI/CD, IaC, QA & Observability Blueprint

> **Purpose:** Complete engineering blueprint for building, containerizing, testing, provisioning, deploying, and observing **FaultLab itself** (eating our own dogfood) while also detailing the reusable toolchain patterns FaultLab orchestrates for customer workloads.

---

## 1. Monorepo Repository Layout

```text
Faultlab/
├── apps/
│   ├── web/                          # React 18 + TypeScript + Vite + TailwindCSS (Guided & Expert UI, EN/AR)
│   │   ├── src/
│   │   ├── __tests__/                # Jest + React Testing Library unit/component tests
│   │   └── Dockerfile                # Multi-stage Node build -> Nginx non-root Alpine
│   ├── api/                          # Node.js 22 + TypeScript Control Plane (REST + SSE/WS + Orchestrator)
│   │   ├── src/modules/              # auth, intake, orchestrator, policy, advisor, evidence, reports
│   │   ├── test/                     # Mocha + Chai + Supertest + Testcontainers tests
│   │   └── Dockerfile                # Multi-stage TS build -> Distroless / Alpine non-root
│   └── runner/                       # Isolated Execution Plane Worker Agent (Linux MVP; Win/ARM contracts)
│       ├── src/executors/            # static, sbom, trivy, checkov, qa, db-mig, k6, mcp, fortigate, cis
│       └── Dockerfile                # Minimal non-root runner with pinned scanner binaries
├── packages/
│   ├── contracts/                    # Shared Zod/JSON schemas (JobEnvelope, NormalizedFinding, ReportSchema)
│   └── adapters/                     # Provider adapters (local, vps-ansible, aws, azure, gcp, alibaba)
├── tests/
│   ├── e2e/                          # Cypress automated end-to-end tests (Guided, Expert, Approvals, AR RTL)
│   ├── load/                         # k6 load, soak & resilience test scripts
│   └── benchmarks/                   # Manifests for Simple Starter, Online Boutique & OTel Demo workloads
├── infra/
│   ├── terraform/
│   │   ├── modules/                  # vpc, compute-ec2-asg, eks, rds-postgres, redis, s3-evidence, iam, kms
│   │   ├── environments/             # dev/, staging/, prod/ (isolated remote S3 state + DynamoDB lock)
│   │   └── monitoring-eks/           # Adapted EKS Prometheus + Grafana + Loki + Grafana Alloy Helm stack
│   └── ansible/
│       ├── inventories/
│       ├── roles/                    # cis-hardening, docker-rootless, falco-agent, runner-node, alloy
│       └── playbooks/                # provision-vps.yml, harden-linux.yml, deploy-app.yml
├── observability/
│   ├── prometheus/                   # prometheus.yml, alert-rules.yml, recording-rules.yml
│   ├── grafana/                      # Provisioned datasources + JSON dashboards (Platform & Run Telemetry)
│   ├── elk/                          # Logstash pipelines, Filebeat config, Elasticsearch ILM, Kibana views
│   └── otel/                         # OpenTelemetry Collector config (traces -> Tempo/Jaeger, metrics, logs)
├── .github/workflows/                # GitHub Actions CI/CD (ci.yml, security-supply-chain.yml, deploy.yml)
├── Jenkinsfile                       # Full declarative Jenkins pipeline parity
├── docker-compose.yml                # Local full stack (Web, API, Runner, PG, Redis, MinIO, Keycloak)
├── docker-compose.observability.yml  # Local Prometheus, Grafana, Alertmanager, ELK Stack, Loki, OTel
└── docs/                             # SYSTEM_DESIGN.md, DATA_MODEL_AND_API.md, DEVOPS_QA_OBSERVABILITY.md, ROADMAP.md
```

---

## 2. Containerization Strategy (Docker & Security Hardening)

Every container image follows CIS Docker Benchmark & supply-chain best practices:

### 2.1 Multi-Stage Dockerfiles

| Service | Builder Stage | Runtime Stage | Hardening Controls |
|---|---|---|---|
| **Frontend (`apps/web/Dockerfile`)** | `node:22-alpine` (`npm ci && npm run build`) | `nginxinc/nginx-unprivileged:1.27-alpine` | Non-root UID 101, read-only rootfs, security headers (CSP, HSTS, X-Frame-Options), SPA fallback, gzip/brotli, `/healthz` endpoint. |
| **Backend (`apps/api/Dockerfile`)** | `node:22-alpine` (`npm ci && npm run build && npm prune --omit=dev`) | `node:22-alpine` (or `gcr.io/distroless/nodejs22-debian12`) | Non-root `node` user, `NODE_ENV=production`, `dumb-init` PID 1 signal handling, `HEALTHCHECK` on `/health/live`, zero build tools/shells in distroless prod. |
| **Runner (`apps/runner/Dockerfile`)** | BuildKit multi-arch (`linux/amd64`, `linux/arm64`) | Hardened minimal Linux runtime | Pinned tool versions (`trivy`, `checkov`, `syft`, `cosign`, `terraform`, `ansible`, `k6`, `gitleaks`), non-root user, dropped Linux capabilities (`--cap-drop=ALL`), no Docker socket mount. |

### 2.2 Local Compose Topology
- `docker-compose.yml` brings up the Control Plane (`web`, `api`, `postgres`, `redis`, `minio`, `keycloak`) on `cp_net` and the Isolated Runner (`runner`) on a separate `exec_net` bridge network, mirroring production network segmentation locally.
- `docker-compose.observability.yml` adds **Prometheus**, **Grafana**, **Alertmanager**, **Elasticsearch + Logstash + Kibana (ELK)**, **Grafana Loki + Alloy**, and **OpenTelemetry Collector** so developers test dashboards, alerts, and incident timelines before pushing.

---

## 3. Automated CI/CD Pipeline (GitHub Actions + Jenkins Parity)

```mermaid
flowchart LR
    Commit["Git Push / Pull Request"] --> S1

    subgraph CI["Stage A: Continuous Integration & QA Gates"]
        S1["1. Lint, Format & Typecheck (ESLint, Prettier, tsc)"]
        S2["2. Unit & Integration Tests (Jest React + Mocha/Chai Node + Testcontainers PG/Redis)"]
        S3["3. Code & IaC Security (Semgrep SAST + Gitleaks Secrets + Checkov Terraform/Docker)"]
        S4["4. Multi-Stage Docker Build (Digest-Pinned) + CycloneDX SBOM"]
        S5["5. Supply-Chain Gate (Trivy Image Scan + Cosign Sign + Policy Gate)"]
        S6["6. Automated E2E & RTL Tests (Cypress against Ephemeral Compose Env)"]
        S1 --> S2 --> S3 --> S4 --> S5 --> S6
    end

    S6 -->|"Merge to main"| CD1

    subgraph CD["Stage B: Continuous Delivery & Progressive Deployment"]
        CD1["7. Terraform Plan + Checkov Plan Gate (Staging)"]
        CD2["8. Deploy Staging (Terraform Apply + Ansible/ECS/EKS Rollout)"]
        CD3["9. Smoke Tests, k6 Perf Baseline & Benchmark Workloads (Online Boutique / OTel Demo)"]
        CD4{"10. Production Approval Gate (Protected Environment + RBAC Reviewer)"}
        CD5["11. Zero-Downtime Prod Deploy (Blue-Green / Rolling + DB Expand-Contract Migration)"]
        CD6["12. Post-Deploy Verification (Prometheus SLO Check & Auto-Rollback on Error Spike)"]
        CD1 --> CD2 --> CD3 --> CD4 --> CD5 --> CD6
    end
```

### Pipeline Engineering Guarantees
- **GitHub Actions (Primary)** & **`Jenkinsfile` (Full Parity):** Both invoke the exact same modular scripts (`scripts/ci/*`) so CI behavior never diverges between GitHub Actions and self-hosted Jenkins agents.
- **Immutable Digests Only:** Images are pushed to GHCR/ECR/ACR by commit SHA, scanned by `Trivy` **by `@sha256` digest**, signed with **Cosign**, and promoted to Staging and Production by immutable digest (never `:latest`).
- **Action & Tool Pinning:** Every GitHub Action is pinned to a full commit SHA; every CLI scanner (`checkov`, `trivy`, `terraform`, `k6`) has an explicit pinned version logged into provenance evidence.
- **Automated Rollback:** Post-deployment monitors Prometheus `http_5xx_rate > 1%` or `p95_latency > 500ms` for 5 minutes; if breached, Blue-Green ALB target group shifts back immediately and triggers an incident alert.

---

## 4. Infrastructure as Code (Terraform + Ansible)

### 4.1 AWS Primary Production Architecture (Provisioned via Terraform)

```mermaid
flowchart TB
    subgraph Edge["AWS Edge"]
        R53["Route 53 DNS + ACM TLS"]
        CF["CloudFront CDN (React SPA)"]
        WAF["AWS WAFv2"]
        R53 --> CF
        R53 --> WAF
    end

    subgraph VPC["AWS VPC (10.0.0.0/16 — Multi-AZ: az-a & az-b)"]
        subgraph PubSub["Public Subnets (2 AZs)"]
            ALB["Application Load Balancer"]
            NAT["NAT Gateway"]
            Bastion["SSM / WireGuard Admin Access (Zero Public SSH)"]
        end

        subgraph CPSub["Private Control Plane Subnets (2 AZs)"]
            APIASG["EC2 Auto Scaling / EKS Nodes (Node.js Control Plane API + Keycloak)"]
            OBS["Observability Nodes (Prometheus, Grafana, ELK Cluster, OTel)"]
        end

        subgraph DataSub["Isolated Data Subnets (2 AZs — No Internet Route)"]
            RDS[("Amazon RDS PostgreSQL 16 Multi-AZ (Encrypted KMS)")]
            Redis[("ElastiCache Redis 7 Replication Group")]
        end

        subgraph ExecSub["Isolated Execution Subnets (Zero Route to Data Subnets)"]
            Runners["Auto-Scaled Isolated Runner Fleet (Linux x86/ARM64 Spot+OnDemand + Falco)"]
            EgressProxy["Allowlist Egress Proxy (Blocks IMDS 169.254.169.254)"]
        end
    end

    subgraph Storage["AWS Managed Security & Storage"]
        S3[("S3 Evidence Bucket (KMS + Versioning + Object Lock / Lifecycle)")]
        ECR["Amazon ECR (Immutable Tags + Scan)"]
        SM["AWS Secrets Manager / HashiCorp Vault + KMS"]
    end

    WAF --> ALB --> APIASG
    APIASG --> RDS
    APIASG --> Redis
    APIASG --> S3
    APIASG --> SM
    Redis -.->|"Job Pull Only"| Runners
    Runners --> EgressProxy --> NAT
    Runners -->|"Presigned PUT Only"| S3
    APIASG --> OBS
    Runners --> OBS
```

### 4.2 Terraform Governance & State Management
- **Remote State:** Encrypted S3 bucket + DynamoDB state locking (per environment: `dev`, `staging`, `prod`).
- **Pre-Apply Policy Gate:** `terraform fmt -check` → `terraform validate` → `terraform plan -out=tfplan.bin` → `terraform show -json tfplan.bin | checkov -f -` → Human Approval → `terraform apply tfplan.bin`.
- **Drift Detection:** Scheduled nightly read-only `terraform plan -detailed-exitcode`; exit code `2` opens a drift finding inside FaultLab (never auto-applies without approval).
- **Multi-Cloud Expansion Modules:** Identical Terraform module interface replicated under `infra/terraform/adapters/{azure,gcp,alibaba}` preserving provider-native identity (Azure Entra ID/AKS, GCP WIF/GKE, Alibaba Cloud RAM/ACR/ACK).

### 4.3 Ansible Configuration & Linux Hardening Engine
- **Role Separation:** Terraform provisions cloud/VPS infrastructure; **Ansible** configures OS packages, deploys rootless Docker/BuildKit, installs Falco + Grafana Alloy + Node Exporter, and applies reviewed **CIS Linux Benchmark** hardening roles (`SSH key-only`, `ufw/nftables`, `auditd`, kernel `sysctl`, unattended security updates).
- **Safe Dry-Run First:** Every Ansible playbook runs in `--check --diff` mode for inspection before approved application.

---

## 5. Testing & QA Strategy (Automated Quality Pyramid)

FaultLab applies a strict **5-layer automated QA pyramid** integrated directly into CI/CD:

| Layer | Framework & Tools | Scope & Coverage Targets | CI Trigger |
|---|---|---|---|
| **1. Frontend Unit & Component Tests** | **Jest** + React Testing Library + `jest-axe` (a11y) | Guided wizard logic, Expert editors, USD/LYD Cost Advisor math, Findings filters, Arabic RTL/LTR `<bdi>` rendering. **Target: ≥ 80% statement coverage.** | Every PR & push |
| **2. Backend Unit & Integration Tests** | **Mocha + Chai + Sinon + Supertest + Testcontainers** | REST API contracts, RBAC & tenant isolation, Idempotency keys, Approval state machine, Findings deduplication/normalization, real PostgreSQL & Redis integration via Testcontainers (zero fake SQL mocks). **Target: ≥ 85% core logic coverage.** | Every PR & push |
| **3. End-to-End (E2E) Browser Tests** | **Cypress** (headless Chrome/Electron in CI, video & screenshot artifacts) | Full user journeys: (a) Guided Mode repo submit → discovery → recommendation → run → EN & AR RTL report export; (b) Expert Mode Terraform plan → Checkov gate → Approval reject/approve → cleanup; (c) RBAC unauthorized rejection. | Every PR to `main` & pre-deploy |
| **4. Security, Supply Chain & DB Migration Tests** | **Semgrep, Gitleaks, Checkov, Trivy, Cosign, DB Migration Harness** | SAST, zero leaked secrets, IaC compliance, zero unexempted Critical/High CVEs in container digests, forward + rollback PostgreSQL migration checks on clean DB. | Every PR & image build |
| **5. Performance, Resilience & Benchmark Regression** | **k6** + FaultLab Benchmark Workload Library (`Simple Starter`, `Online Boutique`, `OTel Demo`) | API SLO enforcement (`p95 < 250 ms` at 150 RPS), worker crash recovery, TTL reaper verification, and seeded-defect detection recall (100% of seeded vulns/misconfigs detected). | Nightly & pre-production release |

---

## 6. Monitoring, Logging & Distributed Tracing (Dual Observability)

### 6.1 Architecture & Data Flow

```mermaid
flowchart LR
    subgraph Sources["Telemetry Producers"]
        API["Node.js API (prom-client + Pino JSON + OTel SDK)"]
        Web["React Frontend (Web Vitals + OTel Browser)"]
        Runners["Runner Hosts & Sandboxes (cAdvisor + node_exporter + Falco + Sidecar Meter)"]
        DBs["PostgreSQL Exporter + Redis Exporter"]
        Workloads["Customer Test Workloads (Online Boutique / OTel Demo / User Apps)"]
    end

    subgraph Collect["Collection & Routing"]
        Prom["Prometheus (Scrapes /metrics every 15s)"]
        Beat["Filebeat / Logstash (Structured JSON Parsing & Secret Redaction)"]
        Alloy["Grafana Alloy (Ephemeral Workload Logs & OTel Pipelines)"]
        OTelCol["OpenTelemetry Collector"]
    end

    subgraph StoreViz["Storage, Analysis & Alerting"]
        Grafana["Grafana Dashboards (Platform Health + Run Resource Comparison)"]
        AlertMgr["Alertmanager (Slack / Email / PagerDuty)"]
        ES[("Elasticsearch Cluster (ILM: 7d Hot -> 30d Warm -> Archive)")]
        Kibana["Kibana (Platform, Audit & Security Log Investigation)"]
        Loki[("Grafana Loki (Per-Run Workload Logs)")]
        Tempo[("Tempo / Jaeger (Distributed Traces)")]
    end

    API --> Prom
    Runners --> Prom
    DBs --> Prom
    API --> Beat --> ES --> Kibana
    Runners --> Beat
    Web --> OTelCol
    API --> OTelCol
    Workloads --> Alloy --> Loki
    Workloads --> OTelCol
    OTelCol --> Tempo
    OTelCol --> Prom
    Prom --> Grafana
    Loki --> Grafana
    Tempo --> Grafana
    Prom --> AlertMgr
```

### 6.2 Core Metrics, Dashboards & Alert Rules (Prometheus + Grafana)
1. **Control Plane Golden Signals:** Request rate (`QPS`), Error rate (`5xx %`), Latency (`p50/p95/p99`), Event Loop lag, Node.js heap/RSS.
2. **Orchestrator & Queue Health:** BullMQ queue depth (`fast-lane`, `heavy-lane`), Job dispatch wait time, Active vs. Idle runners by `{os, arch}`, Stalled/Dead-letter job rate.
3. **CloudLab & Cost Safety Alerts (Critical Pager Rules):**
   - `OrphanedEphemeralResource`: Any `ephemeral_resource` active > 15 min past `ttl_expires_at` → **Critical Alert**.
   - `SandboxEscapeOrFalcoHigh`: Any high-severity Falco syscall alert on a runner host → **Immediate Isolation + Critical Alert**.
   - `ControlPlaneErrorBudgetBurn`: API `5xx > 1%` for 5 min → **High Alert / Auto-Rollback**.
   - `ApprovalBacklog`: Pending approvals nearing expiration → **Warning notification to Org Approvers**.
4. **Workload Resource Metering Dashboard (Section 19.1):** Side-by-side comparison across runs of CPU time, peak RAM, OOM proximity, wall-clock stage breakdown, and efficiency (CPU ms / request) — with observability sidecar usage graphed separately so overhead never corrupts results.

### 6.3 Centralized Log Analysis (ELK Stack + Loki/Alloy)
- **ELK Stack (Elasticsearch + Logstash + Kibana):** Ingests all Control Plane structured JSON logs (Pino), Nginx access logs, Keycloak authentication events, Policy/Approval audit logs, and Falco host security alerts. Indexed with `org_id`, `run_id`, `stage_id`, `trace_id`, and `user_id` for sub-second forensic filtering and dashboards in Kibana.
- **Loki + Grafana Alloy (CloudLab / EKS Reference Stack):** Deployed inside ephemeral Kubernetes/CloudLab test clusters (adapting `andreswebs/terraform-aws-eks-monitoring`, replacing deprecated Promtail with **Grafana Alloy**). Captures high-volume application container logs per test run without bloating the central ELK cluster, then exports run-scoped logs into the Incident Evidence Timeline and S3 archive before environment teardown.
