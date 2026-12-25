import time
from datetime import UTC, datetime

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response

from faultlab_engines.analysis import analyze_intake, retest_finding, run_analysis_scaffold
from faultlab_engines.cloud_emulation import (
    CloudEmulationRequest,
    get_aws_service_fidelity,
    get_vendor_inventory,
    run_cloud_emulation,
)
from faultlab_engines.deploy_intel import (
    BackupAdvisorRequest,
    BackupAdvisorResult,
    DokployPlanRequest,
    DokployPlanResult,
    FirebaseNotificationRequest,
    FirebaseNotificationResult,
    FreeHostingRequest,
    FreeHostingResult,
    advise_backups,
    advise_free_hosting,
    plan_dokploy_deploy,
    validate_firebase_notification,
)
from faultlab_engines.docker_ci import validate_docker_and_ci
from faultlab_engines.fault_injection import (
    FaultDefinition,
    FaultInjectionResult,
    FaultInjectRequest,
    inject_fault,
    list_fault_catalog,
)
from faultlab_engines.load_failure import (
    LoadRampRequest,
    LoadRampResult,
    RecoveryTestRequest,
    RecoveryTestResult,
    ScaleLabRequest,
    ScaleLabResult,
    TimingWaterfallRequest,
    TimingWaterfallResult,
    measure_request_waterfall,
    run_load_ramp,
    run_recovery_test,
    simulate_scale_progression,
)
from faultlab_engines.migration import (
    VmwareMigrationRequest,
    VmwareMigrationResult,
    assess_vmware_migration,
)
from faultlab_engines.models import (
    AssuranceReport,
    AssuranceReportRequest,
    CloudEmulationRun,
    DockerValidationRequest,
    DockerValidationResult,
    EngineJobRequest,
    EngineJobResponse,
    EngineKind,
    Finding,
    IntakeAnalysisResult,
    IntakeRequest,
    QaExecutionResult,
    QaRunRequest,
    ResourceUsage,
    RetestFindingRequest,
    RetestFindingResponse,
    SecurityScanRequest,
    SecurityScanResult,
    ServiceFidelityScore,
)
from faultlab_engines.qa import run_qa_scaffold, run_qa_suite
from faultlab_engines.reports import (
    build_assurance_report,
    render_report_pdf,
    run_reports_scaffold,
)
from faultlab_engines.repurposed_device import (
    DeviceAssessmentResult,
    DeviceHardwareSpecs,
    QrPairRenderRequest,
    QrPairRenderResult,
    assess_device,
    probe_local_host,
    render_pairing_qr,
)
from faultlab_engines.security import run_security_scaffold, run_security_scan
from faultlab_engines.specialist_security import (
    SpecialistSecurityRequest,
    SpecialistSecurityResult,
    run_specialist_security_audit,
)
from faultlab_engines.vps_cost import (
    CiCostGateRequest,
    CiCostGateResult,
    VpsSizingRequest,
    VpsSizingResult,
    calculate_vps_sizing,
    evaluate_ci_cost_gate,
)

app = FastAPI(title="FaultLab Python Engines", version="1.0.0")


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "faultlab-engines",
        "version": "1.0.0",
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
        status="completed",
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=24.0,
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )


# --- Day 1 Core Path ---
@app.post("/v1/analysis/intake", response_model=IntakeAnalysisResult)
def run_intake_analysis(req: IntakeRequest) -> IntakeAnalysisResult:
    try:
        return analyze_intake(req)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/analysis/retest", response_model=RetestFindingResponse)
def run_finding_retest(req: RetestFindingRequest) -> RetestFindingResponse:
    return retest_finding(req)


@app.post("/v1/security/scan", response_model=SecurityScanResult)
def execute_security_scan(req: SecurityScanRequest) -> SecurityScanResult:
    return run_security_scan(req)


@app.post("/v1/qa/run", response_model=QaExecutionResult)
def execute_qa_run(req: QaRunRequest) -> QaExecutionResult:
    try:
        return run_qa_suite(req)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/v1/docker/validate", response_model=DockerValidationResult)
def execute_docker_validation(req: DockerValidationRequest) -> DockerValidationResult:
    return validate_docker_and_ci(req)


@app.post("/v1/reports/generate", response_model=AssuranceReport)
def generate_assurance_report(req: AssuranceReportRequest) -> AssuranceReport:
    return build_assurance_report(req)


@app.post("/v1/reports/pdf")
def generate_assurance_report_pdf(req: AssuranceReportRequest) -> Response:
    pdf_bytes, renderer = render_report_pdf(req)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"X-FaultLab-PDF-Renderer": renderer},
    )


