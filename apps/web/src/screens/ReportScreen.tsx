import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Package,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AssuranceReport, DesignVerdict, IntakeRunRecord } from '../contracts';
import type { Locale } from './IntakeScreen';

function verdictBadgeClass(verdict: DesignVerdict): string {
  if (verdict === 'READY_FOR_LOW_COST_DEPLOY') {
    return 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
  }
  if (verdict === 'BLOCKED_CRITICAL_RISK') {
    return 'border-rose-500/40 bg-rose-500/10 text-rose-300';
  }
  return 'border-amber-500/40 bg-amber-500/10 text-amber-300';
}

interface ReportScreenProps {
  locale: Locale;
  mode?: 'guided' | 'expert';
  activeRunId: string | null;
}

export function ReportScreen({ locale, mode = 'guided', activeRunId }: ReportScreenProps) {
  const [runs, setRuns] = useState<IntakeRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>(activeRunId ?? '');
  const [report, setReport] = useState<AssuranceReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAr = locale === 'ar';

  useEffect(() => {
    let mounted = true;
    fetch('/api/v1/intake/runs')
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return (await r.json()) as IntakeRunRecord[];
      })
      .then((list) => {
        if (!mounted) return;
        setRuns(list);
        if (!selectedRunId && list.length > 0) {
          setSelectedRunId(activeRunId ?? list[0]!.id);
        } else if (activeRunId && activeRunId !== selectedRunId) {
          setSelectedRunId(activeRunId);
        }
      })
      .catch((err) => {
        if (mounted) setError(String(err));
      });
    return () => {
      mounted = false;
    };
  }, [activeRunId, selectedRunId]);

  useEffect(() => {
    if (!selectedRunId) return;
    let mounted = true;
    setLoading(true);
    setError(null);
    fetch(`/api/v1/reports/${encodeURIComponent(selectedRunId)}?locale=${locale}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(await r.text());
        return (await r.json()) as AssuranceReport;
      })
      .then((rep) => {
        if (mounted) setReport(rep);
      })
      .catch((err) => {
        if (mounted) setError(String(err));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [selectedRunId, locale]);

  return (
    <div className="p-6 space-y-6" data-testid="report-screen">
      {/* Header & Run Picker */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
            SCREEN 07 / 07 · WEASYPRINT EN/AR RTL PDF ENGINE
          </p>
          <h1
            data-testid="active-screen-title"
            className="mt-0.5 text-xl font-semibold tracking-tight text-white"
          >
            {isAr ? 'تقرير الضمان (عربي/إنجليزي)' : 'Assurance Report (EN/AR)'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            data-testid="report-run-select"
            value={selectedRunId}
            onChange={(e) => setSelectedRunId(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-2 font-mono text-xs text-zinc-200 outline-none focus:border-zinc-600"
          >
            {runs.length === 0 && (
              <option value="">{isAr ? 'لا توجد تشغيلات محفوظة' : 'No runs stored yet'}</option>
            )}
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} — {r.repo_url} ({r.findings.length})
              </option>
            ))}
          </select>

          {selectedRunId && (
            <>
              <a
                data-testid="download-pdf-en"
                href={`/api/v1/reports/${encodeURIComponent(selectedRunId)}/pdf?locale=en`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#16161a] px-3 py-2 text-xs font-medium text-zinc-100 hover:border-zinc-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF (EN · LTR)</span>
              </a>
              <a
                data-testid="download-pdf-ar"
                href={`/api/v1/reports/${encodeURIComponent(selectedRunId)}/pdf?locale=ar`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF (AR · RTL)</span>
              </a>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 font-mono text-xs text-rose-200">
          {error}
        </div>
      )}

      {!selectedRunId && !loading && (
        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-8 text-center space-y-2">
          <FileText className="mx-auto h-7 w-7 text-zinc-500" />
          <p className="text-sm font-medium text-zinc-200">
            {isAr
              ? 'قم بتشغيل فحص استلام واحد من الشاشة الأولى لعرض وتوليد تقرير الضمان PDF.'
              : 'Run at least one intake assurance check in Screen 1 to generate an evidence-based PDF report.'}
          </p>
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <RefreshCw className="h-4 w-4 animate-spin" />
          <span>{isAr ? 'جاري تجميع تقرير الأدلة...' : 'Assembling evidence report...'}</span>
        </div>
      )}

      {report && !loading && (
        <div className="space-y-6" data-testid="report-content">
          {/* Executive Design Verdict */}
          <div
            data-testid="report-verdict"
            className={`rounded-xl border p-5 space-y-2 ${verdictBadgeClass(report.design_verdict)}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs font-semibold">
                {report.design_verdict === 'READY_FOR_LOW_COST_DEPLOY' ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                <bdi dir="ltr">{report.design_verdict}</bdi>
              </div>
              <span className="font-mono text-[11px] opacity-80">
                <bdi dir="ltr">
                  {report.run_id} · {report.commit_sha ? report.commit_sha.slice(0, 10) : 'inline'} ·{' '}
                  {report.pdf_renderer}
                </bdi>
              </span>
            </div>
            <p className="text-sm leading-relaxed">
              {isAr ? report.verdict_summary_ar : report.verdict_summary_en}
            </p>
          </div>

          {/* Cost & Stack KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
              <p className="text-[11px] text-zinc-500">{isAr ? 'التقنيات' : 'Detected Stack'}</p>
              <p className="mt-1.5 text-sm font-semibold text-white">
                <bdi dir="ltr">{report.stack.languages.join(', ')}</bdi>
              </p>
              <p className="mt-1 font-mono text-[11px] text-zinc-500">
                <bdi dir="ltr">
                  DB: {report.stack.databases.length ? report.stack.databases.join(', ') : 'None'}
                </bdi>
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
              <p className="text-[11px] text-zinc-500">
                {isAr ? 'أقل تكلفة شهرية (USD)' : 'Minimal Monthly Cost (USD)'}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-white">
                <bdi dir="ltr">${report.monthly_cost_usd.toFixed(2)}/mo</bdi>
              </p>
              <p className="mt-1 truncate text-[11px] text-zinc-500">
                <bdi dir="ltr">{report.stack.lowest_cost_tier}</bdi>
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
              <p className="text-[11px] text-zinc-500">
                {isAr ? 'التكلفة بالدينار الليبي (LYD)' : 'Monthly Cost (LYD)'}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-white">
                <bdi dir="ltr">{report.monthly_cost_lyd.toFixed(2)} LYD</bdi>
              </p>
              <p className="mt-1 font-mono text-[11px] text-zinc-500">
                <bdi dir="ltr">Rate: {report.exchange_rate_lyd_per_usd.toFixed(2)} LYD/USD</bdi>
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
              <p className="text-[11px] text-zinc-500">
                {isAr ? 'مكونات SBOM (CycloneDX)' : 'CycloneDX 1.5 SBOM'}
              </p>
              <p className="mt-1.5 text-xl font-semibold text-white">
                {report.sbom?.component_count ?? 0}
              </p>
              <p className="mt-1 font-mono text-[11px] text-zinc-500">
                <bdi dir="ltr">
                  {report.resource_usage.duration_ms}ms · {report.resource_usage.ram_peak_mb}MB RAM
                </bdi>
              </p>
            </div>
          </div>

          {/* Section 1: Measured & Static Evidence */}
          <section
            data-testid="report-measured-section"
            className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {isAr
                  ? 'القسم 1: الأدلة المقاسة والتحليل الثابت (مُتحقق منها)'
                  : 'Section 1: Measured & Static Evidence (Verified)'}
              </h2>
              <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] text-sky-300">
                MEASURED / STATIC_ANALYSIS ({report.measured_findings.length})
              </span>
            </div>

            {report.measured_findings.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isAr ? 'لا توجد عيوب مقاسة أو ثابتة.' : 'Zero measured or static defects found.'}
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {report.measured_findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-zinc-800 bg-[#0a0a0c] p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                      <span className="font-semibold text-white">
                        <bdi dir="ltr">
                          {f.id} · {f.severity} · {f.evidence_kind}
                        </bdi>
                      </span>
                      <span className="text-zinc-400">
                        <bdi dir="ltr">
                          +${f.estimated_cost_usd.toFixed(2)}/mo · {f.retest_state}
                        </bdi>
                      </span>
                    </div>
                    <p className="font-mono text-zinc-300">
                      <bdi dir="ltr">{f.measured_evidence}</bdi>
                    </p>
                    <p className="text-zinc-400">{isAr ? f.fix_ar : f.fix_en}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 2: Predicted Projections (Explicitly Separated) */}
          <section
            data-testid="report-predicted-section"
            className="rounded-xl border border-amber-500/20 bg-[#111114] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {isAr
                  ? 'القسم 2: التوقعات والتقديرات الهندسية (منفصلة عن القياسات)'
                  : 'Section 2: Predicted Projections (Explicitly Separated from Measured)'}
              </h2>
              <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                PREDICTED ESTIMATE ONLY ({report.predicted_findings.length})
              </span>
            </div>

            {report.predicted_findings.length === 0 ? (
              <p className="text-xs text-zinc-500">
                {isAr
                  ? 'لا توجد تقديرات هدر متوقعة.'
                  : 'No predicted cost or sizing warnings for this run.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {report.predicted_findings.map((f) => (
                  <div
                    key={f.id}
                    className="rounded-lg border border-amber-500/20 bg-[#0a0a0c] p-3.5 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                      <span className="font-semibold text-amber-200">
                        <bdi dir="ltr">
                          {f.id} · {f.severity} · PREDICTED
                        </bdi>
                      </span>
                      <span className="text-zinc-400">
                        <bdi dir="ltr">+${f.estimated_cost_usd.toFixed(2)}/mo</bdi>
                      </span>
                    </div>
                    <p className="font-mono text-zinc-300">
                      <bdi dir="ltr">{f.measured_evidence}</bdi>
                    </p>
                    <p className="text-zinc-400">{isAr ? f.fix_ar : f.fix_en}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Section 3: SIMULATED Cloud Emulation Checks & Fidelity Scores */}
          {report.emulation_runs && report.emulation_runs.length > 0 && (
            <section
              data-testid="report-simulated-section"
              className="rounded-xl border border-violet-500/30 bg-[#111114] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">
                  {isAr
                    ? 'القسم 3: فحوصات المحاكاة السحابية ودرجات الدقة (SIMULATED)'
                    : 'Section 3: Local Cloud Emulation Checks & Fidelity Scores (SIMULATED)'}
                </h2>
                <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 font-mono text-[11px] text-violet-200">
                  SIMULATED · NOT PRODUCTION · NOT SECURITY EVIDENCE
                </span>
              </div>

              {report.emulation_runs.map((erun) => (
                <div
                  key={erun.id}
                  className="rounded-xl border border-zinc-800 bg-[#0a0a0c] p-4 space-y-3 text-xs"
                >
                  <div className="rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5 text-violet-200">
                    {isAr ? erun.disclaimer_ar : erun.disclaimer_en}
                  </div>
                  <div className="flex flex-wrap gap-3 font-mono text-[11px] text-zinc-400">
                    <span>
                      Emulator: <strong className="text-white">{erun.emulator_name}</strong>{' '}
                      {erun.emulator_version}
                    </span>
                    <span>Cloud: {erun.cloud.toUpperCase()}</span>
                    <span>Telemetry OFF: {String(erun.telemetry_disabled)}</span>
                    <span>Security Evidence: {String(erun.security_evidence_allowed)}</span>
                  </div>

                  <div className="grid gap-2 md:grid-cols-3">
                    {erun.fidelity_scores.map((fs) => (
                      <div
                        key={fs.service}
                        className="rounded-lg border border-zinc-800 bg-[#111114] p-3 font-mono"
                      >
                        <div className="flex items-center justify-between text-white">
                          <span className="uppercase">{fs.service}</span>
                          <span className="text-violet-300">{fs.fidelity_pct.toFixed(1)}%</span>
                        </div>
                        <p className="mt-1 text-[10px] text-zinc-500">
                          {fs.passed_units}/{fs.total_units} units · {fs.emulator}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Visual Playwright Screenshots Section (Item 8) */}
          {report.screenshots && report.screenshots.length > 0 && (
            <section
              data-testid="report-screenshots"
              className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-white">
                {isAr
                  ? 'لقطات الشاشة المقاسة (Playwright)'
                  : 'Measured UI/UX Screenshots (Playwright)'}
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {report.screenshots.map((shot) => (
                  <figure
                    key={shot.id}
                    className="rounded-lg border border-zinc-800 bg-[#0d0d0f] p-3 space-y-2"
                  >
                    <figcaption className="flex items-center justify-between text-xs text-zinc-300">
                      <span>{isAr ? shot.label_ar : shot.label_en}</span>
                      <span className="font-mono text-[10px] text-zinc-500">{shot.viewport}</span>
                    </figcaption>
                    <img
                      src={shot.data_uri}
                      alt={shot.label_en}
                      className="w-full rounded border border-zinc-800"
                    />
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* Expert Mode Raw JSON Evidence Inspector */}
          {mode === 'expert' && (
            <details
              data-testid="expert-raw-json"
              className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4"
            >
              <summary className="cursor-pointer font-mono text-xs text-zinc-300">
                {isAr ? 'عرض دليل JSON الخام (وضع الخبير)' : 'Inspect Raw Assurance JSON (Expert Mode)'}
              </summary>
              <pre className="mt-3 max-h-64 overflow-auto rounded bg-[#09090b] p-3 font-mono text-[10px] text-zinc-400">
                {JSON.stringify(report, null, 2)}
              </pre>
            </details>
          )}

          {/* CycloneDX SBOM Preview */}
          {report.sbom && report.sbom.components.length > 0 && (
            <section className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Package className="h-4 w-4 text-zinc-400" />
                <span>
                  {isAr
                    ? `قائمة مكونات البرمجيات SBOM (CycloneDX ${report.sbom.spec_version})`
                    : `Software Bill of Materials (CycloneDX ${report.sbom.spec_version})`}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-500">
                      <th className="py-2 text-start">Package</th>
                      <th className="py-2 text-start">Version</th>
                      <th className="py-2 text-start">Ecosystem</th>
                      <th className="py-2 text-start">PURL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60 font-mono">
                    {report.sbom.components.slice(0, 20).map((c) => (
                      <tr key={c.purl} className="text-zinc-300">
                        <td className="py-1.5">{c.name}</td>
                        <td className="py-1.5">{c.version}</td>
                        <td className="py-1.5">{c.ecosystem}</td>
                        <td className="py-1.5 text-zinc-500">
                          <bdi dir="ltr">{c.purl}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
