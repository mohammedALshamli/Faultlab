import { useEffect, useState } from 'react';
import { Activity, Flame, RefreshCw, Terminal } from 'lucide-react';
import type { StreamTick } from '../contracts';
import { MonochromeAreaChart } from '../components/Charts';
import type { Locale } from './IntakeScreen';

interface FaultDefinition {
  id: string;
  name_en: string;
  name_ar: string;
  category: string;
  default_target_node: string;
  severity: string;
}

interface TopologyNodeImpact {
  node_id: string;
  label_en: string;
  label_ar: string;
  health: string;
  baseline_latency_ms: number;
  injected_latency_ms: number;
  error_rate_pct: number;
  hop_order: number;
}

interface FaultInjectionResult {
  definition: FaultDefinition;
  target_node: string;
  evidence_kind: string;
  execution: {
    mode: string;
    target_node: string;
    command: string;
    toxiproxy_toxic: Record<string, unknown>;
  };
  simulation: TopologyNodeImpact[];
  explanation: {
    mechanism_en: string;
    mechanism_ar: string;
    mitigation_en: string;
    mitigation_ar: string;
    prometheus_alert: string;
  };
}

export function ObservabilityFaultsScreen({
  locale,
  lastTick,
  cpuHistory,
}: {
  locale: Locale;
  lastTick: StreamTick | null;
  cpuHistory: number[];
}) {
  const isAr = locale === 'ar';
  const [catalog, setCatalog] = useState<FaultDefinition[]>([]);
  const [faultId, setFaultId] = useState('db_pool_exhaustion');
  const [intensity, setIntensity] = useState(1.0);
  const [injection, setInjection] = useState<FaultInjectionResult | null>(null);
  const [promMetrics, setPromMetrics] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch('/api/v1/faults/catalog')
      .then(async (r) => (r.ok ? ((await r.json()) as FaultDefinition[]) : []))
      .then((list) => {
        setCatalog(list);
        if (list.length > 0 && !list.some((f) => f.id === faultId)) {
          setFaultId(list[0]!.id);
        }
      })
      .catch(() => {});

    fetch('/metrics')
      .then(async (r) => (r.ok ? await r.text() : ''))
      .then(setPromMetrics)
      .catch(() => {});
  }, [faultId]);

  const handleInject = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/v1/faults/inject', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fault_id: faultId, intensity }),
      });
      if (r.ok) {
        setInjection((await r.json()) as FaultInjectionResult);
      }
    } finally {
      setLoading(false);
    }
  };

  const healthColor = (h: string) =>
    h === 'failed'
      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
      : h === 'degraded'
        ? 'border-amber-500/50 bg-amber-500/10 text-amber-200'
        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200';

  return (
    <div className="p-6 space-y-6" data-testid="observability-screen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
            SCREEN 04 / 07 · PROMETHEUS / GRAFANA / LOKI & VISUAL FAULT INJECTION
          </p>
          <h1
            data-testid="active-screen-title"
            className="mt-0.5 text-xl font-semibold tracking-tight text-white"
          >
            {isAr ? 'المراقبة وحقن الأعطال' : 'Observability & Faults'}
          </h1>
        </div>
        <span className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 font-mono text-xs text-zinc-300">
          <bdi dir="ltr">deploy/observability/docker-compose.observability.yml</bdi>
        </span>
      </div>

      {/* Live SSE Chart + Prometheus /metrics */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-7">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" />
              <span>{isAr ? 'بث SSE المباشر للموارد' : 'Live SSE Control Plane Stream'}</span>
            </h2>
            <span className="font-mono text-xs text-zinc-400">
              <bdi dir="ltr">{lastTick ? `SSE #${lastTick.seq}` : 'waiting'}</bdi>
            </span>
          </div>
          <MonochromeAreaChart
            points={cpuHistory}
            activeLabel={lastTick ? `SSE #${lastTick.seq}` : 'Live'}
            tooltipTitle="Control Plane"
            tooltipMetric="CPU"
            tooltipValue={lastTick ? `${lastTick.cpu_pct.toFixed(1)}%` : '12.0%'}
          />
        </div>

        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Terminal className="h-4 w-4 text-zinc-400" />
              <span>{isAr ? 'مقاييس Prometheus الحية' : 'Live Prometheus /metrics'}</span>
            </h2>
            <button
              type="button"
              onClick={() =>
                void fetch('/metrics')
                  .then((r) => r.text())
                  .then(setPromMetrics)
              }
              className="rounded border border-zinc-800 p-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
          <pre
            dir="ltr"
            className="max-h-48 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3 font-mono text-[11px] text-zinc-300"
          >
            {promMetrics || '# Loading /metrics...'}
          </pre>
        </div>
      </div>

      {/* Visual Fault Injection (1 definition -> execution + simulation + explanation) */}
      <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Flame className="h-4 w-4 text-rose-400" />
              <span>
                {isAr
                  ? 'حقن الأعطال المرئي على الطوبولوجيا (تعريف واحد → تنفيذ + محاكاة + شرح)'
                  : 'Visual Fault Injection (Single Definition → Execution + Simulation + Explanation)'}
              </span>
            </h2>
            <p className="text-xs text-zinc-400">
              {isAr
                ? 'اختر عطلاً من الكتالوج لتوليد أمر التنفيذ ومحاكاة انتشاره على العقد وشرحه الهندسي.'
                : 'Pick a fault from the catalog to generate its execution rule, topology propagation, and bilingual explanation.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              data-testid="fault-catalog-select"
              value={faultId}
              onChange={(e) => setFaultId(e.target.value)}
              className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs text-zinc-200"
            >
              {catalog.map((f) => (
                <option key={f.id} value={f.id}>
                  {isAr ? f.name_ar : f.name_en} ({f.category})
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.2"
              min="0.2"
              max="3"
              value={intensity}
              onChange={(e) => setIntensity(Number(e.target.value))}
              className="w-16 rounded-lg border border-zinc-800 bg-[#121215] px-2 py-1.5 font-mono text-xs text-zinc-200"
            />
            <button
              type="button"
              data-testid="inject-fault-btn"
              disabled={loading}
              onClick={() => void handleInject()}
              className="rounded-lg bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white cursor-pointer"
            >
              {isAr ? 'حقن على الطوبولوجيا' : 'Inject on Topology'}
            </button>
          </div>
        </div>

        {injection && (
          <div data-testid="fault-injection-result" className="space-y-4">
            {/* Topology Nodes Impact Strip */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {injection.simulation.map((node) => (
                <div
                  key={node.node_id}
                  className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${healthColor(node.health)}`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px] uppercase">
                    <span>{node.health}</span>
                    <span>{node.hop_order === 0 ? 'ORIGIN' : node.hop_order < 99 ? `HOP +${node.hop_order}` : 'ISOLATED'}</span>
                  </div>
                  <p className="font-semibold">{isAr ? node.label_ar : node.label_en}</p>
                  <div className="font-mono text-[11px] opacity-90">
                    <bdi dir="ltr">
                      {node.baseline_latency_ms}ms → {node.injected_latency_ms}ms
                    </bdi>
                  </div>
                  <div className="font-mono text-[11px] opacity-90">
                    <bdi dir="ltr">Errors: {node.error_rate_pct}%</bdi>
                  </div>
                </div>
              ))}
            </div>

            {/* Triple Output Cards */}
            <div className="grid gap-4 lg:grid-cols-3 text-xs">
              <div className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-2">
                <p className="font-mono text-[11px] font-semibold text-zinc-400">
                  1. EXECUTION ARTIFACT
                </p>
                <pre dir="ltr" className="overflow-x-auto font-mono text-[11px] text-emerald-300">
                  {injection.execution.command}
                </pre>
                <pre dir="ltr" className="overflow-x-auto font-mono text-[11px] text-zinc-400">
                  {JSON.stringify(injection.execution.toxiproxy_toxic, null, 2)}
                </pre>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-2">
                <p className="font-mono text-[11px] font-semibold text-amber-300">
                  2. SIMULATION ({injection.evidence_kind})
                </p>
                <p className="text-zinc-300">
                  {isAr ? injection.explanation.mechanism_ar : injection.explanation.mechanism_en}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-2">
                <p className="font-mono text-[11px] font-semibold text-sky-300">
                  3. MITIGATION & PROMETHEUS ALERT
                </p>
                <p className="text-zinc-300">
                  {isAr ? injection.explanation.mitigation_ar : injection.explanation.mitigation_en}
                </p>
                <code dir="ltr" className="block rounded bg-[#09090b] p-2 text-[11px] text-zinc-400">
                  {injection.explanation.prometheus_alert}
                </code>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
