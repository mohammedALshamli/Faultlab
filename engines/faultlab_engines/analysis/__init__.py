"""Analysis engine: real GitHub intake, Dockerfile/CI validation, and minimal-cost VPS sizing."""

import re
import time
import tracemalloc

from faultlab_engines.models import (
    EngineJobRequest,
    EvidenceKind,
    Finding,
    IntakeAnalysisResult,
    IntakeRequest,
    ResourceUsage,
    RetestFindingRequest,
    RetestFindingResponse,
    RetestState,
    Severity,
    StackProfile,
)

_FROM_RE = re.compile(r"^\s*FROM\s+([^\s]+)", re.IGNORECASE)
_USER_RE = re.compile(r"^\s*USER\s+([^\s]+)", re.IGNORECASE)
_HEALTH_RE = re.compile(r"^\s*HEALTHCHECK\b", re.IGNORECASE)
_USES_RE = re.compile(r"uses:\s*([^\s#]+)")
_TEST_CMD_RE = re.compile(
    r"\b(pytest|cargo\s+test|go\s+test|playwright|jest|vitest|unittest|rspec)\b",
    re.IGNORECASE,
)


def _detect_languages(repo_url: str, dockerfile: str, ci_yaml: str) -> list[str]:
    combined = f"{repo_url}\n{dockerfile}\n{ci_yaml}".lower()
    langs: list[str] = []
    if "rust" in combined or "cargo" in combined:
        langs.append("Rust")
    if "python" in combined or "pytest" in combined or "pip " in combined:
        langs.append("Python")
    if "node" in combined or "npm " in combined:
        langs.append("Node.js")
    if "golang" in combined or re.search(r"\bgo\s+build\b", combined):
        langs.append("Go")
    if not langs:
        langs.append("Generic Container")
    return langs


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

    dockerfile = req.dockerfile_content or ""
    ci_yaml = req.ci_workflow_content or ""

    languages = _detect_languages(req.repo_url, dockerfile, ci_yaml)
    findings = [*_inspect_dockerfile(dockerfile), *_inspect_ci(ci_yaml)]

    has_heavy_waste = any(f.id == "FL-DOCKER-HEAVY-BASE" for f in findings)
    if languages == ["Rust"] and not has_heavy_waste:
        tier = "1 vCPU / 512 MB RAM Linux VPS (Minimal Rust footprint)"
        monthly_usd = 4.0
    elif has_heavy_waste:
        tier = "2 vCPU / 2 GB RAM Linux VPS (Oversized due to heavy base image)"
        monthly_usd = 10.0
    else:
        tier = "1 vCPU / 1 GB RAM Linux VPS (Minimal container footprint)"
        monthly_usd = 6.0

    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))

    return IntakeAnalysisResult(
        stack=StackProfile(
            languages=languages,
            has_dockerfile=bool(dockerfile.strip()),
            has_ci=bool(ci_yaml.strip()),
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
    )


def retest_finding(req: RetestFindingRequest) -> RetestFindingResponse:
    result = analyze_intake(
        IntakeRequest(
            repo_url="https://github.com/retest/local",
            branch="main",
            dockerfile_content=req.dockerfile_content,
            ci_workflow_content=req.ci_workflow_content,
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
