import { z } from 'zod';

// --- Common Enums ---

export const UserModeSchema = z.enum(['guided', 'expert']);
export type UserMode = z.infer<typeof UserModeSchema>;

export const FidelityLevelSchema = z.enum([
  'L1_LOCAL_COMPOSE',
  'L2_LOCAL_ORCHESTRATION',
  'L3_IAC_VALIDATION',
  'L4_REAL_VPS',
  'L5_PUBLIC_CLOUD',
]);
export type FidelityLevel = z.infer<typeof FidelityLevelSchema>;

export const RunStatusSchema = z.enum([
  'QUEUED',
  'DISCOVERING',
  'PLAN_READY',
  'RUNNING',
  'AWAITING_APPROVAL',
  'PARTIAL_COMPLETED',
  'CANCELLING',
  'CLEANING_UP',
  'CLEANUP_ALERT',
  'REPORTING',
  'COMPLETED',
  'FAILED',
]);
export type RunStatus = z.infer<typeof RunStatusSchema>;

export const FindingDomainSchema = z.enum([
  'IAC_SECURITY',
  'SUPPLY_CHAIN',
  'SAST',
  'SECRETS',
  'API_QA',
  'BROWSER_QA',
  'DB_MIGRATION',
  'AI_MCP',
  'FORTIGATE',
  'CIS_HARDENING',
  'NETWORK_SEC',
  'RESILIENCE',
]);
export type FindingDomain = z.infer<typeof FindingDomainSchema>;

