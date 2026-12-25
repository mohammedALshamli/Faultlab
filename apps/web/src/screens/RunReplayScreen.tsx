import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { IntakeRunRecord, TimelineEvent } from '../contracts';
import type { Locale } from './IntakeScreen';

const TOPOLOGY_NODES = [
  { id: 'git_intake', x: 60, y: 80, en: 'Git Intake', ar: 'استلام Git' },
  { id: 'docker_validator', x: 185, y: 80, en: 'Docker / CI', ar: 'Docker و CI' },
  { id: 'security_engine', x: 310, y: 80, en: 'Security / SBOM', ar: 'الأمن والـ SBOM' },
  { id: 'qa_runner', x: 435, y: 80, en: 'QA Runner', ar: 'منفذ QA' },
  { id: 'report_engine', x: 560, y: 80, en: 'Assurance Store', ar: 'سجل الضمان' },
];

export function RunReplayScreen({
  locale,
  activeRunId,
}: {
  locale: Locale;
  activeRunId: string | null;
}) {
  const isAr = locale === 'ar';
  const [runs, setRuns] = useState<IntakeRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>(activeRunId ?? '');
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);

  useEffect(() => {
    let mounted = true;
    fetch('/api/v1/intake/runs')
      .then(async (r) => (r.ok ? ((await r.json()) as IntakeRunRecord[]) : []))
      .then((list) => {
        if (!mounted) return;
        setRuns(list);
        if (activeRunId) {
          setSelectedRunId(activeRunId);
        } else if (!selectedRunId && list.length > 0) {
          setSelectedRunId(list[0]!.id);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeRunId, selectedRunId]);

  useEffect(() => {
    if (!selectedRunId) return;
    let mounted = true;
    fetch(`/api/v1/runs/${encodeURIComponent(selectedRunId)}/replay`)
      .then(async (r) => (r.ok ? ((await r.json()) as TimelineEvent[]) : []))
      .then((evts) => {
        if (mounted) {
          setEvents(evts);
          setCursor(0);
          setPlaying(false);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [selectedRunId]);

  useEffect(() => {
    if (!playing || events.length === 0) return;
    const ms = Math.max(250, Math.round(1200 / speed));
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        if (prev >= events.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [playing, speed, events.length]);

  const current = events[cursor] ?? null;

  return (
    <div className="p-6 space-y-6" data-testid="run-replay-screen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
            SCREEN 03 / 07 · SYNCHRONIZED TOPOLOGY + SEQUENCE + INSPECTOR REPLAY
          </p>
          <h1
            data-testid="active-screen-title"
            className="mt-0.5 text-xl font-semibold tracking-tight text-white"
          >
            {isAr ? 'إعادة تشغيل المسار' : 'Run Replay'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            data-testid="replay-run-select"
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 font-mono text-xs text-zinc-200"
          >
            {runs.length === 0 && (
              <option value="">{isAr ? 'لا توجد تشغيلات محفوظة' : 'No runs stored'}</option>
            )}
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} — {r.branch} ({r.timeline.length} events)
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="replay-step-back"
            disabled={cursor <= 0}
            onClick={() => setCursor((c) => Math.max(0, c - 1))}
            className="rounded-lg border border-zinc-800 bg-[#121215] p-2 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40 cursor-pointer"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            data-testid="replay-play-toggle"
            disabled={events.length === 0}
            onClick={() => setPlaying((p) => !p)}
            className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b] disabled:opacity-40 cursor-pointer"
          >
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span>{playing ? (isAr ? 'إيقاف' : 'Pause') : isAr ? 'تشغيل' : 'Play'}</span>
          </button>
          <button
            type="button"
            data-testid="replay-step-forward"
            disabled={cursor >= events.length - 1}
            onClick={() => setCursor((c) => Math.min(events.length - 1, c + 1))}
            className="rounded-lg border border-zinc-800 bg-[#121215] p-2 text-zinc-300 hover:bg-zinc-900 disabled:opacity-40 cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCursor(0);
              setPlaying(false);
            }}
            className="rounded-lg border border-zinc-800 bg-[#121215] p-2 text-zinc-300 hover:bg-zinc-900 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <select
            data-testid="replay-speed-select"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="rounded-lg border border-zinc-800 bg-[#121215] px-2.5 py-1.5 font-mono text-xs text-zinc-200"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>
        </div>
      </div>

      {/* Synchronized Timeline Scrubber */}
      {events.length > 0 && (
        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-2">
          <div className="flex items-center justify-between font-mono text-xs text-zinc-400">
            <span>
              FRAME {cursor + 1} / {events.length}
            </span>
            <span data-testid="replay-active-stage" className="text-white">
              {current?.stage ?? '-'}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, events.length - 1)}
            value={cursor}
            onChange={(e) => setCursor(Number(e.target.value))}
            className="w-full accent-zinc-200"
          />
        </div>
      )}

      {/* 3 Synced Panels: Topology + Sequence + Inspector */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Panel 1: Topology SVG */}
        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-7 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {isAr ? 'طوبولوجيا المسار المتزامنة' : 'Synced Pipeline Topology'}
          </h2>
          <div dir="ltr">
            <svg viewBox="0 0 620 155" className="w-full h-40">
            {TOPOLOGY_NODES.slice(0, -1).map((n, idx) => {
              const nxt = TOPOLOGY_NODES[idx + 1]!;
              return (
                <line
                  key={n.id}
                  x1={n.x + 42}
                  y1={n.y}
                  x2={nxt.x - 42}
                  y2={nxt.y}
                  stroke="#3f3f46"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                />
              );
            })}
            {TOPOLOGY_NODES.map((n) => {
              const active =
                current?.node_id === n.id ||
                (current?.node_id === 'python_engines' && n.id === 'security_engine') ||
                (current?.node_id === 'control_plane' && n.id === 'git_intake');
              return (
                <g key={n.id} transform={`translate(${n.x - 44}, ${n.y - 26})`}>
                  <rect
                    width="88"
                    height="52"
                    rx="8"
                    fill={active ? '#18181b' : '#0a0a0c'}
                    stroke={active ? '#34d399' : '#27272a'}
                    strokeWidth={active ? '2' : '1'}
                  />
                  <text
                    x="44"
                    y="30"
                    textAnchor="middle"
                    fill={active ? '#ffffff' : '#a1a1aa'}
                    fontSize="10"
                    fontWeight={active ? '700' : '500'}
                  >
                    {n.en}
                  </text>
                </g>
              );
            })}
            </svg>
          </div>

          {/* Panel 2: Sequence Timeline */}
          <h2 className="pt-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {isAr ? 'مخطط التسلسل الزمني للأدلة' : 'Synchronized Sequence Flow'}
          </h2>
          <div className="space-y-1.5">
            {events.length === 0 ? (
              <p className="text-xs text-zinc-500">
                {isAr
                  ? 'نفّذ فحص استلام في الشاشة 1 لإنشاء خط زمني حقيقي في SQLite.'
                  : 'Run an intake scan in Screen 1 to populate a persisted SQLite incident timeline.'}
              </p>
            ) : (
              events.map((ev, idx) => (
                <button
                  key={ev.seq}
                  type="button"
                  onClick={() => setCursor(idx)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start font-mono text-xs transition cursor-pointer ${
                    idx === cursor
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                      : 'border-zinc-800/80 bg-[#0a0a0c] text-zinc-400 hover:border-zinc-700'
                  }`}
                >
                  <span className="truncate">
                    <bdi dir="ltr">
                      #{ev.seq} {ev.from_actor} → {ev.to_actor} : {ev.action}
                    </bdi>
                  </span>
                  <span className="shrink-0 text-[11px] text-zinc-500">
                    <bdi dir="ltr">{ev.latency_ms}ms</bdi>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Panel 3: Evidence Inspector */}
        <div
          data-testid="replay-inspector"
          className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-5 space-y-3"
        >
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {isAr ? 'فاحص الأدلة للخطوة الحالية' : 'Synced Evidence Inspector'}
          </h2>
          {current ? (
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-zinc-800 bg-[#0a0a0c] p-2.5">
                  <span className="text-[10px] text-zinc-500">STAGE</span>
                  <p className="mt-0.5 text-white">{current.stage}</p>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-[#0a0a0c] p-2.5">
                  <span className="text-[10px] text-zinc-500">EVIDENCE</span>
                  <p className="mt-0.5 text-emerald-300">{current.evidence_kind}</p>
                </div>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-[#0a0a0c] p-3 text-zinc-200">
                <bdi dir="ltr">{current.detail}</bdi>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-[#0a0a0c] p-3 text-[11px] text-zinc-400">
                <div>Timestamp: {current.timestamp}</div>
                <div>Node: {current.node_id}</div>
                <div>Latency: {current.latency_ms} ms</div>
                <div>Status: {current.status}</div>
              </div>
              <pre
                dir="ltr"
                className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3 text-[11px] text-zinc-300"
              >
                {current.payload_json || '{}'}
              </pre>
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              {isAr ? 'اختر حدثاً للفحص.' : 'Select a timeline event to inspect its payload.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
