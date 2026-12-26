import { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  IntakeRequest,
  IntakeRunRecord,
  RetestFindingRequest,
  RetestState,
  Severity,
  StreamTick,
} from '../contracts';
import { MonochromeAreaChart, RadialTickGauge, SegmentedBarMeter } from '../components/Charts';

export type Locale = 'en' | 'ar';

const VULNERABLE_DOCKERFILE_SAMPLE =
  'FROM node:latest\nWORKDIR /app\nCOPY . .\nCMD ["node", "server.js"]\n';

const HARDENED_DOCKERFILE_SAMPLE =
  'FROM rust:1-alpine AS builder\nWORKDIR /app\nCOPY . .\nRUN cargo build --release\n\nFROM debian:bookworm-slim\nRUN useradd -r appuser\nUSER appuser\nHEALTHCHECK CMD curl -fsS http://127.0.0.1:4000/health/live || exit 1\nCMD ["/usr/local/bin/app"]\n';

const SAMPLE_CI_WORKFLOW =
  'name: CI\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: cargo test --workspace\n';

function severityBadgeClass(sev: Severity): string {
  if (sev === 'CRITICAL' || sev === 'HIGH') {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  }
  if (sev === 'MEDIUM') {
    return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
  }
  return 'border-zinc-700 bg-zinc-900 text-zinc-300';
}

function retestBadgeClass(state: RetestState): string {
  if (state === 'PASSED_RETEST') {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
  }
  if (state === 'STILL_FAILING') {
    return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
  }
  return 'border-zinc-700 bg-[#121215] text-zinc-400';
}

interface IntakeScreenProps {
  locale: Locale;
  mode?: 'guided' | 'expert';
  lastTick: StreamTick | null;
  cpuHistory: number[];
  onRunCompleted?: (run: IntakeRunRecord) => void;
  onOpenReport?: (runId: string) => void;
}

