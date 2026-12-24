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
