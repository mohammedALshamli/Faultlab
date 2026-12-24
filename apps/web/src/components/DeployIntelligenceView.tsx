import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, Rocket, ShieldCheck } from 'lucide-react';
import type { DeploymentPlanRecord, DeploymentTargetKind, Project } from '@faultlab/contracts';
import { api } from '../api';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  projects: Project[];
}

export function DeployIntelligenceView({ locale, projects }: Props) {
  const isRtl = locale === 'ar';
  const [plans, setPlans] = useState<DeploymentPlanRecord[]>([]);
  const [projectId, setProjectId] = useState<string>(projects[0]?.id ?? 'proj_demo_pilot');
  const [target, setTarget] = useState<DeploymentTargetKind>('dokploy');
  const [branch, setBranch] = useState('dev');
  const [domain, setDomain] = useState('dev.demo-pilot.local');
  const [activePlanId, setActivePlanId] = useState<string>('');
  const [busy, setBusy] = useState(false);

  // Firebase Notification Lab state
  const [fcmProject, setFcmProject] = useState('demo-pilot-app');
  const [fcmTargetType, setFcmTargetType] = useState<'topic' | 'device_token'>('topic');
  const [fcmTargetVal, setFcmTargetVal] = useState('releases');
  const [fcmTitle, setFcmTitle] = useState('Demo Pilot Release Verified');
  const [fcmBody, setFcmBody] = useState('Zero-downtime Dokploy deployment passed live health probes.');
  const [fcmDryRun, setFcmDryRun] = useState(true);
  const [fcmResult, setFcmResult] = useState<{
    status: string;
    latency_ms: number;
    message_id: string;
    payload_bytes: number;
    fcm_v1_payload_preview: string;
    checklist_en: string[];
  } | null>(null);

  const loadPlans = async () => {
    const list = await api.listDeployments();
    setPlans(list);
    if (!activePlanId && list[0]) setActivePlanId(list[0].id);
  };

  useEffect(() => {
    void loadPlans();
  }, []);

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await api.createDeploymentPlan({
        project_id: projectId,
        target,
        branch,
        domain_or_host: domain,
        app_port: 3000,
        include_postgres: true,
        include_redis: true,
      });
      await loadPlans();
      setActivePlanId(created.id);
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDeploy = async (id: string) => {
    setBusy(true);
    try {
      await api.approveDeployment(id, 'mohammed@faultlab.local');
      await loadPlans();
    } finally {
      setBusy(false);
    }
  };

  const handleTestFcm = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.testFirebaseNotification({
      project_id: fcmProject,
      target_type: fcmTargetType,
      target_value: fcmTargetVal,
      title: fcmTitle,
      body: fcmBody,
      dry_run: fcmDryRun,
    });
    setFcmResult(res);
  };

  const activePlan = plans.find((p) => p.id === activePlanId) ?? plans[0];

  return (
    <div className="flex-1 p-6 space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Plan Generator */}
        <form
          onSubmit={handleGeneratePlan}
          className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Rocket className="h-4 w-4 text-zinc-400" />
            <span>
              {isRtl ? 'ذكاء النشر (Dokploy / VPS / K8s / AWS Sim)' : 'Deployment Intelligence (Zero Code Rewrite)'}
            </span>
          </div>

          <label className="block space-y-1 text-xs text-zinc-400">
            <span>Project</span>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs text-zinc-400">
            <span>Deployment Target</span>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as DeploymentTargetKind)}
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              <option value="dokploy">Dokploy Adapter (Compose + 1 Approval + Live Verify)</option>
              <option value="dev_branch">Dev Branch Isolated Preview</option>
              <option value="custom_vps_linux">Custom VPS Configuration (Linux)</option>
              <option value="custom_vps_windows">Custom VPS Configuration (Windows)</option>
              <option value="kubernetes_k3d_eks">Kubernetes Testing (k3d / kind / EKS)</option>
              <option value="aws_simulation_localstack_sam">AWS Simulation (LocalStack / AWS SAM)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs text-zinc-400">
              <span>Git Branch</span>
              <input
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                dir="ltr"
                className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="space-y-1 text-xs text-zinc-400">
              <span>Host / Domain</span>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                dir="ltr"
                className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-zinc-100 py-2 text-xs font-semibold text-[#09090b] hover:bg-white disabled:opacity-50"
          >
            {isRtl ? 'توليد خطة النشر وملفات Docker' : 'Generate Dockerfile, Compose & Plan'}
          </button>

          <div className="space-y-1.5 pt-2">
            {plans.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => setActivePlanId(pl.id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                  activePlan?.id === pl.id
                    ? 'border-zinc-600 bg-[#18181c] text-white'
                    : 'border-zinc-800 bg-[#0c0c0f] text-zinc-400'
                }`}
              >
                <span className="truncate">{pl.target} ({pl.branch})</span>
                <span className="text-[10px]">{pl.status}</span>
              </button>
            ))}
          </div>
        </form>

        {/* Right: Active Plan Visual Topology (+PIC), Synthesized Files & 1-Approval Gate */}
        <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-8">
          {activePlan && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {activePlan.project_name} → <bdi dir="ltr">{activePlan.target}</bdi>
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    <bdi dir="ltr">
                      {activePlan.fidelity_label} • Cost: ${activePlan.estimated_monthly_usd}/mo ({activePlan.estimated_monthly_lyd} LYD) • Stops before paid step
                    </bdi>
                  </p>
                </div>

                {activePlan.status !== 'DEPLOYED_VERIFIED' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveDeploy(activePlan.id)}
                    className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>
                      {activePlan.target === 'aws_simulation_localstack_sam'
                        ? 'Run LocalStack / SAM Simulation'
                        : `Approve ($${activePlan.estimated_monthly_usd}/mo) & Verify Live`}
                    </span>
                  </button>
                ) : (
                  <span className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Verified Live
                  </span>
                )}
              </div>

              {activePlan.live_verification && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                  {isRtl ? activePlan.live_verification.summary_ar : activePlan.live_verification.summary_en}
                </div>
              )}

              {/* Deployment Topology (+ PIC) */}
              <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3" dir="ltr">
                <svg viewBox="0 0 680 175" className="h-40 w-full min-w-[560px]">
                  {activePlan.topology_edges.map((e, i) => {
                    const a = activePlan.topology_nodes.find((n) => n.id === e.from);
                    const b = activePlan.topology_nodes.find((n) => n.id === e.to);
                    if (!a || !b) return null;
                    return (
                      <line
                        key={i}
                        x1={a.x + 60}
                        y1={a.y + 20}
                        x2={b.x + 60}
                        y2={b.y + 20}
                        stroke="#3f3f46"
                        strokeWidth="1.5"
                      />
                    );
                  })}
                  {activePlan.topology_nodes.map((n) => (
                    <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
                      <rect width="120" height="40" rx="8" fill="#121215" stroke="#52525b" />
                      <text x="60" y="24" textAnchor="middle" fill="#fafafa" fontSize="10" fontWeight="600">
                        {n.label}
                      </text>
                    </g>
                  ))}
                </svg>
              </div>

              {/* Synthesized Zero-Rewrite Dockerfile & Compose */}
              <div className="grid gap-3 md:grid-cols-2" dir="ltr">
                <div>
                  <p className="mb-1 text-[11px] font-medium text-zinc-400">Synthesized Dockerfile (Non-Root)</p>
                  <pre className="max-h-48 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3 text-[10.5px] text-zinc-300">
                    {activePlan.generated_dockerfile}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-medium text-zinc-400">Synthesized Compose + Resource Limits</p>
                  <pre className="max-h-48 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3 text-[10.5px] text-zinc-300">
                    {activePlan.generated_compose}
                  </pre>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Firebase Notification Lab */}
      <div className="grid gap-6 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:grid-cols-2">
        <form onSubmit={handleTestFcm} className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Bell className="h-4 w-4 text-zinc-400" />
            <span>{isRtl ? 'مختبر إشعارات Firebase (FCM Push Testing)' : 'Firebase Notification Lab (Push Setup & Delivery Test)'}</span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              value={fcmProject}
              onChange={(e) => setFcmProject(e.target.value)}
              placeholder="Firebase Project ID"
              dir="ltr"
              className="rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
            <select
              value={fcmTargetType}
              onChange={(e) => setFcmTargetType(e.target.value as 'topic' | 'device_token')}
              className="rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            >
              <option value="topic">FCM Topic</option>
              <option value="device_token">Device Token</option>
            </select>
            <input
              value={fcmTargetVal}
              onChange={(e) => setFcmTargetVal(e.target.value)}
              placeholder="Topic or Token"
              dir="ltr"
              className="rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
            <input
              value={fcmTitle}
              onChange={(e) => setFcmTitle(e.target.value)}
              placeholder="Notification Title"
              className="rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
            />
          </div>
          <input
            value={fcmBody}
            onChange={(e) => setFcmBody(e.target.value)}
            placeholder="Notification Body"
            className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
          />
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-zinc-400">
              <input type="checkbox" checked={fcmDryRun} onChange={(e) => setFcmDryRun(e.target.checked)} />
              <span>Dry-Run Validation (Safe Mode)</span>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-zinc-100 px-4 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white"
            >
              Send Test Probe
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-4 text-xs space-y-2">
          <p className="font-semibold text-zinc-300">FCM Probe Result</p>
          {fcmResult ? (
            <>
              <p className="text-emerald-400">
                <bdi dir="ltr">
                  {fcmResult.status} • {fcmResult.latency_ms} ms • {fcmResult.payload_bytes} bytes
                </bdi>
              </p>
              <pre dir="ltr" className="overflow-x-auto rounded bg-[#09090b] p-2.5 text-[10.5px] text-zinc-300">
                {fcmResult.fcm_v1_payload_preview}
              </pre>
              <ul className="list-disc ps-4 text-[11px] text-zinc-400 space-y-1">
                {fcmResult.checklist_en.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-zinc-500">Run a probe to verify FCM HTTP v1 payload and delivery timing.</p>
          )}
        </div>
      </div>
    </div>
  );
}