export const SeveritySchema = z.enum(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']);
export type Severity = z.infer<typeof SeveritySchema>;

export const ConfidenceSchema = z.enum([
  'CONFIRMED',
  'LIKELY',
  'MANUAL_VALIDATION_REQUIRED',
]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const EvidenceKindSchema = z.enum(['MEASURED', 'STATIC_ANALYSIS', 'PREDICTED']);
export type EvidenceKind = z.infer<typeof EvidenceKindSchema>;

export const RetestStateSchema = z.enum(['NOT_RETESTED', 'PASSED_RETEST', 'STILL_FAILING']);
export type RetestState = z.infer<typeof RetestStateSchema>;

export const ComplianceMappingSchema = z.object({
  framework: z.enum(['NISSA', 'CBL', 'CIS', 'OWASP']),
  control_id: z.string(),
  title: z.string(),
});
export type ComplianceMapping = z.infer<typeof ComplianceMappingSchema>;

// --- Day-1 Multi-Platform Signed Scoped Job & Runner Capability Contract ---

export const RunnerRequirementsSchema = z.object({
  os: z.enum(['linux', 'windows']),
  arch: z.enum(['amd64', 'arm64']),
  hardware_class: z.enum(['virtualized', 'bare_metal']),
  isolation_tier: z.enum(['rootless_container', 'gvisor', 'microvm', 'dedicated_host']),
  allow_emulation: z.boolean().default(false),
  required_tools: z.array(z.string()).default([]),
});
export type RunnerRequirements = z.infer<typeof RunnerRequirementsSchema>;

export const SandboxLimitsSchema = z.object({
  cpu_cores: z.number().positive(),
  memory_mb: z.number().int().positive(),
  pids_max: z.number().int().positive(),
  disk_quota_mb: z.number().int().positive(),
  timeout_seconds: z.number().int().positive(),
  egress_policy: z.enum(['none', 'allowlist_registries_only', 'approved_targets_only']),
});
export type SandboxLimits = z.infer<typeof SandboxLimitsSchema>;

export const JobEnvelopeSchema = z.object({
  schema_version: z.literal('1.0.0'),
  job_id: z.string().min(1),
  org_id: z.string().min(1),
  run_id: z.string().min(1),
  stage: z.object({
    number: z.number().int().min(1).max(10),
    code: z.string().min(1),
  }),
  fidelity_level: FidelityLevelSchema,
  runner_requirements: RunnerRequirementsSchema,
  sandbox_limits: SandboxLimitsSchema,
  inputs: z.object({
    source_snapshot_url: z.string().url(),
    source_sha256: z.string().min(8),
    artifact_upload_urls: z.record(z.string().url()),
  }),
  credentials: z.object({
    vault_wrapped_token: z.string().nullable(),
    approval_id: z.string().nullable(),
    ttl_seconds: z.number().int().positive(),
  }),
  signature: z.object({
    alg: z.literal('Ed25519'),
    kid: z.string().min(1),
    sig: z.string().min(1),
  }),
});
export type JobEnvelope = z.infer<typeof JobEnvelopeSchema>;

// --- Normalized Findings Schema ---

export const NormalizedFindingSchema = z.object({
  finding_id: z.string().min(1),
  run_id: z.string().min(1),
  fingerprint_hash: z.string().min(1),
  domain: FindingDomainSchema,
  source_tool: z.object({
    name: z.string().min(1),
    version: z.string().min(1),
  }),
  rule_id: z.string().min(1),
  severity: SeveritySchema,
  confidence: ConfidenceSchema,
  evidence_kind: EvidenceKindSchema.default('STATIC_ANALYSIS'),
  retest_state: RetestStateSchema.default('NOT_RETESTED'),
  compliance_tags: z.array(ComplianceMappingSchema).default([]),
  fidelity_level: FidelityLevelSchema,
  is_policy_violation: z.boolean(),
  exception_applied: z.string().nullable().default(null),
  title_en: z.string().min(1),
  title_ar: z.string().min(1),
  component: z.object({
    type: z.string(),
    path: z.string(),
    resource: z.string().optional(),
    line_start: z.number().int().optional(),
    line_end: z.number().int().optional(),
  }),
  evidence: z.object({
    raw_artifact_uri: z.string(),
    excerpt_redacted: z.string(),
    reproduction_steps: z.array(z.string()),
  }),
  remediation_en: z.string(),
  remediation_ar: z.string(),
});
export type NormalizedFinding = z.infer<typeof NormalizedFindingSchema>;

// --- Projects, Runs, Approvals & Cost Advisor ---

export const CreateProjectInputSchema = z.object({
  name: z.string().min(2).max(100),
  source_type: z.enum(['git_repo', 'zip_upload']).default('git_repo'),
  repo_url: z.string().url().optional(),
  default_branch: z.string().min(1).default('main'),
  default_mode: UserModeSchema.default('guided'),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const ProjectSchema = CreateProjectInputSchema.extend({
  id: z.string(),
  detected_stack: z.array(z.string()),
  created_at: z.string(),
});
export type Project = z.infer<typeof ProjectSchema>;

export const StageExecutionSchema = z.object({
  stage_number: z.number().int().min(1).max(10),
  stage_code: z.string(),
  label_en: z.string(),
  label_ar: z.string(),
  status: z.enum(['PENDING', 'RUNNING', 'PASSED', 'WARNING', 'FAILED', 'AWAITING_APPROVAL', 'SKIPPED']),
  runner_os: z.enum(['linux', 'windows']),
  runner_arch: z.enum(['amd64', 'arm64']),
  duration_ms: z.number().int().nonnegative(),
  cpu_peak_pct: z.number().nonnegative(),
  ram_peak_mb: z.number().nonnegative(),
});
export type StageExecution = z.infer<typeof StageExecutionSchema>;

export const CreateRunInputSchema = z.object({
  user_mode: UserModeSchema.default('guided'),
  fidelity_level: FidelityLevelSchema.default('L1_LOCAL_COMPOSE'),
  commit_sha: z.string().min(7).max(40).optional(),
});
export type CreateRunInput = z.infer<typeof CreateRunInputSchema>;

export const AssuranceRunSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  project_name: z.string(),
  user_mode: UserModeSchema,
  fidelity_level: FidelityLevelSchema,
  commit_sha: z.string(),
  status: RunStatusSchema,
  release_verdict: z.enum(['PASS', 'PASS_WITH_WARNINGS', 'BLOCKED', 'PENDING']),
  stages: z.array(StageExecutionSchema),
  created_at: z.string(),
});
export type AssuranceRun = z.infer<typeof AssuranceRunSchema>;

export const ApprovalRequestSchema = z.object({
  id: z.string(),
  run_id: z.string(),
  project_name: z.string(),
  action_type: z.enum(['TERRAFORM_APPLY', 'ANSIBLE_APPLY', 'L4_VPS_DEPLOY', 'DR_DRILL']),
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED']),
  plan_sha256: z.string(),
  summary_en: z.string(),
  summary_ar: z.string(),
  estimated_cost_usd: z.number().nonnegative(),
  estimated_cost_lyd: z.number().nonnegative(),
  fx_rate_type: z.enum(['OFFICIAL', 'MARKET', 'CUSTOM']),
  fx_rate_value: z.number().positive(),
  decided_by: z.string().nullable(),
  decision_reason: z.string().nullable(),
  expires_at: z.string(),
  decided_at: z.string().nullable(),
});
export type ApprovalRequest = z.infer<typeof ApprovalRequestSchema>;

export const ApprovalDecisionInputSchema = z.object({
  decided_by: z.string().min(2).default('lead-engineer@faultlab.local'),
  reason: z.string().min(3).max(500),
});
export type ApprovalDecisionInput = z.infer<typeof ApprovalDecisionInputSchema>;

export const CostAdvisorInputSchema = z.object({
  profile: z.enum(['single_vps', 'multi_vps', 'managed_cloud']),
  monthly_users: z.number().int().positive().default(5000),
  storage_gb: z.number().nonnegative().default(50),
  egress_gb: z.number().nonnegative().default(200),
  fx_rate_type: z.enum(['OFFICIAL', 'MARKET', 'CUSTOM']).default('OFFICIAL'),
  custom_lyd_rate: z.number().positive().optional(),
});
export type CostAdvisorInput = z.infer<typeof CostAdvisorInputSchema>;

export const ProblemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
  instance: z.string().optional(),
});
export type ProblemDetails = z.infer<typeof ProblemDetailsSchema>;

