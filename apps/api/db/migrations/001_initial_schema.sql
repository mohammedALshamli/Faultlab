-- FaultLab Phase 0 PostgreSQL 16 Initial Schema
-- UUIDv7-compatible primary keys, tamper-evident audit hash chain, and Repurposed Device Server tables

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS organizations (
  id UUID PRIMARY KEY,
  slug VARCHAR(80) UNIQUE NOT NULL,
  name VARCHAR(160) NOT NULL,
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'open_source',
  monthly_budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 100.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  source_type VARCHAR(32) NOT NULL DEFAULT 'git_repo',
  repo_url TEXT,
  default_branch VARCHAR(80) NOT NULL DEFAULT 'main',
  default_mode VARCHAR(16) NOT NULL DEFAULT 'guided',
  detected_stack JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assurance_runs (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  idempotency_key VARCHAR(120),
  user_mode VARCHAR(16) NOT NULL DEFAULT 'guided',
  fidelity_level VARCHAR(40) NOT NULL DEFAULT 'L1_LOCAL_COMPOSE',
  commit_sha VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'QUEUED',
  release_verdict VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_runs_org_idempotency
  ON assurance_runs (org_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS findings (
  id UUID NOT NULL,
  org_id UUID NOT NULL,
  run_id UUID NOT NULL REFERENCES assurance_runs(id) ON DELETE CASCADE,
  fingerprint_hash VARCHAR(128) NOT NULL,
  domain VARCHAR(40) NOT NULL,
  rule_id VARCHAR(120) NOT NULL,
  severity VARCHAR(16) NOT NULL,
  evidence_kind VARCHAR(24) NOT NULL DEFAULT 'STATIC_ANALYSIS',
  retest_state VARCHAR(24) NOT NULL DEFAULT 'NOT_RETESTED',
  compliance_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  title_en TEXT NOT NULL,
  title_ar TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE TABLE IF NOT EXISTS findings_default PARTITION OF findings DEFAULT;

CREATE TABLE IF NOT EXISTS approval_requests (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  run_id UUID REFERENCES assurance_runs(id) ON DELETE SET NULL,
  action_type VARCHAR(48) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  plan_sha256 VARCHAR(128) NOT NULL,
  estimated_cost_usd NUMERIC(10, 2) NOT NULL DEFAULT 0,
  estimated_cost_lyd NUMERIC(10, 2) NOT NULL DEFAULT 0,
  decided_by VARCHAR(160),
  decision_reason TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS repurposed_devices (
  id UUID PRIMARY KEY,
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  platform VARCHAR(16) NOT NULL CHECK (platform IN ('linux', 'windows', 'android')),
  status VARCHAR(32) NOT NULL,
  disk_health VARCHAR(16) NOT NULL CHECK (disk_health IN ('HEALTHY', 'WARNING', 'FAILING')),
  selected_role VARCHAR(32) NOT NULL,
  remote_access_method VARCHAR(32) NOT NULL,
  open_public_ports INT NOT NULL DEFAULT 0 CHECK (open_public_ports = 0),
  secondary_copy_configured BOOLEAN NOT NULL DEFAULT FALSE,
  secondary_copy_target TEXT,
  assessment_json JSONB NOT NULL,
  plan_json JSONB NOT NULL,
  last_backup_at TIMESTAMPTZ,
  last_restore_test_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id UUID NOT NULL,
  org_id UUID NOT NULL,
  actor_id VARCHAR(160) NOT NULL,
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  resource_id VARCHAR(120) NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash VARCHAR(128) NOT NULL,
  event_hash VARCHAR(128) NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, occurred_at)
) PARTITION BY RANGE (occurred_at);

CREATE TABLE IF NOT EXISTS audit_events_default PARTITION OF audit_events DEFAULT;
