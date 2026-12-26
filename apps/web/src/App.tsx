import { useEffect, useState, type ComponentType } from 'react';
import {
  Activity,
  BookOpen,
  Calendar,
  ChevronsUpDown,
  Coins,
  FileCheck2,
  FlaskConical,
  FolderGit2,
  Globe,
  HelpCircle,
  Play,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import type { ReadinessResponse, StreamTick } from './contracts';
import { IntakeScreen, type Locale } from './screens/IntakeScreen';
import { ObservabilityFaultsScreen } from './screens/ObservabilityFaultsScreen';
import { ReportScreen } from './screens/ReportScreen';
import { RunReplayScreen } from './screens/RunReplayScreen';
import { ScaleLabScreen } from './screens/ScaleLabScreen';
import { SecurityMigrationDevicesScreen } from './screens/SecurityMigrationDevicesScreen';
import { VpsDeployScreen } from './screens/VpsDeployScreen';

interface ScreenDef {
  id: string;
  number: number;
  title_en: string;
  title_ar: string;
  icon: ComponentType<{ className?: string }>;
}

const SCREENS: readonly ScreenDef[] = [
  {
    id: 'intake',
    number: 1,
    title_en: 'GitHub Intake & Assurance',
    title_ar: 'استلام المستودع والفحص',
    icon: FolderGit2,
  },
  {
    id: 'scale_lab',
    number: 2,
    title_en: 'Scale Lab',
    title_ar: 'مختبر التوسّع',
    icon: FlaskConical,
  },
  {
    id: 'run_replay',
    number: 3,
    title_en: 'Run Replay',
    title_ar: 'إعادة تشغيل المسار',
    icon: Play,
  },
  {
    id: 'observability',
    number: 4,
    title_en: 'Observability & Faults',
    title_ar: 'المراقبة وحقن الأعطال',
    icon: Activity,
  },
  {
    id: 'vps_sizing',
    number: 5,
    title_en: 'Minimal-Cost VPS & Deploy',
    title_ar: 'تحجيم VPS والنشر',
    icon: Coins,
  },
  {
    id: 'security_migration',
    number: 6,
    title_en: 'Security, Migration & Devices',
    title_ar: 'الأمن والترحيل والأجهزة',
    icon: ShieldAlert,
  },
  {
    id: 'assurance_report',
    number: 7,
    title_en: 'Assurance Report (EN/AR)',
    title_ar: 'تقرير الضمان (عربي/إنجليزي)',
    icon: FileCheck2,
  },
];

export function App() {
  const [locale, setLocale] = useState<Locale>('en');
  const [mode, setMode] = useState<'guided' | 'expert'>('guided');
  const [activeScreenIdx, setActiveScreenIdx] = useState(0);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState('connecting');
  const [lastTick, setLastTick] = useState<StreamTick | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([12.0, 13.5, 15.0, 13.5, 16.5]);

  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const isAr = locale === 'ar';
  const isHealthy = apiStatus === 'ready';

  useEffect(() => {
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', locale);
  }, [dir, locale]);

  useEffect(() => {
    let active = true;
    fetch('/health/ready')
      .then(async (resp) => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const ready = (await resp.json()) as ReadinessResponse;
        if (active) setApiStatus(ready.status);
      })
      .catch(() => {
        if (active) setApiStatus('offline');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const es = new EventSource('/api/v1/stream');
    const onTelemetry = (evt: Event) => {
      const msg = evt as MessageEvent<string>;
      try {
        const tick = JSON.parse(msg.data) as StreamTick;
        setLastTick(tick);
        setCpuHistory((prev) => {
          const next = [...prev, tick.cpu_pct];
          return next.length > 12 ? next.slice(next.length - 12) : next;
        });
      } catch {
        // Ignore malformed tick payloads
      }
    };
    es.addEventListener('telemetry', onTelemetry);
    return () => {
      es.removeEventListener('telemetry', onTelemetry);
      es.close();
    };
  }, []);

  const currentScreen = SCREENS[activeScreenIdx] ?? SCREENS[0]!;

  return (
    <div
      dir={dir}
      data-testid="faultlab-shell"
      className="min-h-screen bg-[#09090b] text-zinc-100"
    >
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col md:flex-row">
        {/* Obsidian Sidebar */}
        <aside className="flex w-full shrink-0 flex-col justify-between border-b border-zinc-800/80 bg-[#0d0d0f] px-3.5 py-4 md:w-64 md:border-b-0 md:border-e">
          <div className="space-y-4">
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-100 text-[#09090b]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-white">FaultLab</span>
              </div>
              <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400">
                v1.0
              </span>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-[#121215] px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full ${
                    isHealthy
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]'
                      : 'bg-rose-500'
                  }`}
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-200">
                    {isAr ? 'بيئة FaultLab' : 'FaultLab Core'}
                  </p>
                  <p className="truncate text-[10px] text-zinc-500">
                    <bdi dir="ltr">Rust API • Python Engines</bdi>
                  </p>
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </div>

            <div className="space-y-0.5 pt-1">
              <p className="px-2 pb-1 text-[11px] font-medium text-zinc-500">
                {isAr ? 'منصة الضمان (7/7 حي)' : 'Platform (7/7 Live)'}
              </p>
              {SCREENS.map((screen, idx) => {
                const active = activeScreenIdx === idx;
                const Icon = screen.icon;
                return (
                  <button
                    key={screen.id}
                    type="button"
                    data-testid={`nav-screen-${screen.id}`}
                    onClick={() => setActiveScreenIdx(idx)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-zinc-800/90 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-zinc-500'}`}
                      />
                      <span className="truncate">{isAr ? screen.title_ar : screen.title_en}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 pt-4">
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                MINIMAL COST CORE
              </p>
              <p className="mt-1 text-xs font-semibold text-zinc-200">
                Build. Test. Prove. Deploy.
              </p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">
                {isAr
                  ? 'أدلة مقاسة • تكلفة استضافة دنيا • تقارير EN/AR'
                  : 'Measured evidence • Minimal VPS cost • EN/AR reports'}
              </p>
            </div>

            <div className="space-y-1 text-xs text-zinc-500">
              <a
                href="/health/ready"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-zinc-900 hover:text-zinc-300"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>{isAr ? 'حالة الجاهزية' : 'Readiness Probe'}</span>
              </a>
              <a
                href="/metrics"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-zinc-900 hover:text-zinc-300"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{isAr ? 'مقاييس Prometheus' : 'Prometheus Metrics'}</span>
              </a>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800/80 px-1 pt-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-zinc-200">
                  FL
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-200">Control Plane</p>
                  <p
                    data-testid="api-status-badge"
                    className="truncate font-mono text-[10px] text-zinc-500"
                  >
                    <bdi dir="ltr">API: {apiStatus}</bdi>
                  </p>
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </div>
          </div>
        </aside>

        {/* Main Content Surface */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#0a0a0c]">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-6 py-4">
            <div className="flex items-center gap-2.5">
              <span className="text-base font-semibold tracking-tight text-white">
                {isAr ? currentScreen.title_ar : currentScreen.title_en}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs text-zinc-400 lg:flex">
                <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                <bdi dir="ltr">SQLite • Zero Mock Data • Minimal Cost</bdi>
              </div>

              <span
                data-testid="sse-status-badge"
                className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 font-mono text-xs text-zinc-300"
              >
                <bdi dir="ltr">
                  {lastTick
                    ? `SSE #${lastTick.seq} · ${lastTick.cpu_pct.toFixed(1)}% CPU · ${lastTick.ram_mb} MB`
                    : 'SSE: waiting'}
                </bdi>
              </span>

              <button
                type="button"
                data-testid="mode-toggle"
                onClick={() => setMode((m) => (m === 'guided' ? 'expert' : 'guided'))}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                <span>
                  {mode === 'guided'
                    ? isAr
                      ? 'الوضع الموجّه'
                      : 'Guided'
                    : isAr
                      ? 'وضع الخبير'
                      : 'Expert'}
                </span>
              </button>

              <button
                type="button"
                data-testid="locale-toggle"
                onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-zinc-400" />
                <span>{isAr ? 'English' : 'العربية'}</span>
              </button>
            </div>
          </header>

          <div
            data-testid={mode === 'guided' ? 'guided-experience' : 'expert-experience'}
            className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/60 bg-[#0d0d10] px-6 py-2 text-[11px] text-zinc-400"
          >
            {mode === 'guided' ? (
              <span>
                {isAr
                  ? 'الوضع الموجّه (Guided Mode): خطوات مبسطة وآمنة للمبتدئين ومطوري Vibe Coding مع إخفاء الإعدادات الخام المتقدمة.'
                  : 'Guided Mode: Streamlined step-by-step assurance defaults for vibe coders — switch to Expert for raw IaC, commit pins & capability contracts.'}
              </span>
            ) : (
              <span>
                {isAr
                  ? 'وضع الخبير (Expert Mode): تحكم كامل في Terraform/HCL، بصمة Commit، مصفوفة قدرات Runner، وتصدير JSON الخام.'
                  : 'Expert Mode: Full raw Terraform HCL, pinned commit SHAs, Rust runner capability matrix, and raw JSON evidence views over the same engine.'}
              </span>
            )}
            <span className="font-mono text-[10px] text-zinc-500">
              <bdi dir="ltr">MODE: {mode.toUpperCase()} · SHARED FOUNDATION</bdi>
            </span>
          </div>

          {activeScreenIdx === 0 && (
            <IntakeScreen
              locale={locale}
              mode={mode}
              lastTick={lastTick}
              cpuHistory={cpuHistory}
              onRunCompleted={(run) => setActiveRunId(run.id)}
              onOpenReport={(runId) => {
                setActiveRunId(runId);
                setActiveScreenIdx(6);
              }}
            />
          )}
          {activeScreenIdx === 1 && <ScaleLabScreen locale={locale} />}
          {activeScreenIdx === 2 && (
            <RunReplayScreen locale={locale} activeRunId={activeRunId} />
          )}
          {activeScreenIdx === 3 && (
            <ObservabilityFaultsScreen
              locale={locale}
              lastTick={lastTick}
              cpuHistory={cpuHistory}
            />
          )}
          {activeScreenIdx === 4 && <VpsDeployScreen locale={locale} />}
          {activeScreenIdx === 5 && (
            <SecurityMigrationDevicesScreen locale={locale} activeRunId={activeRunId} />
          )}
          {activeScreenIdx === 6 && (
            <ReportScreen locale={locale} mode={mode} activeRunId={activeRunId} />
          )}
        </div>
      </div>
    </div>
  );
}
