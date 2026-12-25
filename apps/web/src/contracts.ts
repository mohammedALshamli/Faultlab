/**
 * TypeScript contract mirror of `crates/faultlab-contracts/src/lib.rs`.
 * Keep exact field names and wire shapes synchronized with the Rust Control Plane API.
 */

export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type EvidenceKind = 'MEASURED' | 'STATIC_ANALYSIS' | 'PREDICTED';

export type RetestState = 'NOT_RETESTED' | 'PASSED_RETEST' | 'STILL_FAILING';

export interface ResourceUsage {
  cpu_ms: number;
  ram_peak_mb: number;
  duration_ms: number;
  estimated_cost_usd: number;
}

/**
 * Core evidence-based finding contract (never bare pass/fail).
 * Every finding carries severity, measured evidence, fix, cost, and retest state.
 */
export interface Finding {
  id: string;
  domain: string;
  severity: Severity;
  evidence_kind: EvidenceKind;
  measured_evidence: string;
  fix_en: string;
  fix_ar: string;
  estimated_cost_usd: number;
  retest_state: RetestState;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  timestamp: string;
}

export interface ReadinessResponse {
  status: string;
  control_plane: string;
  engines_service_url: string;
  minimal_cost_mode: boolean;
  timestamp: string;
}

export interface StreamTick {
  seq: number;
  cpu_pct: number;
  ram_mb: number;
  status: string;
  timestamp: string;
}

export interface ScreenSummary {
  id: string;
  index: number;
  title_en: string;
  title_ar: string;
  status: string;
}

export interface RunnerCapabilities {
  os: string;
  arch: string;
  isolation_tier: string;
  allow_emulation: boolean;
  max_memory_mb: number;
}

export type EngineKind = 'qa' | 'security' | 'analysis' | 'reports';

export interface EngineJobRequest {
  job_id: string;
  engine: EngineKind;
  target_ref: string;
  locale: string;
}

export interface EngineJobResponse {
  job_id: string;
  engine: EngineKind;
  status: string;
  findings: Finding[];
  resource_usage: ResourceUsage;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
}

export interface IntakeRequest {
  repo_url: string;
  branch: string;
  dockerfile_content?: string | null;
  ci_workflow_content?: string | null;
  locale?: string;
}

export interface StackProfile {
  languages: string[];
  has_dockerfile: boolean;
  has_ci: boolean;
  lowest_cost_tier: string;
  estimated_monthly_usd: number;
}

export interface IntakeAnalysisResult {
  stack: StackProfile;
  findings: Finding[];
  resource_usage: ResourceUsage;
}

export interface IntakeRunRecord {
  id: string;
  repo_url: string;
  branch: string;
  status: string;
  stack: StackProfile;
  findings: Finding[];
  resource_usage: ResourceUsage;
  created_at: string;
}

export interface RetestFindingRequest {
  finding_id: string;
  dockerfile_content?: string | null;
  ci_workflow_content?: string | null;
}

export interface RetestFindingResponse {
  finding_id: string;
  retest_state: RetestState;
  measured_evidence: string;
  resource_usage: ResourceUsage;
}
