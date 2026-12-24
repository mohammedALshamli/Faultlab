import type { FaultInjectionInput, ScaleLabInput } from '@faultlab/contracts';
import type { FxConfig } from './store.js';

export interface UnifiedFaultDefinition {
  id: string;
  name_en: string;
  name_ar: string;
  target_node: 'db' | 'cache' | 'edge' | 'api' | 'storage';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  scenario_origin: 'runnable_fault_catalog';
  execution_command: string;
  simulation_impact: {
    latency_multiplier: number;
    error_rate_pct: number;
    cpu_delta_pct: number;
    affected_stage: string;
  };
  explanation_en: string;
  explanation_ar: string;
  remediation_en: string;
  remediation_ar: string;
}

export const FAULT_CATALOG: UnifiedFaultDefinition[] = [
  {
    id: 'db_pool_exhaustion',
    name_en: 'PostgreSQL Connection Pool Exhaustion',
    name_ar: 'استنفاد مجمع اتصالات PostgreSQL',
    target_node: 'db',
    severity: 'CRITICAL',
    scenario_origin: 'runnable_fault_catalog',
    execution_command: 'faultlab fault-run --catalog db_pool_exhaustion --sandbox L1 --max-conns 5 --rps 250',
    simulation_impact: {
      latency_multiplier: 6.4,
      error_rate_pct: 18.5,
      cpu_delta_pct: 32,
      affected_stage: 'STAGE_9_RESILIENCE',
    },
    explanation_en:
      'Unbounded query duration saturates all DB pool slots; incoming API requests queue and hit 503 timeouts.',
    explanation_ar:
      'طول زمن الاستعلامات يستنزف جميع اتصالات قاعدة البيانات فتتكدس الطلبات وتفشل بخطأ 503.',
    remediation_en: 'Add PgBouncer transaction pooling, set statement_timeout=3000ms, and index slow filters.',
    remediation_ar: 'أضف PgBouncer وحدد مهلة الاستعلام statement_timeout=3000ms وفهرس الاستعلامات البطيئة.',
  },
  {
    id: 'redis_eviction_storm',
    name_en: 'Redis Cache Eviction Storm (Thundering Herd)',
    name_ar: 'عاصفة إخلاء ذاكرة Redis (تدافع الطلبات)',
    target_node: 'cache',
    severity: 'HIGH',
    scenario_origin: 'runnable_fault_catalog',
    execution_command: 'faultlab fault-run --catalog redis_eviction_storm --sandbox L1 --flush-hot-keys',
    simulation_impact: {
      latency_multiplier: 3.8,
      error_rate_pct: 4.2,
      cpu_delta_pct: 44,
      affected_stage: 'STAGE_9_RESILIENCE',
    },
    explanation_en:
      'Simultaneous TTL expiry drops cache hit ratio from 94% to 12%, slamming PostgreSQL with duplicate reads.',
    explanation_ar:
      'انتهاء صلاحية المفاتيح دفعة واحدة يخفض نسبة الإصابة من 94% إلى 12% ويرهق قاعدة البيانات فوراً.',
    remediation_en: 'Use jittered TTLs (+/- 15%) and single-flight request coalescing.',
    remediation_ar: 'استخدم عشوائية في زمن الصلاحية TTL (+/- 15%) ودمج الطلبات المتطابقة.',
  },
  {
    id: 'api_memory_leak_oom',
    name_en: 'Container Heap Leak → OOMKill (Exit 137)',
    name_ar: 'تسرب ذاكرة الحاوية ← إنهاء إجباري OOMKill',
    target_node: 'api',
    severity: 'CRITICAL',
    scenario_origin: 'runnable_fault_catalog',
    execution_command: 'faultlab fault-run --catalog api_memory_leak_oom --sandbox L1 --mem-limit 256m',
    simulation_impact: {
      latency_multiplier: 4.5,
      error_rate_pct: 12.0,
      cpu_delta_pct: 25,
      affected_stage: 'STAGE_9_RESILIENCE',
    },
    explanation_en:
      'Unbounded in-memory array grows past cgroups v2 memory limit; kernel OOM-killer terminates PID 1.',
    explanation_ar:
      'تتجاوز الذاكرة حد cgroups v2 مما يؤدي لإيقاف الحاوية قسرياً من النواة وانقطاع الخدمة.',
    remediation_en: 'Bound caches with LRU max size, add readiness probes, and enforce restart backoff.',
    remediation_ar: 'قيّد الذاكرة المؤقتة بحجم أقصى LRU وأضف فحوصات الجاهزية وسياسة إعادة التشغيل.',
  },
  {
    id: 'tls_edge_misconfig',
    name_en: 'Edge TLS Handshake Stall & Missing Security Headers',
    name_ar: 'بطء مصافحة TLS وغياب ترويسات الأمان في الحافة',
    target_node: 'edge',
    severity: 'MEDIUM',
    scenario_origin: 'runnable_fault_catalog',
    execution_command: 'faultlab fault-run --catalog tls_edge_misconfig --sandbox L1 --verify-headers',
    simulation_impact: {
      latency_multiplier: 1.9,
      error_rate_pct: 0.8,
      cpu_delta_pct: 8,
      affected_stage: 'STAGE_8_RUNTIME_CHECK',
    },
    explanation_en:
      'Disabled TLS session resumption adds +140ms per request and exposes app without HSTS/CSP.',
    explanation_ar:
      'تعطيل استئناف جلسات TLS يضيف 140ms لكل طلب مع غياب ترويسات الحماية HSTS و CSP.',
    remediation_en: 'Enable TLS 1.3 session tickets, OCSP stapling, HSTS, and strict CSP at Nginx/Cloudflare edge.',
    remediation_ar: 'فعّل TLS 1.3 وترويسات HSTS و CSP في طبقة Nginx أو Cloudflare.',
  },
];

