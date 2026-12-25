"""Analysis engine: GitHub pinned-commit intake, stack detection, Docker/CI, Security & QA."""

from __future__ import annotations

import json
import re
import time
import tracemalloc
from datetime import UTC, datetime

from faultlab_engines.docker_ci import validate_docker_and_ci
from faultlab_engines.intake import (
    ClonedRepoInspection,
    clone_pinned_repository,
    detect_stack_from_files,
    inspect_cloned_directory,
)
from faultlab_engines.models import (
    DockerBuildMetrics,
    DockerValidationRequest,
    EngineJobRequest,
    EvidenceKind,
    Finding,
    IntakeAnalysisResult,
    IntakeRequest,
    QaExecutionResult,
    QaRunRequest,
    ResourceUsage,
    RetestFindingRequest,
    RetestFindingResponse,
    RetestState,
    SbomSummary,
    SecurityScanRequest,
    Severity,
    StackProfile,
    TimelineEvent,
)
from faultlab_engines.qa import run_qa_suite
from faultlab_engines.security import run_security_scan

_FROM_RE = re.compile(r"^\s*FROM\s+([^\s]+)", re.IGNORECASE)
_USER_RE = re.compile(r"^\s*USER\s+([^\s]+)", re.IGNORECASE)
_HEALTH_RE = re.compile(r"^\s*HEALTHCHECK\b", re.IGNORECASE)
_USES_RE = re.compile(r"uses:\s*([^\s#]+)")
_TEST_CMD_RE = re.compile(
    r"\b(pytest|cargo\s+test|go\s+test|playwright|jest|vitest|unittest|rspec|npm\s+test)\b",
    re.IGNORECASE,
)


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _inspect_dockerfile(dockerfile: str) -> list[Finding]:
    findings: list[Finding] = []
    stripped = dockerfile.strip()
    if not stripped:
        findings.append(
            Finding(
                id="FL-DOCKER-MISSING",
                domain="DOCKER_VALIDATION",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="No Dockerfile content supplied for reproducible build.",
                fix_en="Add a multi-stage, non-root Dockerfile with pinned minimal base.",
                fix_ar="أضف ملف Dockerfile متعدد المراحل بمستخدم غير جذري وصورة أساسية مصغّرة.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
        return findings

    lines = stripped.splitlines()
    from_images: list[tuple[int, str]] = []
    non_root_users: list[str] = []
    has_healthcheck = False

    for idx, line in enumerate(lines, start=1):
        if line.lstrip().startswith("#"):
            continue
        if m := _FROM_RE.match(line):
            from_images.append((idx, m.group(1)))
        if m := _USER_RE.match(line):
            user_val = m.group(1).strip()
            if user_val.lower() not in {"root", "0", "0:0"}:
                non_root_users.append(user_val)
        if _HEALTH_RE.match(line):
            has_healthcheck = True

    if not non_root_users:
        findings.append(
            Finding(
                id="FL-DOCKER-ROOT-USER",
                domain="DOCKER_SECURITY",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"Inspected {len(lines)} Dockerfile lines; 0 non-root USER directives found."
                ),
                fix_en="Add a dedicated non-root user (`USER 65534:65534` or `USER appuser`).",
                fix_ar="أضف مستخدماً غير جذري مثل `USER 65534:65534` أو `USER appuser`.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    latest_hits = [f"L{ln}:{img}" for ln, img in from_images if img.lower().endswith(":latest")]
    if latest_hits:
        findings.append(
            Finding(
                id="FL-DOCKER-LATEST-TAG",
                domain="SUPPLY_CHAIN",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"Mutable `:latest` image tags detected at {', '.join(latest_hits)}."
                ),
                fix_en="Pin base images to explicit versions or immutable `@sha256` digests.",
                fix_ar="ثبّت الصور الأساسية برقم إصدار صريح أو بصمة `@sha256` ثابتة.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    final_img = from_images[-1][1].lower() if from_images else ""
    is_minimal = any(
        token in final_img for token in ("scratch", "alpine", "slim", "distroless", "chiseled")
    )
    if final_img and not is_minimal:
        findings.append(
            Finding(
                id="FL-DOCKER-HEAVY-BASE",
                domain="MINIMAL_COST",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.PREDICTED,
                measured_evidence=(
                    f"Runtime stage uses full base image `{final_img}` (~400-900 MB overhead)."
                ),
                fix_en="Use `scratch`, `alpine`, or `-slim` in runtime stage to cut VPS cost.",
                fix_ar="استبدل صورة التشغيل بـ `scratch` أو `alpine` أو `-slim` لخفض تكلفة VPS.",
                estimated_cost_usd=4.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    if not has_healthcheck and final_img != "scratch":
        findings.append(
            Finding(
                id="FL-DOCKER-NO-HEALTHCHECK",
                domain="RELIABILITY",
                severity=Severity.LOW,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="No HEALTHCHECK instruction found in runtime container image.",
                fix_en="Add `HEALTHCHECK` probing `/health/live` for automatic hang recovery.",
                fix_ar="أضف تعليمة `HEALTHCHECK` لفحص `/health/live` للتعافي التلقائي.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    return findings


def _inspect_ci(ci_yaml: str) -> list[Finding]:
    findings: list[Finding] = []
    stripped = ci_yaml.strip()
    if not stripped:
        findings.append(
            Finding(
                id="FL-CI-MISSING",
                domain="CI_VALIDATION",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="No CI workflow supplied (`.github/workflows/ci.yml`).",
                fix_en="Add CI running lint, typecheck, unit tests, and E2E before merge.",
                fix_ar="أضف خط CI آلي يشغّل الفحص الثابت واختبارات الوحدة والـ E2E قبل الدمج.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
        return findings

    if not _TEST_CMD_RE.search(stripped):
        line_count = len(stripped.splitlines())
        findings.append(
            Finding(
                id="FL-CI-NO-TESTS",
                domain="CI_VALIDATION",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Parsed {line_count} CI lines; no test command detected.",
                fix_en="Add automated tests (`cargo test`, `pytest`, or `playwright`) in CI.",
                fix_ar="أضف اختبارات آلية (`cargo test` أو `pytest` أو `playwright`) في CI.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    floating_actions = [
        m.group(1)
        for m in _USES_RE.finditer(stripped)
        if m.group(1).endswith(("@main", "@master", "@latest"))
    ]
    if floating_actions:
        findings.append(
            Finding(
                id="FL-CI-UNPINNED-ACTIONS",
                domain="SUPPLY_CHAIN",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Floating CI actions detected: {', '.join(floating_actions)}.",
                fix_en="Pin GitHub Actions to explicit release tags or full commit SHAs.",
                fix_ar="ثبّت إضافات GitHub Actions بإصدار صريح أو بصمة commit كاملة.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    return findings


def analyze_intake(req: IntakeRequest) -> IntakeAnalysisResult:
    tracemalloc.start()
    started = time.perf_counter()
    cpu_started = time.process_time()

    timeline: list[TimelineEvent] = []
    seq = 0

    def add_event(
        stage: str,
        node_id: str,
        from_actor: str,
        to_actor: str,
        action: str,
        status: str,
        evidence_kind: EvidenceKind,
        detail: str,
        latency_ms: int,
        payload: dict[str, object] | None = None,
    ) -> None:
        nonlocal seq
        seq += 1
        timeline.append(
            TimelineEvent(
                seq=seq,
                timestamp=_now_iso(),
                stage=stage,
                node_id=node_id,
                from_actor=from_actor,
                to_actor=to_actor,
                action=action,
                status=status,
                evidence_kind=evidence_kind,
                detail=detail,
                latency_ms=max(1, latency_ms),
                payload_json=json.dumps(payload or {}),
            )
        )

    cloned: ClonedRepoInspection | None = None
    try:
        if req.clone_repo:
            clone_start = time.perf_counter()
            tmp_dir, repo_root, resolved_sha = clone_pinned_repository(
                req.repo_url,
                branch=req.branch,
                commit_sha=req.commit_sha,
            )
            clone_ms = max(1, int((time.perf_counter() - clone_start) * 1000))
            cloned = inspect_cloned_directory(
                repo_root,
                req.repo_url,
                resolved_sha,
                tmp_dir,
                clone_ms,
                dockerfile_override=req.dockerfile_content,
                ci_override=req.ci_workflow_content,
                terraform_override=req.terraform_content,
            )
            dockerfile = cloned.dockerfile_content
            ci_yaml = cloned.ci_workflow_content
            terraform = cloned.terraform_content
            files = {**cloned.files, **req.extra_files}
            languages = cloned.languages
            frameworks = cloned.frameworks
            databases = cloned.databases
            has_dockerfile = cloned.has_dockerfile
            has_docker_compose = cloned.has_docker_compose
            has_ci = cloned.has_ci
            has_terraform = cloned.has_terraform
            commit_sha: str | None = cloned.commit_sha
            source_mode = "git_clone_pinned"
            detected_files = cloned.detected_files

            add_event(
                "git_clone",
                "git_intake",
                "Control Plane",
                "Git Intake",
                f"CLONE {req.branch}@{resolved_sha[:10]}",
                "ok",
                EvidenceKind.MEASURED,
                f"Cloned {req.repo_url} pinned to {resolved_sha} ({len(detected_files)} files).",
                clone_ms,
                {"commit_sha": resolved_sha, "languages": languages, "databases": databases},
            )
        else:
            dockerfile = req.dockerfile_content or ""
            ci_yaml = req.ci_workflow_content or ""
            terraform = req.terraform_content or ""
            files = dict(req.extra_files)
            if dockerfile.strip():
                files.setdefault("Dockerfile", dockerfile)
            if ci_yaml.strip():
                files.setdefault(".github/workflows/ci.yml", ci_yaml)
            if terraform.strip():
                files.setdefault("main.tf", terraform)
            (
                languages,
                frameworks,
                databases,
                has_dockerfile,
                has_docker_compose,
                has_ci,
                has_terraform,
            ) = detect_stack_from_files(req.repo_url, files, dockerfile, ci_yaml, terraform)
            commit_sha = req.commit_sha
            source_mode = "inline_manifest"
            detected_files = sorted(files.keys())

            add_event(
                "stack_discovery",
                "git_intake",
                "Control Plane",
                "Stack Analyzer",
                "DETECT stack",
                "ok",
                EvidenceKind.STATIC_ANALYSIS,
                f"Detected languages={languages}, databases={databases} from inline manifests.",
                2,
                {"languages": languages, "frameworks": frameworks, "databases": databases},
            )

        # Static Docker & CI Validation
        docker_start = time.perf_counter()
        static_findings = [*_inspect_dockerfile(dockerfile), *_inspect_ci(ci_yaml)]
        docker_metrics: DockerBuildMetrics | None = None
        if req.run_docker_build and cloned is not None and cloned.repo_root is not None:
            docker_res = validate_docker_and_ci(
                DockerValidationRequest(
                    context_path=str(cloned.repo_root),
                    dockerfile_content=dockerfile,
                    ci_workflow_content=ci_yaml,
                    execute_live_build=True,
                ),
                static_findings=static_findings,
            )
            findings = list(docker_res.findings)
            docker_metrics = docker_res.metrics
        else:
            findings = list(static_findings)
        docker_ms = max(1, int((time.perf_counter() - docker_start) * 1000))
        add_event(
            "docker_ci_validation",
            "docker_validator",
            "Stack Analyzer",
            "Docker/CI Validator",
            "VALIDATE Dockerfile & CI",
            "warn" if findings else "ok",
            EvidenceKind.MEASURED
            if (docker_metrics and docker_metrics.executed_live)
            else EvidenceKind.STATIC_ANALYSIS,
            f"Docker/CI checks produced {len(findings)} findings.",
            docker_ms,
            {"finding_ids": [f.id for f in findings]},
        )

        # Security Engine (secrets + CVEs + Checkov/Terraform IaC + CycloneDX SBOM)
        sbom: SbomSummary | None = None
        if req.run_security:
            sec_res = run_security_scan(
                SecurityScanRequest(
                    target_path=str(cloned.repo_root)
                    if (cloned is not None and cloned.repo_root is not None)
                    else None,
                    dockerfile_content=dockerfile or None,
                    terraform_content=terraform or None,
                    files=files,
                    locale=req.locale,
                )
            )
            sbom = sec_res.sbom
            existing_ids = {f.id for f in findings}
            for sf in sec_res.findings:
                if sf.id not in existing_ids:
                    existing_ids.add(sf.id)
                    findings.append(sf)
            add_event(
                "security_scan",
                "security_engine",
                "Docker/CI Validator",
                "Security Engine",
                "SCAN secrets/CVEs/IaC/SBOM",
                "warn" if sec_res.findings else "ok",
                EvidenceKind.STATIC_ANALYSIS,
                (
                    f"Secrets={sec_res.secrets_found}, CVEs={sec_res.cves_found}, "
                    f"IaC={sec_res.iac_issues_found}, SBOM={sbom.component_count} components."
                ),
                sec_res.resource_usage.duration_ms,
                {
                    "scanner_modes": sec_res.scanner_modes,
                    "sbom_components": sbom.component_count,
                },
            )

        # QA Engine (optional isolated test run on cloned repo)
        qa_result: QaExecutionResult | None = None
        if req.run_qa and cloned is not None and cloned.repo_root is not None:
            qa_result = run_qa_suite(QaRunRequest(target_path=str(cloned.repo_root)))
            findings.extend(qa_result.findings)
            add_event(
                "qa_execution",
                "qa_runner",
                "Security Engine",
                "QA Isolated Runner",
                "RUN pytest + flaky reruns",
                "warn" if (qa_result.failed or qa_result.flaky_count) else "ok",
                EvidenceKind.MEASURED,
                (
                    f"Executed {qa_result.total_tests} tests ({qa_result.passed} passed, "
                    f"{qa_result.failed} failed, {qa_result.flaky_count} flaky) via "
                    f"{qa_result.isolation_mode}."
                ),
                qa_result.resource_usage.duration_ms,
                {"isolation_mode": qa_result.isolation_mode, "flaky": qa_result.flaky_count},
            )

        has_heavy_waste = any(f.id == "FL-DOCKER-HEAVY-BASE" for f in findings)
        has_db = bool(databases) and any(d != "SQLite" for d in databases)
        if languages == ["Rust"] and not has_heavy_waste and not has_db:
            tier = "1 vCPU / 512 MB RAM Linux VPS (Minimal Rust footprint)"
            monthly_usd = 4.0
        elif has_heavy_waste and has_db:
            tier = "2 vCPU / 4 GB RAM Linux VPS (Heavy base + external DB overhead)"
            monthly_usd = 14.0
        elif has_heavy_waste:
            tier = "2 vCPU / 2 GB RAM Linux VPS (Oversized due to heavy base image)"
            monthly_usd = 10.0
        elif has_db:
            tier = "2 vCPU / 2 GB RAM Linux VPS (App + Database co-located)"
            monthly_usd = 8.0
        else:
            tier = "1 vCPU / 1 GB RAM Linux VPS (Minimal container footprint)"
            monthly_usd = 6.0

        _, peak_bytes = tracemalloc.get_traced_memory()
        tracemalloc.stop()
        duration_ms = max(1, int((time.perf_counter() - started) * 1000))
        cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))

        add_event(
            "assurance_summary",
            "report_engine",
            "QA/Security",
            "Assurance Store",
            "PERSIST run & cost sizing",
            "ok",
            EvidenceKind.MEASURED,
            f"Completed with {len(findings)} findings; minimal VPS tier ${monthly_usd:.2f}/mo.",
            duration_ms,
            {"findings_total": len(findings), "monthly_usd": monthly_usd},
        )

        return IntakeAnalysisResult(
            stack=StackProfile(
                languages=languages,
                frameworks=frameworks,
                databases=databases,
                has_dockerfile=has_dockerfile,
                has_docker_compose=has_docker_compose,
                has_ci=has_ci,
                has_terraform=has_terraform,
                commit_sha=commit_sha,
                source_mode=source_mode,
                detected_files=detected_files,
                lowest_cost_tier=tier,
                estimated_monthly_usd=monthly_usd,
            ),
            findings=findings,
            resource_usage=ResourceUsage(
                cpu_ms=cpu_ms,
                ram_peak_mb=round(max(0.1, peak_bytes / (1024 * 1024)), 3),
                duration_ms=duration_ms,
                estimated_cost_usd=0.0,
            ),
            sbom=sbom,
            qa_result=qa_result,
            docker_metrics=docker_metrics,
            timeline=timeline,
        )
    finally:
        if cloned is not None:
            cloned.cleanup()


def retest_finding(req: RetestFindingRequest) -> RetestFindingResponse:
    result = analyze_intake(
        IntakeRequest(
            repo_url="https://github.com/retest/local",
            branch="main",
            dockerfile_content=req.dockerfile_content,
            ci_workflow_content=req.ci_workflow_content,
            terraform_content=req.terraform_content,
            extra_files=req.extra_files,
            run_security=True,
        )
    )
    still_present = next((f for f in result.findings if f.id == req.finding_id), None)
    if still_present is None:
        ms = result.resource_usage.duration_ms
        return RetestFindingResponse(
            finding_id=req.finding_id,
            retest_state=RetestState.PASSED_RETEST,
            measured_evidence=f"Re-ran analyzer in {ms}ms; `{req.finding_id}` no longer triggered.",
            resource_usage=result.resource_usage,
        )
    return RetestFindingResponse(
        finding_id=req.finding_id,
        retest_state=RetestState.STILL_FAILING,
        measured_evidence=still_present.measured_evidence,
        resource_usage=result.resource_usage,
    )


def run_analysis_scaffold(req: EngineJobRequest) -> list[Finding]:
    return analyze_intake(IntakeRequest(repo_url=req.target_ref, locale=req.locale)).findings
