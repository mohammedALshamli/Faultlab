/**
 * TypeScript contract mirror of `crates/faultlab-contracts/src/lib.rs`.
 * Keep exact field names and wire shapes synchronized with the Rust Control Plane API.
 */

export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type EvidenceKind = 'MEASURED' | 'STATIC_ANALYSIS' | 'PREDICTED' | 'SIMULATED';

export type RetestState = 'NOT_RETESTED' | 'PASSED_RETEST' | 'STILL_FAILING';

export type DesignVerdict =
  | 'READY_FOR_LOW_COST_DEPLOY'
  | 'CONDITIONAL_WITH_FIXES'
  | 'BLOCKED_CRITICAL_RISK';

export interface ResourceUsage {
  cpu_ms: number;
  ram_peak_mb: number;
  duration_ms: number;
  estimated_cost_usd: number;
}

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
  active_run_id?: string | null;
  stage?: string | null;
}

export interface ScreenSummary {
  id: string;
  index: number;
  title_en: string;
  title_ar: string;
  status: string;
}

export interface RunnerTargetCapability {
  target_label: string;
  os: string;
  arch: string;
  environment: string;
  execution_mode: string;
  supported: boolean;
  isolation_tier: string;
  notes: string;
}

export interface UnsupportedTargetReport {
  target_label: string;
  reason_code: string;
  detail: string;
  recommended_fallback: string;
}

export interface RunnerCapabilities {
  os: string;
  arch: string;
  isolation_tier: string;
  allow_emulation: boolean;
  max_memory_mb: number;
  labels?: string[];
  supported_targets?: RunnerTargetCapability[];
  unsupported_targets?: UnsupportedTargetReport[];
}

export interface ReportScreenshot {
  id: string;
  label_en: string;
  label_ar: string;
  viewport: string;
  media_type: string;
  data_uri: string;
  captured_at: string;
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

export interface SbomComponent {
  name: string;
  version: string;
  purl: string;
  ecosystem: string;
  license?: string | null;
}

export interface SbomSummary {
  bom_format: string;
  spec_version: string;
  serial_number: string;
  generated_at: string;
  component_count: number;
  components: SbomComponent[];
}

export interface TestCaseMeasurement {
  node_id: string;
  outcome: string;
  duration_ms: number;
  cpu_ms: number;
  ram_peak_mb: number;
  attempts: number;
  rerun_outcomes: string[];
  error_excerpt?: string | null;
}

export interface QaExecutionResult {
  isolation_mode: string;
  total_tests: number;
  passed: number;
  failed: number;
  flaky_count: number;
  per_test: TestCaseMeasurement[];
  findings: Finding[];
  resource_usage: ResourceUsage;
}

export interface DockerBuildMetrics {
  executed_live: boolean;
  image_tag?: string | null;
  image_size_mb?: number | null;
  build_duration_ms?: number | null;
  health_check_ok?: boolean | null;
  health_status_code?: number | null;
  health_latency_ms?: number | null;
  container_cpu_pct?: number | null;
  container_ram_mb?: number | null;
  reason?: string | null;
}

export interface TimelineEvent {
  seq: number;
  timestamp: string;
  stage: string;
  node_id: string;
  from_actor: string;
  to_actor: string;
  action: string;
  status: string;
  evidence_kind: EvidenceKind;
  detail: string;
  latency_ms: number;
  payload_json: string;
}

export interface IntakeRequest {
  repo_url: string;
  branch: string;
  commit_sha?: string | null;
  clone_repo?: boolean;
  dockerfile_content?: string | null;
  ci_workflow_content?: string | null;
  terraform_content?: string | null;
  extra_files?: Record<string, string>;
  run_security?: boolean;
  run_qa?: boolean;
  run_docker_build?: boolean;
  locale?: string;
}

export interface StackProfile {
  languages: string[];
  frameworks: string[];
  databases: string[];
  has_dockerfile: boolean;
  has_docker_compose: boolean;
  has_ci: boolean;
  has_terraform: boolean;
  commit_sha?: string | null;
  source_mode: string;
  detected_files: string[];
  lowest_cost_tier: string;
  estimated_monthly_usd: number;
}

export interface IntakeAnalysisResult {
  stack: StackProfile;
  findings: Finding[];
  resource_usage: ResourceUsage;
  sbom?: SbomSummary | null;
  qa_result?: QaExecutionResult | null;
  docker_metrics?: DockerBuildMetrics | null;
  timeline: TimelineEvent[];
}

export interface ServiceFidelityScore {
  service: string;
  emulator: string;
  fidelity_pct: number;
  passed_units: number;
  failed_units: number;
  skipped_units: number;
  total_units: number;
  unsupported_apis: string[];
  coverage_note: string;
}

export interface EmulationCheckResult {
  check_id: string;
  cloud: string;
  service: string;
  operation: string;
  status: string;
  latency_ms: number;
  detail: string;
  evidence_kind: EvidenceKind;
}

export interface CloudEmulationRun {
  id: string;
  cloud: string;
  emulator_name: string;
  emulator_version: string;
  endpoint_url: string;
  telemetry_disabled: boolean;
  security_evidence_allowed: boolean;
  evidence_kind: EvidenceKind;
  live_emulator_reached: boolean;
  checks: EmulationCheckResult[];
  fidelity_scores: ServiceFidelityScore[];
  unsupported_apis: string[];
  estimated_cost_usd: number;
  findings: Finding[];
  disclaimer_en: string;
  disclaimer_ar: string;
  created_at: string;
}

export interface IntakeRunRecord {
  id: string;
  repo_url: string;
  branch: string;
  commit_sha?: string | null;
  status: string;
  stack: StackProfile;
  findings: Finding[];
  resource_usage: ResourceUsage;
  sbom?: SbomSummary | null;
  qa_result?: QaExecutionResult | null;
  docker_metrics?: DockerBuildMetrics | null;
  emulation_runs?: CloudEmulationRun[];
  screenshots?: ReportScreenshot[];
  timeline: TimelineEvent[];
  created_at: string;
}

export interface RetestFindingRequest {
  finding_id: string;
  dockerfile_content?: string | null;
  ci_workflow_content?: string | null;
  terraform_content?: string | null;
  extra_files?: Record<string, string>;
}

export interface RetestFindingResponse {
  finding_id: string;
  retest_state: RetestState;
  measured_evidence: string;
  resource_usage: ResourceUsage;
}

export interface AssuranceReport {
  run_id: string;
  repo_url: string;
  branch: string;
  commit_sha?: string | null;
  locale: string;
  generated_at: string;
  design_verdict: DesignVerdict;
  verdict_summary_en: string;
  verdict_summary_ar: string;
  measured_findings: Finding[];
  predicted_findings: Finding[];
  simulated_findings?: Finding[];
  emulation_runs?: CloudEmulationRun[];
  screenshots?: ReportScreenshot[];
  stack: StackProfile;
  sbom?: SbomSummary | null;
  qa_result?: QaExecutionResult | null;
  docker_metrics?: DockerBuildMetrics | null;
  resource_usage: ResourceUsage;
  monthly_cost_usd: number;
  monthly_cost_lyd: number;
  exchange_rate_lyd_per_usd: number;
  pdf_renderer: string;
}
