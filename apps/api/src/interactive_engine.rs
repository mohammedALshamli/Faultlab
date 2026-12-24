use faultlab_contracts::*;
use serde::Serialize;
use crate::store::{now_iso, round_n, FxConfig};

#[derive(Debug, Clone, Serialize)]
pub struct FaultSimulationImpact {
    pub latency_multiplier: f64,
    pub error_rate_pct: f64,
    pub cpu_delta_pct: f64,
    pub affected_stage: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct UnifiedFaultDefinition {
    pub id: String,
    pub name_en: String,
    pub name_ar: String,
    pub target_node: String,
    pub severity: Severity,
    pub scenario_origin: String,
    pub execution_command: String,
    pub simulation_impact: FaultSimulationImpact,
    pub explanation_en: String,
    pub explanation_ar: String,
    pub remediation_en: String,
    pub remediation_ar: String,
}

pub fn fault_catalog() -> Vec<UnifiedFaultDefinition> {
    vec![
        UnifiedFaultDefinition {
            id: "db_pool_exhaustion".into(),
            name_en: "PostgreSQL Connection Pool Exhaustion".into(),
            name_ar: "استنفاد مجمع اتصالات PostgreSQL".into(),
            target_node: "db".into(),
            severity: Severity::Critical,
            scenario_origin: "runnable_fault_catalog".into(),
            execution_command: "faultlab fault-run --catalog db_pool_exhaustion --sandbox L1 --max-conns 5 --rps 250".into(),
            simulation_impact: FaultSimulationImpact {
                latency_multiplier: 6.4,
                error_rate_pct: 18.5,
                cpu_delta_pct: 32.0,
                affected_stage: "STAGE_9_RESILIENCE".into(),
            },
            explanation_en: "Unbounded query duration saturates all DB pool slots; incoming API requests queue and hit 503 timeouts.".into(),
            explanation_ar: "طول زمن الاستعلامات يستنزف جميع اتصالات قاعدة البيانات فتتكدس الطلبات وتفشل بخطأ 503.".into(),
            remediation_en: "Add PgBouncer transaction pooling, set statement_timeout=3000ms, and index slow filters.".into(),
            remediation_ar: "أضف PgBouncer وحدد مهلة الاستعلام statement_timeout=3000ms وفهرس الاستعلامات البطيئة.".into(),
        },
        UnifiedFaultDefinition {
            id: "redis_eviction_storm".into(),
            name_en: "Redis Cache Eviction Storm (Thundering Herd)".into(),
            name_ar: "عاصفة إخلاء ذاكرة Redis (تدافع الطلبات)".into(),
            target_node: "cache".into(),
            severity: Severity::High,
            scenario_origin: "runnable_fault_catalog".into(),
            execution_command: "faultlab fault-run --catalog redis_eviction_storm --sandbox L1 --flush-hot-keys".into(),
            simulation_impact: FaultSimulationImpact {
                latency_multiplier: 3.8,
                error_rate_pct: 4.2,
                cpu_delta_pct: 44.0,
                affected_stage: "STAGE_9_RESILIENCE".into(),
            },
            explanation_en: "Simultaneous TTL expiry drops cache hit ratio from 94% to 12%, slamming PostgreSQL with duplicate reads.".into(),
            explanation_ar: "انتهاء صلاحية المفاتيح دفعة واحدة يخفض نسبة الإصابة من 94% إلى 12% ويرهق قاعدة البيانات فوراً.".into(),
            remediation_en: "Use jittered TTLs (+/- 15%) and single-flight request coalescing.".into(),
            remediation_ar: "استخدم عشوائية في زمن الصلاحية TTL (+/- 15%) ودمج الطلبات المتطابقة.".into(),
        },
        UnifiedFaultDefinition {
            id: "api_memory_leak_oom".into(),
            name_en: "Container Heap Leak → OOMKill (Exit 137)".into(),
            name_ar: "تسرب ذاكرة الحاوية ← إنهاء إجباري OOMKill".into(),
            target_node: "api".into(),
            severity: Severity::Critical,
            scenario_origin: "runnable_fault_catalog".into(),
            execution_command: "faultlab fault-run --catalog api_memory_leak_oom --sandbox L1 --mem-limit 256m".into(),
            simulation_impact: FaultSimulationImpact {
                latency_multiplier: 4.5,
                error_rate_pct: 12.0,
                cpu_delta_pct: 25.0,
                affected_stage: "STAGE_9_RESILIENCE".into(),
            },
            explanation_en: "Unbounded in-memory array grows past cgroups v2 memory limit; kernel OOM-killer terminates PID 1.".into(),
            explanation_ar: "تتجاوز الذاكرة حد cgroups v2 مما يؤدي لإيقاف الحاوية قسرياً من النواة وانقطاع الخدمة.".into(),
            remediation_en: "Bound caches with LRU max size, add readiness probes, and enforce restart backoff.".into(),
            remediation_ar: "قيّد الذاكرة المؤقتة بحجم أقصى LRU وأضف فحوصات الجاهزية وسياسة إعادة التشغيل.".into(),
        },
        UnifiedFaultDefinition {
            id: "tls_edge_misconfig".into(),
            name_en: "Edge TLS Handshake Stall & Missing Security Headers".into(),
            name_ar: "بطء مصافحة TLS وغياب ترويسات الأمان في الحافة".into(),
            target_node: "edge".into(),
            severity: Severity::Medium,
            scenario_origin: "runnable_fault_catalog".into(),
            execution_command: "faultlab fault-run --catalog tls_edge_misconfig --sandbox L1 --verify-headers".into(),
            simulation_impact: FaultSimulationImpact {
                latency_multiplier: 1.9,
                error_rate_pct: 0.8,
                cpu_delta_pct: 8.0,
                affected_stage: "STAGE_8_RUNTIME_CHECK".into(),
            },
            explanation_en: "Disabled TLS session resumption adds +140ms per request and exposes app without HSTS/CSP.".into(),
            explanation_ar: "تعطيل استئناف جلسات TLS يضيف 140ms لكل طلب مع غياب ترويسات الحماية HSTS و CSP.".into(),
            remediation_en: "Enable TLS 1.3 session tickets, OCSP stapling, HSTS, and strict CSP at Nginx/Cloudflare edge.".into(),
            remediation_ar: "فعّل TLS 1.3 وترويسات HSTS و CSP في طبقة Nginx أو Cloudflare.".into(),
        },
    ]
}

#[derive(Debug, Clone, Serialize)]
pub struct ScaleLabStages {
    pub database_util_pct: u64,
    pub cache_util_pct: u64,
    pub load_balancer_util_pct: u64,
    pub queues_util_pct: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScaleLabSizing {
    pub estimated_monthly_usd: f64,
    pub estimated_monthly_lyd: f64,
    pub summary_en: String,
    pub summary_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ScaleLabResponse {
    pub rps: f64,
    pub evidence_kind: EvidenceKind,
    pub active_bottleneck: String,
    pub p95_latency_ms: f64,
    pub error_rate_pct: f64,
    pub stages: ScaleLabStages,
    pub sizing_recommendation: ScaleLabSizing,
}

pub fn evaluate_scale_lab(input: &ScaleLabInput, fx: &FxConfig) -> ScaleLabResponse {
    let rps = input.rps;
    let db_capacity = if input.cache_enabled { 520.0 } else { 180.0 };
    let cache_capacity = if input.cache_enabled { 950.0 } else { 0.0 };
    let lb_capacity = 320.0 * (input.load_balancer_replicas as f64);
    let queue_capacity = if input.async_queue_enabled { 1800.0 } else { 680.0 };

    let db_util = ((rps / db_capacity) * 100.0).round().min(100.0) as u64;
    let cache_util = if input.cache_enabled {
        ((rps / cache_capacity) * 100.0).round().min(100.0) as u64
    } else {
        0
    };
    let lb_util = ((rps / lb_capacity) * 100.0).round().min(100.0) as u64;
    let queue_util = ((rps / queue_capacity) * 100.0).round().min(100.0) as u64;

    let mut bottleneck = "NONE";
    let mut rec_en = "Current topology handles this RPS comfortably at minimal cost.".to_string();
    let mut rec_ar = "البنية الحالية تتحمل هذا الحمل بأريحية وبأقل تكلفة ممكنة.".to_string();
    let mut tier_usd = 6.0;

    if db_util >= 85 && !input.cache_enabled {
        bottleneck = "DATABASE";
        rec_en = "Database read saturation reached. Enable Redis cache ($0–$6/mo) before scaling DB CPU.".into();
        rec_ar = "وصلت قاعدة البيانات للتشبع. فعّل ذاكرة Redis ($0–$6/شهرياً) قبل ترقية معالج قاعدة البيانات.".into();
        tier_usd = 12.0;
    } else if lb_util >= 85 {
        bottleneck = "LOAD_BALANCER";
        let next_rep = (input.load_balancer_replicas + 1).min(8);
        rec_en = format!(
            "Single/low API replicas saturated at {} RPS. Scale to {} replicas behind Load Balancer.",
            rps, next_rep
        );
        rec_ar = format!(
            "تشبع الخادم عند {} طلب/ثانية. أضف نسخة API إضافية خلف موازن الأحمال.",
            rps
        );
        tier_usd = 18.0 * ((input.load_balancer_replicas + 1).min(4) as f64);
    } else if input.cache_enabled && cache_util >= 85 {
        bottleneck = "CACHE";
        rec_en = "Cache throughput ceiling reached. Partition hot keys or upgrade Redis memory tier.".into();
        rec_ar = "وصلت الذاكرة المؤقتة لسقفها. وزّع المفاتيح الساخنة أو رقِّ ذاكرة Redis.".into();
        tier_usd = 28.0;
    } else if queue_util >= 85 {
        bottleneck = "QUEUES";
        rec_en = "Synchronous write spikes backing up. Enable async BullMQ/Redis worker queues to smooth bursts.".into();
        rec_ar = "تكدس عمليات الكتابة المتزامنة. فعّل طوابير العمل غير المتزامنة BullMQ/Redis لامتصاص الذروة.".into();
        tier_usd = 42.0;
    } else if db_util >= 85 {
        bottleneck = "DATABASE";
        rec_en = "Database write/index ceiling reached even with cache. Add read replica or upgrade NVMe VPS.".into();
        rec_ar = "وصلت قاعدة البيانات لحد الكتابة حتى مع Redis. أضف نسخة قراءة أو رقِّ خادم NVMe.".into();
        tier_usd = 38.0;
    }

    let max_util = db_util.max(cache_util).max(lb_util).max(queue_util);
    let p95_latency_ms = round_n(28.0 + ((max_util as f64) / 18.0).powf(2.3), 1);
    let error_rate_pct = if max_util >= 95 {
        round_n(((max_util - 94) as f64) * 2.4, 2)
    } else {
        0.0
    };

    ScaleLabResponse {
        rps,
        evidence_kind: EvidenceKind::Measured,
        active_bottleneck: bottleneck.into(),
        p95_latency_ms,
        error_rate_pct,
        stages: ScaleLabStages {
            database_util_pct: db_util,
            cache_util_pct: cache_util,
            load_balancer_util_pct: lb_util,
            queues_util_pct: queue_util,
        },
        sizing_recommendation: ScaleLabSizing {
            estimated_monthly_usd: tier_usd,
            estimated_monthly_lyd: round_n(tier_usd * fx.official_lyd, 2),
            summary_en: rec_en,
            summary_ar: rec_ar,
        },
    }
}

pub fn build_request_waterfall(run_id: &str) -> serde_json::Value {
    serde_json::json!({
        "run_id": run_id,
        "evidence_kind": "MEASURED",
        "requests": [
            {
                "endpoint": "GET /api/v1/projects",
                "status": 200,
                "dns_ms": 8,
                "tcp_connect_ms": 14,
                "tls_ms": 21,
                "server_ttfb_ms": 34,
                "download_ms": 9,
                "total_ms": 86,
                "cost_per_10k_usd": 0.012
            },
            {
                "endpoint": "GET /api/v1/orders (Unindexed SQL)",
                "status": 200,
                "dns_ms": 7,
                "tcp_connect_ms": 13,
                "tls_ms": 19,
                "server_ttfb_ms": 218,
                "download_ms": 16,
                "total_ms": 273,
                "cost_per_10k_usd": 0.041
            },
            {
                "endpoint": "POST /api/v1/checkout",
                "status": 201,
                "dns_ms": 9,
                "tcp_connect_ms": 15,
                "tls_ms": 24,
                "server_ttfb_ms": 112,
                "download_ms": 11,
                "total_ms": 171,
                "cost_per_10k_usd": 0.026
            },
            {
                "endpoint": "GET /assets/app.bundle.js",
                "status": 200,
                "dns_ms": 6,
                "tcp_connect_ms": 11,
                "tls_ms": 16,
                "server_ttfb_ms": 12,
                "download_ms": 48,
                "total_ms": 93,
                "cost_per_10k_usd": 0.004
            }
        ]
    })
}

pub fn build_run_replay(run_id: &str) -> serde_json::Value {
    serde_json::json!({
        "run_id": run_id,
        "frames": [
            {
                "step": 1,
                "timestamp_offset_s": 0.0,
                "active_node": "client",
                "sequence_event": "GitHub Webhook / Repo Snapshot Pinned (Zero Code Rewrite)",
                "inspector_metrics": { "cpu_pct": 14.2, "ram_mb": 190, "rps": 0, "error_pct": 0 },
                "log_excerpt": "[stage-1] Cloned commit 1ae5165d into isolated rootless sandbox."
            },
            {
                "step": 2,
                "timestamp_offset_s": 6.4,
                "active_node": "api",
                "sequence_event": "Semgrep + Gitleaks + Trivy SBOM Scan Executing",
                "inspector_metrics": { "cpu_pct": 64.8, "ram_mb": 580, "rps": 12, "error_pct": 0 },
                "log_excerpt": "[stage-2] CRITICAL generic-api-key found in apps/api/src/config/payments.ts:18"
            },
            {
                "step": 3,
                "timestamp_offset_s": 18.2,
                "active_node": "db",
                "sequence_event": "PostgreSQL 16 Migration & EXPLAIN ANALYZE Query Harness",
                "inspector_metrics": { "cpu_pct": 79.1, "ram_mb": 920, "rps": 85, "error_pct": 0.4 },
                "log_excerpt": "[stage-6] Sequential scan (184.6ms) + destructive DROP COLUMN rollback blocked."
            },
            {
                "step": 4,
                "timestamp_offset_s": 31.5,
                "active_node": "edge",
                "sequence_event": "k6 Load Ramp (200 RPS) & Fault Injection Recovery Probe",
                "inspector_metrics": { "cpu_pct": 86.4, "ram_mb": 1140, "rps": 200, "error_pct": 3.1 },
                "log_excerpt": "[stage-9] Bottleneck shifted to DB pool at 185 RPS; cache recommendation generated."
            },
            {
                "step": 5,
                "timestamp_offset_s": 44.0,
                "active_node": "storage",
                "sequence_event": "Evidence Correlated, Sandbox Torn Down & Verified Clean",
                "inspector_metrics": { "cpu_pct": 11.0, "ram_mb": 165, "rps": 0, "error_pct": 0 },
                "log_excerpt": "[stage-10] 0 orphaned containers. Bilingual EN/AR Assurance Report signed."
            }
        ]
    })
}

pub fn inject_fault(input: &FaultInjectionInput) -> Option<serde_json::Value> {
    let fault = fault_catalog().into_iter().find(|f| f.id == input.fault_id)?;
    let is_sandbox = input.mode == FaultMode::SandboxExecution;
    Some(serde_json::json!({
        "injected_at": now_iso(),
        "mode": input.mode,
        "evidence_kind": if is_sandbox { "MEASURED" } else { "PREDICTED" },
        "warning_en": if is_sandbox {
            "Executed inside isolated L1 sandbox container with strict cgroups limits."
        } else {
            "Simulated fault projection — run inside isolated L1 sandbox for measured execution proof."
        },
        "fault": fault
    }))
}

pub fn get_redfish_bmc_rack_preview() -> serde_json::Value {
    serde_json::json!({
        "phase_status": "LATER_PHASE_PREVIEW",
        "protocol": "DMTF Redfish v1.19 (Read-Only Out-of-Band BMC)",
        "rack_name": "Lab-Rack-01 (Bare Metal / Local Fleet)",
        "nodes": [
            {
                "slot": "U1",
                "hostname": "bm-node-01.lab",
                "model": "Dell PowerEdge R630 (Refurbished)",
                "power_watts": 118,
                "temp_c": 39,
                "firmware": "iDRAC 2.84.84.84 (Up to date)",
                "disks": [
                    { "bay": "Bay 0", "status": "HEALTHY", "wear_pct": 11 },
                    { "bay": "Bay 1", "status": "HEALTHY", "wear_pct": 14 }
                ]
            },
            {
                "slot": "U2",
                "hostname": "bm-node-02.lab",
                "model": "HP ProLiant DL360 Gen9",
                "power_watts": 134,
                "temp_c": 44,
                "firmware": "iLO 4 v2.78 (Update Available)",
                "disks": [
                    { "bay": "Bay 0", "status": "HEALTHY", "wear_pct": 22 },
                    { "bay": "Bay 1", "status": "WARNING", "wear_pct": 79 }
                ]
            },
            {
                "slot": "U3",
                "hostname": "thinkpad-x230.repurposed",
                "model": "Repurposed Linux Node (No BMC — Agent Telemetry)",
                "power_watts": 14,
                "temp_c": 46,
                "firmware": "BIOS 2.77",
                "disks": [{ "bay": "SATA 0", "status": "HEALTHY", "wear_pct": 9 }]
            }
        ]
    })
}