// --- Module 19.16: Repurposed Device Server ---

export const DevicePlatformSchema = z.enum(['linux', 'windows', 'android']);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;

export const DeviceRoleSchema = z.enum([
  'file_storage',
  'backup_target',
  'small_app_host',
  'monitoring_node',
]);
export type DeviceRole = z.infer<typeof DeviceRoleSchema>;

export const DiskHealthStatusSchema = z.enum(['HEALTHY', 'WARNING', 'FAILING']);
export type DiskHealthStatus = z.infer<typeof DiskHealthStatusSchema>;

export const RemoteAccessMethodSchema = z.enum(['tailscale', 'cloudflare_tunnel']);
export type RemoteAccessMethod = z.infer<typeof RemoteAccessMethodSchema>;

export const DeviceStatusSchema = z.enum([
  'ASSESSING',
  'AWAITING_APPROVAL',
  'ONLINE',
  'DEGRADED',
  'BLOCKED_UNHEALTHY_DISK',
  'OFFLINE',
]);
export type DeviceStatus = z.infer<typeof DeviceStatusSchema>;

export const DeviceAssessmentSchema = z.object({
  platform: DevicePlatformSchema,
  os_version: z.string().min(2),
  cpu_cores: z.number().int().positive(),
  cpu_model: z.string().min(2),
  ram_gb: z.number().positive(),
  storage_total_gb: z.number().positive(),
  storage_free_gb: z.number().nonnegative(),
  disk_type: z.enum(['ssd', 'hdd', 'emmc_flash']),
  disk_health: DiskHealthStatusSchema,
  smart_summary: z.string(),
  power_state: z.enum(['ac_only', 'battery_charging', 'battery_discharging']),
  battery_pct: z.number().min(0).max(100).nullable(),
  thermal_celsius: z.number().nullable(),
  network_type: z.enum(['ethernet', 'wifi']),
  network_mbps: z.number().positive(),
  supports_docker: z.boolean(),
  supports_wsl2: z.boolean().default(false),
});
export type DeviceAssessment = z.infer<typeof DeviceAssessmentSchema>;

export const DeviceProvisionPlanSchema = z.object({
  plan_sha256: z.string(),
  recommended_role: DeviceRoleSchema,
  selected_role: DeviceRoleSchema,
  service_user: z.string(),
  execution_runtime: z.enum(['rootless_docker', 'wsl2_docker', 'native_windows_service', 'android_lightweight_service']),
  cpu_limit_cores: z.number().positive(),
  ram_limit_mb: z.number().int().positive(),
  encrypted_storage_enabled: z.boolean(),
  remote_access_method: RemoteAccessMethodSchema,
  open_public_ports: z.literal(0),
  estimated_monthly_usd: z.number().nonnegative(),
  stops_before_paid_step: z.literal(true),
  platform_limits_en: z.string(),
  platform_limits_ar: z.string(),
  role_rationale_en: z.string(),
  role_rationale_ar: z.string(),
});
export type DeviceProvisionPlan = z.infer<typeof DeviceProvisionPlanSchema>;

