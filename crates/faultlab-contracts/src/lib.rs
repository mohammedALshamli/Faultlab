use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum Severity {
    Critical,
    High,
    Medium,
    Low,
    Info,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum EvidenceKind {
    Measured,
    StaticAnalysis,
    Predicted,
    Simulated,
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
pub enum DesignVerdict {
    ReadyForLowCostDeploy,
    ConditionalWithFixes,
    BlockedCriticalRisk,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ResourceUsage {
    pub cpu_ms: u64,
    pub ram_peak_mb: f64,
    pub duration_ms: u64,
    pub estimated_cost_usd: f64,
}

/// Core evidence-based finding contract (never bare pass/fail).
/// Every finding carries severity, measured evidence, fix, cost, and retest state.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Finding {
    pub id: String,
    pub domain: String,
    pub severity: Severity,
    pub evidence_kind: EvidenceKind,
    pub measured_evidence: String,
    pub fix_en: String,
    pub fix_ar: String,
    pub estimated_cost_usd: f64,
    pub retest_state: RetestState,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HealthResponse {
    pub status: String,
    pub service: String,
    pub version: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReadinessResponse {
    pub status: String,
    pub control_plane: String,
    pub engines_service_url: String,
    pub minimal_cost_mode: bool,
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StreamTick {
    pub seq: u64,
    pub cpu_pct: f64,
    pub ram_mb: u64,
    pub status: String,
    pub timestamp: String,
    #[serde(default)]
    pub active_run_id: Option<String>,
    #[serde(default)]
    pub stage: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScreenSummary {
    pub id: String,
    pub index: u8,
    pub title_en: String,
    pub title_ar: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RunnerTargetCapability {
    pub target_label: String,
    pub os: String,
    pub arch: String,
    pub environment: String,
    pub execution_mode: String,
    pub supported: bool,
    pub isolation_tier: String,
    pub notes: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UnsupportedTargetReport {
    pub target_label: String,
    pub reason_code: String,
    pub detail: String,
    pub recommended_fallback: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RunnerCapabilities {
    pub os: String,
    pub arch: String,
    pub isolation_tier: String,
    pub allow_emulation: bool,
    pub max_memory_mb: u32,
    #[serde(default)]
    pub labels: Vec<String>,
    #[serde(default)]
    pub supported_targets: Vec<RunnerTargetCapability>,
    #[serde(default)]
    pub unsupported_targets: Vec<UnsupportedTargetReport>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportScreenshot {
    pub id: String,
    pub label_en: String,
    pub label_ar: String,
    pub viewport: String,
    pub media_type: String,
    pub data_uri: String,
    pub captured_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EngineKind {
    Qa,
    Security,
    Analysis,
    Reports,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EngineJobRequest {
    pub job_id: String,
    pub engine: EngineKind,
    pub target_ref: String,
    pub locale: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EngineJobResponse {
    pub job_id: String,
    pub engine: EngineKind,
    pub status: String,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProblemDetails {
    #[serde(rename = "type")]
    pub problem_type: String,
    pub title: String,
    pub status: u16,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct IntakeRequest {
    pub repo_url: String,
    pub branch: String,
    #[serde(default)]
    pub commit_sha: Option<String>,
    #[serde(default)]
    pub clone_repo: bool,
    #[serde(default)]
    pub dockerfile_content: Option<String>,
    #[serde(default)]
    pub ci_workflow_content: Option<String>,
    #[serde(default)]
    pub terraform_content: Option<String>,
    #[serde(default)]
    pub extra_files: HashMap<String, String>,
    #[serde(default)]
    pub zip_filename: Option<String>,
    #[serde(default)]
    pub zip_base64: Option<String>,
    #[serde(default = "default_true")]
    pub run_security: bool,
    #[serde(default)]
    pub run_qa: bool,
    #[serde(default)]
    pub run_docker_build: bool,
    #[serde(default = "default_locale")]
    pub locale: String,
}

fn default_locale() -> String {
    "en".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SbomComponent {
    pub name: String,
    pub version: String,
    pub purl: String,
    pub ecosystem: String,
    #[serde(default)]
    pub license: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SbomSummary {
    pub bom_format: String,
    pub spec_version: String,
    pub serial_number: String,
    pub generated_at: String,
    pub component_count: usize,
    pub components: Vec<SbomComponent>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TestCaseMeasurement {
    pub node_id: String,
    pub outcome: String,
    pub duration_ms: u64,
    pub cpu_ms: u64,
    pub ram_peak_mb: f64,
    pub attempts: u32,
    pub rerun_outcomes: Vec<String>,
    #[serde(default)]
    pub error_excerpt: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct QaExecutionResult {
    pub isolation_mode: String,
    pub total_tests: usize,
    pub passed: usize,
    pub failed: usize,
    pub flaky_count: usize,
    pub per_test: Vec<TestCaseMeasurement>,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DockerBuildMetrics {
    pub executed_live: bool,
    #[serde(default)]
    pub image_tag: Option<String>,
    #[serde(default)]
    pub image_size_mb: Option<f64>,
    #[serde(default)]
    pub build_duration_ms: Option<u64>,
    #[serde(default)]
    pub health_check_ok: Option<bool>,
    #[serde(default)]
    pub health_status_code: Option<u16>,
    #[serde(default)]
    pub health_latency_ms: Option<u64>,
    #[serde(default)]
    pub container_cpu_pct: Option<f64>,
    #[serde(default)]
    pub container_ram_mb: Option<f64>,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TimelineEvent {
    pub seq: u64,
    pub timestamp: String,
    pub stage: String,
    pub node_id: String,
    pub from_actor: String,
    pub to_actor: String,
    pub action: String,
    pub status: String,
    pub evidence_kind: EvidenceKind,
    pub detail: String,
    pub latency_ms: u64,
    #[serde(default)]
    pub payload_json: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StackProfile {
    pub languages: Vec<String>,
    #[serde(default)]
    pub frameworks: Vec<String>,
    #[serde(default)]
    pub databases: Vec<String>,
    pub has_dockerfile: bool,
    #[serde(default)]
    pub has_docker_compose: bool,
    pub has_ci: bool,
    #[serde(default)]
    pub has_terraform: bool,
    #[serde(default)]
    pub commit_sha: Option<String>,
    #[serde(default = "default_source_mode")]
    pub source_mode: String,
    #[serde(default)]
    pub detected_files: Vec<String>,
    pub lowest_cost_tier: String,
    pub estimated_monthly_usd: f64,
}

fn default_source_mode() -> String {
    "inline_manifest".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IntakeAnalysisResult {
    pub stack: StackProfile,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
    #[serde(default)]
    pub sbom: Option<SbomSummary>,
    #[serde(default)]
    pub qa_result: Option<QaExecutionResult>,
    #[serde(default)]
    pub docker_metrics: Option<DockerBuildMetrics>,
    #[serde(default)]
    pub timeline: Vec<TimelineEvent>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ServiceFidelityScore {
    pub service: String,
    pub emulator: String,
    pub fidelity_pct: f64,
    pub passed_units: u64,
    pub failed_units: u64,
    pub skipped_units: u64,
    pub total_units: u64,
    #[serde(default)]
    pub unsupported_apis: Vec<String>,
    pub coverage_note: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EmulationCheckResult {
    pub check_id: String,
    pub cloud: String,
    pub service: String,
    pub operation: String,
    pub status: String,
    pub latency_ms: u64,
    pub detail: String,
    pub evidence_kind: EvidenceKind,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CloudEmulationRun {
    pub id: String,
    pub cloud: String,
    pub emulator_name: String,
    pub emulator_version: String,
    pub endpoint_url: String,
    pub telemetry_disabled: bool,
    pub security_evidence_allowed: bool,
    pub evidence_kind: EvidenceKind,
    pub live_emulator_reached: bool,
    #[serde(default)]
    pub checks: Vec<EmulationCheckResult>,
    #[serde(default)]
    pub fidelity_scores: Vec<ServiceFidelityScore>,
    #[serde(default)]
    pub unsupported_apis: Vec<String>,
    pub estimated_cost_usd: f64,
    #[serde(default)]
    pub findings: Vec<Finding>,
    pub disclaimer_en: String,
    pub disclaimer_ar: String,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IntakeRunRecord {
    pub id: String,
    pub repo_url: String,
    pub branch: String,
    #[serde(default)]
    pub commit_sha: Option<String>,
    pub status: String,
    pub stack: StackProfile,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
    #[serde(default)]
    pub sbom: Option<SbomSummary>,
    #[serde(default)]
    pub qa_result: Option<QaExecutionResult>,
    #[serde(default)]
    pub docker_metrics: Option<DockerBuildMetrics>,
    #[serde(default)]
    pub emulation_runs: Vec<CloudEmulationRun>,
    #[serde(default)]
    pub screenshots: Vec<ReportScreenshot>,
    #[serde(default)]
    pub timeline: Vec<TimelineEvent>,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RetestFindingRequest {
    pub finding_id: String,
    #[serde(default)]
    pub dockerfile_content: Option<String>,
    #[serde(default)]
    pub ci_workflow_content: Option<String>,
    #[serde(default)]
    pub terraform_content: Option<String>,
    #[serde(default)]
    pub extra_files: HashMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RetestFindingResponse {
    pub finding_id: String,
    pub retest_state: RetestState,
    pub measured_evidence: String,
    pub resource_usage: ResourceUsage,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AssuranceReport {
    pub run_id: String,
    pub repo_url: String,
    pub branch: String,
    #[serde(default)]
    pub commit_sha: Option<String>,
    pub locale: String,
    pub generated_at: String,
    pub design_verdict: DesignVerdict,
    pub verdict_summary_en: String,
    pub verdict_summary_ar: String,
    pub measured_findings: Vec<Finding>,
    pub predicted_findings: Vec<Finding>,
    #[serde(default)]
    pub simulated_findings: Vec<Finding>,
    #[serde(default)]
    pub emulation_runs: Vec<CloudEmulationRun>,
    #[serde(default)]
    pub screenshots: Vec<ReportScreenshot>,
    pub stack: StackProfile,
    #[serde(default)]
    pub sbom: Option<SbomSummary>,
    #[serde(default)]
    pub qa_result: Option<QaExecutionResult>,
    #[serde(default)]
    pub docker_metrics: Option<DockerBuildMetrics>,
    pub resource_usage: ResourceUsage,
    pub monthly_cost_usd: f64,
    pub monthly_cost_lyd: f64,
    pub exchange_rate_lyd_per_usd: f64,
    pub pdf_renderer: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finding_round_trip_preserves_evidence_fields() {
        let finding = Finding {
            id: "fnd_001".into(),
            domain: "SECURITY".into(),
            severity: Severity::High,
            evidence_kind: EvidenceKind::Measured,
            measured_evidence: "Container ran as UID 0; peak RAM 412 MB".into(),
            fix_en: "Switch Dockerfile runtime to non-root USER".into(),
            fix_ar: "استخدم مستخدماً غير جذري في مرحلة التشغيل داخل Dockerfile".into(),
            estimated_cost_usd: 0.0,
            retest_state: RetestState::NotRetested,
        };

        let json = serde_json::to_string(&finding).expect("serialize finding");
        let decoded: Finding = serde_json::from_str(&json).expect("deserialize finding");
        assert_eq!(finding, decoded);
        assert!(json.contains("\"HIGH\""));
        assert!(json.contains("\"MEASURED\""));
        assert!(json.contains("\"NOT_RETESTED\""));
    }

    #[test]
    fn design_verdict_serializes_as_screaming_snake_case() {
        let json = serde_json::to_string(&DesignVerdict::ReadyForLowCostDeploy).expect("serialize");
        assert_eq!(json, "\"READY_FOR_LOW_COST_DEPLOY\"");
    }
}
