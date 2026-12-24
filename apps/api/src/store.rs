use chrono::{Duration, SecondsFormat, Utc};
use faultlab_contracts::*;
use rand::RngCore;

pub fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub fn short_id(prefix: &str, bytes_len: usize) -> String {
    let mut buf = vec![0u8; bytes_len];
    rand::thread_rng().fill_bytes(&mut buf);
    format!("{prefix}_{}", hex::encode(buf))
}

pub fn round_n(v: f64, decimals: i32) -> f64 {
    let factor = 10_f64.powi(decimals);
    (v * factor).round() / factor
}

#[derive(Debug, Clone)]
pub struct FxConfig {
    pub official_lyd: f64,
    pub market_lyd: f64,
    pub effective_date: String,
}

impl FxConfig {
    pub fn from_env() -> Self {
        let official_lyd = std::env::var("FX_OFFICIAL_LYD")
            .ok()
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(4.85);
        let market_lyd = std::env::var("FX_MARKET_LYD")
            .ok()
            .and_then(|v| v.parse::<f64>().ok())
            .unwrap_or(6.4);
        Self {
            official_lyd,
            market_lyd,
            effective_date: "2026-12-24".to_string(),
        }
    }
}

pub struct ControlPlaneStore {
    pub fx: FxConfig,
    projects: Vec<Project>,
    runs: Vec<AssuranceRun>,
    findings: Vec<NormalizedFinding>,
    approvals: Vec<ApprovalRequest>,
}

impl Default for ControlPlaneStore {
    fn default() -> Self {
        Self::new()
    }
}

impl ControlPlaneStore {
    pub fn new() -> Self {
        let mut store = Self {
            fx: FxConfig::from_env(),
            projects: Vec::new(),
            runs: Vec::new(),
            findings: Vec::new(),
            approvals: Vec::new(),
        };
        store.seed();
        store
    }