export const DeviceHealthAlertSchema = z.object({
  id: z.string(),
  severity: z.enum(['CRITICAL', 'WARNING', 'INFO']),
  code: z.string(),
  message_en: z.string(),
  message_ar: z.string(),
});
export type DeviceHealthAlert = z.infer<typeof DeviceHealthAlertSchema>;

export const RestoreTestResultSchema = z.object({
  tested_at: z.string(),
  status: z.enum(['PASSED', 'FAILED']),
  rto_seconds: z.number().nonnegative(),
  verified_files: z.number().int().nonnegative(),
  checksum_sha256: z.string(),
  summary_en: z.string(),
  summary_ar: z.string(),
});
export type RestoreTestResult = z.infer<typeof RestoreTestResultSchema>;

export const RepurposedDeviceSchema = z.object({
  id: z.string(),
  name: z.string().min(2),
  paired_via: z.enum(['qr_code', 'pairing_code', 'agent_install']),
  status: DeviceStatusSchema,
  assessment: DeviceAssessmentSchema,
  plan: DeviceProvisionPlanSchema,
  approved_at: z.string().nullable(),
  approved_by: z.string().nullable(),
  secondary_copy_configured: z.boolean(),
  secondary_copy_target: z.string().nullable(),
  backup_completeness: z.enum(['COMPLETE_MULTI_COPY', 'INCOMPLETE_SINGLE_COPY', 'NOT_A_BACKUP_NODE']),
  last_backup_at: z.string().nullable(),
  last_restore_test: RestoreTestResultSchema.nullable(),
  health_alerts: z.array(DeviceHealthAlertSchema),
  created_at: z.string(),
});
export type RepurposedDevice = z.infer<typeof RepurposedDeviceSchema>;

export const PairingSessionSchema = z.object({
  session_id: z.string(),
  pairing_code: z.string(),
  qr_payload: z.string(),
  agent_install_urls: z.object({
    linux: z.string(),
    windows: z.string(),
    android: z.string(),
  }),
  expires_at: z.string(),
});
export type PairingSession = z.infer<typeof PairingSessionSchema>;

export const PairDeviceInputSchema = z.object({
  pairing_code: z.string().min(4),
  name: z.string().min(2).max(80),
  paired_via: z.enum(['qr_code', 'pairing_code', 'agent_install']).default('qr_code'),
  remote_access_method: RemoteAccessMethodSchema.default('tailscale'),
  secondary_copy_target: z.string().nullable().default(null),
  assessment: DeviceAssessmentSchema,
});
export type PairDeviceInput = z.infer<typeof PairDeviceInputSchema>;

export const ApproveDeviceDeployInputSchema = z.object({
  approved_by: z.string().min(2).default('owner@faultlab.local'),
  selected_role: DeviceRoleSchema.optional(),
  remote_access_method: RemoteAccessMethodSchema.optional(),
  acknowledge_single_copy_warning: z.boolean().default(false),
  secondary_copy_target: z.string().nullable().optional(),
});
export type ApproveDeviceDeployInput = z.infer<typeof ApproveDeviceDeployInputSchema>;

// --- Zero-Rewrite Testing, Virtual System Design, DB Queries, UI/UX Anti-AI Audit ---

export const SystemDiagramNodeSchema = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(['client', 'edge', 'api', 'worker', 'database', 'cache', 'storage', 'external']),
  status: z.enum(['healthy', 'warning', 'bottleneck']),
  x: z.number(),
  y: z.number(),
});
export type SystemDiagramNode = z.infer<typeof SystemDiagramNodeSchema>;

export const SystemDiagramEdgeSchema = z.object({
  from: z.string(),
  to: z.string(),
  protocol: z.string(),
});
export type SystemDiagramEdge = z.infer<typeof SystemDiagramEdgeSchema>;

