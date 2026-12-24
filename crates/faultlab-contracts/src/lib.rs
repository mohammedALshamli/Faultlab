use serde::{Deserialize, Deserializer, Serialize};
use std::collections::BTreeMap;

// --- Validation helper ---

pub trait Validate {
    fn validate(&self) -> Result<(), Vec<String>>;
}

fn validate_url(raw: &str) -> bool {
    url::Url::parse(raw)
        .map(|u| matches!(u.scheme(), "http" | "https" | "s3" | "ssh" | "git"))
        .unwrap_or(false)
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: Deserializer<'de>,
{
    Deserialize::deserialize(deserializer).map(Some)
}

// --- Common Enums ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UserMode {
    Guided,
    Expert,
}

impl Default for UserMode {
    fn default() -> Self {
        Self::Guided
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FidelityLevel {
    #[serde(rename = "L1_LOCAL_COMPOSE")]
    L1LocalCompose,
    #[serde(rename = "L2_LOCAL_ORCHESTRATION")]
    L2LocalOrchestration,
    #[serde(rename = "L3_IAC_VALIDATION")]
    L3IacValidation,
    #[serde(rename = "L4_REAL_VPS")]
    L4RealVps,
    #[serde(rename = "L5_PUBLIC_CLOUD")]
    L5PublicCloud,
}

impl Default for FidelityLevel {
    fn default() -> Self {
        Self::L1LocalCompose
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RunStatus {
    Queued,
    Discovering,
    PlanReady,
    Running,
    AwaitingApproval,
    PartialCompleted,
    Cancelling,
    CleaningUp,
    CleanupAlert,
    Reporting,
    Completed,
    Failed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum FindingDomain {
    IacSecurity,
    SupplyChain,
    Sast,
    Secrets,
    ApiQa,
    BrowserQa,
    DbMigration,
    AiMcp,
    Fortigate,
    CisHardening,
    NetworkSec,
    Resilience,
}

impl FindingDomain {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::IacSecurity => "IAC_SECURITY",
            Self::SupplyChain => "SUPPLY_CHAIN",
            Self::Sast => "SAST",
            Self::Secrets => "SECRETS",
            Self::ApiQa => "API_QA",
            Self::BrowserQa => "BROWSER_QA",
            Self::DbMigration => "DB_MIGRATION",
            Self::AiMcp => "AI_MCP",
            Self::Fortigate => "FORTIGATE",
            Self::CisHardening => "CIS_HARDENING",
            Self::NetworkSec => "NETWORK_SEC",
            Self::Resilience => "RESILIENCE",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Severity {
    Critical,
    High,
    Medium,
    Low,
    Info,
}

impl Severity {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Critical => "CRITICAL",
            Self::High => "HIGH",
            Self::Medium => "MEDIUM",
            Self::Low => "LOW",
            Self::Info => "INFO",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Confidence {
    Confirmed,
    Likely,
    ManualValidationRequired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EvidenceKind {
    Measured,
    StaticAnalysis,
    Predicted,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RetestState {
    NotRetested,
    PassedRetest,
    StillFailing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ComplianceFramework {
    Nissa,
    Cbl,
    Cis,
    Owasp,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComplianceMapping {
    pub framework: ComplianceFramework,
    pub control_id: String,
    pub title: String,
}

// --- Day-1 Multi-Platform Signed Scoped Job & Runner Capability Contract ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunnerOs {
    Linux,
    Windows,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunnerArch {
    Amd64,
    Arm64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HardwareClass {
    Virtualized,
    BareMetal,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum IsolationTier {
    RootlessContainer,
    Gvisor,
    Microvm,
    DedicatedHost,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunnerRequirements {
    pub os: RunnerOs,
    pub arch: RunnerArch,
    pub hardware_class: HardwareClass,
    pub isolation_tier: IsolationTier,
    #[serde(default)]
    pub allow_emulation: bool,
    #[serde(default)]
    pub required_tools: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EgressPolicy {
    None,
    AllowlistRegistriesOnly,
    ApprovedTargetsOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SandboxLimits {
    pub cpu_cores: f64,
    pub memory_mb: u32,
    pub pids_max: u32,
    pub disk_quota_mb: u32,
    pub timeout_seconds: u32,
    pub egress_policy: EgressPolicy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobStageRef {
    pub number: u8,
    pub code: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobInputs {
    pub source_snapshot_url: String,
    pub source_sha256: String,
    pub artifact_upload_urls: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobCredentials {
    pub vault_wrapped_token: Option<String>,
    pub approval_id: Option<String>,
    pub ttl_seconds: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobSignature {
    pub alg: String,
    pub kid: String,
    pub sig: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobEnvelope {
    pub schema_version: String,
    pub job_id: String,
    pub org_id: String,
    pub run_id: String,
    pub stage: JobStageRef,
    pub fidelity_level: FidelityLevel,
    pub runner_requirements: RunnerRequirements,
    pub sandbox_limits: SandboxLimits,
    pub inputs: JobInputs,
    pub credentials: JobCredentials,
    pub signature: JobSignature,
}

// --- Normalized Findings Schema ---

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceTool {
    pub name: String,
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FindingComponent {
    #[serde(rename = "type")]
    pub kind: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub resource: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_start: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_end: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FindingEvidence {
    pub raw_artifact_uri: String,
    pub excerpt_redacted: String,
    pub reproduction_steps: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NormalizedFinding {
    pub finding_id: String,
    pub run_id: String,
    pub fingerprint_hash: String,
    pub domain: FindingDomain,
    pub source_tool: SourceTool,
    pub rule_id: String,
    pub severity: Severity,
    pub confidence: Confidence,
    pub evidence_kind: EvidenceKind,
    pub retest_state: RetestState,
    pub compliance_tags: Vec<ComplianceMapping>,
    pub fidelity_level: FidelityLevel,
    pub is_policy_violation: bool,
    pub exception_applied: Option<String>,
    pub title_en: String,
    pub title_ar: String,
    pub component: FindingComponent,
    pub evidence: FindingEvidence,
    pub remediation_en: String,
    pub remediation_ar: String,
}

// --- Projects, Runs, Approvals & Cost Advisor ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SourceType {
    GitRepo,
    ZipUpload,
}

impl Default for SourceType {
    fn default() -> Self {
        Self::GitRepo
    }
}

fn default_branch() -> String {
    "main".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateProjectInput {
    pub name: String,
    #[serde(default)]
    pub source_type: SourceType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repo_url: Option<String>,
    #[serde(default = "default_branch")]
    pub default_branch: String,
    #[serde(default)]
    pub default_mode: UserMode,
}

impl Validate for CreateProjectInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        let len = self.name.chars().count();
        if len < 2 || len > 100 {
            errs.push("name: String must contain between 2 and 100 character(s)".to_string());
        }
        if let Some(ref url) = self.repo_url {
            if !validate_url(url) {
                errs.push("repo_url: Invalid url".to_string());
            }
        }
        if self.default_branch.is_empty() {
            errs.push("default_branch: String must contain at least 1 character(s)".to_string());
        }
        if errs.is_empty() {
            Ok(())
        } else {
            Err(errs)
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    pub source_type: SourceType,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repo_url: Option<String>,
    pub default_branch: String,
    pub default_mode: UserMode,
    pub detected_stack: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum StageStatus {
    Pending,
    Running,
    Passed,
    Warning,
    Failed,
    AwaitingApproval,
    Skipped,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StageExecution {
    pub stage_number: u8,
    pub stage_code: String,
    pub label_en: String,
    pub label_ar: String,
    pub status: StageStatus,
    pub runner_os: RunnerOs,
    pub runner_arch: RunnerArch,
    pub duration_ms: u64,
    pub cpu_peak_pct: f64,
    pub ram_peak_mb: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CreateRunInput {
    #[serde(default)]
    pub user_mode: UserMode,
    #[serde(default)]
    pub fidelity_level: FidelityLevel,
    #[serde(default)]
    pub commit_sha: Option<String>,
}

impl Validate for CreateRunInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if let Some(ref sha) = self.commit_sha {
            let len = sha.chars().count();
            if len < 7 || len > 40 {
                errs.push("commit_sha: String must contain between 7 and 40 character(s)".to_string());
            }
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ReleaseVerdict {
    Pass,
    PassWithWarnings,
    Blocked,
    Pending,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssuranceRun {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub user_mode: UserMode,
    pub fidelity_level: FidelityLevel,
    pub commit_sha: String,
    pub status: RunStatus,
    pub release_verdict: ReleaseVerdict,
    pub stages: Vec<StageExecution>,
    pub created_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ApprovalActionType {
    #[serde(rename = "TERRAFORM_APPLY")]
    TerraformApply,
    #[serde(rename = "ANSIBLE_APPLY")]
    AnsibleApply,
    #[serde(rename = "L4_VPS_DEPLOY")]
    L4VpsDeploy,
    #[serde(rename = "DR_DRILL")]
    DrDrill,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
}

impl ApprovalStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Pending => "PENDING",
            Self::Approved => "APPROVED",
            Self::Rejected => "REJECTED",
            Self::Expired => "EXPIRED",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum FxRateType {
    Official,
    Market,
    Custom,
}

impl Default for FxRateType {
    fn default() -> Self {
        Self::Official
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub id: String,
    pub run_id: String,
    pub project_name: String,
    pub action_type: ApprovalActionType,
    pub status: ApprovalStatus,
    pub plan_sha256: String,
    pub summary_en: String,
    pub summary_ar: String,
    pub estimated_cost_usd: f64,
    pub estimated_cost_lyd: f64,
    pub fx_rate_type: FxRateType,
    pub fx_rate_value: f64,
    pub decided_by: Option<String>,
    pub decision_reason: Option<String>,
    pub expires_at: String,
    pub decided_at: Option<String>,
}

fn default_decided_by() -> String {
    "lead-engineer@faultlab.local".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalDecisionInput {
    #[serde(default = "default_decided_by")]
    pub decided_by: String,
    pub reason: String,
}

impl Validate for ApprovalDecisionInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.decided_by.chars().count() < 2 {
            errs.push("decided_by: String must contain at least 2 character(s)".to_string());
        }
        let rlen = self.reason.chars().count();
        if rlen < 3 || rlen > 500 {
            errs.push("reason: String must contain between 3 and 500 character(s)".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProblemDetails {
    #[serde(rename = "type")]
    pub problem_type: String,
    pub title: String,
    pub status: u16,
    pub detail: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub instance: Option<String>,
}

// --- Module 19.16: Repurposed Device Server ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DevicePlatform {
    Linux,
    Windows,
    Android,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceRole {
    FileStorage,
    BackupTarget,
    SmallAppHost,
    MonitoringNode,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DiskHealthStatus {
    Healthy,
    Warning,
    Failing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RemoteAccessMethod {
    Tailscale,
    CloudflareTunnel,
}

impl Default for RemoteAccessMethod {
    fn default() -> Self {
        Self::Tailscale
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DeviceStatus {
    Assessing,
    AwaitingApproval,
    Online,
    Degraded,
    BlockedUnhealthyDisk,
    Offline,
}

impl DeviceStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Assessing => "ASSESSING",
            Self::AwaitingApproval => "AWAITING_APPROVAL",
            Self::Online => "ONLINE",
            Self::Degraded => "DEGRADED",
            Self::BlockedUnhealthyDisk => "BLOCKED_UNHEALTHY_DISK",
            Self::Offline => "OFFLINE",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiskType {
    Ssd,
    Hdd,
    EmmcFlash,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PowerState {
    AcOnly,
    BatteryCharging,
    BatteryDischarging,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NetworkType {
    Ethernet,
    Wifi,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceAssessment {
    pub platform: DevicePlatform,
    pub os_version: String,
    pub cpu_cores: u32,
    pub cpu_model: String,
    pub ram_gb: f64,
    pub storage_total_gb: f64,
    pub storage_free_gb: f64,
    pub disk_type: DiskType,
    pub disk_health: DiskHealthStatus,
    pub smart_summary: String,
    pub power_state: PowerState,
    pub battery_pct: Option<f64>,
    pub thermal_celsius: Option<f64>,
    pub network_type: NetworkType,
    pub network_mbps: f64,
    pub supports_docker: bool,
    #[serde(default)]
    pub supports_wsl2: bool,
}

impl Validate for DeviceAssessment {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.os_version.chars().count() < 2 {
            errs.push("assessment.os_version: must be at least 2 characters".to_string());
        }
        if self.cpu_cores == 0 {
            errs.push("assessment.cpu_cores: must be positive".to_string());
        }
        if self.cpu_model.chars().count() < 2 {
            errs.push("assessment.cpu_model: must be at least 2 characters".to_string());
        }
        if self.ram_gb <= 0.0 {
            errs.push("assessment.ram_gb: must be positive".to_string());
        }
        if self.storage_total_gb <= 0.0 {
            errs.push("assessment.storage_total_gb: must be positive".to_string());
        }
        if self.storage_free_gb < 0.0 {
            errs.push("assessment.storage_free_gb: must be non-negative".to_string());
        }
        if let Some(pct) = self.battery_pct {
            if !(0.0..=100.0).contains(&pct) {
                errs.push("assessment.battery_pct: must be between 0 and 100".to_string());
            }
        }
        if self.network_mbps <= 0.0 {
            errs.push("assessment.network_mbps: must be positive".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ExecutionRuntime {
    RootlessDocker,
    Wsl2Docker,
    NativeWindowsService,
    AndroidLightweightService,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceProvisionPlan {
    pub plan_sha256: String,
    pub recommended_role: DeviceRole,
    pub selected_role: DeviceRole,
    pub service_user: String,
    pub execution_runtime: ExecutionRuntime,
    pub cpu_limit_cores: f64,
    pub ram_limit_mb: u32,
    pub encrypted_storage_enabled: bool,
    pub remote_access_method: RemoteAccessMethod,
    pub open_public_ports: u8,
    pub estimated_monthly_usd: f64,
    pub stops_before_paid_step: bool,
    pub platform_limits_en: String,
    pub platform_limits_ar: String,
    pub role_rationale_en: String,
    pub role_rationale_ar: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum AlertSeverity {
    Critical,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceHealthAlert {
    pub id: String,
    pub severity: AlertSeverity,
    pub code: String,
    pub message_en: String,
    pub message_ar: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RestoreStatus {
    Passed,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RestoreTestResult {
    pub tested_at: String,
    pub status: RestoreStatus,
    pub rto_seconds: f64,
    pub verified_files: u32,
    pub checksum_sha256: String,
    pub summary_en: String,
    pub summary_ar: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PairedVia {
    QrCode,
    PairingCode,
    AgentInstall,
}

impl Default for PairedVia {
    fn default() -> Self {
        Self::QrCode
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum BackupCompleteness {
    CompleteMultiCopy,
    IncompleteSingleCopy,
    NotABackupNode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepurposedDevice {
    pub id: String,
    pub name: String,
    pub paired_via: PairedVia,
    pub status: DeviceStatus,
    pub assessment: DeviceAssessment,
    pub plan: DeviceProvisionPlan,
    pub approved_at: Option<String>,
    pub approved_by: Option<String>,
    pub secondary_copy_configured: bool,
    pub secondary_copy_target: Option<String>,
    pub backup_completeness: BackupCompleteness,
    pub last_backup_at: Option<String>,
    pub last_restore_test: Option<RestoreTestResult>,
    pub health_alerts: Vec<DeviceHealthAlert>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentInstallUrls {
    pub linux: String,
    pub windows: String,
    pub android: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairingSession {
    pub session_id: String,
    pub pairing_code: String,
    pub qr_payload: String,
    pub agent_install_urls: AgentInstallUrls,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PairDeviceInput {
    pub pairing_code: String,
    pub name: String,
    #[serde(default)]
    pub paired_via: PairedVia,
    #[serde(default)]
    pub remote_access_method: RemoteAccessMethod,
    #[serde(default)]
    pub secondary_copy_target: Option<String>,
    pub assessment: DeviceAssessment,
}

impl Validate for PairDeviceInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.pairing_code.chars().count() < 4 {
            errs.push("pairing_code: must contain at least 4 character(s)".to_string());
        }
        let nlen = self.name.chars().count();
        if nlen < 2 || nlen > 80 {
            errs.push("name: must contain between 2 and 80 character(s)".to_string());
        }
        if let Err(mut a_errs) = self.assessment.validate() {
            errs.append(&mut a_errs);
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

fn default_owner() -> String {
    "owner@faultlab.local".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApproveDeviceDeployInput {
    #[serde(default = "default_owner")]
    pub approved_by: String,
    #[serde(default)]
    pub selected_role: Option<DeviceRole>,
    #[serde(default)]
    pub remote_access_method: Option<RemoteAccessMethod>,
    #[serde(default)]
    pub acknowledge_single_copy_warning: bool,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub secondary_copy_target: Option<Option<String>>,
}

impl Validate for ApproveDeviceDeployInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        if self.approved_by.chars().count() < 2 {
            return Err(vec!["approved_by: must contain at least 2 character(s)".to_string()]);
        }
        Ok(())
    }
}

// --- Zero-Rewrite Testing, Virtual System Design, DB Queries, UI/UX Anti-AI Audit ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagramNodeKind {
    Client,
    Edge,
    Api,
    Worker,
    Database,
    Cache,
    Storage,
    External,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiagramNodeStatus {
    Healthy,
    Warning,
    Bottleneck,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDiagramNode {
    pub id: String,
    pub label: String,
    pub kind: DiagramNodeKind,
    pub status: DiagramNodeStatus,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemDiagramEdge {
    pub from: String,
    pub to: String,
    pub protocol: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DbQueryIssueType {
    Healthy,
    NPlusOne,
    MissingIndex,
    SeqScan,
    DestructiveDdl,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbQueryCheck {
    pub id: String,
    pub query_sql: String,
    pub execution_ms: f64,
    pub rows_scanned: u64,
    pub issue_type: DbQueryIssueType,
    pub severity: Severity,
    pub explanation_en: String,
    pub explanation_ar: String,
    pub recommended_fix: String,
    pub evidence_kind: EvidenceKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum UiUxCategory {
    Typography,
    Hierarchy,
    ColorRestraint,
    LayoutSpacing,
    RtlContrast,
    AiCliche,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum GatePassStatus {
    Pass,
    Warn,
    Fail,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UiUxCheck {
    pub id: String,
    pub category: UiUxCategory,
    pub status: GatePassStatus,
    pub finding_en: String,
    pub finding_ar: String,
    pub recommendation_en: String,
    pub recommendation_ar: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QaSuiteKind {
    PostmanNewman,
    PlaywrightE2e,
    PytestUnit,
    K6Load,
    SemgrepTrivyGitleaks,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TestSuiteExecution {
    pub suite: QaSuiteKind,
    pub label: String,
    pub passed: u32,
    pub failed: u32,
    pub duration_ms: u64,
    pub cpu_peak_pct: f64,
    pub ram_peak_mb: f64,
    pub cost_per_1k_req_usd: f64,
    pub evidence_kind: EvidenceKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DesignVerdict {
    ProductionReady,
    NeedsHardening,
    BlockedHighRisk,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RiskLevel {
    Low,
    Medium,
    High,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VirtualSystemDesign {
    pub nodes: Vec<SystemDiagramNode>,
    pub edges: Vec<SystemDiagramEdge>,
    pub recommendations_en: Vec<String>,
    pub recommendations_ar: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UiUxAudit {
    pub craft_score: u8,
    pub looks_ai_risk: RiskLevel,
    pub checks: Vec<UiUxCheck>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MinimalCostMetrics {
    pub cost_per_10k_requests_usd: f64,
    pub detected_waste_pct: u8,
    pub ci_cost_gate: GatePassStatus,
    pub lowest_passing_config: String,
    pub waste_notes_en: String,
    pub waste_notes_ar: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepoAnalysisReport {
    pub project_id: String,
    pub project_name: String,
    pub zero_code_rewrite_verified: bool,
    pub design_verdict: DesignVerdict,
    pub epistemology_notice_en: String,
    pub epistemology_notice_ar: String,
    pub how_it_works_en: String,
    pub how_it_works_ar: String,
    pub generated_docs_markdown: String,
    pub virtual_system_design: VirtualSystemDesign,
    pub db_query_checks: Vec<DbQueryCheck>,
    pub ui_ux_audit: UiUxAudit,
    pub qa_suites: Vec<TestSuiteExecution>,
    pub minimal_cost_metrics: MinimalCostMetrics,
}

// --- Estimation Engine v2 ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProjectType {
    StaticSite,
    SpaFrontend,
    FullstackSsr,
    ApiBackend,
    RealtimeMobile,
}

impl Default for ProjectType {
    fn default() -> Self {
        Self::FullstackSsr
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HostingProfile {
    SingleVps,
    MultiVps,
    ManagedCloud,
}

impl Default for HostingProfile {
    fn default() -> Self {
        Self::SingleVps
    }
}

fn default_monthly_users() -> u64 { 5000 }
fn default_storage_gb() -> f64 { 100.0 }
fn default_egress_gb() -> f64 { 400.0 }
fn default_services_count() -> u32 { 3 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EstimationInput {
    #[serde(default)]
    pub project_type: ProjectType,
    #[serde(default)]
    pub profile: HostingProfile,
    #[serde(default = "default_monthly_users")]
    pub monthly_users: u64,
    #[serde(default = "default_storage_gb")]
    pub storage_gb: f64,
    #[serde(default = "default_egress_gb")]
    pub egress_gb: f64,
    #[serde(default = "default_services_count")]
    pub services_count: u32,
    #[serde(default)]
    pub fx_rate_type: FxRateType,
    #[serde(default)]
    pub custom_lyd_rate: Option<f64>,
}

impl Validate for EstimationInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.monthly_users == 0 {
            errs.push("monthly_users: must be positive".to_string());
        }
        if self.storage_gb < 0.0 {
            errs.push("storage_gb: must be non-negative".to_string());
        }
        if self.egress_gb < 0.0 {
            errs.push("egress_gb: must be non-negative".to_string());
        }
        if self.services_count < 1 || self.services_count > 30 {
            errs.push("services_count: must be between 1 and 30".to_string());
        }
        if let Some(rate) = self.custom_lyd_rate {
            if rate <= 0.0 {
                errs.push("custom_lyd_rate: must be positive".to_string());
            }
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

// --- Deployment Intelligence ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DeploymentTargetKind {
    Dokploy,
    DevBranch,
    CustomVpsLinux,
    CustomVpsWindows,
    KubernetesK3dEks,
    AwsSimulationLocalstackSam,
}

impl DeploymentTargetKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Dokploy => "dokploy",
            Self::DevBranch => "dev_branch",
            Self::CustomVpsLinux => "custom_vps_linux",
            Self::CustomVpsWindows => "custom_vps_windows",
            Self::KubernetesK3dEks => "kubernetes_k3d_eks",
            Self::AwsSimulationLocalstackSam => "aws_simulation_localstack_sam",
        }
    }
}

fn default_dev_branch() -> String { "dev".to_string() }
fn default_preview_host() -> String { "preview.faultlab.local".to_string() }
fn default_app_port() -> u16 { 3000 }
fn default_true() -> bool { true }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateDeploymentPlanInput {
    pub project_id: String,
    pub target: DeploymentTargetKind,
    #[serde(default = "default_dev_branch")]
    pub branch: String,
    #[serde(default = "default_preview_host")]
    pub domain_or_host: String,
    #[serde(default = "default_app_port")]
    pub app_port: u16,
    #[serde(default = "default_true")]
    pub include_postgres: bool,
    #[serde(default = "default_true")]
    pub include_redis: bool,
}

impl Validate for CreateDeploymentPlanInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.project_id.is_empty() {
            errs.push("project_id: must not be empty".to_string());
        }
        if self.branch.is_empty() {
            errs.push("branch: must not be empty".to_string());
        }
        if self.app_port < 80 {
            errs.push("app_port: must be between 80 and 65535".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum DeploymentPlanStatus {
    AwaitingApproval,
    DeployedVerified,
    SimulatedOnly,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveVerification {
    pub verified_at: String,
    pub health_http_status: u16,
    pub latency_ms: f64,
    pub tls_valid: bool,
    pub summary_en: String,
    pub summary_ar: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeploymentPlanRecord {
    pub id: String,
    pub project_id: String,
    pub project_name: String,
    pub target: DeploymentTargetKind,
    pub branch: String,
    pub status: DeploymentPlanStatus,
    pub fidelity_label: String,
    pub evidence_kind: EvidenceKind,
    pub plan_sha256: String,
    pub estimated_monthly_usd: f64,
    pub estimated_monthly_lyd: f64,
    pub stops_before_paid_step: bool,
    pub zero_code_rewrite: bool,
    pub generated_dockerfile: String,
    pub generated_compose: String,
    pub generated_env_template: String,
    pub topology_nodes: Vec<SystemDiagramNode>,
    pub topology_edges: Vec<SystemDiagramEdge>,
    pub live_verification: Option<LiveVerification>,
    pub approved_by: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FirebaseTargetType {
    Topic,
    DeviceToken,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FirebaseNotificationTestInput {
    pub project_id: String,
    pub target_type: FirebaseTargetType,
    pub target_value: String,
    pub title: String,
    pub body: String,
    #[serde(default = "default_true")]
    pub dry_run: bool,
}

impl Validate for FirebaseNotificationTestInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.project_id.chars().count() < 2 {
            errs.push("project_id: must contain at least 2 character(s)".to_string());
        }
        if self.target_value.chars().count() < 2 {
            errs.push("target_value: must contain at least 2 character(s)".to_string());
        }
        if self.title.is_empty() {
            errs.push("title: must not be empty".to_string());
        }
        if self.body.is_empty() {
            errs.push("body: must not be empty".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

// --- Interactive Lab ---

fn default_rps() -> f64 { 120.0 }
fn default_lb_replicas() -> u32 { 1 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScaleLabInput {
    #[serde(default = "default_rps")]
    pub rps: f64,
    #[serde(default)]
    pub cache_enabled: bool,
    #[serde(default = "default_lb_replicas")]
    pub load_balancer_replicas: u32,
    #[serde(default)]
    pub async_queue_enabled: bool,
}

impl Validate for ScaleLabInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if !(10.0..=2500.0).contains(&self.rps) {
            errs.push("rps: must be between 10 and 2500".to_string());
        }
        if !(1..=8).contains(&self.load_balancer_replicas) {
            errs.push("load_balancer_replicas: must be between 1 and 8".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FaultMode {
    Simulation,
    SandboxExecution,
}

impl Default for FaultMode {
    fn default() -> Self {
        Self::Simulation
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FaultInjectionInput {
    pub fault_id: String,
    #[serde(default)]
    pub mode: FaultMode,
}

impl Validate for FaultInjectionInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        if self.fault_id.is_empty() {
            return Err(vec!["fault_id: must not be empty".to_string()]);
        }
        Ok(())
    }
}

// --- Specialist Security Analyzers ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FortiOsVersion {
    #[serde(rename = "7.0")]
    V70,
    #[serde(rename = "7.2")]
    V72,
    #[serde(rename = "7.4")]
    V74,
}

impl Default for FortiOsVersion {
    fn default() -> Self {
        Self::V74
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FortiGateAnalyzeInput {
    #[serde(default)]
    pub fortios_version: FortiOsVersion,
    pub config_text: String,
}

impl Validate for FortiGateAnalyzeInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        if self.config_text.chars().count() < 10 {
            return Err(vec!["config_text: must contain at least 10 character(s)".to_string()]);
        }
        Ok(())
    }
}

fn default_ai_pct() -> f64 { 65.0 }

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpAuditInput {
    pub server_name: String,
    pub tools: Vec<String>,
    #[serde(default)]
    pub allows_shell_exec: bool,
    #[serde(default)]
    pub allows_unscoped_fs: bool,
    #[serde(default)]
    pub exposes_secrets_in_context: bool,
    #[serde(default = "default_ai_pct")]
    pub ai_generated_code_pct: f64,
}

impl Validate for McpAuditInput {
    fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();
        if self.server_name.chars().count() < 2 {
            errs.push("server_name: must contain at least 2 character(s)".to_string());
        }
        if self.tools.is_empty() {
            errs.push("tools: must contain at least 1 item(s)".to_string());
        }
        if !(0.0..=100.0).contains(&self.ai_generated_code_pct) {
            errs.push("ai_generated_code_pct: must be between 0 and 100".to_string());
        }
        if errs.is_empty() { Ok(()) } else { Err(errs) }
    }
}
