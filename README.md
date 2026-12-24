# FaultLab — Reliability Engineering for AI-Built Software

> **Build it. Test it. Prove it. Deploy it.**

**FaultLab** is an open-source Software, Infrastructure, and AI-System Assurance Platform that helps developers — especially people building with AI coding tools — prove that their software is reliable, secure, deployable, and running on the right infrastructure at the **lowest possible cost**.

> **Core Goal (Without Any Code Rewrite) & Minimal-Cost Principle:**  
> **1. Test (Benchmark):** Understand how it works, generate virtual system design diagrams (`+ PIC`) & repo docs, audit security, AI code provenance, backend/API, DB queries/migrations, performance, per-test CPU/RAM & cost-per-request, and UI/UX (so it doesn't look AI-generated) →  
> **2. Estimate:** Pick Free Hosting (**Firebase / Vercel / Cloudflare**), right-size VPS/server capacity (**Budget / Recommended / Growth-ready**), split **Run vs. Production** cost (**USD/LYD**), and estimate **team size** →  
> **3. Deploy, Interact & Observe:** Package (`Dockerfile`/Compose), deploy via **Dokploy**, Custom VPS, **Repurposed Device Server** (old Linux/Windows/Android with 0 open ports), K8s, or AWS simulation only after **one explicit human approval** (stopping before any paid step); explore via **Scale Lab**, **Request Timing Waterfall**, **Run Replay**, and **Visual Fault Injection**; and export bilingual (**EN/AR**, **NISSA/CBL**-mapped) evidence reports.  
> *Measured results, static-analysis findings, and predictions are always labeled separately. A clean report is evidence, never a guarantee.*

---

## Launch Plan & Team

- **10-Week Open-Source Sprint:** **Monday, 28 December 2026 → 1 March 2027** (1 module/week, mutual-review gates, weekly CV evidence).
- **First Real Pilot:** Isolated pilot benchmark project (zero modification to external repositories).
- **Leads:** **Mohammed** (DevOps, Infrastructure, Cloud, Security) & **Hamsha** (QA, Testing, Benchmarking).

---

## Architecture & Engineering Documentation

| Document | Scope |
|---|---|
| **[System Design (HLD)](./docs/SYSTEM_DESIGN.md)** | Complete 9-pillar *Designed to Scale* architecture: Foundations, Napkin Math capacity estimation, Four-Plane trust-separated HLD, 10-Stage Assurance Pipeline, Guided vs. Expert modes, 5-level CloudLab, Multi-Cloud Provider Adapters (AWS, Azure, GCP, Alibaba Cloud, VPS/Proxmox/ZStack), Expanded Assurance Modules (19.1–19.19 & 20.1–20.8), Scaling Evolution, Security Isolation, Reliability & Trade-offs. |
| **[Data Model, REST APIs & Contracts (LLD)](./docs/DATA_MODEL_AND_API.md)** | PostgreSQL 16 ERD (UUIDv7, monthly partitioning, tamper-evident audit chain), Redis BullMQ/PubSub/Rate-Limit topology, Immutable S3/R2/B2 evidence layout, Run/Approval State Machine, RESTful API (`/api/v1`) & SSE streaming spec, Signed Scoped Job & Multi-Platform Runner Contract (Linux/Windows/ARM64/Bare Metal), Normalized Findings Schema, and Bilingual EN/AR RTL-LTR Report Contract. |
| **[DevOps, CI/CD, IaC, QA & Observability](./docs/DEVOPS_QA_OBSERVABILITY.md)** | Monorepo structure, multi-stage hardened Dockerfiles & segmented Compose stack, GitHub Actions + Jenkinsfile CI/CD pipelines, Modular Terraform (AWS primary + Multi-Cloud adapters) & Ansible CIS hardening, 5-layer Testing Pyramid (Jest, Mocha/Chai + Supertest + Testcontainers, Cypress, k6, Checkov/Trivy/Cosign), and Dual Observability (Prometheus, Grafana, Alertmanager, ELK Stack, Loki/Grafana Alloy, OpenTelemetry). |
| **[Roadmap, Prioritization Waves & ADRs](./docs/ROADMAP.md)** | End-to-end delivery roadmap (Phase 0 → MVP A/B/C/D → Multi-Cloud Expansions) aligned with all 6 Prioritization Waves, Seeded-Defect Benchmark Exit Matrix, Risk Register, and Architecture Decision Records resolving Team Decisions #9–#42. |

---

## High-Level Architecture Overview

```mermaid
flowchart TB
    Users["Users (Guided / Expert, EN & AR) + Git Webhooks + CLI"]
    Edge["CDN + WAF + TLS / Load Balancer"]
    CP["PLANE 1: CONTROL PLANE — Node.js TS API, React SPA, Keycloak RBAC, Orchestrator, Policy/Approvals, Cost Advisor (USD/LYD), PostgreSQL, Redis, Vault"]
    EP["PLANE 2: ISOLATED EXECUTION PLANE — Ephemeral Sandboxed Runners (Linux MVP; Win/ARM64/BareMetal contracts), SAST, Trivy, Checkov, SBOM, Cosign, QA, DB Harness, k6, MCP, FortiGate, CIS/Falco, CPU/RAM Meter"]
    AD["PLANE 3: ENVIRONMENT & PROVIDER ADAPTERS — L1 Compose | L2 Swarm/k3d | L3 Terraform/LocalStack | L4 VPS/Proxmox/ZStack | L5 AWS, Azure, GCP, Alibaba Cloud"]
    OB["PLANE 4: TELEMETRY & EVIDENCE FOUNDATION — Prometheus, Grafana, ELK Stack, Loki/Alloy, OpenTelemetry, Immutable S3/R2/B2 Store, Incident Timeline & EN/AR Reports"]

    Users --> Edge --> CP
    CP -->|"Signed Scoped Job Envelope"| EP
    EP -->|"Approved Ops Only"| AD
    EP --> OB
    AD --> OB
    OB --> CP
```

---

## Core Engineering Stack

- **Frontend:** React 18, TypeScript, Vite, TailwindCSS, Bilingual EN/AR (RTL/LTR)
- **Backend:** Node.js 22 LTS, TypeScript, Modular REST API (`/api/v1`) + SSE/WebSocket Streams
- **Data & Messaging:** PostgreSQL 16 (ACID + JSONB + Range Partitioning), Redis 7 (BullMQ, Cache, Pub/Sub), S3-Compatible Storage (MinIO / AWS S3 / Cloudflare R2 / Backblaze B2)
- **Identity & Secrets:** Keycloak (OIDC/RBAC) + HashiCorp Vault (short-lived dynamic leases)
- **DevOps & IaC:** Docker (multi-stage non-root), Docker Compose, GitHub Actions + Jenkins parity, Terraform + Ansible, Checkov, Trivy, Syft (CycloneDX), Cosign
- **Testing & QA:** Jest + React Testing Library (Frontend), Mocha/Chai + Supertest + Testcontainers (Backend), Cypress (E2E & RTL validation), k6 (Performance & Resilience)
- **Monitoring & Logging:** Prometheus, Grafana, Alertmanager, ELK Stack (Elasticsearch, Logstash/Filebeat, Kibana), Grafana Loki + Alloy, OpenTelemetry