export const DbQueryCheckSchema = z.object({
  id: z.string(),
  query_sql: z.string(),
  execution_ms: z.number().nonnegative(),
  rows_scanned: z.number().int().nonnegative(),
  issue_type: z.enum(['HEALTHY', 'N_PLUS_ONE', 'MISSING_INDEX', 'SEQ_SCAN', 'DESTRUCTIVE_DDL']),
  severity: SeveritySchema,
  explanation_en: z.string(),
  explanation_ar: z.string(),
  recommended_fix: z.string(),
  evidence_kind: EvidenceKindSchema,
});
export type DbQueryCheck = z.infer<typeof DbQueryCheckSchema>;

export const UiUxCheckSchema = z.object({
  id: z.string(),
  category: z.enum(['typography', 'hierarchy', 'color_restraint', 'layout_spacing', 'rtl_contrast', 'ai_cliche']),
  status: z.enum(['PASS', 'WARN', 'FAIL']),
  finding_en: z.string(),
  finding_ar: z.string(),
  recommendation_en: z.string(),
  recommendation_ar: z.string(),
});
export type UiUxCheck = z.infer<typeof UiUxCheckSchema>;

export const TestSuiteExecutionSchema = z.object({
  suite: z.enum(['postman_newman', 'playwright_e2e', 'pytest_unit', 'k6_load', 'semgrep_trivy_gitleaks']),
  label: z.string(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  duration_ms: z.number().int().nonnegative(),
  cpu_peak_pct: z.number().nonnegative(),
  ram_peak_mb: z.number().nonnegative(),
  cost_per_1k_req_usd: z.number().nonnegative(),
  evidence_kind: EvidenceKindSchema,
});
export type TestSuiteExecution = z.infer<typeof TestSuiteExecutionSchema>;

export const RepoAnalysisReportSchema = z.object({
  project_id: z.string(),
  project_name: z.string(),
  zero_code_rewrite_verified: z.literal(true),
  design_verdict: z.enum(['PRODUCTION_READY', 'NEEDS_HARDENING', 'BLOCKED_HIGH_RISK']),
  epistemology_notice_en: z.string(),
  epistemology_notice_ar: z.string(),
  how_it_works_en: z.string(),
  how_it_works_ar: z.string(),
  generated_docs_markdown: z.string(),
  virtual_system_design: z.object({
    nodes: z.array(SystemDiagramNodeSchema),
    edges: z.array(SystemDiagramEdgeSchema),
    recommendations_en: z.array(z.string()),
    recommendations_ar: z.array(z.string()),
  }),
  db_query_checks: z.array(DbQueryCheckSchema),
  ui_ux_audit: z.object({
    craft_score: z.number().min(0).max(100),
    looks_ai_risk: z.enum(['LOW', 'MEDIUM', 'HIGH']),
    checks: z.array(UiUxCheckSchema),
  }),
  qa_suites: z.array(TestSuiteExecutionSchema),
  minimal_cost_metrics: z.object({
    cost_per_10k_requests_usd: z.number().nonnegative(),
    detected_waste_pct: z.number().min(0).max(100),
    ci_cost_gate: z.enum(['PASS', 'WARN', 'FAIL']),
    lowest_passing_config: z.string(),
    waste_notes_en: z.string(),
    waste_notes_ar: z.string(),
  }),
});
export type RepoAnalysisReport = z.infer<typeof RepoAnalysisReportSchema>;

// --- Estimation Engine v2 (Free Hosting + Capacity Specs + Run vs Prod + Team Size) ---

export const EstimationInputSchema = z.object({
  project_type: z
    .enum(['static_site', 'spa_frontend', 'fullstack_ssr', 'api_backend', 'realtime_mobile'])
    .default('fullstack_ssr'),
  profile: z.enum(['single_vps', 'multi_vps', 'managed_cloud']).default('single_vps'),
  monthly_users: z.number().int().positive().default(5000),
  storage_gb: z.number().nonnegative().default(100),
  egress_gb: z.number().nonnegative().default(400),
  services_count: z.number().int().min(1).max(30).default(3),
  fx_rate_type: z.enum(['OFFICIAL', 'MARKET', 'CUSTOM']).default('OFFICIAL'),
  custom_lyd_rate: z.number().positive().optional(),
});
export type EstimationInput = z.infer<typeof EstimationInputSchema>;

// --- Deployment Intelligence (Dokploy, Dev Branch, Custom VPS, K8s, AWS Sim, Firebase Lab) ---

export const DeploymentTargetKindSchema = z.enum([
  'dokploy',
  'dev_branch',
  'custom_vps_linux',
  'custom_vps_windows',
  'kubernetes_k3d_eks',
  'aws_simulation_localstack_sam',
]);
export type DeploymentTargetKind = z.infer<typeof DeploymentTargetKindSchema>;

export const CreateDeploymentPlanInputSchema = z.object({
  project_id: z.string().min(1),
  target: DeploymentTargetKindSchema,
  branch: z.string().min(1).default('dev'),
  domain_or_host: z.string().default('preview.faultlab.local'),
  app_port: z.number().int().min(80).max(65535).default(3000),
  include_postgres: z.boolean().default(true),
  include_redis: z.boolean().default(true),
});
export type CreateDeploymentPlanInput = z.infer<typeof CreateDeploymentPlanInputSchema>;

export const DeploymentPlanRecordSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  project_name: z.string(),
  target: DeploymentTargetKindSchema,
  branch: z.string(),
  status: z.enum(['AWAITING_APPROVAL', 'DEPLOYED_VERIFIED', 'SIMULATED_ONLY', 'REJECTED']),
  fidelity_label: z.string(),
  evidence_kind: EvidenceKindSchema,
  plan_sha256: z.string(),
  estimated_monthly_usd: z.number().nonnegative(),
  estimated_monthly_lyd: z.number().nonnegative(),
  stops_before_paid_step: z.literal(true),
  zero_code_rewrite: z.literal(true),
  generated_dockerfile: z.string(),
  generated_compose: z.string(),
  generated_env_template: z.string(),
  topology_nodes: z.array(SystemDiagramNodeSchema),
  topology_edges: z.array(SystemDiagramEdgeSchema),
  live_verification: z
    .object({
      verified_at: z.string(),
      health_http_status: z.number().int(),
      latency_ms: z.number().nonnegative(),
      tls_valid: z.boolean(),
      summary_en: z.string(),
      summary_ar: z.string(),
    })
    .nullable(),
  approved_by: z.string().nullable(),
  created_at: z.string(),
});
export type DeploymentPlanRecord = z.infer<typeof DeploymentPlanRecordSchema>;

