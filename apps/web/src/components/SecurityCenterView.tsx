import React, { useEffect, useState } from 'react';
import { Bot, Download, Flame, ShieldCheck } from 'lucide-react';
import type { NormalizedFinding } from '@faultlab/contracts';
import {
  api,
  type FortiGateResponse,
  type McpAuditResponse,
  type SecurityGovernanceResponse,
} from '../api';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  runId: string;
  findings: NormalizedFinding[];
  severityFilter: string;
  onSeverityChange: (sev: string) => void;
}

const DEFAULT_FG_CONFIG = `config firewall policy
  edit 1
    set name "Branch-Allow-All"
    set srcaddr "all"
    set dstaddr "all"
    set action accept
    set logtraffic disable
  next
end
config system interface
  edit "wan1"
    set allowaccess ping https http telnet
  next
end
config vpn ipsec phase1-interface
  edit "HQ-Tunnel"
    set ike-version 1
    set proposal des-md5
  next
end`;

const severityStyles: Record<string, string> = {
  CRITICAL: 'border-rose-500/40 bg-rose-500/10 text-rose-400',
  HIGH: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  MEDIUM: 'border-zinc-700 bg-zinc-800/80 text-zinc-200',
  LOW: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  INFO: 'border-zinc-800 bg-zinc-900 text-zinc-400',
};

