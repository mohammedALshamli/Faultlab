import { useState } from 'react';
import { Activity, Flame, Gauge, Play, Zap } from 'lucide-react';
import type { Locale } from './IntakeScreen';

interface LoadStageResult {
  stage_name: string;
  target_concurrency: number;
  requests_sent: number;
  succeeded: number;
  failed: number;
  achieved_rps: number;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  error_rate_pct: number;
}

interface LoadRampResult {
  target_url: string;
  driver_used: string;
  evidence_kind: string;
  k6_script: string;
  stages: LoadStageResult[];
  peak_rps: number;
  break_point_rps: number | null;
}

interface TimingWaterfallResult {
  target_url: string;
  status_code: number;
  bytes_received: number;
  dns_ms: number;
  connect_ms: number;
  tls_ms: number;
  ttfb_ms: number;
  download_ms: number;
  total_ms: number;
  evidence_kind: string;
}

interface RecoveryTestResult {
  mode: string;
  pre_kill_ok: boolean;
  post_kill_recovered: boolean;
  recovery_ms: number;
  probes_attempted: number;
  detail: string;
}

interface ScaleStageNode {
  stage: number;
  architecture: string;
  architecture_ar: string;
  bottleneck: string;
  bottleneck_ar: string;
  break_point_rps: number;
  p95_at_breakpoint_ms: number;
  vps_sizing: string;
  monthly_cost_usd: number;
  monthly_cost_lyd: number;
}

interface ScaleLabResult {
  evidence_kind: string;
  note: string;
  stages: ScaleStageNode[];
}

