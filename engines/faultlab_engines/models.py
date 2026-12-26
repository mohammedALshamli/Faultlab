from enum import StrEnum

from pydantic import BaseModel, Field


class Severity(StrEnum):
    CRITICAL = "CRITICAL"
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"
    INFO = "INFO"


class EvidenceKind(StrEnum):
    MEASURED = "MEASURED"
    STATIC_ANALYSIS = "STATIC_ANALYSIS"
    PREDICTED = "PREDICTED"
    SIMULATED = "SIMULATED"


class RetestState(StrEnum):
    NOT_RETESTED = "NOT_RETESTED"
    PASSED_RETEST = "PASSED_RETEST"
    STILL_FAILING = "STILL_FAILING"


class DesignVerdict(StrEnum):
    READY_FOR_LOW_COST_DEPLOY = "READY_FOR_LOW_COST_DEPLOY"
    CONDITIONAL_WITH_FIXES = "CONDITIONAL_WITH_FIXES"
    BLOCKED_CRITICAL_RISK = "BLOCKED_CRITICAL_RISK"


class EngineKind(StrEnum):
    QA = "qa"
    SECURITY = "security"
    ANALYSIS = "analysis"
    REPORTS = "reports"


class ResourceUsage(BaseModel):
    cpu_ms: int = Field(ge=0)
    ram_peak_mb: float = Field(ge=0.0)
    duration_ms: int = Field(ge=0)
    estimated_cost_usd: float = Field(ge=0.0)


class Finding(BaseModel):
    id: str
    domain: str
    severity: Severity
    evidence_kind: EvidenceKind
    measured_evidence: str
    fix_en: str
    fix_ar: str
    estimated_cost_usd: float = Field(ge=0.0)
    retest_state: RetestState = RetestState.NOT_RETESTED


class EngineJobRequest(BaseModel):
    job_id: str
    engine: EngineKind
    target_ref: str
    locale: str = "en"


class EngineJobResponse(BaseModel):
    job_id: str
    engine: EngineKind
    status: str
    findings: list[Finding]
    resource_usage: ResourceUsage


class SbomComponent(BaseModel):
    name: str
    version: str
    purl: str
    ecosystem: str
    license: str | None = None


class SbomSummary(BaseModel):
    bom_format: str = "CycloneDX"
    spec_version: str = "1.5"
    serial_number: str
    generated_at: str
    component_count: int = Field(ge=0)
    components: list[SbomComponent] = Field(default_factory=list)


class TestCaseMeasurement(BaseModel):
    node_id: str
    outcome: str
    duration_ms: int = Field(ge=0)
    cpu_ms: int = Field(ge=0)
    ram_peak_mb: float = Field(ge=0.0)
    attempts: int = Field(ge=1)
    rerun_outcomes: list[str] = Field(default_factory=list)
    error_excerpt: str | None = None


class QaRunRequest(BaseModel):
    target_path: str
    command: list[str] | None = None
    reruns: int = Field(default=2, ge=0, le=5)
    timeout_secs: int = Field(default=60, ge=5, le=300)
    memory_limit_mb: int = Field(default=256, ge=64, le=2048)
    cpu_limit: float = Field(default=0.5, gt=0.0, le=4.0)
    prefer_container: bool = True


class QaExecutionResult(BaseModel):
    isolation_mode: str
    total_tests: int = Field(ge=0)
    passed: int = Field(ge=0)
    failed: int = Field(ge=0)
    flaky_count: int = Field(ge=0)
    per_test: list[TestCaseMeasurement] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)
    resource_usage: ResourceUsage


class DockerValidationRequest(BaseModel):
    context_path: str | None = None
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None
    health_path: str = "/health"
    container_port: int = Field(default=8080, ge=1, le=65535)
    execute_live_build: bool = False


class DockerBuildMetrics(BaseModel):
    executed_live: bool
    image_tag: str | None = None
    image_size_mb: float | None = None
    build_duration_ms: int | None = None
    health_check_ok: bool | None = None
    health_status_code: int | None = None
    health_latency_ms: int | None = None
    container_cpu_pct: float | None = None
    container_ram_mb: float | None = None
    reason: str | None = None


class DockerValidationResult(BaseModel):
    metrics: DockerBuildMetrics
    findings: list[Finding]
    resource_usage: ResourceUsage


class TimelineEvent(BaseModel):
    seq: int = Field(ge=1)
    timestamp: str
    stage: str
    node_id: str
    from_actor: str
    to_actor: str
    action: str
    status: str
    evidence_kind: EvidenceKind
    detail: str
    latency_ms: int = Field(ge=0)
    payload_json: str = ""


class ReportScreenshot(BaseModel):
    id: str
    label_en: str
    label_ar: str
    viewport: str
    media_type: str = "image/png"
    data_uri: str
    captured_at: str


class IntakeRequest(BaseModel):
    repo_url: str
    branch: str = "main"
    commit_sha: str | None = None
    clone_repo: bool = False
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None
    terraform_content: str | None = None
    extra_files: dict[str, str] = Field(default_factory=dict)
    zip_filename: str | None = None
    zip_base64: str | None = None
    run_security: bool = True
    run_qa: bool = False
    run_docker_build: bool = False
    locale: str = "en"


