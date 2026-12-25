"""Module 15: Visual Fault Injection — Single Definition -> Execution + Simulation + Explanation."""

from __future__ import annotations

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind


class FaultDefinition(BaseModel):
    id: str
    name_en: str
    name_ar: str
    category: str
    default_target_node: str
    severity: str
    base_latency_delta_ms: int
    base_error_rate_pct: float
    execution_command_template: str
    toxiproxy_rule: dict[str, object]
    mechanism_en: str
    mechanism_ar: str
    mitigation_en: str
    mitigation_ar: str
    prometheus_alert: str


class FaultInjectRequest(BaseModel):
    fault_id: str
    target_node: str | None = None
    intensity: float = Field(default=1.0, ge=0.2, le=3.0)


class TopologyNodeImpact(BaseModel):
    node_id: str
    label_en: str
    label_ar: str
    health: str  # "healthy" | "degraded" | "failed"
    baseline_latency_ms: float
    injected_latency_ms: float
    error_rate_pct: float
    hop_order: int


class FaultInjectionResult(BaseModel):
    definition: FaultDefinition
    target_node: str
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    execution: dict[str, object]
    simulation: list[TopologyNodeImpact]
    explanation: dict[str, str]


_TOPOLOGY: list[tuple[str, str, str, float]] = [
    ("edge_proxy", "Edge Nginx / TLS", "وكيل الحافة Nginx", 4.0),
    ("api_gateway", "Rust Control Plane API", "خادم API (Rust)", 9.0),
    ("redis_cache", "Read Cache (Redis)", "ذاكرة التخزين Redis", 2.0),
    ("python_engines", "Python QA/Security Engines", "محركات Python", 24.0),
    ("primary_db", "Primary Database (SQLite/PG)", "قاعدة البيانات", 11.0),
]

_ADJACENCY: dict[str, list[str]] = {
    "primary_db": ["api_gateway", "python_engines", "edge_proxy"],
    "redis_cache": ["api_gateway", "primary_db", "edge_proxy"],
    "python_engines": ["api_gateway", "edge_proxy"],
    "api_gateway": ["edge_proxy"],
    "edge_proxy": [],
}

