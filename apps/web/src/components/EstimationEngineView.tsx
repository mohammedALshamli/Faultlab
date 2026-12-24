import React, { useEffect, useState } from 'react';
import { Cloud, Coins, Cpu, HardDrive, Users } from 'lucide-react';
import type { EstimationInput } from '@faultlab/contracts';
import { api, type FullEstimationResponse } from '../api';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
}

export function EstimationEngineView({ locale }: Props) {
  const isRtl = locale === 'ar';
  const [projectType, setProjectType] = useState<EstimationInput['project_type']>('fullstack_ssr');
  const [profile, setProfile] = useState<EstimationInput['profile']>('single_vps');
  const [monthlyUsers, setMonthlyUsers] = useState(5000);
  const [storageGb, setStorageGb] = useState(100);
  const [egressGb, setEgressGb] = useState(400);
  const [servicesCount, setServicesCount] = useState(3);
  const [fxRateType, setFxRateType] = useState<EstimationInput['fx_rate_type']>('OFFICIAL');
  const [customLydRate, setCustomLydRate] = useState(6.25);
  const [data, setData] = useState<FullEstimationResponse | null>(null);

  const calculate = async () => {
    try {
      const res = await api.estimateCost({
        project_type: projectType,
        profile,
        monthly_users: monthlyUsers,
        storage_gb: storageGb,
        egress_gb: egressGb,
        services_count: servicesCount,
        fx_rate_type: fxRateType,
        custom_lyd_rate: fxRateType === 'CUSTOM' ? customLydRate : undefined,
      });
      setData(res);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    void calculate();
  }, []);

  return (
    <div className="flex-1 p-6 space-y-6">
      {/* Controls Row */}
      <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white">
            {isRtl
              ? 'محرك التقدير الشامل: الاستضافة المجانية، مواصفات السيرفر، التكلفة (التشغيل مقابل الإنتاج) وعدد الفريق'
              : 'Full Minimal-Cost Estimation Engine: Free Hosting, Server Capacity, Run vs. Production & Team Size'}
          </h2>
          <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300">
            PREDICTED • USD / LYD
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'نوع المشروع (للاستضافة المجانية)' : 'Project Type (Free Hosting Advisor)'}</span>
            <select
              value={projectType}
              onChange={(e) => setProjectType(e.target.value as EstimationInput['project_type'])}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              <option value="static_site">Static Site / Docs</option>
              <option value="spa_frontend">SPA Frontend (React / Vite)</option>
              <option value="fullstack_ssr">Fullstack SSR (Next.js / Web+API)</option>
              <option value="api_backend">Backend API + Database</option>
              <option value="realtime_mobile">Realtime / Mobile + Push (FCM)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'نمط النشر' : 'Target Topology'}</span>
            <select
              value={profile}
              onChange={(e) => setProfile(e.target.value as EstimationInput['profile'])}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              <option value="single_vps">Single VPS (Docker Compose / Dokploy)</option>
              <option value="multi_vps">Multi-VPS (HA + Ansible)</option>
              <option value="managed_cloud">Managed Cloud (AWS / EKS)</option>
            </select>
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'المستخدمون شهرياً' : 'Monthly Active Users'}</span>
            <input
              type="number"
              value={monthlyUsers}
              onChange={(e) => setMonthlyUsers(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'عدد الخدمات المصغرة' : 'Services / Microservices Count'}</span>
            <input
              type="number"
              min={1}
              max={30}
              value={servicesCount}
              onChange={(e) => setServicesCount(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'التخزين (GB)' : 'Object Storage (GB)'}</span>
            <input
              type="number"
              value={storageGb}
              onChange={(e) => setStorageGb(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'النقل الخارج (GB)' : 'Monthly Egress (GB)'}</span>
            <input
              type="number"
              value={egressGb}
              onChange={(e) => setEgressGb(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
          </label>

          <label className="space-y-1 text-xs text-zinc-400">
            <span>{isRtl ? 'سعر الصرف USD → LYD' : 'USD → LYD FX Rate'}</span>
            <select
              value={fxRateType}
              onChange={(e) => setFxRateType(e.target.value as EstimationInput['fx_rate_type'])}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              <option value="OFFICIAL">CBL Official (4.85 LYD)</option>
              <option value="MARKET">Market Reference (6.40 LYD)</option>
              <option value="CUSTOM">Custom Override</option>
            </select>
          </label>

          <div className="flex items-end gap-2">
            {fxRateType === 'CUSTOM' && (
              <input
                type="number"
                step="0.05"
                value={customLydRate}
                onChange={(e) => setCustomLydRate(Number(e.target.value))}
                className="w-24 rounded-lg border border-zinc-800 bg-[#09090b] px-2.5 py-2 text-xs text-white"
              />
            )}
            <button
              type="button"
              onClick={() => void calculate()}
              className="flex-1 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
            >
              {isRtl ? 'احسب التقدير الشامل' : 'Recalculate Estimate'}
            </button>
          </div>
        </div>
      </div>

      {data && (
        <>
          {/* 1. Free Hosting Advisor */}
          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cloud className="h-4 w-4 text-zinc-400" />
              <span>{isRtl ? 'مستشار الاستضافة المجانية ($0 — Firebase / Vercel / Cloudflare)' : 'Free Hosting Advisor ($0 — Firebase / Vercel / Cloudflare)'}</span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {data.free_hosting_advisor.map((fh) => (
                <div
                  key={fh.provider}
                  className={`rounded-lg border p-3.5 space-y-1.5 text-xs ${
                    fh.recommended
                      ? 'border-emerald-500/50 bg-emerald-500/5'
                      : 'border-zinc-800 bg-[#0c0c0f]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{fh.provider}</span>
                    {fh.recommended && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        Best Match
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-300">{isRtl ? fh.best_for_ar : fh.best_for_en}</p>
                  <p className="text-[10px] text-zinc-500">{fh.free_limits}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Server Capacity & Overall Specs (Budget / Recommended / Growth-ready) */}
          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Cpu className="h-4 w-4 text-zinc-400" />
              <span>{isRtl ? 'مواصفات وسعة الخوادم (Budget / Recommended / Growth-ready)' : 'Server Capacity & Overall Specs (Budget / Recommended / Growth-ready)'}</span>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {data.capacity_tiers.map((tier) => (
                <div key={tier.tier} className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">
                      {tier.tier} {isRtl ? `• ${tier.label_ar}` : ''}
                    </span>
                    <span className="font-bold text-emerald-400">
                      <bdi dir="ltr">${tier.monthly_usd}/mo</bdi>
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    <bdi dir="ltr">{tier.monthly_lyd} LYD / mo</bdi>
                  </p>
                  <div className="space-y-1 border-t border-zinc-800/80 pt-2 text-[11px] text-zinc-300" dir="ltr">
                    <div>CPU / RAM: <strong>{tier.vcpu} vCPU • {tier.ram_gb} GB RAM</strong></div>
                    <div>Storage: <strong>{tier.storage_gb} GB</strong> ({tier.disk_iops})</div>
                    <div>Bandwidth: <strong>{tier.bandwidth_tb} TB / mo</strong></div>
                  </div>
                  <p className="text-[11px] text-zinc-500">{isRtl ? tier.notes_ar : tier.notes_en}</p>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Money: Run vs Production + Team Number Estimation + Backup Storage */}
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Run vs Production */}
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Coins className="h-4 w-4 text-zinc-400" />
                <span>{isRtl ? 'الميزانية: التشغيل (Run) مقابل الإنتاج (Production)' : 'Money: Run (Dev/Test) vs. Production'}</span>
              </div>
              <div className="space-y-2.5 text-xs">
                <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                  <p className="text-zinc-500">{isRtl ? 'تكلفة التشغيل والاختبار (Run)' : 'Run / Dev-Test Cost'}</p>
                  <p className="mt-1 text-lg font-semibold text-white">
                    <bdi dir="ltr">
                      ${data.money_breakdown.run_dev_test.monthly_usd}/mo ({data.money_breakdown.run_dev_test.monthly_lyd} LYD)
                    </bdi>
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {isRtl ? data.money_breakdown.run_dev_test.note_ar : data.money_breakdown.run_dev_test.note_en}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                  <p className="text-zinc-500">{isRtl ? 'تكلفة الإنتاج (Production)' : 'Production Hosting Cost'}</p>
                  <p className="mt-1 text-lg font-semibold text-emerald-400">
                    <bdi dir="ltr">
                      ${data.money_breakdown.production.monthly_usd}/mo ({data.money_breakdown.production.monthly_lyd} LYD)
                    </bdi>
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    <bdi dir="ltr">Cost / 10k req: ${data.money_breakdown.production.cost_per_10k_requests_usd}</bdi>
                  </p>
                </div>
              </div>
            </div>

            {/* Team Number Estimation */}
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Users className="h-4 w-4 text-zinc-400" />
                <span>{isRtl ? 'تقدير حجم الفريق المطلوب' : 'Team Number Estimation'}</span>
              </div>
              <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5">
                <p className="text-[11px] text-zinc-500">{isRtl ? 'العدد الموصى به' : 'Recommended Headcount'}</p>
                <p className="mt-1 text-2xl font-semibold text-white">
                  <bdi dir="ltr">
                    {data.team_estimation.headcount_min} – {data.team_estimation.headcount_recommended} Engineers
                  </bdi>
                </p>
                <p className="mt-1.5 text-xs text-zinc-400">
                  {isRtl ? data.team_estimation.rationale_ar : data.team_estimation.rationale_en}
                </p>
              </div>
              <div className="space-y-1.5 text-xs">
                {data.team_estimation.roles.map((r) => (
                  <div key={r.role} className="flex items-center justify-between rounded bg-[#0c0c0f] px-3 py-2">
                    <span className="text-zinc-300">{r.role}</span>
                    <span className="font-semibold text-white">x{r.count}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Backup Object Storage Comparison */}
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <HardDrive className="h-4 w-4 text-zinc-400" />
                <span>{isRtl ? 'مستشار النسخ الاحتياطي (R2 / B2 / S3)' : 'Backup Storage Advisor (R2 / B2 / S3)'}</span>
              </div>
              <div className="space-y-2">
                {data.object_storage_comparison.map((s) => (
                  <div
                    key={s.provider}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-white">{s.provider}</p>
                      <p className="text-[10px] text-zinc-500">{s.egress_note}</p>
                    </div>
                    <div className="text-end">
                      <p className="font-bold text-white">
                        <bdi dir="ltr">${s.monthly_usd}/mo</bdi>
                      </p>
                      <p className="text-[11px] text-emerald-400">
                        <bdi dir="ltr">{s.monthly_lyd} LYD</bdi>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
