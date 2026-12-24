import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  Gauge,
  Layout,
  Network,
  Sparkles,
} from 'lucide-react';
import type { Project, RepoAnalysisReport } from '@faultlab/contracts';
import { api } from '../api';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  projects: Project[];
}

export function TestingBenchmarkView({ locale, projects }: Props) {
  const isRtl = locale === 'ar';
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id ?? 'proj_demo_pilot');
  const [report, setReport] = useState<RepoAnalysisReport | null>(null);
  const [subTab, setSubTab] = useState<'design' | 'docs' | 'db' | 'uiux' | 'qa'>('design');

  useEffect(() => {
    if (!selectedProjectId) return;
    api
      .getRepoAnalysis(selectedProjectId)
      .then(setReport)
      .catch(() => setReport(null));
  }, [selectedProjectId]);

  const handleDownloadDocs = () => {
    if (!report) return;
    const blob = new Blob([report.generated_docs_markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.project_id}-ARCHITECTURE.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-1 flex-col">
      {/* Top Bar: Project Picker + Zero-Rewrite + Minimal-Cost KPIs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs font-medium text-white"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-400">
            {isRtl ? 'بدون أي إعادة كتابة للكود' : 'Zero Code Rewrite Verified'}
          </span>

          {report && (
            <span className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200">
              <bdi dir="ltr">Verdict: {report.design_verdict}</bdi>
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['design', isRtl ? 'التصميم الافتراضي (+PIC)' : 'Virtual System Design (+PIC)', Network],
              ['docs', isRtl ? 'كيف يعمل + التوثيق' : 'How It Works & Docs', FileText],
              ['db', isRtl ? 'اختبار استعلامات DB' : 'DB Query Testing', Database],
              ['uiux', isRtl ? 'تدقيق UI/UX' : 'UI/UX Anti-AI Audit', Layout],
              ['qa', isRtl ? 'حزم QA والتكلفة' : 'QA Suites & Waste', Gauge],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                subTab === id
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

      {/* Epistemology Banner */}
      {report && (
        <div className="border-b border-zinc-800/80 bg-[#0d0d10] px-6 py-2.5 text-[11px] text-zinc-400">
          {isRtl ? report.epistemology_notice_ar : report.epistemology_notice_en}
        </div>
      )}

      {report && (
        <div className="flex-1 p-6 space-y-6">
          {/* SUBTAB 1: VIRTUAL SYSTEM DESIGN (+ PIC) */}
          {subTab === 'design' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-8">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    {isRtl ? 'مخطط التصميم الافتراضي للنظام (+PIC)' : 'Virtual System Architecture Diagram (+PIC)'}
                  </h2>
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300">
                    STATIC_ANALYSIS + MEASURED
                  </span>
                </div>

                <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-800/70 bg-[#09090b] p-4" dir="ltr">
                  <svg viewBox="0 0 740 220" className="h-56 w-full min-w-[620px]">
                    {report.virtual_system_design.edges.map((e, i) => {
                      const from = report.virtual_system_design.nodes.find((n) => n.id === e.from);
                      const to = report.virtual_system_design.nodes.find((n) => n.id === e.to);
                      if (!from || !to) return null;
                      const mx = (from.x + 55 + to.x + 55) / 2;
                      const my = (from.y + 22 + to.y + 22) / 2;
                      return (
                        <g key={i}>
                          <line
                            x1={from.x + 55}
                            y1={from.y + 22}
                            x2={to.x + 55}
                            y2={to.y + 22}
                            stroke="#3f3f46"
                            strokeWidth="1.5"
                            strokeDasharray="3 3"
                          />
                          <text x={mx} y={my - 5} textAnchor="middle" fill="#71717a" fontSize="9">
                            {e.protocol}
                          </text>
                        </g>
                      );
                    })}
                    {report.virtual_system_design.nodes.map((n) => {
                      const stroke =
                        n.status === 'bottleneck'
                          ? '#f43f5e'
                          : n.status === 'warning'
                            ? '#fbbf24'
                            : '#52525b';
                      return (
                        <g key={n.id} transform={`translate(${n.x}, ${n.y})`}>
                          <rect width="110" height="44" rx="8" fill="#121215" stroke={stroke} strokeWidth="1.5" />
                          <text x="55" y="19" textAnchor="middle" fill="#fafafa" fontSize="10" fontWeight="600">
                            {n.label}
                          </text>
                          <text x="55" y="34" textAnchor="middle" fill="#a1a1aa" fontSize="8.5">
                            {n.status.toUpperCase()}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {isRtl ? 'توصيات التصميم المعماري' : 'System Design Recommendations'}
                </h3>
                <ul className="space-y-3 text-xs text-zinc-300">
                  {(isRtl
                    ? report.virtual_system_design.recommendations_ar
                    : report.virtual_system_design.recommendations_en
                  ).map((rec, i) => (
                    <li key={i} className="flex items-start gap-2 rounded-lg border border-zinc-800/70 bg-[#0c0c0f] p-3">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      <span>{rec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* SUBTAB 2: HOW IT WORKS + AUTO REPO DOCS */}
          {subTab === 'docs' && (
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <h2 className="text-sm font-semibold text-white">
                  {isRtl ? 'كيف يعمل هذا المشروع (بدون إعادة كتابة)' : 'How This Application Works (Zero Rewrite)'}
                </h2>
                <p className="text-sm leading-relaxed text-zinc-300">
                  {isRtl ? report.how_it_works_ar : report.how_it_works_en}
                </p>
              </div>

              <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">
                    {isRtl ? 'التوثيق التلقائي للمستودع' : 'Auto-Generated Repo Documentation'}
                  </h2>
                  <button
                    type="button"
                    onClick={handleDownloadDocs}
                    className="flex items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-[#09090b] hover:bg-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>{isRtl ? 'تنزيل Markdown' : 'Download .md'}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3.5 text-[11px] text-zinc-300"
                >
                  {report.generated_docs_markdown}
                </pre>
              </div>
            </div>
          )}

          {/* SUBTAB 3: DATABASE QUERY & MIGRATION TESTING */}
          {subTab === 'db' && (
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
              <h2 className="text-sm font-semibold text-white">
                {isRtl ? 'اختبار استعلامات وترحيلات قاعدة البيانات (EXPLAIN ANALYZE)' : 'Database Query & Migration Harness (EXPLAIN ANALYZE)'}
              </h2>
              {report.db_query_checks.map((q) => (
                <div key={q.id} className="space-y-2 rounded-lg border border-zinc-800/80 bg-[#0c0c0f] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <bdi dir="ltr">{q.issue_type}</bdi>
                      </span>
                      <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300">
                        <bdi dir="ltr">{q.evidence_kind}</bdi>
                      </span>
                    </div>
                    <span className="text-zinc-400">
                      <bdi dir="ltr">
                        {q.execution_ms} ms • {q.rows_scanned.toLocaleString()} rows scanned
                      </bdi>
                    </span>
                  </div>
                  <pre dir="ltr" className="overflow-x-auto rounded bg-[#09090b] px-3 py-2 text-[11px] text-zinc-300">
                    {q.query_sql}
                  </pre>
                  <p className="text-xs text-zinc-300">{isRtl ? q.explanation_ar : q.explanation_en}</p>
                  <pre dir="ltr" className="overflow-x-auto rounded border border-emerald-500/20 bg-emerald-500/5 px-3 py-1.5 text-[11px] text-emerald-300">
                    Fix: {q.recommended_fix}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {/* SUBTAB 4: UI/UX ANTI-AI CRAFT AUDIT (+ PIC) */}
          {subTab === 'uiux' && (
            <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    {isRtl ? 'تدقيق واجهة المستخدم (حتى لا تبدو مولّدة بالذكاء الاصطناعي)' : 'UI/UX Craft Audit (Not Looking AI-Generated)'}
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    Playwright visual screenshot inspection + typography, hierarchy & RTL checks
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] px-3.5 py-2 text-center">
                    <p className="text-[10px] text-zinc-500">Craft Score</p>
                    <p className="text-lg font-semibold text-white">
                      <bdi dir="ltr">{report.ui_ux_audit.craft_score}/100</bdi>
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#0c0c0f] px-3.5 py-2 text-center">
                    <p className="text-[10px] text-zinc-500">Looks-AI Risk</p>
                    <p className="text-sm font-semibold text-amber-300">
                      <bdi dir="ltr">{report.ui_ux_audit.looks_ai_risk}</bdi>
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                {report.ui_ux_audit.checks.map((ux) => (
                  <div key={ux.id} className="rounded-lg border border-zinc-800/80 bg-[#0c0c0f] p-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        <bdi dir="ltr">{ux.category}</bdi>
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          ux.status === 'PASS'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : ux.status === 'FAIL'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        <bdi dir="ltr">{ux.status}</bdi>
                      </span>
                    </div>
                    <p className="text-xs text-white">{isRtl ? ux.finding_ar : ux.finding_en}</p>
                    <p className="text-xs text-zinc-400">
                      <strong className="text-zinc-200">{isRtl ? 'التوصية:' : 'Recommendation:'} </strong>
                      {isRtl ? ux.recommendation_ar : ux.recommendation_en}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUBTAB 5: POLYGLOT QA SUITES & MINIMAL-COST WASTE DETECTION */}
          {subTab === 'qa' && (
            <div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">Cost / 10k Requests</p>
                  <p className="mt-1 text-xl font-semibold text-white">
                    <bdi dir="ltr">${report.minimal_cost_metrics.cost_per_10k_requests_usd}</bdi>
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">Waste Detected</p>
                  <p className="mt-1 text-xl font-semibold text-amber-300">
                    <bdi dir="ltr">{report.minimal_cost_metrics.detected_waste_pct}%</bdi>
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">CI Cost Gate</p>
                  <p className="mt-1 text-xl font-semibold text-zinc-200">
                    <bdi dir="ltr">{report.minimal_cost_metrics.ci_cost_gate}</bdi>
                  </p>
                </div>
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">Lowest Passing Config</p>
                  <p className="mt-1 text-xs font-medium text-emerald-400">
                    <bdi dir="ltr">{report.minimal_cost_metrics.lowest_passing_config}</bdi>
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 space-y-3">
                <p className="text-xs text-zinc-300">
                  {isRtl ? report.minimal_cost_metrics.waste_notes_ar : report.minimal_cost_metrics.waste_notes_en}
                </p>
                <div className="space-y-2">
                  {report.qa_suites.map((s) => (
                    <div
                      key={s.suite}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-800/80 bg-[#0c0c0f] px-4 py-3 text-xs"
                    >
                      <div className="flex items-center gap-2.5">
                        <CheckCircle2 className={`h-4 w-4 ${s.failed > 0 ? 'text-amber-400' : 'text-emerald-400'}`} />
                        <div>
                          <p className="font-medium text-white">{s.label}</p>
                          <p className="text-[11px] text-zinc-500">
                            <bdi dir="ltr">
                              {s.evidence_kind} • CPU {s.cpu_peak_pct}% • RAM {s.ram_peak_mb} MB • ${(s.cost_per_1k_req_usd * 10).toFixed(3)}/10k req
                            </bdi>
                          </p>
                        </div>
                      </div>
                      <span className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200">
                        <bdi dir="ltr">
                          {s.passed} passed / {s.failed} failed • {(s.duration_ms / 1000).toFixed(1)}s
                        </bdi>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