export function IntakeScreen({
  locale,
  mode = 'guided',
  lastTick,
  cpuHistory,
  onRunCompleted,
  onOpenReport,
}: IntakeScreenProps) {
  const [repoUrl, setRepoUrl] = useState('https://github.com/mohammedALshamli/Faultlab');
  const [branch, setBranch] = useState('main');
  const [commitSha, setCommitSha] = useState('');
  const [cloneRepo, setCloneRepo] = useState(false);
  const [dockerfile, setDockerfile] = useState(VULNERABLE_DOCKERFILE_SAMPLE);
  const [ciWorkflow, setCiWorkflow] = useState('');
  const [terraform, setTerraform] = useState('');
  const [zipFilename, setZipFilename] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<IntakeRunRecord | null>(null);

  const isAr = locale === 'ar';
  const isExpert = mode === 'expert';

  const handleZipUpload = async (file: File | null) => {
    if (!file || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setZipFilename(file.name);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]!);
      }
      const zipBase64 = btoa(binary);
      const resp = await fetch('/api/v1/intake/zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          zip_base64: zipBase64,
          branch: 'zip-upload',
          locale,
          run_security: true,
        }),
      });
      if (!resp.ok) {
        setErrorMsg(`HTTP ${resp.status}: ${await resp.text()}`);
      } else {
        const record = (await resp.json()) as IntakeRunRecord;
        setActiveRun(record);
        onRunCompleted?.(record);
      }
    } catch (err) {
      setErrorMsg(`ZIP upload error: ${String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunIntake = async () => {
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);

    const payload: IntakeRequest = {
      repo_url: repoUrl,
      branch,
      commit_sha: commitSha.trim() || null,
      clone_repo: cloneRepo,
      dockerfile_content: dockerfile,
      ci_workflow_content: ciWorkflow,
      terraform_content: terraform.trim() || null,
      run_security: true,
      locale,
    };

    try {
      const resp = await fetch('/api/v1/intake/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const text = await resp.text();
        setErrorMsg(`HTTP ${resp.status}: ${text}`);
      } else {
        const record = (await resp.json()) as IntakeRunRecord;
        setActiveRun(record);
        onRunCompleted?.(record);
      }
    } catch (err) {
      setErrorMsg(`Network error: ${String(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetest = async (runId: string, findingId: string) => {
    const payload: RetestFindingRequest = {
      finding_id: findingId,
      dockerfile_content: dockerfile,
      ci_workflow_content: ciWorkflow,
    };
    try {
      const resp = await fetch(
        `/api/v1/intake/runs/${encodeURIComponent(runId)}/retest/${encodeURIComponent(findingId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      if (resp.ok) {
        const updated = (await resp.json()) as IntakeRunRecord;
        setActiveRun(updated);
      }
    } catch {
      // Keep current state intact if network drops
    }
  };

  const totalFindings = activeRun?.findings.length ?? 0;
  const passedRetests =
    activeRun?.findings.filter((f) => f.retest_state === 'PASSED_RETEST').length ?? 0;
  const gaugePct =
    activeRun === null
      ? 84
      : totalFindings === 0
        ? 100
        : Math.max(12, Math.round((passedRetests / totalFindings) * 100));

  return (
    <div className="grid flex-1 lg:grid-cols-12" data-testid="intake-screen">
      {/* Left 8 Columns — KPIs, Chart, Intake Form & Findings */}
      <div className="flex flex-col border-e border-zinc-800/80 lg:col-span-8">
        {/* Top 3 Obsidian KPI Cells */}
        <div className="grid border-b border-zinc-800/80 sm:grid-cols-3">
          <div className="border-b border-zinc-800/80 p-6 sm:border-b-0 sm:border-e">
            <p className="text-xs text-zinc-500">
              {isAr ? 'أقل خادم VPS مناسب' : 'Minimal-Cost VPS Tier'}
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
              <bdi dir="ltr">
                {activeRun ? `$${activeRun.stack.estimated_monthly_usd.toFixed(2)}/mo` : '$4.00/mo'}
              </bdi>
            </p>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
              <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
              <span className="truncate">
                <bdi dir="ltr">
                  {activeRun ? activeRun.stack.languages.join(', ') : 'Rust • Minimal Footprint'}
                </bdi>
              </span>
            </p>
          </div>

          <div className="border-b border-zinc-800/80 p-6 sm:border-b-0 sm:border-e">
            <p className="text-xs text-zinc-500">
              {isAr ? 'استهلاك موارد الفحص المقاس' : 'Measured QA Resource Usage'}
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-white">
              <bdi dir="ltr">
                {activeRun ? `${activeRun.resource_usage.duration_ms} ms` : '0 ms'}
              </bdi>
            </p>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              <bdi dir="ltr">
                {activeRun
                  ? `${activeRun.resource_usage.cpu_ms} ms CPU • ${activeRun.resource_usage.ram_peak_mb.toFixed(2)} MB RAM`
                  : 'Run intake to measure'}
              </bdi>
            </p>
          </div>

          <div className="p-6">
            <p className="text-xs text-zinc-500">
              {isAr ? 'نتائج الأدلة المرصودة' : 'Evidence Findings'}
            </p>
            <p
              data-testid="findings-count"
              className="mt-2 text-2xl font-semibold tracking-tight text-white"
            >
              {totalFindings}
            </p>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              <bdi dir="ltr">
                {activeRun ? `${activeRun.id} • ${passedRetests} retested` : 'COST: $0.00'}
              </bdi>
            </p>
          </div>
        </div>

        {/* Live Telemetry Area Chart */}
        <div className="border-b border-zinc-800/80 p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                {isAr ? 'البث المباشر لموارد الفحص (SSE)' : 'Live Control Plane Telemetry (SSE)'}
              </h2>
              <p className="text-xs text-zinc-500">
                {isAr
                  ? 'متصل بخادم Rust Axum (/api/v1/stream) + محرك التحليل في Python'
                  : 'Connected to Rust Axum (/api/v1/stream) + decoupled Python Analysis Engine'}
              </p>
            </div>
            <span className="rounded-md border border-zinc-800 bg-[#121215] px-2.5 py-1 font-mono text-[11px] text-zinc-300">
              <bdi dir="ltr">
                {lastTick ? `tick #${lastTick.seq} • ${lastTick.ram_mb} MB` : 'awaiting stream'}
              </bdi>
            </span>
          </div>

          <MonochromeAreaChart
            points={cpuHistory}
            activeLabel={lastTick ? `SSE #${lastTick.seq}` : 'Live'}
            tooltipTitle={isAr ? 'استهلاك العقدة' : 'Runner Telemetry'}
            tooltipMetric="CPU"
            tooltipValue={lastTick ? `${lastTick.cpu_pct.toFixed(1)}%` : '12.0%'}
          />
        </div>

        {/* Intake Form Surface */}
        <div className="border-b border-zinc-800/80 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                SCREEN 01 / 07 · LIVE PYTHON ENGINE
              </p>
              <h2
                data-testid="active-screen-title"
                className="mt-0.5 text-base font-semibold tracking-tight text-white"
              >
                {isAr ? 'استلام المستودع والفحص' : 'GitHub Intake & Assurance'}
              </h2>
            </div>

            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                data-testid="preset-vulnerable"
                className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white cursor-pointer"
                onClick={() => {
                  setDockerfile(VULNERABLE_DOCKERFILE_SAMPLE);
                  setCiWorkflow('');
                }}
              >
                {isAr ? 'تحميل عينة بها عيوب' : 'Load Vulnerable Sample'}
              </button>
              <button
                type="button"
                data-testid="preset-hardened"
                className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white cursor-pointer"
                onClick={() => {
                  setDockerfile(HARDENED_DOCKERFILE_SAMPLE);
                  setCiWorkflow(SAMPLE_CI_WORKFLOW);
                }}
              >
                {isAr ? 'تحميل عينة محصّنة' : 'Load Hardened Sample'}
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4 text-xs">
            <label className="md:col-span-2 space-y-1.5">
              <span className="text-zinc-400">
                {isAr ? 'رابط مستودع GitHub' : 'GitHub Repository URL'}
              </span>
              <input
                type="url"
                dir="ltr"
                data-testid="intake-repo-url"
                className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">{isAr ? 'الفرع' : 'Branch'}</span>
              <input
                type="text"
                dir="ltr"
                data-testid="intake-branch"
                className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">
                {isAr ? 'بصمة Commit (اختياري)' : 'Pinned Commit SHA'}
              </span>
              <input
                type="text"
                dir="ltr"
                placeholder="HEAD"
                data-testid="intake-commit-sha"
                className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                value={commitSha}
                onChange={(e) => setCommitSha(e.target.value)}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-zinc-800/80 bg-[#121215] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-zinc-400">
              <label className="flex items-center gap-2 cursor-pointer">
                <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500">
                  {isAr ? 'رفع ملف ZIP للمشروع' : 'Upload Project ZIP'}
                </span>
                <input
                  type="file"
                  accept=".zip,application/zip"
                  data-testid="zip-upload-input"
                  className="hidden"
                  onChange={(e) => void handleZipUpload(e.target.files?.[0] ?? null)}
                />
              </label>
              <span className="font-mono text-[11px] text-zinc-500">
                <bdi dir="ltr">
                  {zipFilename ? `ZIP: ${zipFilename}` : 'GitHub URL or Local .zip (zip-slip guarded)'}
                </bdi>
              </span>
            </div>

            {isExpert && (
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cloneRepo}
                  onChange={(e) => setCloneRepo(e.target.checked)}
                  className="rounded border-zinc-700 bg-[#121215]"
                />
                <span>
                  {isAr
                    ? 'استنساخ فعلي من Git (Clone Pinned Commit)'
                    : 'Clone live Git repository at pinned commit'}
                </span>
              </label>
            )}
          </div>

          <div className={`grid gap-3 text-xs ${isExpert ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
            <label className="space-y-1.5">
              <span className="text-zinc-400">
                {isAr
                  ? 'ملف Dockerfile (للتحقق الفعلي وفحص التكلفة)'
                  : 'Dockerfile (validation & cost check)'}
              </span>
              <textarea
                rows={5}
                dir="ltr"
                data-testid="intake-dockerfile"
                className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                value={dockerfile}
                onChange={(e) => setDockerfile(e.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-zinc-400">
                {isAr
                  ? 'ملف CI (.github/workflows/ci.yml)'
                  : 'CI Workflow YAML (.github/workflows/ci.yml)'}
              </span>
              <textarea
                rows={5}
                dir="ltr"
                data-testid="intake-ci"
                className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                value={ciWorkflow}
                onChange={(e) => setCiWorkflow(e.target.value)}
              />
            </label>
            {isExpert && (
              <label className="space-y-1.5">
                <span className="text-zinc-400">
                  {isAr ? 'ملف Terraform HCL (Checkov IaC)' : 'Terraform HCL (Checkov IaC)'}
                </span>
                <textarea
                  rows={5}
                  dir="ltr"
                  placeholder='resource "aws_security_group" ...'
                  data-testid="intake-terraform"
                  className="w-full rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-100 outline-none focus:border-zinc-600"
                  value={terraform}
                  onChange={(e) => setTerraform(e.target.value)}
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
              <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
              COST: $0.00 · LOCAL ISOLATED ANALYSIS
            </span>
            <button
              type="button"
              data-testid="intake-submit"
              disabled={submitting}
              className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-[#09090b] transition hover:bg-white disabled:opacity-50 cursor-pointer"
              onClick={() => void handleRunIntake()}
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? isAr
                    ? 'جاري الفحص...'
                    : 'Analyzing...'
                  : isAr
                    ? 'تشغيل فحص الاستلام'
                    : 'Run Intake Assurance'}
              </span>
            </button>
          </div>

          {errorMsg && (
            <div
              data-testid="intake-error"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Live Evidence Findings List */}
        {activeRun && (
          <div data-testid="intake-results" className="p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                {isAr ? 'نتائج الأدلة المقاسة' : 'Evidence-Based Assurance Findings'}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-zinc-500">
                  <bdi dir="ltr">{activeRun.stack.lowest_cost_tier}</bdi>
                </span>
                {onOpenReport && (
                  <button
                    type="button"
                    data-testid="open-report-btn"
                    onClick={() => onOpenReport(activeRun.id)}
                    className="rounded-lg border border-zinc-700 bg-[#16161a] px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
                  >
                    {isAr ? 'فتح تقرير PDF' : 'Open Assurance Report'}
                  </button>
                )}
              </div>
            </div>

            {activeRun.findings.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  {isAr
                    ? 'لم تُرصد عيوب في ملفات Docker و CI المقدّمة (تذكير: النتيجة دليل هندسي وليست ضماناً مطلقاً).'
                    : 'No Docker/CI defects found in supplied manifests (note: evidence, not a blanket guarantee).'}
                </span>
              </div>
            ) : (
              activeRun.findings.map((finding) => (
                <div
                  key={finding.id}
                  data-testid={`finding-card-${finding.id}`}
                  className="rounded-xl border border-zinc-800/90 bg-[#111114] p-4 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${severityBadgeClass(finding.severity)}`}
                      >
                        {finding.severity}
                      </span>
                      <span className="font-mono font-semibold text-white">
                        <bdi dir="ltr">{finding.id}</bdi>
                      </span>
                      <span className="rounded border border-zinc-800 bg-[#09090b] px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                        {finding.evidence_kind}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-zinc-400">
                        <bdi dir="ltr">+${finding.estimated_cost_usd.toFixed(2)}/mo</bdi>
                      </span>
                      <span
                        data-testid={`retest-state-${finding.id}`}
                        className={`rounded border px-2 py-0.5 font-mono text-[11px] ${retestBadgeClass(finding.retest_state)}`}
                      >
                        {finding.retest_state}
                      </span>
                      <button
                        type="button"
                        data-testid={`retest-btn-${finding.id}`}
                        className="flex items-center gap-1 rounded-md border border-zinc-700 bg-[#16161a] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-zinc-500 cursor-pointer"
                        onClick={() => void handleRetest(activeRun.id, finding.id)}
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{isAr ? 'إعادة الفحص' : 'Retest'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-800/80 bg-[#09090b] p-2.5 font-mono text-zinc-300">
                    <bdi dir="ltr">{finding.measured_evidence}</bdi>
                  </div>

                  <div className="text-zinc-300">
                    <span className="me-1.5 font-semibold text-white">
                      {isAr ? 'الحل:' : 'Fix:'}
                    </span>
                    {isAr ? finding.fix_ar : finding.fix_en}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right 4 Columns — Radial Gauge, Segmented Bar Meter & Evidence Contract */}
      <div className="flex flex-col lg:col-span-4">
        <div className="border-b border-zinc-800/80 p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {isAr ? 'مؤشر جاهزية الأدلة' : 'Assurance Readiness'}
            </h3>
            <ShieldAlert className="h-4 w-4 text-zinc-500" />
          </div>
          <div className="mt-2">
            <RadialTickGauge
              percentage={gaugePct}
              label={isAr ? 'تغطية التحقق' : 'Verified Score'}
              value={`${gaugePct}%`}
            />
          </div>
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            {isAr
              ? 'كل نتيجة موثّقة بالخطورة والدليل المقاس والحل والتكلفة وحالة إعادة الفحص.'
              : 'Every finding carries severity, measured evidence, fix, cost, and retest state.'}
          </p>
        </div>

        <div className="border-b border-zinc-800/80 p-6">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-300">
              {isAr ? 'حمل المعالج اللحظي (SSE)' : 'Live Runner CPU Meter'}
            </span>
            <span className="font-mono text-zinc-400">
              <bdi dir="ltr">{lastTick ? `${lastTick.cpu_pct.toFixed(1)}%` : '12.0%'}</bdi>
            </span>
          </div>
          <SegmentedBarMeter percentage={lastTick ? lastTick.cpu_pct * 2.5 : 30} />
          <p className="mt-2 text-[11px] text-zinc-500">
            {isAr
              ? 'الذاكرة المقاسة على الـ Control Plane أقل من 25 MB بفضل Rust Axum.'
              : 'Rust Axum Control Plane idles under 25 MB RAM for minimal VPS hosting.'}
          </p>
        </div>

        <div className="p-6 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {isAr ? 'حقول عقد الأدلة المشترك' : 'Shared Evidence Contract'}
          </h3>
          <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
            <span className="rounded border border-zinc-800 bg-[#121215] px-2 py-1 text-zinc-300">
              <bdi dir="ltr">severity</bdi>
            </span>
            <span className="rounded border border-zinc-800 bg-[#121215] px-2 py-1 text-zinc-300">
              <bdi dir="ltr">measured_evidence</bdi>
            </span>
            <span className="rounded border border-zinc-800 bg-[#121215] px-2 py-1 text-zinc-300">
              <bdi dir="ltr">fix_en / fix_ar</bdi>
            </span>
            <span className="rounded border border-zinc-800 bg-[#121215] px-2 py-1 text-zinc-300">
              <bdi dir="ltr">estimated_cost_usd</bdi>
            </span>
            <span className="rounded border border-zinc-800 bg-[#121215] px-2 py-1 text-zinc-300">
              <bdi dir="ltr">retest_state</bdi>
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-500">
            {isAr
              ? 'مطابقة حرفية لـ crates/faultlab-contracts في ملف apps/web/src/contracts.ts.'
              : 'Mirrored 1:1 from crates/faultlab-contracts in apps/web/src/contracts.ts.'}
          </p>
        </div>
      </div>
    </div>
  );
}