    fn seed(&mut self) {
        let project_id = "proj_demo_shop".to_string();
        let run_id = "run_0194f1a0".to_string();

        self.projects = vec![
            Project {
                id: "proj_demo_pilot".to_string(),
                name: "Demo Pilot App".to_string(),
                source_type: SourceType::GitRepo,
                repo_url: Some("https://github.com/example/demo-pilot-app".to_string()),
                default_branch: "dev".to_string(),
                default_mode: UserMode::Guided,
                detected_stack: vec![
                    "Node.js 22".into(),
                    "React 18".into(),
                    "PostgreSQL 16".into(),
                    "Redis 7".into(),
                    "Docker Compose".into(),
                ],
                created_at: now_iso(),
            },
            Project {
                id: project_id.clone(),
                name: "AI-Built Commerce API".to_string(),
                source_type: SourceType::GitRepo,
                repo_url: Some("https://github.com/mohammedALshamli/Faultlab".to_string()),
                default_branch: "main".to_string(),
                default_mode: UserMode::Guided,
                detected_stack: vec![
                    "Node.js 22".into(),
                    "React 18".into(),
                    "PostgreSQL 16".into(),
                    "Docker Compose".into(),
                    "Terraform".into(),
                ],
                created_at: now_iso(),
            },
        ];

        self.runs = vec![AssuranceRun {
            id: run_id.clone(),
            project_id: project_id.clone(),
            project_name: "AI-Built Commerce API".to_string(),
            user_mode: UserMode::Guided,
            fidelity_level: FidelityLevel::L1LocalCompose,
            commit_sha: "1ae5165d2b13".to_string(),
            status: RunStatus::AwaitingApproval,
            release_verdict: ReleaseVerdict::Blocked,
            created_at: now_iso(),
            stages: vec![
                StageExecution {
                    stage_number: 1,
                    stage_code: "INTAKE_DISCOVERY".into(),
                    label_en: "Intake & Stack Discovery".into(),
                    label_ar: "الاستلام واكتشاف البنية التقنية".into(),
                    status: StageStatus::Passed,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 4200,
                    cpu_peak_pct: 28.4,
                    ram_peak_mb: 210.0,
                },
                StageExecution {
                    stage_number: 2,
                    stage_code: "SAST_AND_SECRETS".into(),
                    label_en: "SAST, Lint & Secret Scan".into(),
                    label_ar: "التحليل الثابت وفحص الأسرار".into(),
                    status: StageStatus::Failed,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 11800,
                    cpu_peak_pct: 74.1,
                    ram_peak_mb: 640.0,
                },
                StageExecution {
                    stage_number: 3,
                    stage_code: "SBOM_AND_CVE".into(),
                    label_en: "CycloneDX SBOM & Trivy CVE".into(),
                    label_ar: "قائمة المكونات SBOM وفحص الثغرات".into(),
                    status: StageStatus::Warning,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 9500,
                    cpu_peak_pct: 61.2,
                    ram_peak_mb: 512.0,
                },
                StageExecution {
                    stage_number: 6,
                    stage_code: "INDEPENDENT_QA_AND_DB".into(),
                    label_en: "Independent QA & DB Migration Harness".into(),
                    label_ar: "اختبارات الجودة المستقلة وترحيل قاعدة البيانات".into(),
                    status: StageStatus::Failed,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 26400,
                    cpu_peak_pct: 83.5,
                    ram_peak_mb: 1180.0,
                },
                StageExecution {
                    stage_number: 7,
                    stage_code: "IAC_AND_APPROVAL_GATE".into(),
                    label_en: "Checkov IaC & Human Approval Gate".into(),
                    label_ar: "فحص البنية ككود وبوابة الموافقة البشرية".into(),
                    status: StageStatus::AwaitingApproval,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 6100,
                    cpu_peak_pct: 42.0,
                    ram_peak_mb: 390.0,
                },
            ],
        }];

        self.findings = vec![
            NormalizedFinding {
                finding_id: "fnd_001".into(),
                run_id: run_id.clone(),
                fingerprint_hash: "sha256:9f2a001122aa".into(),
                domain: FindingDomain::Secrets,
                source_tool: SourceTool {
                    name: "gitleaks".into(),
                    version: "8.21.2".into(),
                },
                rule_id: "generic-api-key".into(),
                severity: Severity::Critical,
                confidence: Confidence::Confirmed,
                evidence_kind: EvidenceKind::StaticAnalysis,
                retest_state: RetestState::NotRetested,
                compliance_tags: vec![ComplianceMapping {
                    framework: ComplianceFramework::Cbl,
                    control_id: "CBL-SEC-04".into(),
                    title: "No Hardcoded Secrets".into(),
                }],
                fidelity_level: FidelityLevel::L1LocalCompose,
                is_policy_violation: true,
                exception_applied: None,
                title_en: "Hardcoded payment gateway secret committed in config file".into(),
                title_ar: "مفتاح سري لبوابة الدفع مضمّن بشكل مباشر داخل ملف الإعدادات".into(),
                component: FindingComponent {
                    kind: "source_file".into(),
                    path: "apps/api/src/config/payments.ts".into(),
                    resource: None,
                    line_start: Some(18),
                    line_end: Some(18),
                },
                evidence: FindingEvidence {
                    raw_artifact_uri:
                        "s3://faultlab-evidence-dev/runs/run_0194f1a0/stages/2/raw-output.json.zst"
                            .into(),
                    excerpt_redacted: r#"const GATEWAY_KEY = "sk_live_***REDACTED***";"#.into(),
                    reproduction_steps: vec!["gitleaks detect --source . --no-git".into()],
                },
                remediation_en: "Revoke the exposed key immediately and load it via HashiCorp Vault or environment secrets.".into(),
                remediation_ar: "قم بإلغاء المفتاح المكشوف فوراً واستخدم HashiCorp Vault أو متغيرات البيئة الآمنة.".into(),
            },
            NormalizedFinding {
                finding_id: "fnd_002".into(),
                run_id: run_id.clone(),
                fingerprint_hash: "sha256:44b199cc1100".into(),
                domain: FindingDomain::IacSecurity,
                source_tool: SourceTool {
                    name: "checkov".into(),
                    version: "3.2.340".into(),
                },
                rule_id: "CKV_AWS_19".into(),
                severity: Severity::High,
                confidence: Confidence::Confirmed,
                evidence_kind: EvidenceKind::StaticAnalysis,
                retest_state: RetestState::NotRetested,
                compliance_tags: vec![ComplianceMapping {
                    framework: ComplianceFramework::Nissa,
                    control_id: "NISSA-CRY-02".into(),
                    title: "Storage Encryption at Rest".into(),
                }],
                fidelity_level: FidelityLevel::L3IacValidation,
                is_policy_violation: true,
                exception_applied: None,
                title_en: "S3 evidence bucket lacks server-side KMS encryption".into(),
                title_ar: "حاوية التخزين S3 تفتقر إلى إعدادات التشفير من جانب الخادم باستخدام KMS"
                    .into(),
                component: FindingComponent {
                    kind: "terraform_resource".into(),
                    path: "infra/terraform/modules/s3-evidence/main.tf".into(),
                    resource: Some("aws_s3_bucket.evidence".into()),
                    line_start: Some(14),
                    line_end: Some(28),
                },
                evidence: FindingEvidence {
                    raw_artifact_uri:
                        "s3://faultlab-evidence-dev/runs/run_0194f1a0/stages/7/raw-output.json.zst"
                            .into(),
                    excerpt_redacted:
                        r#"resource "aws_s3_bucket" "evidence" { bucket = var.bucket_name }"#.into(),
                    reproduction_steps: vec!["checkov -d infra/terraform --check CKV_AWS_19".into()],
                },
                remediation_en: "Attach an aws_s3_bucket_server_side_encryption_configuration block with aws:kms.".into(),
                remediation_ar: "أضف إعداد التشفير aws_s3_bucket_server_side_encryption_configuration باستخدام مفتاح aws:kms.".into(),
            },
            NormalizedFinding {
                finding_id: "fnd_003".into(),
                run_id: run_id.clone(),
                fingerprint_hash: "sha256:81de77aa3321".into(),
                domain: FindingDomain::DbMigration,
                source_tool: SourceTool {
                    name: "faultlab-db-harness".into(),
                    version: "0.1.0".into(),
                },
                rule_id: "FL-DB-DROP-NO-ROLLBACK".into(),
                severity: Severity::High,
                confidence: Confidence::Confirmed,
                evidence_kind: EvidenceKind::Measured,
                retest_state: RetestState::StillFailing,
                compliance_tags: vec![ComplianceMapping {
                    framework: ComplianceFramework::Cbl,
                    control_id: "CBL-DR-03".into(),
                    title: "Safe Schema Rollback".into(),
                }],
                fidelity_level: FidelityLevel::L1LocalCompose,
                is_policy_violation: true,
                exception_applied: None,
                title_en: "Destructive DROP COLUMN migration has no safe rollback path".into(),
                title_ar: "عملية ترحيل قاعدة البيانات تحذف عموداً دون مسار تراجع آمن".into(),
                component: FindingComponent {
                    kind: "sql_migration".into(),
                    path: "db/migrations/20261224_drop_legacy_phone.sql".into(),
                    resource: None,
                    line_start: Some(3),
                    line_end: Some(5),
                },
                evidence: FindingEvidence {
                    raw_artifact_uri:
                        "s3://faultlab-evidence-dev/runs/run_0194f1a0/stages/6/raw-output.json.zst"
                            .into(),
                    excerpt_redacted: "ALTER TABLE customers DROP COLUMN legacy_phone;".into(),
                    reproduction_steps: vec![
                        "faultlab db-harness --engine postgres16 --verify-rollback".into(),
                    ],
                },
                remediation_en: "Use expand-contract migrations: stop reading the column first, deploy, then drop in a subsequent release.".into(),
                remediation_ar: "استخدم نمط Expand-Contract: أوقف قراءة العمود أولاً ثم انشر، وبعدها احذف العمود في إصدار لاحق.".into(),
            },
            NormalizedFinding {
                finding_id: "fnd_004".into(),
                run_id: run_id.clone(),
                fingerprint_hash: "sha256:55aa11bb9902".into(),
                domain: FindingDomain::SupplyChain,
                source_tool: SourceTool {
                    name: "trivy".into(),
                    version: "0.58.1".into(),
                },
                rule_id: "CVE-2025-24893".into(),
                severity: Severity::Medium,
                confidence: Confidence::Confirmed,
                evidence_kind: EvidenceKind::StaticAnalysis,
                retest_state: RetestState::PassedRetest,
                compliance_tags: vec![ComplianceMapping {
                    framework: ComplianceFramework::Nissa,
                    control_id: "NISSA-SC-05".into(),
                    title: "Dependency Vulnerability Patching".into(),
                }],
                fidelity_level: FidelityLevel::L1LocalCompose,
                is_policy_violation: false,
                exception_applied: None,
                title_en: "Outdated transitive dependency with known prototype pollution advisory"
                    .into(),
                title_ar: "حزمة اعتمادية غير محدّثة تحتوي على ثغرة معروفة".into(),
                component: FindingComponent {
                    kind: "npm_package".into(),
                    path: "package-lock.json".into(),
                    resource: Some("example-parser@1.4.2".into()),
                    line_start: None,
                    line_end: None,
                },
                evidence: FindingEvidence {
                    raw_artifact_uri:
                        "s3://faultlab-evidence-dev/runs/run_0194f1a0/stages/3/sbom.cdx.json".into(),
                    excerpt_redacted: "installed: 1.4.2 -> fixed_version: 1.4.5".into(),
                    reproduction_steps: vec!["trivy fs --scanners vuln .".into()],
                },
                remediation_en:
                    "Upgrade example-parser to >= 1.4.5 and regenerate the CycloneDX SBOM.".into(),
                remediation_ar:
                    "قم بترقية الحزمة example-parser إلى الإصدار 1.4.5 أو أحدث وأعد توليد قائمة SBOM."
                        .into(),
            },
        ];

        self.approvals = vec![ApprovalRequest {
            id: "apr_tf_01".into(),
            run_id,
            project_name: "AI-Built Commerce API".into(),
            action_type: ApprovalActionType::TerraformApply,
            status: ApprovalStatus::Pending,
            plan_sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855".into(),
            summary_en: "Apply ephemeral staging VPC + 1x t3.medium VPS sandbox (TTL: 120 min)"
                .into(),
            summary_ar: "تطبيق خطة Terraform لإنشاء بيئة اختبار مؤقتة (مدة الصلاحية: 120 دقيقة)"
                .into(),
            estimated_cost_usd: 42.5,
            estimated_cost_lyd: round_n(42.5 * self.fx.official_lyd, 2),
            fx_rate_type: FxRateType::Official,
            fx_rate_value: self.fx.official_lyd,
            decided_by: None,
            decision_reason: None,
            expires_at: (Utc::now() + Duration::hours(2))
                .to_rfc3339_opts(SecondsFormat::Millis, true),
            decided_at: None,
        }];
    }