# --- Day 2 Module 9: Load, Failure, Waterfall & Scale Lab ---
@app.post("/v1/load/ramp", response_model=LoadRampResult)
def execute_load_ramp(req: LoadRampRequest) -> LoadRampResult:
    return run_load_ramp(req)


@app.post("/v1/load/waterfall", response_model=TimingWaterfallResult)
def execute_timing_waterfall(req: TimingWaterfallRequest) -> TimingWaterfallResult:
    try:
        return measure_request_waterfall(req)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/v1/load/recovery", response_model=RecoveryTestResult)
def execute_recovery_test(req: RecoveryTestRequest) -> RecoveryTestResult:
    return run_recovery_test(req)


@app.post("/v1/scale/simulate", response_model=ScaleLabResult)
def execute_scale_simulation(req: ScaleLabRequest) -> ScaleLabResult:
    return simulate_scale_progression(req)


# --- Day 2 Module 11: VPS Sizing & Minimal-Cost ---
@app.post("/v1/cost/vps-sizing", response_model=VpsSizingResult)
def execute_vps_sizing(req: VpsSizingRequest) -> VpsSizingResult:
    return calculate_vps_sizing(req)


@app.post("/v1/cost/gate", response_model=CiCostGateResult)
def execute_cost_gate(req: CiCostGateRequest) -> CiCostGateResult:
    return evaluate_ci_cost_gate(req)


# --- Day 2 Module 12: Deployment Intelligence ---
@app.post("/v1/deploy/free-hosting", response_model=FreeHostingResult)
def execute_free_hosting_advisor(req: FreeHostingRequest) -> FreeHostingResult:
    return advise_free_hosting(req)


@app.post("/v1/deploy/dokploy/plan", response_model=DokployPlanResult)
def execute_dokploy_plan(req: DokployPlanRequest) -> DokployPlanResult:
    return plan_dokploy_deploy(req)


@app.post("/v1/deploy/backup-advisor", response_model=BackupAdvisorResult)
def execute_backup_advisor(req: BackupAdvisorRequest) -> BackupAdvisorResult:
    return advise_backups(req)


@app.post("/v1/deploy/firebase-lab", response_model=FirebaseNotificationResult)
def execute_firebase_lab(req: FirebaseNotificationRequest) -> FirebaseNotificationResult:
    return validate_firebase_notification(req)


# --- Day 2 Module 13: Specialist Security & NISSA/CBL ---
@app.post("/v1/security/specialist", response_model=SpecialistSecurityResult)
def execute_specialist_security(req: SpecialistSecurityRequest) -> SpecialistSecurityResult:
    return run_specialist_security_audit(req)


# --- Day 2 Module 14: VMware -> Proxmox/ZStack Migration ---
@app.post("/v1/migration/vmware", response_model=VmwareMigrationResult)
def execute_vmware_migration(req: VmwareMigrationRequest) -> VmwareMigrationResult:
    return assess_vmware_migration(req)


# --- Day 2 Module 15: Visual Fault Injection ---
@app.get("/v1/faults/catalog", response_model=list[FaultDefinition])
def get_fault_catalog() -> list[FaultDefinition]:
    return list_fault_catalog()


@app.post("/v1/faults/inject", response_model=FaultInjectionResult)
def execute_fault_injection(req: FaultInjectRequest) -> FaultInjectionResult:
    try:
        return inject_fault(req)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# --- Day 2 Module 16: Repurposed Device Server ---
@app.get("/v1/devices/local-probe", response_model=DeviceHardwareSpecs)
def get_local_host_probe() -> DeviceHardwareSpecs:
    return probe_local_host()


@app.post("/v1/devices/assess", response_model=DeviceAssessmentResult)
def execute_device_assessment(spec: DeviceHardwareSpecs) -> DeviceAssessmentResult:
    return assess_device(spec)


@app.post("/v1/devices/pair/qr", response_model=QrPairRenderResult)
def execute_pair_qr(req: QrPairRenderRequest) -> QrPairRenderResult:
    return render_pairing_qr(req)


# --- Modules 13b & 13d: AWS Local Emulation (aws/aws-emulator) & Floci Multi-Cloud ---
@app.get("/v1/emulators/vendors")
def list_vendored_emulators() -> dict[str, object]:
    return get_vendor_inventory()


@app.get("/v1/emulators/aws/fidelity", response_model=list[ServiceFidelityScore])
def query_aws_fidelity(services: str = "s3,lambda,dynamodb") -> list[ServiceFidelityScore]:
    parsed = [s.strip() for s in services.split(",") if s.strip()]
    return get_aws_service_fidelity(parsed or ["s3", "lambda", "dynamodb"])


@app.post("/v1/emulators/run", response_model=CloudEmulationRun)
def execute_cloud_emulation(req: CloudEmulationRequest) -> CloudEmulationRun:
    try:
        return run_cloud_emulation(req)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
