"""Module 9: Load/Failure Engine — k6/HTTP ramp, Timing Waterfall, Recovery Test & Scale Lab."""

from __future__ import annotations

import http.client
import math
import shutil
import socket
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind, Finding, RetestState, Severity


class LoadStageResult(BaseModel):
    stage_name: str
    target_concurrency: int
    requests_sent: int
    succeeded: int
    failed: int
    achieved_rps: float
    p50_ms: float
    p95_ms: float
    p99_ms: float
    error_rate_pct: float


class LoadRampRequest(BaseModel):
    target_url: str
    stages: list[int] = Field(default_factory=lambda: [2, 6, 12])
    requests_per_stage: int = Field(default=12, ge=2, le=200)
    timeout_secs: float = Field(default=5.0, gt=0.1, le=30.0)


class LoadRampResult(BaseModel):
    target_url: str
    driver_used: str
    evidence_kind: EvidenceKind = EvidenceKind.MEASURED
    k6_script: str
    stages: list[LoadStageResult]
    peak_rps: float
    break_point_rps: float | None
    findings: list[Finding]


class TimingWaterfallRequest(BaseModel):
    target_url: str
    timeout_secs: float = Field(default=5.0, gt=0.1, le=30.0)


class TimingWaterfallResult(BaseModel):
    target_url: str
    status_code: int
    bytes_received: int
    dns_ms: float
    connect_ms: float
    tls_ms: float
    ttfb_ms: float
    download_ms: float
    total_ms: float
    evidence_kind: EvidenceKind = EvidenceKind.MEASURED


class RecoveryTestRequest(BaseModel):
    container_name: str | None = None
    health_url: str | None = None
    sandbox_recovery_drill: bool = True


class RecoveryTestResult(BaseModel):
    mode: str
    evidence_kind: EvidenceKind = EvidenceKind.MEASURED
    pre_kill_ok: bool
    post_kill_recovered: bool
    recovery_ms: int
    probes_attempted: int
    detail: str
    findings: list[Finding]


class ScaleLabRequest(BaseModel):
    baseline_latency_ms: float = Field(default=35.0, gt=0.1)
    baseline_cpu_ms_per_req: float = Field(default=8.0, gt=0.1)
    baseline_ram_mb: float = Field(default=180.0, gt=10.0)
    db_query_share_pct: float = Field(default=60.0, ge=0.0, le=95.0)
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class ScaleStageNode(BaseModel):
    stage: int
    architecture: str
    architecture_ar: str
    bottleneck: str
    bottleneck_ar: str
    break_point_rps: int
    p95_at_breakpoint_ms: float
    vps_sizing: str
    monthly_cost_usd: float
    monthly_cost_lyd: float
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED


class ScaleLabResult(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    note: str
    stages: list[ScaleStageNode]


def generate_k6_script(target_url: str, stages: list[int]) -> str:
    stage_lines = ",\n".join(f"    {{ duration: '15s', target: {vus} }}" for vus in stages)
    return (
        "import http from 'k6/http';\n"
        "import { check, sleep } from 'k6';\n\n"
        "export const options = {\n"
        "  stages: [\n"
        f"{stage_lines},\n"
        "    { duration: '10s', target: 0 },\n"
        "  ],\n"
        "  thresholds: {\n"
        "    http_req_failed: ['rate<0.02'],\n"
        "    http_req_duration: ['p(95)<500'],\n"
        "  },\n"
        "};\n\n"
        "export default function () {\n"
        f"  const res = http.get('{target_url}');\n"
        "  check(res, { 'status is 2xx': (r) => r.status >= 200 && r.status < 300 });\n"
        "  sleep(0.1);\n"
        "}\n"
    )


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = min(len(sorted_vals) - 1, max(0, math.ceil((pct / 100.0) * len(sorted_vals)) - 1))
    return round(sorted_vals[idx], 2)


def run_load_ramp(req: LoadRampRequest) -> LoadRampResult:
    k6_script = generate_k6_script(req.target_url, req.stages)
    driver_used = (
        "k6_cli_available_plus_http_ramp" if shutil.which("k6") else "faultlab_concurrent_http_ramp"
    )

    def _hit() -> tuple[bool, float]:
        t0 = time.perf_counter()
        try:
            with urllib.request.urlopen(req.target_url, timeout=req.timeout_secs) as resp:
                _ = resp.read()
                ok = 200 <= resp.status < 400
        except Exception:
            ok = False
        return ok, (time.perf_counter() - t0) * 1000.0

    stage_results: list[LoadStageResult] = []
    peak_rps = 0.0
    break_point_rps: float | None = None

    for idx, conc in enumerate(req.stages, start=1):
        workers = max(1, min(conc, 32))
        stage_start = time.perf_counter()
        latencies: list[float] = []
        succeeded = 0
        failed = 0

        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [pool.submit(_hit) for _ in range(req.requests_per_stage)]
            for fut in as_completed(futs):
                ok, ms = fut.result()
                latencies.append(ms)
                if ok:
                    succeeded += 1
                else:
                    failed += 1

        elapsed = max(0.001, time.perf_counter() - stage_start)
        rps = round(req.requests_per_stage / elapsed, 2)
        latencies.sort()
        p50 = _percentile(latencies, 50)
        p95 = _percentile(latencies, 95)
        p99 = _percentile(latencies, 99)
        err_pct = round((failed / req.requests_per_stage) * 100.0, 2)

        peak_rps = max(peak_rps, rps)
        if break_point_rps is None and (err_pct >= 5.0 or p95 >= 500.0):
            break_point_rps = rps

        stage_results.append(
            LoadStageResult(
                stage_name=f"Stage {idx} ({workers} VUs)",
                target_concurrency=workers,
                requests_sent=req.requests_per_stage,
                succeeded=succeeded,
                failed=failed,
                achieved_rps=rps,
                p50_ms=p50,
                p95_ms=p95,
                p99_ms=p99,
                error_rate_pct=err_pct,
            )
        )

    findings: list[Finding] = []
    if break_point_rps is not None:
        findings.append(
            Finding(
                id="FL-LOAD-BREAKPOINT",
                domain="LOAD_TESTING",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Measured load degradation at {break_point_rps} RPS against {req.target_url}."
                ),
                fix_en="Add response caching, connection pooling, or horizontal replicas.",
                fix_ar="أضف طبقة تخزين مؤقت (Redis) أو تجميع اتصالات أو موازن أحمال.",
                estimated_cost_usd=4.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    return LoadRampResult(
        target_url=req.target_url,
        driver_used=driver_used,
        k6_script=k6_script,
        stages=stage_results,
        peak_rps=peak_rps,
        break_point_rps=break_point_rps,
        findings=findings,
    )


def measure_request_waterfall(req: TimingWaterfallRequest) -> TimingWaterfallResult:
    """Measures genuine DNS, TCP connect, TLS handshake, TTFB, and download timings in ms."""
    parsed = urllib.parse.urlparse(req.target_url)
    scheme = parsed.scheme.lower()
    if scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("target_url must be a valid http:// or https:// URL")

    host = parsed.hostname
    port = parsed.port or (443 if scheme == "https" else 80)
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"

    t_total_start = time.perf_counter()

    # 1. DNS lookup
    t_dns = time.perf_counter()
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    dns_ms = round((time.perf_counter() - t_dns) * 1000.0, 2)
    family, socktype, proto, _, sockaddr = infos[0]

    # 2. TCP connect
    t_conn = time.perf_counter()
    raw_sock = socket.socket(family, socktype, proto)
    raw_sock.settimeout(req.timeout_secs)
    raw_sock.connect(sockaddr)
    connect_ms = round((time.perf_counter() - t_conn) * 1000.0, 2)

    # 3. TLS handshake (if https)
    tls_ms = 0.0
    sock: socket.socket = raw_sock
    try:
        if scheme == "https":
            t_tls = time.perf_counter()
            ctx = ssl.create_default_context()
            sock = ctx.wrap_socket(raw_sock, server_hostname=host)
            tls_ms = round((time.perf_counter() - t_tls) * 1000.0, 2)

        # 4. Send HTTP request & wait for TTFB
        conn = http.client.HTTPConnection(host, port, timeout=req.timeout_secs)
        conn.sock = sock
        t_req = time.perf_counter()
        conn.request("GET", path, headers={"Host": host, "Connection": "close"})
        resp = conn.getresponse()
        ttfb_ms = round((time.perf_counter() - t_req) * 1000.0, 2)

        # 5. Content download
        t_dl = time.perf_counter()
        body = resp.read()
        download_ms = round((time.perf_counter() - t_dl) * 1000.0, 2)
        total_ms = round((time.perf_counter() - t_total_start) * 1000.0, 2)

        return TimingWaterfallResult(
            target_url=req.target_url,
            status_code=resp.status,
            bytes_received=len(body),
            dns_ms=dns_ms,
            connect_ms=connect_ms,
            tls_ms=tls_ms,
            ttfb_ms=ttfb_ms,
            download_ms=download_ms,
            total_ms=total_ms,
        )
    finally:
        try:
            sock.close()
        except OSError:
            pass


def _probe_http(url: str, timeout: float = 1.5) -> bool:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return bool(200 <= int(resp.status) < 400)
    except Exception:
        return False


def run_recovery_test(req: RecoveryTestRequest) -> RecoveryTestResult:
    """Executes real kill-and-recover timing against a live Docker container or disposable pod."""
    if req.container_name and req.health_url and shutil.which("docker"):
        pre_ok = _probe_http(req.health_url)
        kill_start = time.perf_counter()
        subprocess.run(
            ["docker", "kill", req.container_name],
            capture_output=True,
            timeout=10,
            check=False,
        )
        recovered = False
        probes = 0
        for _ in range(30):
            probes += 1
            if _probe_http(req.health_url):
                recovered = True
                break
            time.sleep(0.25)
        recovery_ms = max(1, int((time.perf_counter() - kill_start) * 1000))
        findings = _recovery_findings(
            recovered, recovery_ms, f"docker_container:{req.container_name}"
        )
        return RecoveryTestResult(
            mode=f"docker_kill:{req.container_name}",
            pre_kill_ok=pre_ok,
            post_kill_recovered=recovered,
            recovery_ms=recovery_ms,
            probes_attempted=probes,
            detail=(
                f"Killed Docker container `{req.container_name}`; "
                f"recovered={recovered} in {recovery_ms}ms."
            ),
            findings=findings,
        )

    # Local disposable process kill-and-restart drill (100% real process SIGKILL + HTTP recovery)
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    url = f"http://127.0.0.1:{port}/"
    server_cmd = [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"]

    proc1 = subprocess.Popen(server_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    proc2: subprocess.Popen[bytes] | None = None
    try:
        pre_ok = False
        for _ in range(25):
            if _probe_http(url, timeout=0.5):
                pre_ok = True
                break
            time.sleep(0.08)

        kill_start = time.perf_counter()
        proc1.kill()
        proc1.wait(timeout=5)

        # Simulate container restart policy launching replacement instance immediately
        proc2 = subprocess.Popen(server_cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        recovered = False
        probes = 0
        for _ in range(35):
            probes += 1
            if _probe_http(url, timeout=0.5):
                recovered = True
                break
            time.sleep(0.08)
        recovery_ms = max(1, int((time.perf_counter() - kill_start) * 1000))
        findings = _recovery_findings(recovered, recovery_ms, "disposable_sandbox_process")
        return RecoveryTestResult(
            mode="sandbox_process_kill_recovery",
            pre_kill_ok=pre_ok,
            post_kill_recovered=recovered,
            recovery_ms=recovery_ms,
            probes_attempted=probes,
            detail=(
                f"Killed disposable HTTP service on :{port} with SIGKILL and measured real "
                f"restart-to-200OK recovery in {recovery_ms}ms ({probes} probes)."
            ),
            findings=findings,
        )
    finally:
        proc1.kill()
        if proc2 is not None:
            proc2.kill()
            proc2.wait(timeout=5)


def _recovery_findings(recovered: bool, recovery_ms: int, target: str) -> list[Finding]:
    if not recovered:
        return [
            Finding(
                id="FL-CHAOS-NO-RECOVERY",
                domain="RESILIENCE",
                severity=Severity.CRITICAL,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Target `{target}` did not recover after kill ({recovery_ms}ms)."
                ),
                fix_en="Configure `restart: unless-stopped` and a fast container HEALTHCHECK.",
                fix_ar="فعّل `restart: unless-stopped` وأضف HEALTHCHECK سريع للتعافي التلقائي.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        ]
    if recovery_ms > 5000:
        return [
            Finding(
                id="FL-CHAOS-SLOW-RECOVERY",
                domain="RESILIENCE",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Target `{target}` took {recovery_ms}ms (>5000ms SLO) to recover."
                ),
                fix_en="Slim container image and reduce cold-start initialization latency.",
                fix_ar="قلّل حجم الصورة وسرّع بدء تشغيل التطبيق لتقليص زمن التعافي.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        ]
    return []


def simulate_scale_progression(req: ScaleLabRequest) -> ScaleLabResult:
    """Modeled 4-stage scaling curve derived from measured single-node baseline (PREDICTED)."""
    rate = req.exchange_rate_lyd_per_usd
    base_rps = max(15, int(1000.0 / max(1.0, req.baseline_cpu_ms_per_req)))
    db_factor = max(0.25, 1.0 - (req.db_query_share_pct / 100.0) * 0.65)
    stage1_rps = max(12, int(base_rps * db_factor))
    stage2_rps = int(stage1_rps * 2.6)
    stage3_rps = int(stage2_rps * 2.1)
    stage4_rps = int(stage3_rps * 2.4)

    base_usd = 4.0 if req.baseline_ram_mb <= 384 else 6.0

    stages = [
        ScaleStageNode(
            stage=1,
            architecture="Single Node + Local DB",
            architecture_ar="عقدة واحدة + قاعدة بيانات محلية",
            bottleneck="Database read locks & connection pool exhaustion",
            bottleneck_ar="تزاحم قراءات قاعدة البيانات واستنفاد تجمع الاتصالات",
            break_point_rps=stage1_rps,
            p95_at_breakpoint_ms=round(req.baseline_latency_ms * 3.8, 1),
            vps_sizing="1 vCPU / 1 GB RAM VPS",
            monthly_cost_usd=base_usd,
            monthly_cost_lyd=round(base_usd * rate, 2),
        ),
        ScaleStageNode(
            stage=2,
            architecture="Single Node + Read Cache (Redis)",
            architecture_ar="عقدة واحدة + ذاكرة تخزين مؤقت (Redis)",
            bottleneck="Single application CPU saturated during traffic bursts",
            bottleneck_ar="ت شبّع معالج خادم التطبيق الواحد عند الذروة",
            break_point_rps=stage2_rps,
            p95_at_breakpoint_ms=round(req.baseline_latency_ms * 2.4, 1),
            vps_sizing="2 vCPU / 2 GB RAM VPS + co-located Redis",
            monthly_cost_usd=8.0,
            monthly_cost_lyd=round(8.0 * rate, 2),
        ),
        ScaleStageNode(
            stage=3,
            architecture="Load Balancer + 2x App + Cache + DB",
            architecture_ar="موازن أحمال + نسختا تطبيق + Redis + قاعدة بيانات",
            bottleneck="Synchronous heavy writes & background jobs blocking workers",
            bottleneck_ar="الكتابات الثقيلة والمهام الخلفية المتزامنة تعيق الطلبات",
            break_point_rps=stage3_rps,
            p95_at_breakpoint_ms=round(req.baseline_latency_ms * 1.9, 1),
            vps_sizing="2x (2 vCPU / 2 GB) + Nginx LB + Managed/Dedicated DB",
            monthly_cost_usd=18.0,
            monthly_cost_lyd=round(18.0 * rate, 2),
        ),
        ScaleStageNode(
            stage=4,
            architecture="LB + 2x App + Cache + Async Queue Worker",
            architecture_ar="موازن أحمال + نسختا تطبيق + Redis + طابور مهام غير متزامن",
            bottleneck="Primary DB write IOPS & network egress saturation",
            bottleneck_ar="حدود IOPS لكتابة قاعدة البيانات وسعة الشبكة",
            break_point_rps=stage4_rps,
            p95_at_breakpoint_ms=round(req.baseline_latency_ms * 1.4, 1),
            vps_sizing="2x App + Queue Worker + Dedicated NVMe DB VPS",
            monthly_cost_usd=28.0,
            monthly_cost_lyd=round(28.0 * rate, 2),
        ),
    ]

    return ScaleLabResult(
        note=(
            "PREDICTED scaling progression derived mathematically from your measured single-node "
            "baseline. Verify each transition with live k6/HTTP ramp before upgrading VPS."
        ),
        stages=stages,
    )