export function ScaleLabScreen({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [targetUrl, setTargetUrl] = useState('http://127.0.0.1:4000/health/live');
  const [waterfall, setWaterfall] = useState<TimingWaterfallResult | null>(null);
  const [ramp, setRamp] = useState<LoadRampResult | null>(null);
  const [recovery, setRecovery] = useState<RecoveryTestResult | null>(null);
  const [scale, setScale] = useState<ScaleLabResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const runWaterfall = async () => {
    setBusy('waterfall');
    setErr(null);
    try {
      const r = await fetch('/api/v1/load/waterfall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_url: targetUrl }),
      });
      if (!r.ok) throw new Error(await r.text());
      setWaterfall((await r.json()) as TimingWaterfallResult);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const runRamp = async () => {
    setBusy('ramp');
    setErr(null);
    try {
      const r = await fetch('/api/v1/load/ramp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_url: targetUrl, stages: [2, 6, 10], requests_per_stage: 10 }),
      });
      if (!r.ok) throw new Error(await r.text());
      setRamp((await r.json()) as LoadRampResult);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const runRecovery = async () => {
    setBusy('recovery');
    setErr(null);
    try {
      const r = await fetch('/api/v1/load/recovery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sandbox_recovery_drill: true }),
      });
      if (!r.ok) throw new Error(await r.text());
      setRecovery((await r.json()) as RecoveryTestResult);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const runScale = async () => {
    setBusy('scale');
    setErr(null);
    try {
      const baseLat = waterfall ? Math.max(5, waterfall.total_ms) : 28;
      const r = await fetch('/api/v1/scale/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseline_latency_ms: baseLat,
          baseline_cpu_ms_per_req: 6.0,
          baseline_ram_mb: 160.0,
          db_query_share_pct: 60.0,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      setScale((await r.json()) as ScaleLabResult);
    } catch (e) {
      setErr(String(e));
    } finally {
      setBusy(null);
    }
  };

  const wfBars = waterfall
    ? [
        { label: 'DNS', ms: waterfall.dns_ms, color: 'bg-sky-400' },
        { label: 'TCP Connect', ms: waterfall.connect_ms, color: 'bg-indigo-400' },
        { label: 'TLS', ms: waterfall.tls_ms, color: 'bg-violet-400' },
        { label: 'TTFB', ms: waterfall.ttfb_ms, color: 'bg-emerald-400' },
        { label: 'Download', ms: waterfall.download_ms, color: 'bg-zinc-300' },
      ]
    : [];
  const maxWf = waterfall ? Math.max(1, waterfall.total_ms) : 1;

  return (
    <div className="p-6 space-y-6" data-testid="scale-lab-screen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
            SCREEN 02 / 07 · LOAD, WATERFALL, RECOVERY & SCALE LAB
          </p>
          <h1
            data-testid="active-screen-title"
            className="mt-0.5 text-xl font-semibold tracking-tight text-white"
          >
            {isAr ? 'مختبر التوسّع' : 'Scale Lab'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            dir="ltr"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            className="w-64 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 font-mono text-xs text-zinc-200 outline-none focus:border-zinc-600"
          />
          <button
            type="button"
            data-testid="run-waterfall-btn"
            disabled={busy !== null}
            onClick={() => void runWaterfall()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-zinc-500 cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>{isAr ? 'قياس الشلال الزمني' : 'Timing Waterfall'}</span>
          </button>
          <button
            type="button"
            data-testid="run-ramp-btn"
            disabled={busy !== null}
            onClick={() => void runRamp()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-zinc-500 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{isAr ? 'اختبار الحمل (k6/HTTP)' : 'Run Load Ramp'}</span>
          </button>
          <button
            type="button"
            data-testid="run-recovery-btn"
            disabled={busy !== null}
            onClick={() => void runRecovery()}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-zinc-500 cursor-pointer"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{isAr ? 'اختبار التعافي (Kill)' : 'Kill Recovery Drill'}</span>
          </button>
          <button
            type="button"
            data-testid="run-scale-sim-btn"
            disabled={busy !== null}
            onClick={() => void runScale()}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white cursor-pointer"
          >
            <Gauge className="h-3.5 w-3.5" />
            <span>{isAr ? 'محاكاة التوسّع' : 'Simulate Scale Stages'}</span>
          </button>
        </div>
      </div>

      {err && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-200">
          {err}
        </div>
      )}

      {/* Request Timing Waterfall (MEASURED) */}
      {waterfall && (
        <section
          data-testid="waterfall-result"
          className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              {isAr
                ? 'شلال توقيت الطلب الفعلي (DNS → Connect → TLS → TTFB → Download)'
                : 'Measured Request Timing Waterfall (DNS → Connect → TLS → TTFB → Download)'}
            </h2>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] text-emerald-300">
              <bdi dir="ltr">
                {waterfall.evidence_kind} · HTTP {waterfall.status_code} · {waterfall.total_ms}ms ·{' '}
                {waterfall.bytes_received}B
              </bdi>
            </span>
          </div>
          <div className="space-y-2.5" dir="ltr">
            {wfBars.map((b) => (
              <div key={b.label} className="grid grid-cols-12 items-center gap-3 text-xs">
                <span className="col-span-2 font-mono text-zinc-400">{b.label}</span>
                <div className="col-span-8 h-3 rounded bg-zinc-900 overflow-hidden">
                  <div
                    className={`h-full ${b.color}`}
                    style={{ width: `${Math.max(2, Math.min(100, (b.ms / maxWf) * 100))}%` }}
                  />
                </div>
                <span className="col-span-2 text-right font-mono text-zinc-200">
                  {b.ms.toFixed(2)} ms
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Load Ramp + k6 Script (MEASURED) */}
      {ramp && (
        <section
          data-testid="ramp-result"
          className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              {isAr ? 'نتائج اختبار الحمل المقاسة' : 'Measured Staged Load Ramp Results'}
            </h2>
            <span className="font-mono text-xs text-emerald-300">
              <bdi dir="ltr">
                {ramp.evidence_kind} · Peak {ramp.peak_rps} RPS · {ramp.driver_used}
              </bdi>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs font-mono">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-500">
                  <th className="py-2 text-start">Stage</th>
                  <th className="py-2 text-start">RPS</th>
                  <th className="py-2 text-start">p50</th>
                  <th className="py-2 text-start">p95</th>
                  <th className="py-2 text-start">p99</th>
                  <th className="py-2 text-start">Error %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-zinc-200">
                {ramp.stages.map((s) => (
                  <tr key={s.stage_name}>
                    <td className="py-2">{s.stage_name}</td>
                    <td className="py-2">{s.achieved_rps}</td>
                    <td className="py-2">{s.p50_ms} ms</td>
                    <td className="py-2">{s.p95_ms} ms</td>
                    <td className="py-2">{s.p99_ms} ms</td>
                    <td className="py-2">{s.error_rate_pct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="rounded-lg border border-zinc-800 bg-[#09090b] p-3">
            <summary className="cursor-pointer font-mono text-xs text-zinc-400">
              {isAr ? 'عرض سكربت k6 المولّد' : 'View Generated k6 Ramp Script'}
            </summary>
            <pre dir="ltr" className="mt-2 overflow-x-auto font-mono text-[11px] text-zinc-300">
              {ramp.k6_script}
            </pre>
          </details>
        </section>
      )}

      {/* Recovery Drill (MEASURED) */}
      {recovery && (
        <section
          data-testid="recovery-result"
          className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="h-4 w-4 text-emerald-400" />
              <span>
                {isAr ? 'نتيجة اختبار التعافي بعد الإيقاف القسري' : 'Kill & Recovery Drill Result'}
              </span>
            </div>
            <span className="font-mono text-xs text-emerald-300">
              <bdi dir="ltr">
                MEASURED · {recovery.recovery_ms}ms · recovered={String(recovery.post_kill_recovered)}
              </bdi>
            </span>
          </div>
          <p className="font-mono text-xs text-zinc-400">
            <bdi dir="ltr">{recovery.detail}</bdi>
          </p>
        </section>
      )}

      {/* Scale Lab Bottleneck Progression (PREDICTED) */}
      {scale && (
        <section
          data-testid="scale-sim-result"
          className="rounded-xl border border-amber-500/20 bg-[#111114] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isAr
                  ? 'مسار اختناقات التوسّع (DB → Cache → LB → Queue)'
                  : 'Scale Progression Bottleneck Model (DB → Cache → LB → Queue)'}
              </h2>
              <p className="text-xs text-zinc-400">{scale.note}</p>
            </div>
            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
              {scale.evidence_kind}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {scale.stages.map((st) => (
              <div
                key={st.stage}
                className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between font-mono text-zinc-500">
                  <span>STAGE 0{st.stage}</span>
                  <span className="text-white font-semibold">{st.break_point_rps} RPS</span>
                </div>
                <p className="font-semibold text-zinc-100">
                  {isAr ? st.architecture_ar : st.architecture}
                </p>
                <p className="text-zinc-400">
                  <span className="text-amber-300">{isAr ? 'الاختناق: ' : 'Bottleneck: '}</span>
                  {isAr ? st.bottleneck_ar : st.bottleneck}
                </p>
                <div className="border-t border-zinc-800/80 pt-2 font-mono text-[11px] text-zinc-300">
                  <div>
                    <bdi dir="ltr">{st.vps_sizing}</bdi>
                  </div>
                  <div className="mt-0.5 text-emerald-300">
                    <bdi dir="ltr">
                      ${st.monthly_cost_usd.toFixed(2)}/mo · {st.monthly_cost_lyd.toFixed(2)} LYD
                    </bdi>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