class StackProfile(BaseModel):
    languages: list[str]
    frameworks: list[str] = Field(default_factory=list)
    databases: list[str] = Field(default_factory=list)
    has_dockerfile: bool
    has_docker_compose: bool = False
    has_ci: bool
    has_terraform: bool = False
    commit_sha: str | None = None
    source_mode: str = "inline_manifest"
    detected_files: list[str] = Field(default_factory=list)
    lowest_cost_tier: str
    estimated_monthly_usd: float = Field(ge=0.0)


class IntakeAnalysisResult(BaseModel):
    stack: StackProfile
    findings: list[Finding]
    resource_usage: ResourceUsage
    sbom: SbomSummary | None = None
    qa_result: QaExecutionResult | None = None
    docker_metrics: DockerBuildMetrics | None = None
    timeline: list[TimelineEvent] = Field(default_factory=list)


class ServiceFidelityScore(BaseModel):
    service: str
    emulator: str
    fidelity_pct: float = Field(ge=0.0, le=100.0)
    passed_units: int = Field(ge=0)
    failed_units: int = Field(ge=0)
    skipped_units: int = Field(ge=0)
    total_units: int = Field(ge=0)
    unsupported_apis: list[str] = Field(default_factory=list)
    coverage_note: str


class EmulationCheckResult(BaseModel):
    check_id: str
    cloud: str
    service: str
    operation: str
    status: str
    latency_ms: int = Field(ge=0)
    detail: str
    evidence_kind: EvidenceKind = EvidenceKind.SIMULATED


class CloudEmulationRun(BaseModel):
    id: str
    cloud: str
    emulator_name: str
    emulator_version: str
    endpoint_url: str
    telemetry_disabled: bool = True
    security_evidence_allowed: bool = False
    evidence_kind: EvidenceKind = EvidenceKind.SIMULATED
    live_emulator_reached: bool = False
    checks: list[EmulationCheckResult] = Field(default_factory=list)
    fidelity_scores: list[ServiceFidelityScore] = Field(default_factory=list)
    unsupported_apis: list[str] = Field(default_factory=list)
    estimated_cost_usd: float = Field(default=0.0, ge=0.0)
    findings: list[Finding] = Field(default_factory=list)
    disclaimer_en: str = (
        "SIMULATED ONLY: Local emulator results are never production measurements "
        "and MUST NOT be used as security-test evidence (per AWS Emulator guidance)."
    )
    disclaimer_ar: str = (
        "نتائج محاكاة فقط (SIMULATED): ليست قياسات إنتاجية حقيقية ولا يجوز اعتمادها "
        "كدليل لاختبارات الأمان (وفق إرشادات AWS Emulator الرسمية)."
    )
    created_at: str


class IntakeRunRecord(BaseModel):
    id: str
    repo_url: str
    branch: str
    commit_sha: str | None = None
    status: str
    stack: StackProfile
    findings: list[Finding]
    resource_usage: ResourceUsage
    sbom: SbomSummary | None = None
    qa_result: QaExecutionResult | None = None
    docker_metrics: DockerBuildMetrics | None = None
    emulation_runs: list[CloudEmulationRun] = Field(default_factory=list)
    screenshots: list[ReportScreenshot] = Field(default_factory=list)
    timeline: list[TimelineEvent] = Field(default_factory=list)
    created_at: str


class RetestFindingRequest(BaseModel):
    finding_id: str
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None
    terraform_content: str | None = None
    extra_files: dict[str, str] = Field(default_factory=dict)


class RetestFindingResponse(BaseModel):
    finding_id: str
    retest_state: RetestState
    measured_evidence: str
    resource_usage: ResourceUsage


class SecurityScanRequest(BaseModel):
    target_path: str | None = None
    dockerfile_content: str | None = None
    terraform_content: str | None = None
    files: dict[str, str] = Field(default_factory=dict)
    locale: str = "en"


class SecurityScanResult(BaseModel):
    scanner_modes: list[str]
    secrets_found: int = Field(ge=0)
    cves_found: int = Field(ge=0)
    iac_issues_found: int = Field(ge=0)
    sbom: SbomSummary
    findings: list[Finding]
    resource_usage: ResourceUsage


class AssuranceReportRequest(BaseModel):
    run: IntakeRunRecord
    locale: str = "en"
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class AssuranceReport(BaseModel):
    run_id: str
    repo_url: str
    branch: str
    commit_sha: str | None = None
    locale: str
    generated_at: str
    design_verdict: DesignVerdict
    verdict_summary_en: str
    verdict_summary_ar: str
    measured_findings: list[Finding]
    predicted_findings: list[Finding]
    simulated_findings: list[Finding] = Field(default_factory=list)
    emulation_runs: list[CloudEmulationRun] = Field(default_factory=list)
    screenshots: list[ReportScreenshot] = Field(default_factory=list)
    stack: StackProfile
    sbom: SbomSummary | None = None
    qa_result: QaExecutionResult | None = None
    docker_metrics: DockerBuildMetrics | None = None
    resource_usage: ResourceUsage
    monthly_cost_usd: float = Field(ge=0.0)
    monthly_cost_lyd: float = Field(ge=0.0)
    exchange_rate_lyd_per_usd: float = Field(gt=0.0)
    pdf_renderer: str