export function SecurityCenterView({
  locale,
  runId,
  findings,
  severityFilter,
  onSeverityChange,
}: Props) {
  const isRtl = locale === 'ar';
  const [subTab, setSubTab] = useState<'findings' | 'fortigate' | 'mcp' | 'governance'>('findings');
  const [fgConfig, setFgConfig] = useState(DEFAULT_FG_CONFIG);
  const [fgResult, setFgResult] = useState<FortiGateResponse | null>(null);

  const [mcpServer, setMcpServer] = useState('workspace-agent-mcp');
  const [mcpShell, setMcpShell] = useState(true);
  const [mcpFs, setMcpFs] = useState(true);
  const [mcpSecrets, setMcpSecrets] = useState(false);
  const [aiShare, setAiShare] = useState(72);
  const [mcpResult, setMcpResult] = useState<McpAuditResponse | null>(null);
  const [gov, setGov] = useState<SecurityGovernanceResponse | null>(null);

  useEffect(() => {
    api.getSecurityOverview().then(setGov).catch(() => {});
  }, []);

  const handleAnalyzeFg = async () => {
    const res = await api.analyzeFortiGate({ fortios_version: '7.4', config_text: fgConfig });
    setFgResult(res);
  };

  const handleAuditMcp = async () => {
    const res = await api.auditMcp({
      server_name: mcpServer,
      tools: ['run_shell', 'read_file', 'write_file', 'http_fetch'],
      allows_shell_exec: mcpShell,
      allows_unscoped_fs: mcpFs,
      exposes_secrets_in_context: mcpSecrets,
      ai_generated_code_pct: aiShare,
    });
    setMcpResult(res);
  };

  const handleExportReport = async () => {
    const data = await api.getAssuranceReport(runId);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `faultlab-assurance-report-${runId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['findings', isRtl ? 'النتائج و NISSA/CBL' : 'Findings & NISSA/CBL'],
              ['fortigate', isRtl ? 'محلل FortiGate' : 'FortiGate Analyzer'],
              ['mcp', isRtl ? 'أمان AI/MCP والمصدر' : 'AI/MCP & Provenance'],
              ['governance', isRtl ? 'IAM والشبكة السحابية' : 'IAM & Cloud Network'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                subTab === id
                  ? 'bg-zinc-100 text-[#09090b]'
                  : 'border border-zinc-800 bg-[#121215] text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleExportReport()}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#141418] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
        >
          <Download className="h-3.5 w-3.5" />
          <span>{isRtl ? 'تصدير تقرير الثقة (EN/AR JSON)' : 'Export Assurance Report'}</span>
        </button>
      </div>

      {/* Findings with Evidence Epistemology + Retest State + NISSA/CBL */}
      {subTab === 'findings' && (
        <div className="space-y-4 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">
              {isRtl
                ? 'تُصنّف النتائج المقاسة والثابتة والمتوقعة منفصلةً. التقرير النظيف دليل وليس ضماناً.'
                : 'Measured results, static-analysis findings, and predictions are labeled separately. A clean report is evidence, never a guarantee.'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => onSeverityChange(sev)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                    severityFilter === sev
                      ? 'bg-zinc-100 text-[#09090b]'
                      : 'border border-zinc-800 bg-[#0c0c0e] text-zinc-400 hover:text-white'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            {findings.map((f) => (
              <article key={f.finding_id} className="space-y-2 rounded-lg border border-zinc-800/80 bg-[#0c0c0e] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${severityStyles[f.severity] ?? severityStyles.INFO}`}>
                      <bdi dir="ltr">{f.severity}</bdi>
                    </span>
                    <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-200">
                      <bdi dir="ltr">{f.evidence_kind}</bdi>
                    </span>
                    <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400">
                      <bdi dir="ltr">Retest: {f.retest_state}</bdi>
                    </span>
                    {f.compliance_tags?.map((ct) => (
                      <span
                        key={ct.control_id}
                        className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300"
                      >
                        <bdi dir="ltr">{ct.control_id}</bdi>
                      </span>
                    ))}
                  </div>
                  <span className="text-[11px] text-zinc-500">
                    <bdi dir="ltr">
                      {f.component.path}
                      {f.component.line_start ? `:${f.component.line_start}` : ''}
                    </bdi>
                  </span>
                </div>
                <h3 className="text-sm font-medium text-white">{isRtl ? f.title_ar : f.title_en}</h3>
                <pre dir="ltr" className="overflow-x-auto rounded border border-zinc-800/70 bg-[#09090b] px-3 py-2 text-[11px] text-zinc-300">
                  {f.evidence.excerpt_redacted}
                </pre>
                <p className="text-xs text-zinc-400">
                  <strong className="text-zinc-200">{isRtl ? 'الحل:' : 'Fix:'} </strong>
                  {isRtl ? f.remediation_ar : f.remediation_en}
                </p>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* FortiGate Policy & VPN Config Analyzer */}
      {subTab === 'fortigate' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Flame className="h-4 w-4 text-amber-400" />
              <span>FortiGate Policy & VPN Static Analyzer (Read-Only)</span>
            </div>
            <textarea
              value={fgConfig}
              onChange={(e) => setFgConfig(e.target.value)}
              rows={12}
              dir="ltr"
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] p-3 font-mono text-[11px] text-zinc-300"
            />
            <button
              type="button"
              onClick={() => void handleAnalyzeFg()}
              className="w-full rounded-lg bg-zinc-100 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
            >
              Analyze FortiOS 7.4 Export
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
            <p className="text-sm font-semibold text-white">Parsed Findings (NISSA / CBL Mapped)</p>
            {fgResult ? (
              <div className="space-y-2.5">
                {fgResult.findings.map((f) => (
                  <div key={f.rule_id} className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-rose-400">
                        <bdi dir="ltr">{f.severity} • {f.rule_id}</bdi>
                      </span>
                      <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                        <bdi dir="ltr">{f.nissa_cbl_control}</bdi>
                      </span>
                    </div>
                    <p className="text-white">{isRtl ? f.title_ar : f.title_en}</p>
                    <p className="text-zinc-400">{isRtl ? f.remediation_ar : f.remediation_en}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Click Analyze to inspect firewall policies, management exposure, and IPsec VPN ciphers.</p>
            )}
          </div>
        </div>
      )}

      {/* AI Agent / MCP & Code Provenance Auditor */}
      {subTab === 'mcp' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Bot className="h-4 w-4 text-zinc-300" />
              <span>AI Agent, MCP Safety & Code Provenance Auditor</span>
            </div>
            <input
              value={mcpServer}
              onChange={(e) => setMcpServer(e.target.value)}
              dir="ltr"
              className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-white"
            />
            <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
              <span>Unrestricted Shell Execution Tool</span>
              <input type="checkbox" checked={mcpShell} onChange={(e) => setMcpShell(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
              <span>Unscoped Filesystem Access</span>
              <input type="checkbox" checked={mcpFs} onChange={(e) => setMcpFs(e.target.checked)} />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3">
              <span>Raw Secrets Passed in Prompt Context</span>
              <input type="checkbox" checked={mcpSecrets} onChange={(e) => setMcpSecrets(e.target.checked)} />
            </label>
            <label className="block space-y-1 text-zinc-400">
              <div className="flex justify-between">
                <span>AI-Generated Code Provenance Share</span>
                <strong className="text-white">{aiShare}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={aiShare}
                onChange={(e) => setAiShare(Number(e.target.value))}
                className="w-full accent-zinc-200"
              />
            </label>
            <button
              type="button"
              onClick={() => void handleAuditMcp()}
              className="w-full rounded-lg bg-zinc-100 py-2 font-semibold text-[#09090b] hover:bg-white"
            >
              Run MCP & Provenance Audit
            </button>
          </div>

          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 text-xs">
            <p className="text-sm font-semibold text-white">Audit Risks & Residual Disclosure</p>
            {mcpResult ? (
              <>
                <p className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3 text-zinc-400">
                  {isRtl ? mcpResult.residual_risk_disclosure_ar : mcpResult.residual_risk_disclosure_en}
                </p>
                {mcpResult.risks.map((r) => (
                  <div key={r.rule_id} className="rounded-lg border border-zinc-800 bg-[#0c0c0f] p-3 space-y-1">
                    <span className="font-semibold text-rose-400">
                      <bdi dir="ltr">{r.severity} • {r.rule_id}</bdi>
                    </span>
                    <p className="text-white">{isRtl ? r.title_ar : r.title_en}</p>
                    <p className="text-zinc-400">{isRtl ? r.remediation_ar : r.remediation_en}</p>
                  </div>
                ))}
              </>
            ) : (
              <p className="text-zinc-500">Audit an MCP server configuration to inspect tool agency, prompt injection, and AI code provenance.</p>
            )}
          </div>
        </div>
      )}

      {/* IAM / Keycloak & Cloud Network Security Review */}
      {subTab === 'governance' && gov && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 text-xs">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>IAM & Keycloak Least-Privilege Checks</span>
            </div>
            {gov.iam_keycloak_checks.map((c) => (
              <div key={c.check} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] px-3.5 py-2.5">
                <div>
                  <p className="text-white">{c.check}</p>
                  <p className="text-[10px] text-zinc-500">{c.framework}</p>
                </div>
                <span className={c.status === 'PASS' ? 'font-semibold text-emerald-400' : 'font-semibold text-amber-300'}>
                  {c.status}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-[#111114] p-5 text-xs">
            <p className="text-sm font-semibold text-white">Cloud Network Security (VPC, VPN, DNS, TLS)</p>
            {gov.cloud_network_checks.map((c) => (
              <div key={c.check} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#0c0c0f] px-3.5 py-2.5">
                <div>
                  <p className="text-white">{c.check}</p>
                  <p className="text-[10px] text-zinc-500">{c.framework}</p>
                </div>
                <span className="font-semibold text-emerald-400">{c.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
