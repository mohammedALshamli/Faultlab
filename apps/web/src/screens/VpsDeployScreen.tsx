import { useState } from 'react';
import { Bell, CheckCircle2, Cloud, Coins, Database, ShieldAlert } from 'lucide-react';
import type { Finding } from '../contracts';
import type { Locale } from './IntakeScreen';

interface VpsTierPlan {
  tier: string;
  tier_ar: string;
  vcpu: number;
  ram_gb: number;
  nvme_gb: number;
  monthly_usd: number;
  monthly_lyd: number;
  cost_per_million_usd: number;
  cost_per_million_lyd: number;
  providers_example: string;
}

interface VpsSizingResult {
  tiers: VpsTierPlan[];
  waste_findings: Finding[];
  potential_monthly_savings_usd: number;
  potential_monthly_savings_lyd: number;
}

interface CiCostGateResult {
  verdict: string;
  utilization_pct: number;
  detail_en: string;
  detail_ar: string;
}

interface HostingOption {
  provider: string;
  tier_name: string;
  monthly_usd: number;
  fit_score: number;
  free_limits: string;
  caveat_en: string;
  caveat_ar: string;
  recommended: boolean;
}

interface DokployPlan {
  app_name: string;
  compose_yaml: string;
  env_example: string;
  estimated_monthly_usd: number;
  estimated_monthly_lyd: number;
  approval_token: string;
  approval_warning_en: string;
  approval_warning_ar: string;
}

interface BackupResult {
  cheapest_provider: string;
  providers: Array<{
    provider: string;
    total_monthly_usd: number;
    total_monthly_lyd: number;
    egress_usd: number;
    free_tier_note: string;
  }>;
  backup_script: string;
  restore_drill: {
    restore_verified: boolean;
    rows_verified: number;
    duration_ms: number;
    detail: string;
  };
}

interface FcmResult {
  valid: boolean;
  payload_bytes: number;
  max_bytes: number;
  fcm_v1_payload: Record<string, unknown>;
}

