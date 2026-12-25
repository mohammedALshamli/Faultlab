"""Module 5: Real QA Engine — Isolated execution, per-test CPU/RAM/time, flaky detection."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import time
import tracemalloc
from pathlib import Path

from faultlab_engines.models import (
    EngineJobRequest,
    EvidenceKind,
    Finding,
    QaExecutionResult,
    QaRunRequest,
    ResourceUsage,
    RetestState,
    Severity,
    TestCaseMeasurement,
)

# Pytest plugin injected into a temp file to measure real per-test duration, CPU ms, and peak RAM.
_PYTEST_METER_PLUGIN = r"""
import json
import os
import time
import tracemalloc

_RECORDS = []
_STATE = {}


def pytest_runtest_setup(item):
    tracemalloc.start()
    _STATE[item.nodeid] = (time.perf_counter(), time.process_time())


def pytest_runtest_makereport(item, call):
    if call.when != "call":
        return
    started, cpu_started = _STATE.pop(item.nodeid, (time.perf_counter(), time.process_time()))
    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))
    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    excerpt = None
    if call.excinfo is not None:
        excerpt = f"{call.excinfo.typename}: {call.excinfo.value}"[:220]
    _RECORDS.append({
        "node_id": item.nodeid,
        "outcome": "failed" if call.excinfo is not None else "passed",
        "duration_ms": duration_ms,
        "cpu_ms": cpu_ms,
        "ram_peak_mb": round(max(0.05, peak / (1024 * 1024)), 3),
        "error_excerpt": excerpt,
    })


