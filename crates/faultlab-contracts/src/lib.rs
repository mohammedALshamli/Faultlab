use serde::{Deserialize, Serialize};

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
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum RetestState {
    NotRetested,
    PassedRetest,
    StillFailing,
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
pub struct RunnerCapabilities {
    pub os: String,
    pub arch: String,
    pub isolation_tier: String,
    pub allow_emulation: bool,
    pub max_memory_mb: u32,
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
    pub dockerfile_content: Option<String>,
    #[serde(default)]
    pub ci_workflow_content: Option<String>,
    #[serde(default = "default_locale")]
    pub locale: String,
}

fn default_locale() -> String {
    "en".to_string()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StackProfile {
    pub languages: Vec<String>,
    pub has_dockerfile: bool,
    pub has_ci: bool,
    pub lowest_cost_tier: String,
    pub estimated_monthly_usd: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IntakeAnalysisResult {
    pub stack: StackProfile,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IntakeRunRecord {
    pub id: String,
    pub repo_url: String,
    pub branch: String,
    pub status: String,
    pub stack: StackProfile,
    pub findings: Vec<Finding>,
    pub resource_usage: ResourceUsage,
    pub created_at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RetestFindingRequest {
    pub finding_id: String,
    #[serde(default)]
    pub dockerfile_content: Option<String>,
    #[serde(default)]
    pub ci_workflow_content: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RetestFindingResponse {
    pub finding_id: String,
    pub retest_state: RetestState,
    pub measured_evidence: String,
    pub resource_usage: ResourceUsage,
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
}