FAULT_CATALOG: list[FaultDefinition] = [
    FaultDefinition(
        id="latency_spike",
        name_en="Upstream Latency Spike (+450ms)",
        name_ar="قفزة تأخير مفاجئة (+450ms)",
        category="NETWORK",
        default_target_node="primary_db",
        severity="HIGH",
        base_latency_delta_ms=450,
        base_error_rate_pct=4.5,
        execution_command_template=(
            "tc qdisc add dev eth0 root netem delay {delay_ms}ms 60ms distribution normal"
        ),
        toxiproxy_rule={"type": "latency", "attributes": {"latency": 450, "jitter": 60}},
        mechanism_en=(
            "Injected delay queues worker threads upstream, exhausting HTTP connection pools."
        ),
        mechanism_ar=("التأخير المحقون يكدّس خيوط التنفيذ ويستنزف تجمع اتصالات HTTP تدريجياً."),
        mitigation_en=(
            "Enforce strict per-hop timeouts, circuit breakers, and read-through caching."
        ),
        mitigation_ar="فرض مهلات زمنية قصيرة (timeouts) وقواطع دوائر وتخزين مؤقت للقراءة.",
        prometheus_alert="histogram_quantile(0.95, http_request_duration_seconds_bucket) > 0.5",
    ),
    FaultDefinition(
        id="http_503_burst",
        name_en="HTTP 503 Service Unavailable Burst",
        name_ar="موجة أخطاء HTTP 503",
        category="APPLICATION",
        default_target_node="python_engines",
        severity="CRITICAL",
        base_latency_delta_ms=80,
        base_error_rate_pct=35.0,
        execution_command_template="faultlab-proxy inject --target {node} --status 503 --rate 0.35",
        toxiproxy_rule={"type": "reset_peer", "toxicity": 0.35, "attributes": {"timeout": 50}},
        mechanism_en=(
            "Transient 503 errors trigger naive client retry storms, multiplying load 3-5x."
        ),
        mechanism_ar="أخطاء 503 المتكررة تسبب عاصفة إعادة محاولات تضاعف الحمل 3-5 مرات.",
        mitigation_en="Use exponential backoff with jitter + bounded retry budget (<10%).",
        mitigation_ar="استخدم تأخيرًا أسّيًا عشوائيًا (Jitter) وسقفًا لميزانية إعادة المحاولة.",
        prometheus_alert=(
            "rate(http_requests_total{status=~'5..'}[1m]) / "
            "rate(http_requests_total[1m]) > 0.05"
        ),
    ),
    FaultDefinition(
        id="db_pool_exhaustion",
        name_en="Database Connection Pool Exhaustion",
        name_ar="استنفاد تجمع اتصالات قاعدة البيانات",
        category="DATABASE",
        default_target_node="primary_db",
        severity="CRITICAL",
        base_latency_delta_ms=1200,
        base_error_rate_pct=42.0,
        execution_command_template="pgbouncer pause {node} && sleep 10 && pgbouncer resume {node}",
        toxiproxy_rule={"type": "limit_data", "attributes": {"bytes": 128}},
        mechanism_en="Slow queries hold connections open until all pool slots block new requests.",
        mechanism_ar="الاستعلامات البطيئة تحتجز الاتصالات حتى يتوقف قبول الطلبات الجديدة.",
        mitigation_en="Add PgBouncer transaction pooling, statement_timeout, and query indexes.",
        mitigation_ar="أضف PgBouncer وحد `statement_timeout` وفهارس للاستعلامات البطيئة.",
        prometheus_alert="pg_stat_activity_count / pg_settings_max_connections > 0.85",
    ),
    FaultDefinition(
        id="container_oom_kill",
        name_en="Container OOM Kill (Exit 137)",
        name_ar="إنهاء الحاوية بسبب نفاد الذاكرة (OOM 137)",
        category="INFRASTRUCTURE",
        default_target_node="api_gateway",
        severity="CRITICAL",
        base_latency_delta_ms=900,
        base_error_rate_pct=65.0,
        execution_command_template="docker kill --signal=SIGKILL faultlab-{node}",
        toxiproxy_rule={"type": "down", "attributes": {}},
        mechanism_en=(
            "Kernel OOM-killer terminates process immediately; in-flight SSE/HTTP streams drop."
        ),
        mechanism_ar="نواة Linux تنهي العملية فوراً وتنقطع جميع اتصالات HTTP/SSE الجارية.",
        mitigation_en="Set realistic `mem_limit`, stream large payloads, and run >=2 replicas.",
        mitigation_ar="اضبط `mem_limit` بدقة وادعم البث المتدفق وشغّل نسختين للتعافي الفوري.",
        prometheus_alert=(
            "kube_pod_container_status_last_terminated_reason{reason='OOMKilled'} == 1"
        ),
    ),
    FaultDefinition(
        id="cache_stampede",
        name_en="Redis Cache Flush / Stampede",
        name_ar="اندفاع قاعدة البيانات بعد تفريغ Redis",
        category="CACHE",
        default_target_node="redis_cache",
        severity="HIGH",
        base_latency_delta_ms=320,
        base_error_rate_pct=14.0,
        execution_command_template="redis-cli -h {node} FLUSHALL",
        toxiproxy_rule={"type": "timeout", "attributes": {"timeout": 250}},
        mechanism_en=(
            "Simultaneous cache misses hammer primary DB with identical expensive queries."
        ),
        mechanism_ar="فقدان الذاكرة المؤقتة يدفع كل الطلبات المتزامنة لضرب قاعدة البيانات معاً.",
        mitigation_en="Implement singleflight request coalescing and staggered TTL jitter.",
        mitigation_ar="طبّق دمج الطلبات المتشابهة (Singleflight) وتنويع مدة انتهاء TTL.",
        prometheus_alert="redis_keyspace_misses_total / (redis_keyspace_hits_total + 1) > 0.4",
    ),
    FaultDefinition(
        id="dns_resolution_fail",
        name_en="DNS Lookup Timeout / NXDOMAIN",
        name_ar="فشل أو بطء تحليل أسماء النطاقات (DNS)",
        category="NETWORK",
        default_target_node="edge_proxy",
        severity="HIGH",
        base_latency_delta_ms=700,
        base_error_rate_pct=28.0,
        execution_command_template="iptables -A OUTPUT -p udp --dport 53 -j DROP # isolated netns",
        toxiproxy_rule={"type": "timeout", "attributes": {"timeout": 700}},
        mechanism_en="Unresponsive DNS stalls service-to-service discovery and webhook egress.",
        mechanism_ar="تعطل DNS يوقف اكتشاف الخدمات الداخلية وإرسال الطلبات الخارجية.",
        mitigation_en=(
            "Enable local DNS caching (nodelocaldns/systemd-resolved) and fallback resolvers."
        ),
        mitigation_ar="فعّل تخزين DNS محلي مع خوادم احتياطية لتفادي التوقف الكامل.",
        prometheus_alert="probe_dns_lookup_time_seconds > 0.2",
    ),
]


