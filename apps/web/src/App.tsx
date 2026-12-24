import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronsUpDown,
  Coins,
  FlaskConical,
  FolderGit2,
  Globe,
  HelpCircle,
  LayoutGrid,
  MoreHorizontal,
  Play,
  Plus,
  Rocket,
  Server,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  ApprovalRequest,
  AssuranceRun,
  NormalizedFinding,
  Project,
  RepurposedDevice,
  UserMode,
} from '@faultlab/contracts';
import { api, type ReadyResponse } from './api';
import { MonochromeAreaChart, RadialTickGauge, SegmentedBarMeter } from './components/Charts';
import { TestingBenchmarkView } from './components/TestingBenchmarkView';
import { InteractiveLabView } from './components/InteractiveLabView';
import { EstimationEngineView } from './components/EstimationEngineView';
import { DeployIntelligenceView } from './components/DeployIntelligenceView';
import { RepurposedDevicesView } from './components/RepurposedDevicesView';
import { SecurityCenterView } from './components/SecurityCenterView';
import { translations, type Locale } from './i18n';

type NavSection =
  | 'dashboard'
  | 'testing'
  | 'interactive'
  | 'advisor'
  | 'deploy'
  | 'devices'
  | 'findings'
  | 'approvals'
  | 'projects';

interface TelemetryTick {
  cpu_pct: number;
  ram_mb: number;
  active_stage: string;
  log_line: string;
  timestamp: string;
}

