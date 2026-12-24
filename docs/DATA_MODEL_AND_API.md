# FaultLab — Data Model, RESTful APIs & Core Contracts (LLD)

> **Scope:** Low-Level Design covering the PostgreSQL relational schema, indexing & partitioning strategy, Redis data structures, Object Storage layout, versioned RESTful APIs, SSE/WebSocket streaming, Signed Scoped Job & Runner Capability Contracts (Linux/Windows/ARM64/Bare Metal), Normalized Findings Schema, and Bilingual (EN/AR) Report Schema.

---

## 1. Entity-Relationship Diagram (PostgreSQL 16)

All primary keys use **UUIDv7** (time-ordered, globally unique, B-tree index friendly without hot-page fragmentation—following *Designed to Scale: Unique IDs at Scale*).

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ USERS_ROLES : has
    ORGANIZATIONS ||--o{ PROJECTS : owns
    ORGANIZATIONS ||--o{ INFRA_TARGETS : connects
    ORGANIZATIONS ||--o{ COST_FX_RATES : configures
    USERS ||--o{ USERS_ROLES : holds
    PROJECTS ||--o{ ASSURANCE_RUNS : triggers
    PROJECTS ||--o{ POLICY_EXCEPTIONS : governs
    ASSURANCE_RUNS ||--o{ STAGE_EXECUTIONS : contains
    ASSURANCE_RUNS ||--o{ FINDINGS : produces
    ASSURANCE_RUNS ||--o{ APPROVAL_REQUESTS : requires
    ASSURANCE_RUNS ||--o{ EVIDENCE_ARTIFACTS : stores
    ASSURANCE_RUNS ||--o{ RESOURCE_METERING : measures
    ASSURANCE_RUNS ||--o{ EPHEMERAL_RESOURCES : provisions
    ASSURANCE_RUNS ||--o| RELEASE_REPORTS : generates
    STAGE_EXECUTIONS ||--o{ FINDINGS : emits
    STAGE_EXECUTIONS ||--o{ EVIDENCE_ARTIFACTS : uploads
    INFRA_TARGETS ||--o{ EPHEMERAL_RESOURCES : hosts
    USERS ||--o{ APPROVAL_REQUESTS : decides
    ORGANIZATIONS ||--o{ AUDIT_EVENTS : logs

    ORGANIZATIONS {
        uuid id PK
        varchar slug UK
        varchar name
        varchar plan_tier
        numeric monthly_budget_usd
        jsonb settings_json
        timestamptz created_at
    }

    USERS {
        uuid id PK
        varchar keycloak_sub UK
        varchar email UK
        varchar display_name
        varchar preferred_locale
        timestamptz created_at
    }

    USERS_ROLES {
        uuid id PK
        uuid org_id FK
        uuid user_id FK
        varchar role_name
        jsonb project_scopes
        timestamptz granted_at
    }

    PROJECTS {
        uuid id PK
        uuid org_id FK
        varchar name
        varchar source_type
        text repo_url
        varchar default_branch
        varchar default_mode
        jsonb detected_stack
        jsonb workload_profile
        timestamptz created_at
    }

    INFRA_TARGETS {
        uuid id PK
        uuid org_id FK
        varchar provider_type
        varchar fidelity_level
        varchar region
        varchar auth_method
        varchar vault_secret_path
        jsonb capability_manifest
        boolean is_active
        timestamptz created_at
    }

    ASSURANCE_RUNS {
        uuid id PK
        uuid org_id FK
        uuid project_id FK
        uuid triggered_by FK
        varchar idempotency_key
        varchar user_mode
        varchar fidelity_level
        varchar commit_sha
        varchar source_archive_sha256
        varchar status
        varchar release_verdict
        jsonb requested_stages
        jsonb dimension_scores
        timestamptz started_at
        timestamptz completed_at
        timestamptz created_at
    }

    STAGE_EXECUTIONS {
        uuid id PK
        uuid run_id FK
        int stage_number
        varchar stage_code
        varchar status
        varchar runner_id
        varchar runner_os
        varchar runner_arch
        varchar execution_mode
        jsonb tool_versions
        int duration_ms
        jsonb limitations_json
        timestamptz started_at
        timestamptz completed_at
    }

    FINDINGS {
        uuid id PK
        uuid org_id FK
        uuid run_id FK
        uuid stage_id FK
        varchar fingerprint_hash
        varchar domain
        varchar source_tool
        varchar rule_id
        varchar severity
        varchar confidence
        varchar status
        text title_en
        text title_ar
        text component_ref
        jsonb location_json
        jsonb remediation_json
        jsonb raw_evidence_ref
        timestamptz created_at
    }

    APPROVAL_REQUESTS {
        uuid id PK
        uuid org_id FK
        uuid run_id FK
        uuid stage_id FK
        varchar action_type
        varchar status
        numeric estimated_cost_usd
        numeric estimated_cost_lyd
        text plan_artifact_uri
        uuid decided_by FK
        text decision_reason
        timestamptz expires_at
        timestamptz decided_at
    }

    EVIDENCE_ARTIFACTS {
        uuid id PK
        uuid org_id FK
        uuid run_id FK
        uuid stage_id FK
        varchar artifact_type
        varchar storage_backend
        text object_key
        varchar sha256_checksum
        bigint size_bytes
        varchar content_type
        timestamptz retain_until
        timestamptz created_at
    }

    RESOURCE_METERING {
        uuid id PK
        uuid run_id FK
        uuid stage_id FK
        varchar subject_type
        numeric cpu_seconds
        numeric cpu_peak_pct
        bigint ram_avg_bytes
        bigint ram_peak_bytes
        int oom_events
        int wall_clock_ms
        numeric efficiency_score
        jsonb host_context_json
        timestamptz recorded_at
    }

    EPHEMERAL_RESOURCES {
        uuid id PK
        uuid org_id FK
        uuid run_id FK
        uuid target_id FK
        varchar provider_type
        varchar external_resource_id
        varchar cleanup_status
        timestamptz ttl_expires_at
        timestamptz destroyed_at
    }

    POLICY_EXCEPTIONS {
        uuid id PK
        uuid org_id FK
        uuid project_id FK
        varchar fingerprint_hash
        varchar rule_id
        uuid owner_user_id FK
        text justification
        timestamptz expires_at
        timestamptz created_at
    }

    COST_FX_RATES {
        uuid id PK
        uuid org_id FK
        varchar base_currency
        varchar quote_currency
        varchar rate_type
        numeric rate_value
        varchar source_label
        timestamptz effective_date
    }

    RELEASE_REPORTS {
        uuid id PK
        uuid run_id FK
        varchar schema_version
        jsonb summary_en
        jsonb summary_ar
        jsonb untested_areas
        text pdf_en_artifact_uri
        text pdf_ar_artifact_uri
        varchar bundle_sha256
        timestamptz generated_at
    }

    AUDIT_EVENTS {
        uuid id PK
        uuid org_id FK
        uuid actor_id
        varchar actor_type
        varchar action
        varchar resource_type
        uuid resource_id
        jsonb metadata_json
        varchar prev_hash
        varchar event_hash
        timestamptz occurred_at
    }
```

---

## 2. Indexing, Partitioning & Storage Strategy

### 2.1 Critical PostgreSQL Indexes & Constraints
- **Tenant Isolation & Fast Lookups:**
  - `idx_runs_org_project_created` on `assurance_runs (org_id, project_id, created_at DESC)`
  - `uq_runs_org_idempotency` unique on `assurance_runs (org_id, idempotency_key)` where `idempotency_key IS NOT NULL`
  - `idx_findings_run_domain_sev` on `findings (run_id, domain, severity)`
  - `idx_findings_fingerprint` on `findings (org_id, fingerprint_hash, created_at DESC)` — powers cross-run deduplication, regression detection, and Policy Exception matching!
  - `idx_ephemeral_reaper` partial index on `ephemeral_resources (ttl_expires_at)` where `cleanup_status IN ('ACTIVE', 'DESTROY_FAILED')` — guarantees O(log N) reaper sweeps.
  - `idx_approvals_pending` partial index on `approval_requests (org_id, expires_at)` where `status = 'PENDING'`.
- **PostgreSQL Declarative Range Partitioning:**
  - Tables `findings`, `resource_metering`, and `audit_events` are range-partitioned monthly by `created_at` / `occurred_at`. Partitions older than the org's retention tier (90/180/365 days) are archived to Parquet on S3/R2 and dropped with zero vacuum bloat.
- **Tamper-Evident Audit Chain:**
  - `audit_events` stores `event_hash = SHA256(prev_hash || org_id || actor_id || action || resource_id || occurred_at || metadata_json)` per org so credential grants, approvals, Terraform applies, and cleanups are verifiable.

### 2.2 Redis 7 Key Topology (Queue, Cache, Pub/Sub, Rate Limit)

| Key Pattern | Data Type | TTL | Purpose |
|---|---|---|---|
| `bull:fl-fast-lane:*` | BullMQ Lists/Hashes | Persistent | Discovery, SAST, Secrets, Checkov, FortiGate, Cost math |
| `bull:fl-heavy-lane:*` | BullMQ Lists/Hashes | Persistent | Docker build, Cypress E2E, k6 Load, CloudLab, Terraform/Ansible, Migration |
| `bull:fl-platform:{os}:{arch}:*` | BullMQ Queues | Persistent | Capability-routed queues (`linux:amd64`, `linux:arm64`, `windows:amd64`, `baremetal:amd64`) |
| `fl:stream:run:{run_id}` | Redis Stream / PubSub | 24 h | Ordered live stage transitions, redacted log chunks & live CPU/RAM ticks |
| `fl:ratelimit:{org_id}:{bucket}` | Sorted Set / Token Bucket | 60 s | Sliding-window API & webhook rate limiting |
| `fl:cache:project:{project_id}` | String (JSON) | 5 min | Read-through cache for project metadata & latest run summary |
| `fl:idemp:{org_id}:{key}` | String (`run_id`) | 24 h | Fast idempotency check before hitting PostgreSQL |

### 2.3 Immutable Object Storage Layout (S3 / Cloudflare R2 / Backblaze B2)

```text
s3://faultlab-evidence-{env}/
└── orgs/{org_id}/
    └── projects/{project_id}/
        └── runs/{run_id}/
            ├── source/snapshot-{commit_sha}.tar.zst         # Immutable source snapshot
            ├── stages/{stage_number}-{stage_code}/
            │   ├── raw-output.json.zst                      # Unmodified tool output (Checkov/Trivy/k6/etc.)
            │   ├── console.log.zst                          # Secret-redacted execution log
            │   ├── sbom.cdx.json                            # CycloneDX SBOM (Stage 3/7)
            │   ├── provenance.slsa.json                     # Build provenance attestation
            │   ├── terraform.plan.bin                       # Binary plan bound to approval hash
            │   └── screenshots/*.png                        # Cypress E2E failure captures
            ├── incident/
            │   ├── timeline.json                            # Synchronized failure timeline
            │   └── incident-package-{run_id}.zip            # Exportable cross-team bundle + SHA256SUMS
            └── reports/
                ├── assessment.json                          # Canonical bilingual report JSON
                ├── report-en.pdf                            # LTR English report
                └── report-ar.pdf                            # RTL Arabic + LTR code bilingual report
```

---

## 3. Run & Approval State Machine

```mermaid
stateDiagram-v2
    [*] --> QUEUED : POST /api/v1/runs
    QUEUED --> DISCOVERING : Stage 1 Claimed
    DISCOVERING --> PLAN_READY : Stack Detected & Recommendations Built
    PLAN_READY --> RUNNING : User Confirms Plan (or Auto-Start)
    RUNNING --> AWAITING_APPROVAL : Mutating / High-Impact Action Triggered
    AWAITING_APPROVAL --> RUNNING : Human Approved (Audit Logged)
    AWAITING_APPROVAL --> PARTIAL_COMPLETED : Rejected or Expired (Read-Only Evidence Kept)
    RUNNING --> CLEANING_UP : All Stages Done / Error / Timeout
    CLEANING_UP --> REPORTING : Ephemeral Resources Destroyed & Creds Revoked
    REPORTING --> COMPLETED : Evidence Correlated & EN/AR Report Generated
    RUNNING --> CANCELLING : User Cancels Run
    CANCELLING --> CLEANING_UP : SIGTERM Sent to Runners
    DISCOVERING --> FAILED : Intake Error / Invalid Source
    CLEANING_UP --> CLEANUP_ALERT : Teardown Failed (Reaper Escalation)
    CLEANUP_ALERT --> REPORTING : Report Marks Orphan Warning
```

---

## 4. RESTful API Specification (`/api/v1`)

All endpoints require `Authorization: Bearer <keycloak_jwt>` (except health probes and signed webhooks), enforce tenant RBAC (`org_id`), and return RFC 9457 Problem Details (`application/problem+json`) on errors.

### 4.1 Core Resource Endpoints

| Domain | Method & Path | Purpose | Key Controls |
|---|---|---|---|
| **Health & Metrics** | `GET /health/live`, `GET /health/ready`, `GET /metrics` | Liveness, DB/Redis readiness, Prometheus scrape | Internal network only for `/metrics` |
| **Projects & Intake** | `POST /api/v1/projects` | Register Git repo or initiate ZIP upload (presigned URL) | URL validation, SSRF protection |
| | `GET /api/v1/projects`, `GET /api/v1/projects/:id` | List/inspect projects & detected stack profiles | Cursor pagination |
| **Assurance Runs** | `POST /api/v1/projects/:id/runs` | Create assurance run (`mode: guided \| expert`, `fidelity_level`, `stages`) | `Idempotency-Key` required, quota check |
| | `POST /api/v1/runs/:id/start` | Confirm plan & start execution after Stage 1 discovery | Validates stage graph & budget cap |
| | `POST /api/v1/runs/:id/cancel` | Gracefully abort run & trigger compensating teardown | Immediate SIGTERM + TTL cleanup |
| | `GET /api/v1/runs/:id` | Full run state, stages, dimension scores & verdict | Cached + ETag |
| | `GET /api/v1/runs/:id/stream` | **SSE** real-time stream (stage status, redacted logs, CPU/RAM ticks) | Supports `Last-Event-ID` resume |
| **Findings & Policy** | `GET /api/v1/runs/:id/findings` | Filter findings by `domain`, `severity`, `tool`, `status` | Deduplicated by `fingerprint_hash` |
| | `POST /api/v1/projects/:id/exceptions` | Create time-limited, owned policy exception | Requires Security/Lead role + expiry |
| **Approvals** | `GET /api/v1/approvals?status=PENDING` | List pending Terraform apply / deploy / DR / migration gates | Org/project scoped |
| | `POST /api/v1/approvals/:id/approve` | Approve exact `plan_sha256` hash with reason | Re-verifies RBAC + writes audit chain |
| | `POST /api/v1/approvals/:id/reject` | Reject action safely without executing mutation | Logs rejection & preserves prior evidence |
| **Recommendations & Cost** | `POST /api/v1/projects/:id/recommend` | Compute Guided/Expert infra architecture + USD & LYD cost matrix | Stamps pricing & FX rate dates |
| | `POST /api/v1/advisor/storage-compare` | Compare Cloudflare R2 vs Amazon S3 vs Backblaze B2 for workload | Editable pricing & egress profile |
| | `PUT /api/v1/org/fx-rates` | Configure/override USD→LYD official, market, or custom rate | Org Admin role, audited |
| **Specialist Modules** | `POST /api/v1/runs/:id/fortigate-upload` | Submit FortiGate config export for version-aware analysis | Read-only static parse |
| | `POST /api/v1/runs/:id/mcp-audit` | Trigger AI Agent & MCP tool/prompt-injection suite | Bounded scenario suite |
| | `POST /api/v1/migrations/assess` | Start VMware → Proxmox VE / ZStack inventory & compatibility plan | Requires checkpoint approvals |
| | `POST /api/v1/targets/:id/dr-drill` | Schedule bounded backup restore / RTO-RPO measurement | Mandatory approval + clean-room target |
| **Repurposed Device Server (19.16)** | `POST /api/v1/repurposed-devices/pairing` | Generate time-limited QR code & pairing code + 1-click installers | 15-min TTL, zero user commands |
| | `POST /api/v1/repurposed-devices/pair` | Pair old Linux/Windows/Android device with hardware & SMART assessment | Recommends role + honest platform limits |
| | `GET /api/v1/repurposed-devices` | List repurposed device servers, free space, alerts & backup status | Marks single-device backups incomplete |
| | `POST /api/v1/repurposed-devices/:id/approve` | Single explicit user approval to configure service user, limits, encryption & Tailscale/CF Tunnel | Blocks failing disks (422), enforces 0 open ports, stops before paid steps |
| | `POST /api/v1/repurposed-devices/:id/test-restore` | Run verified clean-room restore test (SHA-256 + measured RTO) | Proves recoverability from dashboard |
| **Evidence & Reports** | `GET /api/v1/runs/:id/timeline` | Synchronized Incident Evidence & Failure Timeline | Correlates metrics, logs, traces, stages |
| | `GET /api/v1/runs/:id/report?lang=en\|ar\|bilingual` | Structured release report JSON | Preserves EN tech tokens in AR mode |
| | `POST /api/v1/runs/:id/report/export` | Generate & return signed URL for `PDF` (EN/AR) or Incident ZIP | SHA-256 checksummed |
| **Infra Targets** | `POST /api/v1/targets` | Register VPS, Multi-VPS, Proxmox, ZStack, AWS, Azure, GCP, Alibaba | Stores creds exclusively in Vault |
| | `GET /api/v1/targets/:id/capabilities` | Return exact provider adapter capability matrix & parity gaps | Transparent unsupported ops |
| **Internal Runner API** | `POST /internal/v1/jobs/:job_id/heartbeat` | Runner liveness + streaming CPU/RAM metering | Signed HMAC + mTLS + job token |
| | `POST /internal/v1/jobs/:job_id/complete` | Submit normalized findings, artifact checksums & limitations | Strict JSON Schema validation |

---

## 5. Signed Scoped Job & Runner Capability Contract (Day-1 Multi-Platform)

Every job dispatched across the Control Plane → Execution Plane boundary uses this cryptographically signed JSON envelope, ensuring **Linux (MVP), Windows, ARM64, and Bare Metal** share one unified scheduling contract from Day 1:

```json
{
  "schema_version": "1.0.0",
  "job_id": "0194f1a2-7b20-7000-8a11-3c9f2a001122",
  "org_id": "0194e800-0001-7000-9000-000000000001",
  "run_id": "0194f1a0-1111-7000-8000-abcdef123456",
  "stage": { "number": 7, "code": "ISOLATED_DEPLOY_AND_SCAN" },
  "fidelity_level": "L1_LOCAL_COMPOSE",
  "runner_requirements": {
    "os": "linux",
    "arch": "amd64",
    "hardware_class": "virtualized",
    "isolation_tier": "rootless_container",
    "allow_emulation": false,
    "required_tools": ["buildkit", "trivy", "checkov", "cosign"]
  },
  "sandbox_limits": {
    "cpu_cores": 2.0,
    "memory_mb": 4096,
    "pids_max": 256,
    "disk_quota_mb": 10240,
    "timeout_seconds": 600,
    "egress_policy": "allowlist_registries_only"
  },
  "inputs": {
    "source_snapshot_url": "https://storage.internal/presigned-get...",
    "source_sha256": "e3b0c44298fc1c149afbf4c8996fb924...",
    "artifact_upload_urls": {
      "raw_output": "https://storage.internal/presigned-put...",
      "sbom": "https://storage.internal/presigned-put...",
      "console_log": "https://storage.internal/presigned-put..."
    }
  },
  "credentials": {
    "vault_wrapped_token": null,
    "approval_id": null,
    "ttl_seconds": 600
  },
  "signature": {
    "alg": "Ed25519",
    "kid": "cp-signer-2026-12",
    "sig": "base64url-signature-over-canonical-payload"
  }
}
```

---

## 6. Normalized Findings Schema (Checkov, Trivy, SAST, QA, MCP, FortiGate, CIS)

All scanners and test harnesses normalize into ONE canonical schema while preserving a link to raw unmodified tool output so zero diagnostic detail is ever lost:

```json
{
  "finding_id": "0194f1b0-...",
  "fingerprint_hash": "sha256(tool_domain + rule_id + normalized_component + resource_key)",
  "domain": "IAC_SECURITY | SUPPLY_CHAIN | SAST | SECRETS | API_QA | BROWSER_QA | DB_MIGRATION | AI_MCP | FORTIGATE | CIS_HARDENING | NETWORK_SEC | RESILIENCE",
  "source_tool": { "name": "checkov", "version": "3.2.340" },
  "rule_id": "CKV_AWS_19",
  "severity": "CRITICAL | HIGH | MEDIUM | LOW | INFO",
  "confidence": "CONFIRMED | LIKELY | MANUAL_VALIDATION_REQUIRED",
  "fidelity_level": "L3_IAC_VALIDATION",
  "is_policy_violation": true,
  "exception_applied": null,
  "title_en": "S3 bucket lacks server-side encryption configuration",
  "title_ar": "حاوية التخزين S3 تفتقر إلى إعدادات التشفير من جانب الخادم",
  "component": {
    "type": "terraform_resource",
    "path": "infra/aws/storage.tf",
    "resource": "aws_s3_bucket.evidence",
    "line_start": 14,
    "line_end": 28
  },
  "evidence": {
    "raw_artifact_uri": "s3://.../stages/7/raw-output.json.zst",
    "excerpt_redacted": "resource \"aws_s3_bucket\" \"evidence\" { ... }",
    "reproduction_steps": ["Run checkov -d infra/aws --check CKV_AWS_19"]
  },
  "remediation": {
    "summary_en": "Attach an aws_s3_bucket_server_side_encryption_configuration block using aws:kms.",
    "summary_ar": "أضف كتلة aws_s3_bucket_server_side_encryption_configuration باستخدام مفتاح aws:kms."
  }
}
```

---

## 7. Bilingual EN/AR Report & Multi-Dimensional Assessment Contract

Per Sections 11 & 19.15, FaultLab **never** collapses results into a misleading single score. Reports output a structured dimension vector + explicit untested areas + RTL/LTR formatting metadata:

- **Dimensions Evaluated:** `code_quality`, `supply_chain`, `secrets_config`, `functional_qa`, `db_integrity`, `infrastructure_iac`, `runtime_security`, `performance_efficiency`, `backup_recovery`, `ai_mcp_safety` (each graded `PASS`, `WARN`, `FAIL`, `PARTIAL`, or `NOT_TESTED` with fidelity label `L1`–`L5`).
- **Bilingual Rendering Rules (19.15):**
  - Arabic prose renders with `dir="rtl"` using validated Unicode fonts (`IBM Plex Sans Arabic` / `Noto Sans Arabic`).
  - Technical tokens (`CVE-2026-XXXX`, `CKV_AWS_19`, CLI commands, file paths, IP addresses, HTTP headers, JSON/YAML/Terraform snippets) are wrapped in `<bdi dir="ltr">` / monospace LTR blocks so punctuation, flags, and paths never invert.
  - CI runs automated Cypress/Playwright visual + DOM direction assertions on Arabic web and PDF exports.