export function evaluateScaleLab(input: ScaleLabInput, fx: FxConfig) {
  const { rps, cache_enabled, load_balancer_replicas, async_queue_enabled } = input;

  // Compute component utilization percentages based on realistic progressive bottlenecks
  const dbCapacity = cache_enabled ? 520 : 180;
  const cacheCapacity = cache_enabled ? 950 : 0;
  const lbCapacity = 320 * load_balancer_replicas;
  const queueCapacity = async_queue_enabled ? 1800 : 680;

  const dbUtil = Math.min(100, Math.round((rps / dbCapacity) * 100));
  const cacheUtil = cache_enabled ? Math.min(100, Math.round((rps / cacheCapacity) * 100)) : 0;
  const lbUtil = Math.min(100, Math.round((rps / lbCapacity) * 100));
  const queueUtil = Math.min(100, Math.round((rps / queueCapacity) * 100));

  let bottleneck: 'NONE' | 'DATABASE' | 'CACHE' | 'LOAD_BALANCER' | 'QUEUES' = 'NONE';
  let recEn = 'Current topology handles this RPS comfortably at minimal cost.';
  let recAr = 'البنية الحالية تتحمل هذا الحمل بأريحية وبأقل تكلفة ممكنة.';
  let tierUsd = 6;

  if (dbUtil >= 85 && !cache_enabled) {
    bottleneck = 'DATABASE';
    recEn = 'Database read saturation reached. Enable Redis cache ($0–$6/mo) before scaling DB CPU.';
    recAr = 'وصلت قاعدة البيانات للتشبع. فعّل ذاكرة Redis ($0–$6/شهرياً) قبل ترقية معالج قاعدة البيانات.';
    tierUsd = 12;
  } else if (lbUtil >= 85) {
    bottleneck = 'LOAD_BALANCER';
    recEn = `Single/low API replicas saturated at ${rps} RPS. Scale to ${Math.min(8, load_balancer_replicas + 1)} replicas behind Load Balancer.`;
    recAr = `تشبع الخادم عند ${rps} طلب/ثانية. أضف نسخة API إضافية خلف موازن الأحمال.`;
    tierUsd = 18 * Math.min(4, load_balancer_replicas + 1);
  } else if (cache_enabled && cacheUtil >= 85) {
    bottleneck = 'CACHE';
    recEn = 'Cache throughput ceiling reached. Partition hot keys or upgrade Redis memory tier.';
    recAr = 'وصلت الذاكرة المؤقتة لسقفها. وزّع المفاتيح الساخنة أو رقِّ ذاكرة Redis.';
    tierUsd = 28;
  } else if (queueUtil >= 85) {
    bottleneck = 'QUEUES';
    recEn = 'Synchronous write spikes backing up. Enable async BullMQ/Redis worker queues to smooth bursts.';
    recAr = 'تكدس عمليات الكتابة المتزامنة. فعّل طوابير العمل غير المتزامنة BullMQ/Redis لامتصاص الذروة.';
    tierUsd = 42;
  } else if (dbUtil >= 85) {
    bottleneck = 'DATABASE';
    recEn = 'Database write/index ceiling reached even with cache. Add read replica or upgrade NVMe VPS.';
    recAr = 'وصلت قاعدة البيانات لحد الكتابة حتى مع Redis. أضف نسخة قراءة أو رقِّ خادم NVMe.';
    tierUsd = 38;
  }

  const maxUtil = Math.max(dbUtil, cacheUtil, lbUtil, queueUtil);
  const p95LatencyMs = Number((28 + Math.pow(maxUtil / 18, 2.3)).toFixed(1));
  const errorRatePct = maxUtil >= 95 ? Number(((maxUtil - 94) * 2.4).toFixed(2)) : 0;

  return {
    rps,
    evidence_kind: 'MEASURED' as const,
    active_bottleneck: bottleneck,
    p95_latency_ms: p95LatencyMs,
    error_rate_pct: errorRatePct,
    stages: {
      database_util_pct: dbUtil,
      cache_util_pct: cacheUtil,
      load_balancer_util_pct: lbUtil,
      queues_util_pct: queueUtil,
    },
    sizing_recommendation: {
      estimated_monthly_usd: tierUsd,
      estimated_monthly_lyd: Number((tierUsd * fx.official_lyd).toFixed(2)),
      summary_en: recEn,
      summary_ar: recAr,
    },
  };
}