export function VpsDeployScreen({ locale }: { locale: Locale }) {
  const isAr = locale === 'ar';
  const [ramMb, setRamMb] = useState(160);
  const [peakRps, setPeakRps] = useState(25);
  const [currentMonthly, setCurrentMonthly] = useState(24);
  const [lydRate, setLydRate] = useState(4.85);
  const [ceilingUsd, setCeilingUsd] = useState(10);

  const [sizing, setSizing] = useState<VpsSizingResult | null>(null);
  const [gate, setGate] = useState<CiCostGateResult | null>(null);
  const [projectType, setProjectType] = useState('static_spa');
  const [hosting, setHosting] = useState<HostingOption[] | null>(null);
  const [dokPlan, setDokPlan] = useState<DokployPlan | null>(null);
  const [approveChecked, setApproveChecked] = useState(false);
  const [dokExecMsg, setDokExecMsg] = useState<string | null>(null);
  const [backup, setBackup] = useState<BackupResult | null>(null);
  const [fcmTitle, setFcmTitle] = useState('FaultLab Assurance Complete');
  const [fcmBody, setFcmBody] = useState('All minimal-cost checks passed.');
  const [fcmRes, setFcmRes] = useState<FcmResult | null>(null);

  const runSizingAndGate = async () => {
    const r1 = await fetch('/api/v1/cost/vps-sizing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        measured_ram_mb: ramMb,
        measured_cpu_ms_per_req: 5.0,
        peak_rps: peakRps,
        monthly_requests: 4_000_000,
        current_vcpu: 4,
        current_ram_mb: 4096,
        current_monthly_usd: currentMonthly,
        image_size_mb: 380,
        exchange_rate_lyd_per_usd: lydRate,
      }),
    });
    if (r1.ok) {
      const data = (await r1.json()) as VpsSizingResult;
      setSizing(data);
      const recUsd = data.tiers[1]?.monthly_usd ?? 6.0;
      const r2 = await fetch('/api/v1/cost/gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projected_monthly_usd: recUsd,
          budget_ceiling_usd: ceilingUsd,
          exchange_rate_lyd_per_usd: lydRate,
        }),
      });
      if (r2.ok) setGate((await r2.json()) as CiCostGateResult);
    }
  };

  const runFreeHosting = async () => {
    const r = await fetch('/api/v1/deploy/free-hosting', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_type: projectType, has_database: projectType === 'fullstack_with_postgres' }),
    });
    if (r.ok) {
      const d = (await r.json()) as { options: HostingOption[] };
      setHosting(d.options);
    }
  };

  const runDokployPlan = async () => {
    setApproveChecked(false);
    setDokExecMsg(null);
    const r = await fetch('/api/v1/deploy/dokploy/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        app_name: 'faultlab-app',
        image: 'ghcr.io/faultlab/app:1.0',
        port: 4000,
        include_postgres: true,
        vps_monthly_usd: 6.0,
        exchange_rate_lyd_per_usd: lydRate,
      }),
    });
    if (r.ok) setDokPlan((await r.json()) as DokployPlan);
  };

  const runDokployApprove = async () => {
    if (!dokPlan) return;
    const r = await fetch('/api/v1/deploy/dokploy/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approval_token: dokPlan.approval_token,
        explicit_user_approval: approveChecked,
        confirmed_monthly_usd: dokPlan.estimated_monthly_usd,
      }),
    });
    const txt = await r.text();
    setDokExecMsg(`HTTP ${r.status}: ${txt}`);
  };

  const runBackupAdvisor = async () => {
    const r = await fetch('/api/v1/deploy/backup-advisor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        db_size_gb: 3.0,
        media_size_gb: 5.0,
        run_tested_restore: true,
        exchange_rate_lyd_per_usd: lydRate,
      }),
    });
    if (r.ok) setBackup((await r.json()) as BackupResult);
  };

  const runFcmLab = async () => {
    const r = await fetch('/api/v1/deploy/firebase-lab', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_type: 'topic',
        target_value: 'faultlab-alerts',
        title: fcmTitle,
        body: fcmBody,
        locale,
      }),
    });
    if (r.ok) setFcmRes((await r.json()) as FcmResult);
  };

  return (
    <div className="p-6 space-y-6" data-testid="vps-deploy-screen">
      <div className="border-b border-zinc-800/80 pb-5">
        <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
          SCREEN 05 / 07 · MINIMAL-COST VPS (USD/LYD) & DEPLOYMENT INTELLIGENCE
        </p>
        <h1
          data-testid="active-screen-title"
          className="mt-0.5 text-xl font-semibold tracking-tight text-white"
        >
          {isAr ? 'تحجيم VPS والنشر' : 'Minimal-Cost VPS & Deploy'}
        </h1>
      </div>

      {/* 1. VPS Sizing + Waste + CI Cost Gate */}
      <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Coins className="h-4 w-4 text-emerald-400" />
            <span>
              {isAr
                ? 'حاسبة VPS بأقل تكلفة (USD / LYD) + كشف الهدر + بوابة CI'
                : 'Minimal-Cost VPS Sizing (USD / LYD) + Waste Detection + CI Cost Gate'}
            </span>
          </h2>
          <button
            type="button"
            data-testid="run-vps-sizing-btn"
            onClick={() => void runSizingAndGate()}
            className="rounded-lg bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white cursor-pointer"
          >
            {isAr ? 'حساب التحجيم والتكلفة' : 'Calculate Sizing & CI Gate'}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-zinc-400">Measured RAM (MB)</span>
            <input
              type="number"
              value={ramMb}
              onChange={(e) => setRamMb(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">Peak RPS</span>
            <input
              type="number"
              value={peakRps}
              onChange={(e) => setPeakRps(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">LYD / USD Rate</span>
            <input
              type="number"
              step="0.05"
              value={lydRate}
              onChange={(e) => setLydRate(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono text-zinc-100"
            />
          </label>
          <label className="space-y-1">
            <span className="text-zinc-400">CI Ceiling (USD/mo)</span>
            <input
              type="number"
              value={ceilingUsd}
              onChange={(e) => setCeilingUsd(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono text-zinc-100"
            />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-zinc-400">Current VPS Spend (USD/mo, for waste detection)</span>
            <input
              type="number"
              value={currentMonthly}
              onChange={(e) => setCurrentMonthly(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono text-zinc-100"
            />
          </label>
        </div>

        {sizing && (
          <div data-testid="vps-sizing-result" className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              {sizing.tiers.map((t) => (
                <div
                  key={t.tier}
                  className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-1.5 text-xs"
                >
                  <p className="font-semibold text-white">{isAr ? t.tier_ar : t.tier}</p>
                  <p className="font-mono text-lg font-bold text-emerald-300">
                    <bdi dir="ltr">
                      ${t.monthly_usd.toFixed(2)}/mo · {t.monthly_lyd.toFixed(2)} LYD
                    </bdi>
                  </p>
                  <p className="font-mono text-zinc-400">
                    <bdi dir="ltr">
                      {t.vcpu} vCPU · {t.ram_gb} GB RAM · {t.nvme_gb} GB NVMe
                    </bdi>
                  </p>
                  <p className="font-mono text-[11px] text-zinc-500">
                    <bdi dir="ltr">
                      ${t.cost_per_million_usd}/1M req · {t.cost_per_million_lyd} LYD/1M
                    </bdi>
                  </p>
                </div>
              ))}
            </div>
            {gate && (
              <div className="rounded-lg border border-zinc-800 bg-[#09090b] p-3 font-mono text-xs text-zinc-200">
                CI COST GATE: <strong>{gate.verdict}</strong> —{' '}
                {isAr ? gate.detail_ar : gate.detail_en}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Free Hosting Advisor + Dokploy Approval Gate */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="h-4 w-4 text-sky-400" />
              <span>{isAr ? 'مستشار الاستضافة المجانية ($0)' : 'Free Hosting Advisor ($0/mo)'}</span>
            </h2>
            <div className="flex gap-2">
              <select
                value={projectType}
                onChange={(e) => setProjectType(e.target.value)}
                className="rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1 text-xs text-zinc-200"
              >
                <option value="static_spa">Static SPA</option>
                <option value="nextjs_ssr">Next.js SSR</option>
                <option value="python_api">Python API</option>
                <option value="rust_binary">Rust Binary</option>
                <option value="fullstack_with_postgres">Fullstack + Postgres</option>
              </select>
              <button
                type="button"
                data-testid="run-hosting-btn"
                onClick={() => void runFreeHosting()}
                className="rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1 text-xs text-zinc-100 cursor-pointer"
              >
                {isAr ? 'تحليل' : 'Advise'}
              </button>
            </div>
          </div>

          {hosting && (
            <div data-testid="hosting-result" className="space-y-2 text-xs">
              {hosting.map((h) => (
                <div
                  key={h.provider}
                  className={`rounded-lg border p-3 ${
                    h.recommended
                      ? 'border-emerald-500/40 bg-emerald-500/5'
                      : 'border-zinc-800 bg-[#0a0a0c]'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold text-white">
                    <span>{h.provider}</span>
                    <span className="font-mono text-emerald-300">
                      ${h.monthly_usd.toFixed(2)}/mo · {h.fit_score}/100
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-zinc-400">{h.free_limits}</p>
                  <p className="mt-1 text-zinc-300">{isAr ? h.caveat_ar : h.caveat_en}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Dokploy Adapter + Explicit Paid-Step Approval */}
        <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldAlert className="h-4 w-4 text-amber-400" />
              <span>
                {isAr
                  ? 'محوّل Dokploy (موافقة صريحة قبل أي تكلفة)'
                  : 'Dokploy Adapter (Explicit Approval Gate)'}
              </span>
            </h2>
            <button
              type="button"
              data-testid="plan-dokploy-btn"
              onClick={() => void runDokployPlan()}
              className="rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1 text-xs text-zinc-100 cursor-pointer"
            >
              {isAr ? 'توليد Compose و .env' : 'Generate Compose + .env'}
            </button>
          </div>

          {dokPlan && (
            <div data-testid="dokploy-plan-result" className="space-y-3 text-xs">
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-amber-200">
                {isAr ? dokPlan.approval_warning_ar : dokPlan.approval_warning_en}
              </div>
              <pre
                dir="ltr"
                className="max-h-36 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-2.5 font-mono text-[11px] text-zinc-300"
              >
                {dokPlan.compose_yaml}
              </pre>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="dokploy-approve-checkbox"
                  checked={approveChecked}
                  onChange={(e) => setApproveChecked(e.target.checked)}
                />
                <span>
                  {isAr
                    ? `أؤكد الموافقة الصريحة على التكلفة ($${dokPlan.estimated_monthly_usd.toFixed(2)}/شهر)`
                    : `I explicitly approve the $${dokPlan.estimated_monthly_usd.toFixed(2)}/mo deployment plan`}
                </span>
              </label>
              <button
                type="button"
                data-testid="dokploy-execute-btn"
                onClick={() => void runDokployApprove()}
                className="rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b] cursor-pointer"
              >
                {isAr ? 'تأكيد النشر (Dry-Run آمن)' : 'Submit Approval Gate'}
              </button>
              {dokExecMsg && (
                <div
                  data-testid="dokploy-exec-msg"
                  className="rounded border border-zinc-800 bg-[#0a0a0c] p-2 font-mono text-[11px] text-zinc-300"
                >
                  {dokExecMsg}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* 3. Backup Advisor (Tested Restore) + Firebase Notification Lab */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              <span>
                {isAr
                  ? 'مستشار النسخ الاحتياطي (R2/B2/S3) + استعادة مُختبرة'
                  : 'Backup Advisor (R2/B2/S3) + Tested Restore Drill'}
              </span>
            </h2>
            <button
              type="button"
              data-testid="run-backup-btn"
              onClick={() => void runBackupAdvisor()}
              className="rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1 text-xs text-zinc-100 cursor-pointer"
            >
              {isAr ? 'مقارنة واختبار الاستعادة' : 'Compare & Test Restore'}
            </button>
          </div>
          {backup && (
            <div data-testid="backup-result" className="space-y-3 text-xs">
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="font-mono">
                  RESTORE VERIFIED={String(backup.restore_drill.restore_verified)} ·{' '}
                  {backup.restore_drill.detail}
                </span>
              </div>
              {backup.providers.map((p) => (
                <div
                  key={p.provider}
                  className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0a0a0c] px-3 py-2 font-mono"
                >
                  <span className="text-zinc-200">{p.provider}</span>
                  <span className="text-emerald-300">
                    ${p.total_monthly_usd.toFixed(2)}/mo ({p.total_monthly_lyd.toFixed(2)} LYD)
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Bell className="h-4 w-4 text-violet-400" />
              <span>{isAr ? 'مختبر إشعارات Firebase (FCM v1)' : 'Firebase Notification Lab'}</span>
            </h2>
            <button
              type="button"
              data-testid="run-fcm-btn"
              onClick={() => void runFcmLab()}
              className="rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-1 text-xs text-zinc-100 cursor-pointer"
            >
              {isAr ? 'فحص الحمولة' : 'Validate FCM v1'}
            </button>
          </div>
          <div className="grid gap-2 text-xs">
            <input
              value={fcmTitle}
              onChange={(e) => setFcmTitle(e.target.value)}
              className="rounded border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 text-zinc-100"
            />
            <input
              value={fcmBody}
              onChange={(e) => setFcmBody(e.target.value)}
              className="rounded border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 text-zinc-100"
            />
          </div>
          {fcmRes && (
            <div data-testid="fcm-result" className="font-mono text-xs space-y-1.5">
              <div className="text-emerald-300">
                VALID={String(fcmRes.valid)} · {fcmRes.payload_bytes}/{fcmRes.max_bytes} bytes ·
                COST $0.00
              </div>
              <pre
                dir="ltr"
                className="max-h-32 overflow-auto rounded border border-zinc-800 bg-[#09090b] p-2 text-[11px] text-zinc-300"
              >
                {JSON.stringify(fcmRes.fcm_v1_payload, null, 2)}
              </pre>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