def pytest_sessionfinish(session, exitstatus):
    out_path = os.environ.get("FAULTLAB_QA_REPORT")
    if out_path:
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump(_RECORDS, fh)
"""


def _docker_available() -> bool:
    docker = shutil.which("docker")
    if not docker:
        return False
    try:
        proc = subprocess.run(
            [docker, "info", "--format", "{{.ServerVersion}}"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        return proc.returncode == 0
    except Exception:
        return False


def _run_pytest_invocation(
    target_dir: Path,
    plugin_dir: Path,
    report_file: Path,
    node_ids: list[str] | None,
    req: QaRunRequest,
    use_docker: bool,
) -> list[dict[str, object]]:
    if report_file.exists():
        report_file.unlink()

    pytest_args = ["-q", "-p", "faultlab_meter", "--no-header", "--tb=short"]
    if node_ids:
        pytest_args.extend(node_ids)

    if use_docker:
        cmd = [
            "docker",
            "run",
            "--rm",
            "--network=none",
            f"--memory={req.memory_limit_mb}m",
            f"--cpus={req.cpu_limit}",
            "--pids-limit=128",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges:true",
            "-v",
            f"{target_dir.resolve()}:/work",
            "-v",
            f"{plugin_dir.resolve()}:/meter",
            "-w",
            "/work",
            "-e",
            "PYTHONPATH=/meter",
            "-e",
            f"FAULTLAB_QA_REPORT=/meter/{report_file.name}",
            "python:3.12-slim",
            "python",
            "-m",
            "pytest",
            *pytest_args,
        ]
        env = None
    else:
        import os

        env = os.environ.copy()
        existing_pp = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = (
            f"{plugin_dir}{os.pathsep}{existing_pp}" if existing_pp else str(plugin_dir)
        )
        env["FAULTLAB_QA_REPORT"] = str(report_file)
        cmd = [sys.executable, "-m", "pytest", *pytest_args]

    subprocess.run(
        cmd,
        cwd=None if use_docker else str(target_dir),
        env=env,
        capture_output=True,
        text=True,
        timeout=req.timeout_secs,
        check=False,
    )

    if not report_file.exists():
        return []
    try:
        loaded = json.loads(report_file.read_text(encoding="utf-8"))
        return loaded if isinstance(loaded, list) else []
    except json.JSONDecodeError:
        return []


def run_qa_suite(req: QaRunRequest) -> QaExecutionResult:
    tracemalloc.start()
    started = time.perf_counter()
    cpu_started = time.process_time()

    target = Path(req.target_path)
    if not target.exists():
        raise FileNotFoundError(f"QA target path does not exist: {req.target_path}")

    use_docker = req.prefer_container and _docker_available()
    isolation_mode = (
        f"docker_container(mem={req.memory_limit_mb}m,cpu={req.cpu_limit},net=none)"
        if use_docker
        else f"isolated_subprocess_fallback(timeout={req.timeout_secs}s)"
    )

    with tempfile.TemporaryDirectory(prefix="faultlab_qa_meter_") as tmp_name:
        plugin_dir = Path(tmp_name)
        (plugin_dir / "faultlab_meter.py").write_text(_PYTEST_METER_PLUGIN, encoding="utf-8")
        report_file = plugin_dir / "report.json"

        initial_records = _run_pytest_invocation(
            target, plugin_dir, report_file, None, req, use_docker
        )
        # If docker image lacked pytest, transparently re-run in isolated subprocess
        if use_docker and not initial_records:
            use_docker = False
            isolation_mode = (
                f"isolated_subprocess_fallback(docker_missing_pytest,timeout={req.timeout_secs}s)"
            )
            initial_records = _run_pytest_invocation(
                target, plugin_dir, report_file, None, req, False
            )

        measurements: list[TestCaseMeasurement] = []
        for rec in initial_records:
            node_id = str(rec.get("node_id", "unknown"))
            first_outcome = str(rec.get("outcome", "error"))
            duration_ms = int(str(rec.get("duration_ms", 1)))
            cpu_ms = int(str(rec.get("cpu_ms", 0)))
            ram_peak_mb = float(str(rec.get("ram_peak_mb", 0.1)))
            excerpt = rec.get("error_excerpt")
            error_excerpt = str(excerpt) if excerpt is not None else None

            outcomes = [first_outcome]
            attempts = 1
            final_outcome = first_outcome

            if first_outcome == "failed" and req.reruns > 0:
                for _ in range(req.reruns):
                    attempts += 1
                    rerun_recs = _run_pytest_invocation(
                        target, plugin_dir, report_file, [node_id], req, use_docker
                    )
                    if rerun_recs:
                        rr = rerun_recs[0]
                        rr_outcome = str(rr.get("outcome", "failed"))
                        outcomes.append(rr_outcome)
                        duration_ms += int(str(rr.get("duration_ms", 1)))
                        cpu_ms += int(str(rr.get("cpu_ms", 0)))
                        ram_peak_mb = max(ram_peak_mb, float(str(rr.get("ram_peak_mb", 0.1))))
                        if rr_outcome == "passed":
                            final_outcome = "flaky"
                            break
                    else:
                        outcomes.append("error")

            measurements.append(
                TestCaseMeasurement(
                    node_id=node_id,
                    outcome=final_outcome,
                    duration_ms=duration_ms,
                    cpu_ms=cpu_ms,
                    ram_peak_mb=round(ram_peak_mb, 3),
                    attempts=attempts,
                    rerun_outcomes=outcomes,
                    error_excerpt=error_excerpt,
                )
            )

    passed = sum(1 for m in measurements if m.outcome == "passed")
    flaky_count = sum(1 for m in measurements if m.outcome == "flaky")
    failed = sum(1 for m in measurements if m.outcome in {"failed", "error"})

    findings: list[Finding] = []
    for idx, m in enumerate(measurements, start=1):
        if m.outcome == "flaky":
            findings.append(
                Finding(
                    id=f"FL-QA-FLAKY-{idx:02d}",
                    domain="QA_RELIABILITY",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.MEASURED,
                    measured_evidence=(
                        f"Flaky test `{m.node_id}`: outcomes={m.rerun_outcomes} across "
                        f"{m.attempts} attempts ({m.duration_ms}ms, {m.cpu_ms}ms CPU, "
                        f"{m.ram_peak_mb}MB peak RAM) in {isolation_mode}."
                    ),
                    fix_en=(
                        f"Eliminate nondeterminism (shared state, race, clock/temp file) in "
                        f"`{m.node_id}` so it passes deterministically on attempt 1."
                    ),
                    fix_ar=(
                        f"أزل عدم الحتمية (الحالة المشتركة أو التوقيت) من الاختبار `{m.node_id}` "
                        "ليعمل بثبات من المحاولة الأولى."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        elif m.outcome in {"failed", "error"}:
            findings.append(
                Finding(
                    id=f"FL-QA-FAIL-{idx:02d}",
                    domain="QA_EXECUTION",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.MEASURED,
                    measured_evidence=(
                        f"Test `{m.node_id}` failed consistently ({m.rerun_outcomes}, "
                        f"{m.duration_ms}ms, {m.ram_peak_mb}MB RAM): {m.error_excerpt or 'failed'}"
                    ),
                    fix_en=f"Fix failing test assertion/bug in `{m.node_id}` before deployment.",
                    fix_ar=f"أصلح فشل الاختبار `{m.node_id}` قبل النشر.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        elif m.ram_peak_mb > 150.0 or m.duration_ms > 5000:
            findings.append(
                Finding(
                    id=f"FL-QA-RESOURCE-{idx:02d}",
                    domain="MINIMAL_COST",
                    severity=Severity.MEDIUM,
                    evidence_kind=EvidenceKind.MEASURED,
                    measured_evidence=(
                        f"Resource-heavy test `{m.node_id}` consumed {m.ram_peak_mb}MB RAM "
                        f"and {m.duration_ms}ms ({m.cpu_ms}ms CPU)."
                    ),
                    fix_en="Optimize memory allocations or fixture reuse to keep VPS RAM minimal.",
                    fix_ar="حسّن استهلاك الذاكرة داخل الاختبار لتقليل متطلبات خادم VPS.",
                    estimated_cost_usd=2.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    total_duration = max(1, int((time.perf_counter() - started) * 1000))
    total_cpu = max(0, int((time.process_time() - cpu_started) * 1000))
    peak_ram = max(
        round(max(0.1, peak_bytes / (1024 * 1024)), 3),
        max((m.ram_peak_mb for m in measurements), default=0.1),
    )

    return QaExecutionResult(
        isolation_mode=isolation_mode,
        total_tests=len(measurements),
        passed=passed,
        failed=failed,
        flaky_count=flaky_count,
        per_test=measurements,
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=total_cpu,
            ram_peak_mb=peak_ram,
            duration_ms=total_duration,
            estimated_cost_usd=0.0,
        ),
    )


def run_qa_scaffold(req: EngineJobRequest) -> list[Finding]:
    if Path(req.target_ref).exists():
        return run_qa_suite(QaRunRequest(target_path=req.target_ref)).findings
    return []