    pub fn list_projects(&self) -> Vec<Project> {
        self.projects.clone()
    }

    pub fn get_project(&self, id: &str) -> Option<Project> {
        self.projects.iter().find(|p| p.id == id).cloned()
    }

    pub fn create_project(&mut self, input: CreateProjectInput) -> Project {
        let project = Project {
            id: short_id("proj", 6),
            name: input.name,
            source_type: input.source_type,
            repo_url: input.repo_url,
            default_branch: input.default_branch,
            default_mode: input.default_mode,
            detected_stack: vec![
                "Node.js 22".into(),
                "TypeScript".into(),
                "Docker Compose".into(),
            ],
            created_at: now_iso(),
        };
        self.projects.insert(0, project.clone());
        project
    }

    pub fn list_runs(&self) -> Vec<AssuranceRun> {
        self.runs.clone()
    }

    pub fn get_run(&self, id: &str) -> Option<AssuranceRun> {
        self.runs.iter().find(|r| r.id == id).cloned()
    }

    pub fn create_run(&mut self, project: &Project, input: CreateRunInput) -> AssuranceRun {
        let mut sha_buf = [0u8; 6];
        rand::thread_rng().fill_bytes(&mut sha_buf);
        let commit_sha = input.commit_sha.unwrap_or_else(|| hex::encode(sha_buf));

        let run = AssuranceRun {
            id: short_id("run", 6),
            project_id: project.id.clone(),
            project_name: project.name.clone(),
            user_mode: input.user_mode,
            fidelity_level: input.fidelity_level,
            commit_sha,
            status: RunStatus::Running,
            release_verdict: ReleaseVerdict::Pending,
            created_at: now_iso(),
            stages: vec![
                StageExecution {
                    stage_number: 1,
                    stage_code: "INTAKE_DISCOVERY".into(),
                    label_en: "Intake & Stack Discovery".into(),
                    label_ar: "الاستلام واكتشاف البنية التقنية".into(),
                    status: StageStatus::Passed,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 3100,
                    cpu_peak_pct: 22.0,
                    ram_peak_mb: 185.0,
                },
                StageExecution {
                    stage_number: 2,
                    stage_code: "SAST_AND_SECRETS".into(),
                    label_en: "SAST, Lint & Secret Scan".into(),
                    label_ar: "التحليل الثابت وفحص الأسرار".into(),
                    status: StageStatus::Running,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 1200,
                    cpu_peak_pct: 48.5,
                    ram_peak_mb: 420.0,
                },
                StageExecution {
                    stage_number: 3,
                    stage_code: "SBOM_AND_CVE".into(),
                    label_en: "CycloneDX SBOM & Trivy CVE".into(),
                    label_ar: "قائمة المكونات SBOM وفحص الثغرات".into(),
                    status: StageStatus::Pending,
                    runner_os: RunnerOs::Linux,
                    runner_arch: RunnerArch::Amd64,
                    duration_ms: 0,
                    cpu_peak_pct: 0.0,
                    ram_peak_mb: 0.0,
                },
            ],
        };
        self.runs.insert(0, run.clone());
        run
    }