def list_fault_catalog() -> list[FaultDefinition]:
    return list(FAULT_CATALOG)


def inject_fault(req: FaultInjectRequest) -> FaultInjectionResult:
    defn = next((f for f in FAULT_CATALOG if f.id == req.fault_id), None)
    if defn is None:
        raise KeyError(f"Unknown fault_id: {req.fault_id}")

    target = req.target_node or defn.default_target_node
    delay_ms = int(round(defn.base_latency_delta_ms * req.intensity))
    err_pct = min(100.0, round(defn.base_error_rate_pct * req.intensity, 1))

    downstream = _ADJACENCY.get(target, [])
    impacts: list[TopologyNodeImpact] = []
    for node_id, en_lbl, ar_lbl, base_ms in _TOPOLOGY:
        if node_id == target:
            health = "failed" if err_pct >= 30.0 else "degraded"
            impacts.append(
                TopologyNodeImpact(
                    node_id=node_id,
                    label_en=en_lbl,
                    label_ar=ar_lbl,
                    health=health,
                    baseline_latency_ms=base_ms,
                    injected_latency_ms=round(base_ms + delay_ms, 1),
                    error_rate_pct=err_pct,
                    hop_order=0,
                )
            )
        elif node_id in downstream:
            hop = downstream.index(node_id) + 1
            attenuation = max(0.35, 1.0 - hop * 0.22)
            hop_lat = round(base_ms + delay_ms * attenuation, 1)
            hop_err = round(err_pct * attenuation, 1)
            impacts.append(
                TopologyNodeImpact(
                    node_id=node_id,
                    label_en=en_lbl,
                    label_ar=ar_lbl,
                    health="degraded" if hop_err >= 3.0 or hop_lat > 100 else "healthy",
                    baseline_latency_ms=base_ms,
                    injected_latency_ms=hop_lat,
                    error_rate_pct=hop_err,
                    hop_order=hop,
                )
            )
        else:
            impacts.append(
                TopologyNodeImpact(
                    node_id=node_id,
                    label_en=en_lbl,
                    label_ar=ar_lbl,
                    health="healthy",
                    baseline_latency_ms=base_ms,
                    injected_latency_ms=base_ms,
                    error_rate_pct=0.0,
                    hop_order=99,
                )
            )

    execution_cmd = defn.execution_command_template.format(node=target, delay_ms=delay_ms)
    return FaultInjectionResult(
        definition=defn,
        target_node=target,
        execution={
            "mode": "dry_run_artifact_ready",
            "target_node": target,
            "command": execution_cmd,
            "toxiproxy_toxic": defn.toxiproxy_rule,
            "intensity": req.intensity,
        },
        simulation=impacts,
        explanation={
            "mechanism_en": defn.mechanism_en,
            "mechanism_ar": defn.mechanism_ar,
            "mitigation_en": defn.mitigation_en,
            "mitigation_ar": defn.mitigation_ar,
            "prometheus_alert": defn.prometheus_alert,
        },
    )