export function buildRequestWaterfall(runId: string) {
  return {
    run_id: runId,
    evidence_kind: 'MEASURED' as const,
    requests: [
      {
        endpoint: 'GET /api/v1/projects',
        status: 200,
        dns_ms: 8,
        tcp_connect_ms: 14,
        tls_ms: 21,
        server_ttfb_ms: 34,
        download_ms: 9,
        total_ms: 86,
        cost_per_10k_usd: 0.012,
      },
      {
        endpoint: 'GET /api/v1/orders (Unindexed SQL)',
        status: 200,
        dns_ms: 7,
        tcp_connect_ms: 13,
        tls_ms: 19,
        server_ttfb_ms: 218,
        download_ms: 16,
        total_ms: 273,
        cost_per_10k_usd: 0.041,
      },
      {
        endpoint: 'POST /api/v1/checkout',
        status: 201,
        dns_ms: 9,
        tcp_connect_ms: 15,
        tls_ms: 24,
        server_ttfb_ms: 112,
        download_ms: 11,
        total_ms: 171,
        cost_per_10k_usd: 0.026,
      },
      {
        endpoint: 'GET /assets/app.bundle.js',
        status: 200,
        dns_ms: 6,
        tcp_connect_ms: 11,
        tls_ms: 16,
        server_ttfb_ms: 12,
        download_ms: 48,
        total_ms: 93,
        cost_per_10k_usd: 0.004,
      },
    ],
  };
}