    pub fn list_findings(
        &self,
        run_id: &str,
        severity: Option<&str>,
        domain: Option<&str>,
    ) -> Vec<NormalizedFinding> {
        self.findings
            .iter()
            .filter(|f| {
                if f.run_id != run_id {
                    return false;
                }
                if let Some(sev) = severity {
                    if f.severity.as_str() != sev {
                        return false;
                    }
                }
                if let Some(dom) = domain {
                    if f.domain.as_str() != dom {
                        return false;
                    }
                }
                true
            })
            .cloned()
            .collect()
    }

    pub fn list_approvals(&self, status: Option<&str>) -> Vec<ApprovalRequest> {
        match status {
            None => self.approvals.clone(),
            Some(st) => self
                .approvals
                .iter()
                .filter(|a| a.status.as_str() == st)
                .cloned()
                .collect(),
        }
    }

    pub fn decide_approval(
        &mut self,
        id: &str,
        decision: ApprovalStatus,
        decided_by: String,
        reason: String,
    ) -> Option<ApprovalRequest> {
        let idx = self.approvals.iter().position(|a| a.id == id)?;
        if self.approvals[idx].status != ApprovalStatus::Pending {
            return None;
        }

        let run_id = self.approvals[idx].run_id.clone();
        self.approvals[idx].status = decision;
        self.approvals[idx].decided_by = Some(decided_by);
        self.approvals[idx].decision_reason = Some(reason);
        self.approvals[idx].decided_at = Some(now_iso());

        if let Some(run) = self.runs.iter_mut().find(|r| r.id == run_id) {
            run.status = if decision == ApprovalStatus::Approved {
                RunStatus::Completed
            } else {
                RunStatus::PartialCompleted
            };
            if let Some(gate_stage) = run
                .stages
                .iter_mut()
                .find(|s| s.stage_code == "IAC_AND_APPROVAL_GATE")
            {
                gate_stage.status = if decision == ApprovalStatus::Approved {
                    StageStatus::Passed
                } else {
                    StageStatus::Skipped
                };
            }
        }

        Some(self.approvals[idx].clone())
    }
}
