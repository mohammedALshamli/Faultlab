"""Module 6: Real Docker & CI Validation Engine — build, run, health check, resource metering."""

from __future__ import annotations

import re
import shutil
import subprocess
import time
import tracemalloc
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from faultlab_engines.models import (
    DockerBuildMetrics,
    DockerValidationRequest,
    DockerValidationResult,
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    Severity,
)


def _docker_daemon_ready() -> bool:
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


def _parse_mem_mb(raw: str) -> float | None:
    part = raw.split("/", 1)[0].strip()
    m = re.match(r"([0-9.]+)\s*(KiB|MiB|GiB|kB|MB|GB|B)", part, re.IGNORECASE)
    if not m:
        return None
    val = float(m.group(1))
    unit = m.group(2).lower()
    if unit in {"b"}:
        return round(val / (1024 * 1024), 3)
    if unit in {"kib", "kb"}:
        return round(val / 1024, 3)
    if unit in {"mib", "mb"}:
        return round(val, 2)
    if unit in {"gib", "gb"}:
        return round(val * 1024, 2)
    return None


def validate_docker_and_ci(
    req: DockerValidationRequest,
    static_findings: list[Finding] | None = None,
) -> DockerValidationResult:
    tracemalloc.start()
    started = time.perf_counter()
    cpu_started = time.process_time()

    findings: list[Finding] = list(static_findings or [])
    metrics = DockerBuildMetrics(executed_live=False, reason="static_validation_only")

    if req.execute_live_build:
        if not req.context_path or not Path(req.context_path).is_dir():
            metrics = DockerBuildMetrics(
                executed_live=False,
                reason="missing_build_context_directory",
            )
        elif not _docker_daemon_ready():
            metrics = DockerBuildMetrics(
                executed_live=False,
                reason="docker_daemon_unavailable_on_host",
            )
        else:
            tag = f"faultlab-validate-{uuid.uuid4().hex[:10]}"
            container_name = f"{tag}-run"
            build_started = time.perf_counter()
            build_proc = subprocess.run(
                ["docker", "build", "-t", tag, req.context_path],
                capture_output=True,
                text=True,
                timeout=180,
                check=False,
            )
            build_ms = max(1, int((time.perf_counter() - build_started) * 1000))

            if build_proc.returncode != 0:
                err_tail = (build_proc.stderr or build_proc.stdout)[-300:].strip()
                metrics = DockerBuildMetrics(
                    executed_live=True,
                    image_tag=tag,
                    build_duration_ms=build_ms,
                    health_check_ok=False,
                    reason=f"docker_build_failed: {err_tail}",
                )
                findings.append(
                    Finding(
                        id="FL-DOCKER-BUILD-FAIL",
                        domain="DOCKER_VALIDATION",
                        severity=Severity.CRITICAL,
                        evidence_kind=EvidenceKind.MEASURED,
                        measured_evidence=(
                            f"Live `docker build` failed in {build_ms}ms: {err_tail}"
                        ),
                        fix_en="Fix Dockerfile build errors before attempting deployment.",
                        fix_ar="أصلح أخطاء بناء Dockerfile قبل محاولة النشر.",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
            else:
                try:
                    inspect_proc = subprocess.run(
                        ["docker", "image", "inspect", tag, "--format", "{{.Size}}"],
                        capture_output=True,
                        text=True,
                        timeout=10,
                        check=False,
                    )
                    size_mb: float | None = None
                    if inspect_proc.returncode == 0 and inspect_proc.stdout.strip().isdigit():
                        size_mb = round(int(inspect_proc.stdout.strip()) / (1024 * 1024), 2)

                    run_proc = subprocess.run(
                        [
                            "docker",
                            "run",
                            "-d",
                            "--rm",
                            "--name",
                            container_name,
                            "--memory=256m",
                            "--cpus=0.5",
                            "--pids-limit=128",
                            "--security-opt=no-new-privileges:true",
                            "-p",
                            f"127.0.0.1:0:{req.container_port}",
                            tag,
                        ],
                        capture_output=True,
                        text=True,
                        timeout=20,
                        check=False,
                    )
                    health_ok = False
                    health_status: int | None = None
                    health_latency: int | None = None
                    cpu_pct: float | None = None
                    ram_mb: float | None = None

                    if run_proc.returncode == 0:
                        port_proc = subprocess.run(
                            ["docker", "port", container_name, str(req.container_port)],
                            capture_output=True,
                            text=True,
                            timeout=10,
                            check=False,
                        )
                        host_port = None
                        for line in port_proc.stdout.splitlines():
                            if ":" in line:
                                host_port = line.rsplit(":", 1)[1].strip()
                                break

                        if host_port:
                            url = f"http://127.0.0.1:{host_port}{req.health_path}"
                            for _ in range(12):
                                probe_start = time.perf_counter()
                                try:
                                    with urllib.request.urlopen(url, timeout=2) as resp:
                                        health_status = int(resp.status)
                                        health_latency = max(
                                            1, int((time.perf_counter() - probe_start) * 1000)
                                        )
                                        health_ok = 200 <= health_status < 400
                                        if health_ok:
                                            break
                                except (urllib.error.URLError, TimeoutError, OSError):
                                    time.sleep(0.35)

                        stats_proc = subprocess.run(
                            [
                                "docker",
                                "stats",
                                "--no-stream",
                                "--format",
                                "{{.CPUPerc}}|{{.MemUsage}}",
                                container_name,
                            ],
                            capture_output=True,
                            text=True,
                            timeout=10,
                            check=False,
                        )
                        if stats_proc.returncode == 0 and "|" in stats_proc.stdout:
                            raw_cpu, raw_mem = stats_proc.stdout.strip().split("|", 1)
                            try:
                                cpu_pct = float(raw_cpu.strip().rstrip("%"))
                            except ValueError:
                                cpu_pct = None
                            ram_mb = _parse_mem_mb(raw_mem)

                    metrics = DockerBuildMetrics(
                        executed_live=True,
                        image_tag=tag,
                        image_size_mb=size_mb,
                        build_duration_ms=build_ms,
                        health_check_ok=health_ok,
                        health_status_code=health_status,
                        health_latency_ms=health_latency,
                        container_cpu_pct=cpu_pct,
                        container_ram_mb=ram_mb,
                        reason="live_container_verified" if health_ok else "health_probe_failed",
                    )

                    if size_mb is not None and size_mb > 300.0:
                        findings.append(
                            Finding(
                                id="FL-DOCKER-OVERSIZED-IMAGE",
                                domain="MINIMAL_COST",
                                severity=Severity.MEDIUM,
                                evidence_kind=EvidenceKind.MEASURED,
                                measured_evidence=(
                                    f"Built Docker image measured {size_mb} MB (>300 MB budget)."
                                ),
                                fix_en="Use multi-stage build with alpine/slim/scratch runtime.",
                                fix_ar=(
                                    "استخدم بناءً متعدد المراحل بصورة alpine أو slim أو scratch."
                                ),
                                estimated_cost_usd=3.0,
                                retest_state=RetestState.NOT_RETESTED,
                            )
                        )
                    if not health_ok:
                        findings.append(
                            Finding(
                                id="FL-DOCKER-HEALTH-FAIL",
                                domain="DOCKER_VALIDATION",
                                severity=Severity.HIGH,
                                evidence_kind=EvidenceKind.MEASURED,
                                measured_evidence=(
                                    f"Container started but `{req.health_path}` did not return "
                                    f"2xx/3xx (status={health_status})."
                                ),
                                fix_en=(
                                    "Expose a lightweight `/health` endpoint on the container port."
                                ),
                                fix_ar=(
                                    "وفّر نقطة فحص `/health` سريعة على المنفذ المحدد في الحاوية."
                                ),
                                estimated_cost_usd=0.0,
                                retest_state=RetestState.NOT_RETESTED,
                            )
                        )
                finally:
                    subprocess.run(
                        ["docker", "rm", "-f", container_name],
                        capture_output=True,
                        timeout=10,
                        check=False,
                    )
                    subprocess.run(
                        ["docker", "rmi", "-f", tag],
                        capture_output=True,
                        timeout=15,
                        check=False,
                    )

    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))

    return DockerValidationResult(
        metrics=metrics,
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=round(max(0.1, peak_bytes / (1024 * 1024)), 3),
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )
