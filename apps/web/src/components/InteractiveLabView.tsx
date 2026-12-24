import React, { useEffect, useState } from 'react';
import {
  Activity,
  Box,
  Flame,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  api,
  type FaultCatalogItem,
  type RedfishRackResponse,
  type ReplayResponse,
  type ScaleLabResponse,
  type WaterfallResponse,
} from '../api';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  runId: string;
}

export function InteractiveLabView({ locale, runId }: Props) {
  const isRtl = locale === 'ar';
  const [tab, setTab] = useState<'scale' | 'waterfall' | 'replay' | 'redfish'>('scale');

  // Scale Lab state
  const [rps, setRps] = useState(220);
  const [cacheEnabled, setCacheEnabled] = useState(false);
  const [replicas, setReplicas] = useState(1);
  const [queueEnabled, setQueueEnabled] = useState(false);
  const [scaleData, setScaleData] = useState<ScaleLabResponse | null>(null);

  // Waterfall, Replay, Faults, Redfish
  const [waterfall, setWaterfall] = useState<WaterfallResponse | null>(null);
  const [replay, setReplay] = useState<ReplayResponse | null>(null);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(1200);
  const [faults, setFaults] = useState<FaultCatalogItem[]>([]);
  const [injected, setInjected] = useState<{
    mode: string;
    evidence_kind: string;
    warning_en: string;
    fault: FaultCatalogItem;
  } | null>(null);
  const [rack, setRack] = useState<RedfishRackResponse | null>(null);

  useEffect(() => {
    api
      .runScaleLab({
        rps,
        cache_enabled: cacheEnabled,
        load_balancer_replicas: replicas,
        async_queue_enabled: queueEnabled,
      })
      .then(setScaleData)
      .catch(() => setScaleData(null));
  }, [rps, cacheEnabled, replicas, queueEnabled]);

  useEffect(() => {
    api.getWaterfall(runId).then(setWaterfall).catch(() => {});
    api.getReplay(runId).then(setReplay).catch(() => {});
    api.listFaultCatalog().then(setFaults).catch(() => {});
    api.getRedfishRack().then(setRack).catch(() => {});
  }, [runId]);

  useEffect(() => {
    if (!playing || !replay) return;
    const timer = setInterval(() => {
      setFrameIdx((idx) => (idx + 1) % replay.frames.length);
    }, speedMs);
    return () => clearInterval(timer);
  }, [playing, replay, speedMs]);

  const handleInject = async (faultId: string, mode: 'simulation' | 'sandbox_execution') => {
    const res = await api.injectFault({ fault_id: faultId, mode });
    setInjected(res);
  };

  const activeFrame = replay?.frames[frameIdx];

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-6 py-4">
        <p className="text-xs text-zinc-400">
          {isRtl
            ? 'المختبر التفاعلي: جميع السيناريوهات قابلة للتشغيل فعلياً (بدون نصوص تعليمية جامدة).'
            : 'Interactive Workbench: Every scenario enters as a runnable test or fault — never static educational text.'}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['scale', isRtl ? 'مختبر التوسّع Scale Lab' : 'Scale Lab', Sliders],
              ['waterfall', isRtl ? 'شلال التوقيت' : 'Timing Waterfall', Activity],
              ['replay', isRtl ? 'إعادة التشغيل وحقن الأعطال' : 'Run Replay & Faults', Flame],
              ['redfish', isRtl ? 'رفوف Redfish 3D' : 'Redfish BMC 3D Rack', Box],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                tab === id
                  ? 'bg-zinc-100 text-[#09090b]'
                  : 'border border-zinc-800 bg-[#121215] text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 p-6 space-y-6">
        {/* TAB 1: SCALE LAB */}
        {tab === 'scale' && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-5">
              <h2 className="text-sm font-semibold text-white">
                {isRtl ? 'مختبر التوسّع التفاعلي (DB → Cache → LB → Queues)' : 'Interactive Load Ramp (DB → Cache → LB → Queues)'}
              </h2>

              <label className="block space-y-2 text-xs text-zinc-400">
                <div className="flex justify-between">
                  <span>Target Load (RPS)</span>
                  <span className="font-semibold text-white">
                    <bdi dir="ltr">{rps} req/s</bdi>
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={1600}
                  step={20}
                  value={rps}
                  onChange={(e) => setRps(Number(e.target.value))}
                  className="w-full accent-zinc-200"
                />
              </label>

              <div className="space-y-2.5 pt-2 text-xs">
                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
                  <span className="text-zinc-200">Redis Read-Through Cache</span>
                  <input
                    type="checkbox"
                    checked={cacheEnabled}
                    onChange={(e) => setCacheEnabled(e.target.checked)}
                  />
                </label>

                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
                  <span className="text-zinc-200">Load Balancer Replicas</span>
                  <select
                    value={replicas}
                    onChange={(e) => setReplicas(Number(e.target.value))}
                    className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-white"
                  >
                    {[1, 2, 4, 6, 8].map((n) => (
                      <option key={n} value={n}>
                        {n}x API Nodes
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
                  <span className="text-zinc-200">Async BullMQ / Redis Queues</span>
                  <input
                    type="checkbox"
                    checked={queueEnabled}
                    onChange={(e) => setQueueEnabled(e.target.checked)}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-7">
              {scaleData && (
                <>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                      <p className="text-[11px] text-zinc-500">Active Bottleneck</p>
                      <p
                        className={`mt-1 text-sm font-bold ${
                          scaleData.active_bottleneck === 'NONE' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        <bdi dir="ltr">{scaleData.active_bottleneck}</bdi>
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                      <p className="text-[11px] text-zinc-500">Measured p95 Latency</p>
                      <p className="mt-1 text-lg font-semibold text-white">
                        <bdi dir="ltr">{scaleData.p95_latency_ms} ms</bdi>
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                      <p className="text-[11px] text-zinc-500">Breakpoint Sizing Cost</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-400">
                        <bdi dir="ltr">
                          ${scaleData.sizing_recommendation.estimated_monthly_usd}/mo ({scaleData.sizing_recommendation.estimated_monthly_lyd} LYD)
                        </bdi>
                      </p>
                    </div>
                  </div>

                  {/* Utilization Bars */}
                  <div className="space-y-3 pt-1">
                    {(
                      [
                        ['Database (PostgreSQL)', scaleData.stages.database_util_pct],
                        ['Cache (Redis)', scaleData.stages.cache_util_pct],
                        ['Load Balancer / API', scaleData.stages.load_balancer_util_pct],
                        ['Async Queues', scaleData.stages.queues_util_pct],
                      ] as const
                    ).map(([name, pct]) => (
                      <div key={name} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="text-zinc-300">{name}</span>
                          <span className={pct >= 85 ? 'font-semibold text-rose-400' : 'text-zinc-400'}>
                            <bdi dir="ltr">{pct}%</bdi>
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-zinc-900" dir="ltr">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              pct >= 85 ? 'bg-rose-500' : pct >= 60 ? 'bg-amber-400' : 'bg-zinc-300'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5 text-xs text-zinc-200">
                    {isRtl
                      ? scaleData.sizing_recommendation.summary_ar
                      : scaleData.sizing_recommendation.summary_en}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: REQUEST TIMING WATERFALL */}
        {tab === 'waterfall' && waterfall && (
          <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {isRtl ? 'شلال توقيت الطلبات (DNS → Connect → TLS → Server → Download)' : 'Request Timing Waterfall (DNS → Connect → TLS → Server → Download)'}
              </h2>
              <div className="flex flex-wrap gap-3 text-[11px] text-zinc-400">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-zinc-500" /> DNS</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-zinc-400" /> TCP</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-400" /> TLS</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" /> Server TTFB</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-white" /> Download</span>
              </div>
            </div>

            <div className="space-y-3" dir="ltr">
              {waterfall.requests.map((r) => {
                const scale = (ms: number) => `${Math.max(2, (ms / 300) * 100)}%`;
                return (
                  <div key={r.endpoint} className="rounded-lg border border-zinc-800/80 bg-[#0c0c0f] p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between text-xs">
                      <span className="font-mono font-medium text-white">{r.endpoint}</span>
                      <span className="text-zinc-400">
                        HTTP {r.status} • <strong className="text-white">{r.total_ms} ms</strong> • ${r.cost_per_10k_usd}/10k req
                      </span>
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded bg-zinc-900">
                      <div style={{ width: scale(r.dns_ms) }} className="bg-zinc-500" title={`DNS ${r.dns_ms}ms`} />
                      <div style={{ width: scale(r.tcp_connect_ms) }} className="bg-zinc-400" title={`TCP ${r.tcp_connect_ms}ms`} />
                      <div style={{ width: scale(r.tls_ms) }} className="bg-emerald-400" title={`TLS ${r.tls_ms}ms`} />
                      <div style={{ width: scale(r.server_ttfb_ms) }} className="bg-amber-400" title={`Server ${r.server_ttfb_ms}ms`} />
                      <div style={{ width: scale(r.download_ms) }} className="bg-white" title={`Download ${r.download_ms}ms`} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: RUN REPLAY & UNIFIED VISUAL FAULT CATALOG */}
        {tab === 'replay' && replay && activeFrame && (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Synchronized Run Replay */}
            <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {isRtl ? 'إعادة تشغيل متزامنة (Topology + Sequence + Inspector)' : 'Synchronized Run Replay (Topology + Sequence + Inspector)'}
                </h2>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFrameIdx((i) => Math.max(0, i - 1))}
                    className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:text-white"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlaying((p) => !p)}
                    className="flex items-center gap-1 rounded bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b]"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    <span>{playing ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrameIdx((i) => (i + 1) % replay.frames.length)}
                    className="rounded border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-300 hover:text-white"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={speedMs}
                    onChange={(e) => setSpeedMs(Number(e.target.value))}
                    className="rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-300"
                  >
                    <option value={2000}>0.5x</option>
                    <option value={1200}>1x</option>
                    <option value={600}>2x</option>
                  </select>
                </div>
              </div>

              {/* Synchronized Topology Strip */}
              <div className="grid grid-cols-5 gap-2 text-center" dir="ltr">
                {['client', 'edge', 'api', 'db', 'storage'].map((node) => {
                  const isFaultTarget = injected?.fault.target_node === node;
                  const isCurrent = activeFrame.active_node === node;
                  return (
                    <div
                      key={node}
                      className={`rounded-lg border p-3 text-xs font-semibold uppercase transition ${
                        isFaultTarget
                          ? 'border-rose-500 bg-rose-500/15 text-rose-300'
                          : isCurrent
                            ? 'border-zinc-200 bg-zinc-800 text-white'
                            : 'border-zinc-800 bg-[#0c0c0f] text-zinc-500'
                      }`}
                    >
                      {node}
                    </div>
                  );
                })}
              </div>

              {/* Synchronized Sequence & Inspector */}
              <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-4 space-y-2.5 text-xs">
                <div className="flex justify-between text-zinc-400">
                  <span>Step {activeFrame.step} / {replay.frames.length}</span>
                  <bdi dir="ltr">t = +{activeFrame.timestamp_offset_s}s</bdi>
                </div>
                <p className="text-sm font-medium text-white">{activeFrame.sequence_event}</p>
                <div className="grid grid-cols-4 gap-2 pt-1 text-center" dir="ltr">
                  <div className="rounded bg-zinc-900 p-2">
                    <span className="text-[10px] text-zinc-500">CPU</span>
                    <p className="font-semibold text-white">{activeFrame.inspector_metrics.cpu_pct}%</p>
                  </div>
                  <div className="rounded bg-zinc-900 p-2">
                    <span className="text-[10px] text-zinc-500">RAM</span>
                    <p className="font-semibold text-white">{activeFrame.inspector_metrics.ram_mb} MB</p>
                  </div>
                  <div className="rounded bg-zinc-900 p-2">
                    <span className="text-[10px] text-zinc-500">RPS</span>
                    <p className="font-semibold text-white">{activeFrame.inspector_metrics.rps}</p>
                  </div>
                  <div className="rounded bg-zinc-900 p-2">
                    <span className="text-[10px] text-zinc-500">Errors</span>
                    <p className="font-semibold text-rose-400">{activeFrame.inspector_metrics.error_pct}%</p>
                  </div>
                </div>
                <pre dir="ltr" className="overflow-x-auto rounded bg-[#09090b] px-3 py-2 text-[11px] text-zinc-400">
                  {activeFrame.log_excerpt}
                </pre>
              </div>
            </div>

            {/* Unified Visual Fault Catalog */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Zap className="h-4 w-4 text-amber-400" />
                <span>{isRtl ? 'كتالوج الأعطال الموحّد (تشغيل + محاكاة + شرح)' : 'Unified Fault Catalog (Execute + Simulate + Explain)'}</span>
              </div>

              <div className="space-y-2.5">
                {faults.map((f) => (
                  <div key={f.id} className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white">
                        {isRtl ? f.name_ar : f.name_en}
                      </span>
                      <span className="rounded border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5 text-[10px] text-rose-400">
                        {f.target_node}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleInject(f.id, 'simulation')}
                        className="flex-1 rounded border border-zinc-700 bg-zinc-900 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                      >
                        Simulate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleInject(f.id, 'sandbox_execution')}
                        className="flex-1 rounded bg-zinc-100 py-1 text-[11px] font-semibold text-[#09090b] hover:bg-white"
                      >
                        Run in Sandbox
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {injected && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-300">{injected.fault.name_en}</span>
                    <span className="rounded bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300">
                      {injected.evidence_kind}
                    </span>
                  </div>
                  <p className="text-zinc-300">{isRtl ? injected.fault.explanation_ar : injected.fault.explanation_en}</p>
                  <pre dir="ltr" className="overflow-x-auto rounded bg-[#09090b] px-2.5 py-1.5 text-[10px] text-zinc-400">
                    {injected.fault.execution_command}
                  </pre>
                  <p className="text-[11px] text-emerald-400">
                    Fix: {isRtl ? injected.fault.remediation_ar : injected.fault.remediation_en}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: REDFISH BMC 3D/ISOMETRIC RACK VIEW (LATER PHASE PREVIEW) */}
        {tab === 'redfish' && rack && (
          <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">{rack.rack_name}</h2>
                <p className="text-xs text-zinc-400">{rack.protocol}</p>
              </div>
              <span className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300">
                {rack.phase_status}
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-3" dir="ltr">
              {rack.nodes.map((node) => (
                <div
                  key={node.slot}
                  className="rounded-xl border border-zinc-700/80 bg-gradient-to-b from-[#16161b] to-[#0c0c0f] p-4 shadow-lg"
                >
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] font-bold text-[#09090b]">
                      {node.slot}
                    </span>
                    <span className="text-xs font-mono text-zinc-300">{node.hostname}</span>
                  </div>
                  <p className="mt-2.5 text-xs font-medium text-white">{node.model}</p>
                  <p className="mt-1 text-[11px] text-zinc-500">{node.firmware}</p>
                  <div className="mt-3 flex justify-between text-xs text-zinc-400">
                    <span>Power: <strong className="text-white">{node.power_watts}W</strong></span>
                    <span>Temp: <strong className="text-white">{node.temp_c}°C</strong></span>
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {node.disks.map((d) => (
                      <div key={d.bay} className="flex items-center justify-between rounded bg-zinc-950 px-2.5 py-1.5 text-[11px]">
                        <span className="text-zinc-400">{d.bay}</span>
                        <span className={d.status === 'HEALTHY' ? 'text-emerald-400' : 'text-amber-300'}>
                          {d.status} ({d.wear_pct}% wear)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