export function App() {
  const [locale, setLocale] = useState<Locale>('en');
  const [mode, setMode] = useState<UserMode>('guided');
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');

  const [health, setHealth] = useState<ReadyResponse | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [runs, setRuns] = useState<AssuranceRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('run_0194f1a0');
  const [findings, setFindings] = useState<NormalizedFinding[]>([]);
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [devices, setDevices] = useState<RepurposedDevice[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryTick | null>(null);
  const [telemetrySeries, setTelemetrySeries] = useState<number[]>([64, 69, 66, 74, 72, 79, 81, 86, 89]);

  const [newProjName, setNewProjName] = useState('');
  const [newProjRepo, setNewProjRepo] = useState('');
  const [decisionReason, setDecisionReason] = useState('');

  const t = translations[locale];
  const isRtl = locale === 'ar';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [locale, isRtl]);

  const loadAll = async () => {
    try {
      const [h, p, r, a, d] = await Promise.all([
        api.healthReady(),
        api.listProjects(),
        api.listRuns(),
        api.listApprovals(),
        api.listRepurposedDevices(),
      ]);
      setHealth(h);
      setProjects(p);
      setRuns(r);
      setApprovals(a);
      setDevices(d);
      if (r.length > 0 && !r.some((x) => x.id === selectedRunId)) {
        setSelectedRunId(r[0].id);
      }
    } catch {
      setHealth(null);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!selectedRunId) return;
    api
      .listFindings(selectedRunId, severityFilter)
      .then(setFindings)
      .catch(() => setFindings([]));
  }, [selectedRunId, severityFilter]);

  useEffect(() => {
    if (!selectedRunId || typeof EventSource === 'undefined') return;
    const es = new EventSource(`/api/v1/runs/${selectedRunId}/stream`);
    es.addEventListener('telemetry', (evt) => {
      try {
        const tick = JSON.parse((evt as MessageEvent).data) as TelemetryTick;
        setTelemetry(tick);
        setTelemetrySeries((prev) => [...prev.slice(-11), Math.min(98, Math.max(18, Math.round(tick.cpu_pct + 45)))]);
      } catch {
        // ignore malformed tick
      }
    });
    return () => es.close();
  }, [selectedRunId]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    await api.createProject({
      name: newProjName.trim(),
      repo_url: newProjRepo.trim() || undefined,
      default_mode: mode,
    });
    setNewProjName('');
    setNewProjRepo('');
    await loadAll();
  };

  const handleTriggerRun = async (projectId: string) => {
    const created = await api.createRun(projectId, mode);
    setSelectedRunId(created.id);
    await loadAll();
  };

  const handleApproval = async (id: string, action: 'approve' | 'reject') => {
    const reason = decisionReason.trim() || (action === 'approve' ? 'Approved after review' : 'Rejected by reviewer');
    await api.decideApproval(id, action, reason);
    setDecisionReason('');
    await loadAll();
  };

  const selectedRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];
  const latestApproval = approvals[0];
  const totalStages = selectedRun?.stages.length ?? 5;
  const completedStages = selectedRun?.stages.filter((s) => s.status === 'PASSED' || s.status === 'WARNING').length ?? 2;
  const stageCoveragePct = totalStages > 0 ? Math.round((completedStages / totalStages) * 100) : 78;

  const navItems: Array<{ key: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: 'dashboard', label: t.nav.dashboard, icon: LayoutGrid },
    { key: 'testing', label: t.nav.testing, icon: FlaskConical },
    { key: 'interactive', label: t.nav.interactive, icon: Activity },
    { key: 'advisor', label: t.nav.advisor, icon: Coins },
    { key: 'deploy', label: t.nav.deploy, icon: Rocket },
    { key: 'devices', label: t.nav.devices, icon: Server },
    { key: 'findings', label: t.nav.findings, icon: ShieldAlert },
    { key: 'approvals', label: t.nav.approvals, icon: ShieldCheck },
    { key: 'projects', label: t.nav.projects, icon: FolderGit2 },
  ];

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#09090b] text-zinc-100">
      <div className="mx-auto flex min-h-screen max-w-[1600px]">
        {/* Left Sidebar */}
        <aside className="flex w-60 shrink-0 flex-col justify-between border-e border-zinc-800/80 bg-[#0d0d0f] px-3.5 py-4">
          <div className="space-y-4">
            {/* Brand */}
            <div className="flex items-center justify-between px-2 pt-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-100 text-[#09090b]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-white">{t.brand}</span>
              </div>
              <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400">
                OSS
              </span>
            </div>

            {/* Workspace Switcher */}
            <div className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-[#121215] px-2.5 py-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full ${
                    health ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]' : 'bg-rose-500'
                  }`}
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-200">{t.orgName}</p>
                  <p className="truncate text-[10px] text-zinc-500">
                    {health?.offline_lightweight_mode ? 'Offline Ready' : 'Connected'} • OSS
                  </p>
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </div>

            {/* Navigation */}
            <div className="space-y-0.5 pt-1">
              <p className="px-2 pb-1 text-[11px] font-medium text-zinc-500">{t.platform}</p>
              {navItems.map(({ key, label, icon: Icon }) => {
                const active = activeNav === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setActiveNav(key)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-zinc-800/90 text-white'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-zinc-500'}`} />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Sidebar Stack */}
          <div className="space-y-3 pt-4">
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                10-WEEK LAUNCH
              </p>
              <p className="mt-1 text-xs font-semibold text-zinc-200">Build. Test. Prove. Deploy.</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">
                Dec 28, 2026 → Mar 1, 2027 • Mohammed (DevOps/Sec) & Hamsha (QA)
              </p>
              <button
                type="button"
                onClick={() => setActiveNav('interactive')}
                className="mt-2 text-[11px] font-medium text-zinc-300 underline decoration-zinc-700 underline-offset-4 hover:text-white"
              >
                Open Scale Lab
              </button>
            </div>

            <div className="space-y-1 px-1 text-xs text-zinc-500">
              <a
                href="/api/v1/openapi.json"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-zinc-900 hover:text-zinc-300"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                <span>{t.helpCenter}</span>
              </a>
              <a
                href="/metrics"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-zinc-900 hover:text-zinc-300"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{t.documentation}</span>
              </a>
            </div>

            <div className="flex items-center justify-between border-t border-zinc-800/80 pt-3 px-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-800 text-xs font-semibold text-zinc-200">
                  H
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-200">Hamsha</p>
                  <p className="truncate text-[10px] text-zinc-500">
                    <bdi dir="ltr">{health ? t.apiHealthy : t.apiOffline}</bdi>
                  </p>
                </div>
              </div>
              <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            </div>
          </div>
        </aside>

        {/* Main Content Surface */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#0a0a0c]">
          {/* Top Utility Header */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-7 py-4">
            <h1 className="text-base font-semibold tracking-tight text-white">
              {activeNav === 'dashboard' ? t.greeting : navItems.find((n) => n.key === activeNav)?.label}
            </h1>

            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs text-zinc-400 md:flex">
                <Calendar className="h-3.5 w-3.5 text-zinc-500" />
                <bdi dir="ltr">Zero Rewrite • Minimal Cost</bdi>
              </div>

              <button
                type="button"
                onClick={() => setMode((m) => (m === 'guided' ? 'expert' : 'guided'))}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
                <span>{mode === 'guided' ? t.guidedMode : t.expertMode}</span>
              </button>

              <button
                type="button"
                onClick={() => setLocale((prev) => (prev === 'en' ? 'ar' : 'en'))}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900"
              >
                <Globe className="h-3.5 w-3.5 text-zinc-400" />
                <span>{locale === 'en' ? 'العربية' : 'English'}</span>
              </button>

              <button
                type="button"
                onClick={() => void loadAll()}
                aria-label="Refresh"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-[#121215] text-zinc-400 hover:text-white"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* DASHBOARD VIEW */}
          {activeNav === 'dashboard' && (
            <div className="grid flex-1 lg:grid-cols-12">
              <div className="flex flex-col border-e border-zinc-800/80 lg:col-span-8">
                <div className="grid border-b border-zinc-800/80 sm:grid-cols-3">
                  <div className="border-b border-zinc-800/80 p-6 sm:border-b-0 sm:border-e">
                    <p className="text-xs text-zinc-500">{t.kpi1Label}</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
                      <bdi dir="ltr">84.6%</bdi>
                    </p>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-medium text-emerald-400">4.2%</span>
                      <span className="text-zinc-500">{t.kpi1Delta.replace('4.2% ', '')}</span>
                    </p>
                  </div>

                  <div className="border-b border-zinc-800/80 p-6 sm:border-b-0 sm:border-e">
                    <p className="text-xs text-zinc-500">Cost / 10k req (Minimal Cost)</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
                      <bdi dir="ltr">$0.021</bdi>
                    </p>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
                      <ArrowDownRight className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-medium text-emerald-400">34%</span>
                      <span className="text-zinc-500">RAM waste reducible</span>
                    </p>
                  </div>

                  <div className="p-6">
                    <p className="text-xs text-zinc-500">Repurposed Zero-Port Nodes</p>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
                      <bdi dir="ltr">{devices.length}</bdi>
                    </p>
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-medium text-emerald-400">0 ports</span>
                      <span className="text-zinc-500">Tailscale / CF Tunnel</span>
                    </p>
                  </div>
                </div>

                <div className="border-b border-zinc-800/80 p-6">
                  <div className="flex flex-wrap items-end justify-between gap-2 pb-4">
                    <div>
                      <p className="text-2xl font-semibold tracking-tight text-white">
                        <bdi dir="ltr">{telemetry ? `${telemetry.ram_mb} MB` : '520 MB'}</bdi>
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">{t.heroSubtitle}</p>
                    </div>
                    <p className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="font-medium text-emerald-400">MEASURED</span>
                      <span>{t.heroDelta}</span>
                    </p>
                  </div>

                  <MonochromeAreaChart
                    points={telemetrySeries}
                    activeLabel="Live"
                    tooltipTitle={selectedRun ? selectedRun.id : 'run_0194f1a0'}
                    tooltipMetric="CPU"
                    tooltipValue={telemetry ? `${telemetry.cpu_pct}%` : '34.2%'}
                  />
                </div>

                <div className="grid flex-1 sm:grid-cols-2">
                  <div className="flex flex-col justify-between border-b border-zinc-800/80 p-6 sm:border-b-0 sm:border-e">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                        <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
                        {t.aiInsights}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveNav('testing')}
                        className="rounded-md border border-zinc-800 bg-[#121215] px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900"
                      >
                        Inspect Demo Pilot
                      </button>
                    </div>
                    <p className="mt-5 text-lg leading-snug text-zinc-400">
                      {t.aiInsightPrefix}{' '}
                      <span className="font-semibold text-white">{t.aiInsightHighlight}</span>{' '}
                      {t.aiInsightSuffix}
                    </p>
                  </div>

                  <div className="flex flex-col justify-between p-6">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-400">{t.budgetUsage}</span>
                      <button
                        type="button"
                        onClick={() => setActiveNav('advisor')}
                        className="text-[11px] text-zinc-400 hover:text-white"
                      >
                        {t.manageBudget}
                      </button>
                    </div>

                    <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
                      <bdi dir="ltr">$6.00</bdi>{' '}
                      <span className="text-xs font-normal text-zinc-500">
                        <bdi dir="ltr">/ 29.10 LYD (Lowest Passing VPS)</bdi>
                      </span>
                    </p>

                    <div className="mt-4 space-y-2">
                      <div className="flex justify-between text-[10px] text-zinc-500" dir="ltr">
                        <span>50%</span>
                        <span>25%</span>
                        <span>25%</span>
                      </div>
                      <div className="flex h-2 gap-1.5" dir="ltr">
                        <div className="w-1/2 rounded-full bg-zinc-400" />
                        <div className="w-1/4 rounded-full bg-zinc-600" />
                        <div className="w-1/4 rounded-full bg-zinc-800" />
                      </div>
                      <div className="flex items-center gap-4 pt-1 text-[11px] text-zinc-500">
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
                          {t.unused}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-zinc-600" />
                          {t.used}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-zinc-800" />
                          {t.reserved}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col lg:col-span-4">
                <div className="border-b border-zinc-800/80 p-6">
                  <RadialTickGauge
                    percentage={stageCoveragePct || 78}
                    label={t.radialTitle}
                    value={`${findings.length} Findings`}
                  />

                  <div className="mt-2 flex items-center justify-center gap-5 text-[11px] text-zinc-400">
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-zinc-300" />
                      {t.radialLegendA}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-zinc-700" />
                      {t.radialLegendB}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveNav('findings')}
                    className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-[#141417] py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <span>{t.viewDetail}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="border-b border-zinc-800/80 p-6">
                  <p className="text-xs text-zinc-500">{t.activeStages}</p>
                  <div className="mt-1 flex items-baseline justify-between">
                    <p className="text-2xl font-semibold tracking-tight text-white">
                      <bdi dir="ltr">
                        {completedStages} / {totalStages}
                      </bdi>
                    </p>
                    <span className="text-xs font-medium text-zinc-400">
                      <bdi dir="ltr">{stageCoveragePct}%</bdi>
                    </span>
                  </div>
                  <SegmentedBarMeter percentage={stageCoveragePct} />
                </div>

                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <p className="text-xs font-medium text-zinc-400">{t.latestGate}</p>
                    {latestApproval ? (
                      <div className="mt-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">{t.actionLabel}</span>
                          <span className="font-medium text-zinc-200">
                            <bdi dir="ltr">{latestApproval.action_type}</bdi>
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">{t.planShaLabel}</span>
                          <span className="text-zinc-300">
                            <bdi dir="ltr">{latestApproval.plan_sha256.slice(0, 12)}…</bdi>
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">{t.estCostLabel}</span>
                          <span className="font-medium text-white">
                            <bdi dir="ltr">
                              ${latestApproval.estimated_cost_usd.toFixed(2)} ({latestApproval.estimated_cost_lyd} LYD)
                            </bdi>
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-zinc-500">{t.statusLabel}</span>
                          <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                            <bdi dir="ltr">{latestApproval.status}</bdi>
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-xs text-zinc-500">{t.noApprovals}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveNav('approvals')}
                    className="mt-5 flex items-center justify-center gap-1 text-xs font-medium text-zinc-400 hover:text-white"
                  >
                    <span>{t.viewDetail}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ALL MODULAR VIEWS */}
          {activeNav === 'testing' && <TestingBenchmarkView locale={locale} projects={projects} />}
          {activeNav === 'interactive' && <InteractiveLabView locale={locale} runId={selectedRunId} />}
          {activeNav === 'advisor' && <EstimationEngineView locale={locale} />}
          {activeNav === 'deploy' && <DeployIntelligenceView locale={locale} projects={projects} />}
          {activeNav === 'devices' && (
            <RepurposedDevicesView locale={locale} devices={devices} onRefresh={loadAll} />
          )}
          {activeNav === 'findings' && (
            <SecurityCenterView
              locale={locale}
              runId={selectedRunId}
              findings={findings}
              severityFilter={severityFilter}
              onSeverityChange={setSeverityFilter}
            />
          )}

          {/* APPROVALS VIEW */}
          {activeNav === 'approvals' && (
            <div className="p-7">
              <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <h2 className="text-sm font-semibold text-white">{t.approvalsTitle}</h2>
                {approvals.length === 0 ? (
                  <p className="text-xs text-zinc-500">{t.noApprovals}</p>
                ) : (
                  <div className="space-y-3">
                    {approvals.map((apr) => (
                      <div key={apr.id} className="space-y-3 rounded-lg border border-zinc-800/80 bg-[#0c0c0e] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-200">
                              <bdi dir="ltr">{apr.action_type}</bdi>
                            </span>
                            <span className="text-sm font-medium text-white">{apr.project_name}</span>
                          </div>
                          <span className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-0.5 text-[11px] text-zinc-300">
                            <bdi dir="ltr">{apr.status}</bdi>
                          </span>
                        </div>
                        <p className="text-xs text-zinc-300">{isRtl ? apr.summary_ar : apr.summary_en}</p>
                        <div className="flex flex-wrap gap-4 text-[11px] text-zinc-500">
                          <span>
                            Plan SHA-256: <bdi dir="ltr" className="text-zinc-300">{apr.plan_sha256.slice(0, 18)}…</bdi>
                          </span>
                          <span>
                            Cost:{' '}
                            <bdi dir="ltr" className="font-medium text-white">
                              ${apr.estimated_cost_usd} / {apr.estimated_cost_lyd} LYD
                            </bdi>
                          </span>
                        </div>
                        {apr.status === 'PENDING' ? (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <input
                              value={decisionReason}
                              onChange={(e) => setDecisionReason(e.target.value)}
                              placeholder={t.decisionReasonPlaceholder}
                              className="min-w-[240px] flex-1 rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-1.5 text-xs text-white placeholder-zinc-500"
                            />
                            <button
                              type="button"
                              onClick={() => handleApproval(apr.id, 'approve')}
                              className="flex items-center gap-1 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>{t.approve}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApproval(apr.id, 'reject')}
                              className="flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              <span>{t.reject}</span>
                            </button>
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500">
                            Decided by <bdi dir="ltr">{apr.decided_by}</bdi>: {apr.decision_reason}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROJECTS & RUNS VIEW */}
          {activeNav === 'projects' && (
            <div className="grid flex-1 gap-6 p-7 lg:grid-cols-3">
              <section className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t.projectsTitle}
                </h2>
                <form onSubmit={handleCreateProject} className="space-y-2.5">
                  <input
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder={t.projectName}
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white placeholder-zinc-500"
                  />
                  <input
                    value={newProjRepo}
                    onChange={(e) => setNewProjRepo(e.target.value)}
                    placeholder={t.repoUrl}
                    dir="ltr"
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white placeholder-zinc-500"
                  />
                  <button
                    type="submit"
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t.newProject}</span>
                  </button>
                </form>

                <div className="space-y-2.5 pt-2">
                  {projects.map((p) => (
                    <div key={p.id} className="rounded-lg border border-zinc-800/80 bg-[#0c0c0e] p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{p.name}</p>
                          {p.repo_url && (
                            <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                              <bdi dir="ltr">{p.repo_url}</bdi>
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleTriggerRun(p.id)}
                          className="flex shrink-0 items-center gap-1 rounded-md border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-100 hover:bg-zinc-700"
                        >
                          <Play className="h-3 w-3" />
                          <span>{t.triggerRun}</span>
                        </button>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {p.detected_stack.map((tech) => (
                          <span
                            key={tech}
                            className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400"
                          >
                            <bdi dir="ltr">{tech}</bdi>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    {t.pipelineTitle}
                  </h2>
                  {selectedRun && (
                    <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300">
                      <bdi dir="ltr">
                        {selectedRun.id} • {selectedRun.fidelity_level}
                      </bdi>
                    </span>
                  )}
                </div>

                {selectedRun && (
                  <div className="space-y-2">
                    {selectedRun.stages.map((st) => (
                      <div
                        key={st.stage_code}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-[#0c0c0e] px-4 py-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="flex h-6 w-6 items-center justify-center rounded bg-zinc-900 text-[11px] font-semibold text-zinc-400">
                            {st.stage_number}
                          </span>
                          <div>
                            <p className="text-xs font-medium text-zinc-100">
                              {isRtl ? st.label_ar : st.label_en}
                            </p>
                            {mode === 'expert' && (
                              <p className="text-[11px] text-zinc-500">
                                <bdi dir="ltr">
                                  {st.stage_code} • {st.runner_os}/{st.runner_arch}
                                </bdi>
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 text-[11px]">
                          <span className="text-zinc-500">
                            <bdi dir="ltr">
                              CPU {st.cpu_peak_pct}% • RAM {st.ram_peak_mb} MB • {(st.duration_ms / 1000).toFixed(1)}s
                            </bdi>
                          </span>
                          <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-medium text-zinc-200">
                            <bdi dir="ltr">{st.status}</bdi>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {telemetry && (
                  <pre
                    dir="ltr"
                    className="overflow-x-auto rounded-lg border border-zinc-800/80 bg-[#09090b] px-3.5 py-2.5 text-[11px] text-zinc-400"
                  >
                    {telemetry.log_line}
                  </pre>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
export default App;