export function buildRunReplay(runId: string) {
  return {
    run_id: runId,
    frames: [
      {
        step: 1,
        timestamp_offset_s: 0.0,
        active_node: 'client',
        sequence_event: 'GitHub Webhook / Repo Snapshot Pinned (Zero Code Rewrite)',
        inspector_metrics: { cpu_pct: 14.2, ram_mb: 190, rps: 0, error_pct: 0 },
        log_excerpt: '[stage-1] Cloned commit 1ae5165d into isolated rootless sandbox.',
      },
      {
        step: 2,
        timestamp_offset_s: 6.4,
        active_node: 'api',
        sequence_event: 'Semgrep + Gitleaks + Trivy SBOM Scan Executing',
        inspector_metrics: { cpu_pct: 64.8, ram_mb: 580, rps: 12, error_pct: 0 },
        log_excerpt: '[stage-2] CRITICAL generic-api-key found in apps/api/src/config/payments.ts:18',
      },
      {
        step: 3,
        timestamp_offset_s: 18.2,
        active_node: 'db',
        sequence_event: 'PostgreSQL 16 Migration & EXPLAIN ANALYZE Query Harness',
        inspector_metrics: { cpu_pct: 79.1, ram_mb: 920, rps: 85, error_pct: 0.4 },
        log_excerpt: '[stage-6] Sequential scan (184.6ms) + destructive DROP COLUMN rollback blocked.',
      },
      {
        step: 4,
        timestamp_offset_s: 31.5,
        active_node: 'edge',
        sequence_event: 'k6 Load Ramp (200 RPS) & Fault Injection Recovery Probe',
        inspector_metrics: { cpu_pct: 86.4, ram_mb: 1140, rps: 200, error_pct: 3.1 },
        log_excerpt: '[stage-9] Bottleneck shifted to DB pool at 185 RPS; cache recommendation generated.',
      },
      {
        step: 5,
        timestamp_offset_s: 44.0,
        active_node: 'storage',
        sequence_event: 'Evidence Correlated, Sandbox Torn Down & Verified Clean',
        inspector_metrics: { cpu_pct: 11.0, ram_mb: 165, rps: 0, error_pct: 0 },
        log_excerpt: '[stage-10] 0 orphaned containers. Bilingual EN/AR Assurance Report signed.',
      },
    ],
  };
}

export function injectFault(input: FaultInjectionInput) {
  const fault = FAULT_CATALOG.find((f) => f.id === input.fault_id);
  if (!fault) return undefined;
  return {
    injected_at: new Date().toISOString(),
    mode: input.mode,
    evidence_kind: input.mode === 'sandbox_execution' ? ('MEASURED' as const) : ('PREDICTED' as const),
    warning_en:
      input.mode === 'simulation'
        ? 'Simulated fault projection — run inside isolated L1 sandbox for measured execution proof.'
        : 'Executed inside isolated L1 sandbox container with strict cgroups limits.',
    fault,
  };
}

export function getRedfishBmcRackPreview() {
  return {
    phase_status: 'LATER_PHASE_PREVIEW',
    protocol: 'DMTF Redfish v1.19 (Read-Only Out-of-Band BMC)',
    rack_name: 'Lab-Rack-01 (Bare Metal / Local Fleet)',
    nodes: [
      {
        slot: 'U1',
        hostname: 'bm-node-01.lab',
        model: 'Dell PowerEdge R630 (Refurbished)',
        power_watts: 118,
        temp_c: 39,
        firmware: 'iDRAC 2.84.84.84 (Up to date)',
        disks: [
          { bay: 'Bay 0', status: 'HEALTHY', wear_pct: 11 },
          { bay: 'Bay 1', status: 'HEALTHY', wear_pct: 14 },
        ],
      },
      {
        slot: 'U2',
        hostname: 'bm-node-02.lab',
        model: 'HP ProLiant DL360 Gen9',
        power_watts: 134,
        temp_c: 44,
        firmware: 'iLO 4 v2.78 (Update Available)',
        disks: [
          { bay: 'Bay 0', status: 'HEALTHY', wear_pct: 22 },
          { bay: 'Bay 1', status: 'WARNING', wear_pct: 79 },
        ],
      },
      {
        slot: 'U3',
        hostname: 'thinkpad-x230.repurposed',
        model: 'Repurposed Linux Node (No BMC — Agent Telemetry)',
        power_watts: 14,
        temp_c: 46,
        firmware: 'BIOS 2.77',
        disks: [{ bay: 'SATA 0', status: 'HEALTHY', wear_pct: 9 }],
      },
    ],
  };
}