export const FirebaseNotificationTestInputSchema = z.object({
  project_id: z.string().min(2),
  target_type: z.enum(['topic', 'device_token']),
  target_value: z.string().min(2),
  title: z.string().min(1),
  body: z.string().min(1),
  dry_run: z.boolean().default(true),
});
export type FirebaseNotificationTestInput = z.infer<typeof FirebaseNotificationTestInputSchema>;

// --- Interactive Lab (Scale Lab, Waterfall, Run Replay, Unified Fault Catalog, Redfish BMC) ---

export const ScaleLabInputSchema = z.object({
  rps: z.number().min(10).max(2500).default(120),
  cache_enabled: z.boolean().default(false),
  load_balancer_replicas: z.number().int().min(1).max(8).default(1),
  async_queue_enabled: z.boolean().default(false),
});
export type ScaleLabInput = z.infer<typeof ScaleLabInputSchema>;

export const FaultInjectionInputSchema = z.object({
  fault_id: z.string().min(1),
  mode: z.enum(['simulation', 'sandbox_execution']).default('simulation'),
});
export type FaultInjectionInput = z.infer<typeof FaultInjectionInputSchema>;

// --- Specialist Security Analyzers (FortiGate & AI/MCP) ---

export const FortiGateAnalyzeInputSchema = z.object({
  fortios_version: z.enum(['7.0', '7.2', '7.4']).default('7.4'),
  config_text: z.string().min(10),
});
export type FortiGateAnalyzeInput = z.infer<typeof FortiGateAnalyzeInputSchema>;

export const McpAuditInputSchema = z.object({
  server_name: z.string().min(2),
  tools: z.array(z.string()).min(1),
  allows_shell_exec: z.boolean().default(false),
  allows_unscoped_fs: z.boolean().default(false),
  exposes_secrets_in_context: z.boolean().default(false),
  ai_generated_code_pct: z.number().min(0).max(100).default(65),
});
export type McpAuditInput = z.infer<typeof McpAuditInputSchema>;


