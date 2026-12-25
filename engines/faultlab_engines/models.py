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


class RetestState(StrEnum):
    NOT_RETESTED = "NOT_RETESTED"
    PASSED_RETEST = "PASSED_RETEST"
    STILL_FAILING = "STILL_FAILING"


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


class IntakeRequest(BaseModel):
    repo_url: str
    branch: str = "main"
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None
    locale: str = "en"


class StackProfile(BaseModel):
    languages: list[str]
    has_dockerfile: bool
    has_ci: bool
    lowest_cost_tier: str
    estimated_monthly_usd: float = Field(ge=0.0)


class IntakeAnalysisResult(BaseModel):
    stack: StackProfile
    findings: list[Finding]
    resource_usage: ResourceUsage


class RetestFindingRequest(BaseModel):
    finding_id: str
    dockerfile_content: str | None = None
    ci_workflow_content: str | None = None


class RetestFindingResponse(BaseModel):
    finding_id: str
    retest_state: RetestState
    measured_evidence: str
    resource_usage: ResourceUsage
