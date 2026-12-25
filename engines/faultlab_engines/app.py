import time
from datetime import UTC, datetime

from fastapi import FastAPI

from faultlab_engines.analysis import analyze_intake, retest_finding, run_analysis_scaffold
from faultlab_engines.models import (
    EngineJobRequest,
    EngineJobResponse,
    EngineKind,
    Finding,
    IntakeAnalysisResult,
    IntakeRequest,
    ResourceUsage,
    RetestFindingRequest,
    RetestFindingResponse,
)
from faultlab_engines.qa import run_qa_scaffold
from faultlab_engines.reports import run_reports_scaffold
from faultlab_engines.security import run_security_scaffold

app = FastAPI(title="FaultLab Python Engines", version="0.1.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "faultlab-engines",
        "version": "0.1.0",
        "timestamp": datetime.now(UTC).isoformat(),
    }


@app.post("/v1/jobs/execute", response_model=EngineJobResponse)
def execute_job(req: EngineJobRequest) -> EngineJobResponse:
    started = time.perf_counter()
    cpu_started = time.process_time()

    findings: list[Finding]
    if req.engine == EngineKind.QA:
        findings = run_qa_scaffold(req)
    elif req.engine == EngineKind.SECURITY:
        findings = run_security_scaffold(req)
    elif req.engine == EngineKind.ANALYSIS:
        findings = run_analysis_scaffold(req)
    else:
        findings = run_reports_scaffold(req)

    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))

    return EngineJobResponse(
        job_id=req.job_id,
        engine=req.engine,
        status="scaffold_ok",
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=24.0,
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )


@app.post("/v1/analysis/intake", response_model=IntakeAnalysisResult)
def run_intake_analysis(req: IntakeRequest) -> IntakeAnalysisResult:
    return analyze_intake(req)


@app.post("/v1/analysis/retest", response_model=RetestFindingResponse)
def run_finding_retest(req: RetestFindingRequest) -> RetestFindingResponse:
    return retest_finding(req)
