"""Module 7: Real Bilingual EN/AR PDF Assurance Report Engine (WeasyPrint, full RTL)."""

from __future__ import annotations

import html
import sys
from datetime import UTC, datetime

from faultlab_engines.models import (
    AssuranceReport,
    AssuranceReportRequest,
    DesignVerdict,
    EngineJobRequest,
    EvidenceKind,
    Finding,
    RetestState,
    Severity,
)


def compute_design_verdict(findings: list[Finding]) -> tuple[DesignVerdict, str, str]:
    # SIMULATED local emulator findings are NEVER counted as production or security-test evidence
    open_findings = [
        f
        for f in findings
        if f.retest_state != RetestState.PASSED_RETEST and f.evidence_kind != EvidenceKind.SIMULATED
    ]
    critical_count = sum(1 for f in open_findings if f.severity == Severity.CRITICAL)
    high_count = sum(1 for f in open_findings if f.severity == Severity.HIGH)
    medium_count = sum(1 for f in open_findings if f.severity == Severity.MEDIUM)

    if critical_count > 0 or high_count >= 3:
        return (
            DesignVerdict.BLOCKED_CRITICAL_RISK,
            (
                f"Blocked for production: {critical_count} CRITICAL and {high_count} HIGH "
                "unremediated evidence findings require fixes and retesting."
            ),
            (
                f"موقوف قبل النشر الإنتاجي: يوجد {critical_count} نتائج حرجة (CRITICAL) و"
                f"{high_count} عالية (HIGH) دون إعادة فحص ناجحة وتحتاج إصلاحاً فورياً."
            ),
        )
    if high_count > 0 or medium_count > 0:
        return (
            DesignVerdict.CONDITIONAL_WITH_FIXES,
            (
                f"Conditional readiness: {high_count} HIGH and {medium_count} MEDIUM findings "
                "open; remediate before scaling beyond minimal-cost staging."
            ),
            (
                f"جاهزية مشروطة: يوجد {high_count} نتائج عالية و{medium_count} متوسطة؛ "
                "يُوصى بمعالجتها قبل التوسّع خارج بيئة التجربة منخفضة التكلفة."
            ),
        )
    return (
        DesignVerdict.READY_FOR_LOW_COST_DEPLOY,
        (
            "Verified for minimal-cost deployment: 0 unresolved CRITICAL/HIGH/MEDIUM findings "
            "across inspected artifacts."
        ),
        (
            "جاهز للنشر بأقل تكلفة: لا توجد نتائج حرجة أو عالية أو متوسطة غير محلولة "
            "ضمن الملفات والأدلة المفحوصة."
        ),
    )


def build_assurance_report(
    req: AssuranceReportRequest,
    renderer: str = "weasyprint",
) -> AssuranceReport:
    run = req.run
    locale = "ar" if req.locale.lower().startswith("ar") else "en"
    verdict, summary_en, summary_ar = compute_design_verdict(run.findings)

    measured = [
        f
        for f in run.findings
        if f.evidence_kind in {EvidenceKind.MEASURED, EvidenceKind.STATIC_ANALYSIS}
    ]
    predicted = [f for f in run.findings if f.evidence_kind == EvidenceKind.PREDICTED]
    simulated = [f for f in run.findings if f.evidence_kind == EvidenceKind.SIMULATED] + [
        ef
        for erun in run.emulation_runs
        for ef in erun.findings
        if ef.evidence_kind == EvidenceKind.SIMULATED
    ]

    monthly_usd = round(run.stack.estimated_monthly_usd, 2)
    monthly_lyd = round(monthly_usd * req.exchange_rate_lyd_per_usd, 2)

    return AssuranceReport(
        run_id=run.id,
        repo_url=run.repo_url,
        branch=run.branch,
        commit_sha=run.commit_sha or run.stack.commit_sha,
        locale=locale,
        generated_at=datetime.now(UTC).isoformat(),
        design_verdict=verdict,
        verdict_summary_en=summary_en,
        verdict_summary_ar=summary_ar,
        measured_findings=measured,
        predicted_findings=predicted,
        simulated_findings=simulated,
        emulation_runs=run.emulation_runs,
        screenshots=run.screenshots,
        stack=run.stack,
        sbom=run.sbom,
        qa_result=run.qa_result,
        docker_metrics=run.docker_metrics,
        resource_usage=run.resource_usage,
        monthly_cost_usd=monthly_usd,
        monthly_cost_lyd=monthly_lyd,
        exchange_rate_lyd_per_usd=req.exchange_rate_lyd_per_usd,
        pdf_renderer=renderer,
    )


def render_bilingual_html(title_en: str, title_ar: str, locale: str) -> str:
    is_ar = locale.lower().startswith("ar")
    direction = "rtl" if is_ar else "ltr"
    lang = "ar" if is_ar else "en"
    heading = title_ar if is_ar else title_en
    return (
        f'<!DOCTYPE html><html lang="{lang}" dir="{direction}">'
        f'<head><meta charset="utf-8" /><title>{html.escape(heading)}</title></head>'
        f"<body><h1>{html.escape(heading)}</h1>"
        '<p><bdi dir="ltr">FaultLab Evidence Contract v1.0.0</bdi></p>'
        "</body></html>"
    )


def render_report_html(report: AssuranceReport) -> str:
    is_ar = report.locale == "ar"
    direction = "rtl" if is_ar else "ltr"
    lang = "ar" if is_ar else "en"
    title = (
        f"تقرير ضمان FaultLab — {report.run_id}"
        if is_ar
        else f"FaultLab Assurance Report — {report.run_id}"
    )

    verdict_colors = {
        DesignVerdict.READY_FOR_LOW_COST_DEPLOY: ("#065f46", "#ecfdf5"),
        DesignVerdict.CONDITIONAL_WITH_FIXES: ("#92400e", "#fffbeb"),
        DesignVerdict.BLOCKED_CRITICAL_RISK: ("#991b1b", "#fef2f2"),
    }
    fg, bg = verdict_colors[report.design_verdict]

    def _render_findings_rows(items: list[Finding], empty_en: str, empty_ar: str) -> str:
        if not items:
            msg = empty_ar if is_ar else empty_en
            return f'<tr><td colspan="6" class="muted">{html.escape(msg)}</td></tr>'
        rows: list[str] = []
        for f in items:
            fix = f.fix_ar if is_ar else f.fix_en
            rows.append(
                "<tr>"
                f'<td><bdi dir="ltr"><code>{html.escape(f.id)}</code></bdi></td>'
                f'<td><span class="badge sev-{f.severity.value.lower()}">'
                f"{f.severity.value}</span></td>"
                f'<td><bdi dir="ltr">{f.evidence_kind.value}</bdi></td>'
                f'<td><bdi dir="ltr">{html.escape(f.measured_evidence)}</bdi></td>'
                f"<td>{html.escape(fix)}</td>"
                f'<td><bdi dir="ltr">${f.estimated_cost_usd:.2f}/mo · '
                f"{f.retest_state.value}</bdi></td>"
                "</tr>"
            )
        return "".join(rows)

    measured_rows = _render_findings_rows(
        report.measured_findings,
        "No measured or static defects found in inspected artifacts.",
        "لم تُرصد عيوب مقاسة أو ثابتة في الملفات المفحوصة.",
    )
    predicted_rows = _render_findings_rows(
        report.predicted_findings,
        "No predicted cost/scaling warnings generated.",
        "لا توجد تنبيهات توقّعية للتكلفة أو التوسّع.",
    )

    langs = ", ".join(report.stack.languages)
    dbs = ", ".join(report.stack.databases) if report.stack.databases else "None detected"
    commit = report.commit_sha or "unpinned (inline manifest)"
    sbom_count = report.sbom.component_count if report.sbom else 0
    verdict_summary = report.verdict_summary_ar if is_ar else report.verdict_summary_en

    qa_section = ""
    if report.qa_result:
        qa_rows = "".join(
            "<tr>"
            f'<td><bdi dir="ltr">{html.escape(t.node_id)}</bdi></td>'
            f'<td><bdi dir="ltr">{html.escape(t.outcome.upper())}</bdi></td>'
            f'<td><bdi dir="ltr">{t.duration_ms} ms</bdi></td>'
            f'<td><bdi dir="ltr">{t.cpu_ms} ms</bdi></td>'
            f'<td><bdi dir="ltr">{t.ram_peak_mb} MB</bdi></td>'
            f'<td><bdi dir="ltr">{t.attempts} ({",".join(t.rerun_outcomes)})</bdi></td>'
            "</tr>"
            for t in report.qa_result.per_test
        )
        qa_title = "نتائج اختبارات الجودة المقاسة (QA)" if is_ar else "Measured QA Per-Test Profile"
        iso = html.escape(report.qa_result.isolation_mode)
        qa_section = (
            f"<h2>{qa_title}</h2>"
            f'<p class="muted"><bdi dir="ltr">Isolation: {iso} · '
            f"Passed: {report.qa_result.passed} · Failed: {report.qa_result.failed} · "
            f"Flaky: {report.qa_result.flaky_count}</bdi></p>"
            "<table><thead><tr>"
            "<th>Test</th><th>Outcome</th><th>Wall</th>"
            "<th>CPU</th><th>Peak RAM</th><th>Attempts</th>"
            f"</tr></thead><tbody>{qa_rows}</tbody></table>"
        )

    measured_heading = (
        "القسم 1: الأدلة المقاسة والتحليل الثابت (مُتحقق منها)"
        if is_ar
        else "Section 1: Measured & Static Analysis Evidence (Verified)"
    )
    predicted_heading = (
        "القسم 2: التقديرات والتوقعات الهندسية (منفصلة عن القياسات)"
        if is_ar
        else "Section 2: Predicted & Modeled Projections (Separated from Measured Data)"
    )
    meta_line = (
        f"{html.escape(report.repo_url)} @ {html.escape(report.branch)} "
        f"({html.escape(commit)}) · {html.escape(report.generated_at)}"
    )
    scan_line = f"{report.resource_usage.duration_ms}ms · {report.resource_usage.ram_peak_mb}MB"

    emulation_section = ""
    if report.emulation_runs:
        emu_blocks: list[str] = []
        for erun in report.emulation_runs:
            chk_rows = "".join(
                "<tr>"
                f'<td><bdi dir="ltr">{html.escape(c.service)}</bdi></td>'
                f'<td><bdi dir="ltr">{html.escape(c.operation)}</bdi></td>'
                f'<td><bdi dir="ltr">{html.escape(c.status.upper())}</bdi></td>'
                f'<td><bdi dir="ltr">{c.latency_ms} ms</bdi></td>'
                f'<td><bdi dir="ltr">{html.escape(c.detail)}</bdi></td>'
                "</tr>"
                for c in erun.checks
            )
            fid_rows = "".join(
                "<tr>"
                f'<td><bdi dir="ltr">{html.escape(fs.service)}</bdi></td>'
                f'<td><bdi dir="ltr">{html.escape(fs.emulator)}</bdi></td>'
                f'<td><bdi dir="ltr"><strong>{fs.fidelity_pct:.1f}%</strong> '
                f"({fs.passed_units}/{fs.total_units})</bdi></td>"
                f'<td><bdi dir="ltr">{html.escape(", ".join(fs.unsupported_apis[:5]) or "None")}'
                "</bdi></td>"
                "</tr>"
                for fs in erun.fidelity_scores
            )
            disclaimer = erun.disclaimer_ar if is_ar else erun.disclaimer_en
            emu_blocks.append(
                f'<div class="sim-banner">{html.escape(disclaimer)}</div>'
                f'<p class="muted"><bdi dir="ltr">Emulator: {html.escape(erun.emulator_name)} '
                f"{html.escape(erun.emulator_version)} · Cloud: {html.escape(erun.cloud.upper())} "
                f"· Telemetry OFF: {erun.telemetry_disabled} · "
                f"Security Evidence Allowed: {erun.security_evidence_allowed}</bdi></p>"
                "<table><thead><tr>"
                "<th>Service</th><th>Operation</th><th>Status</th><th>Latency</th><th>Detail</th>"
                f"</tr></thead><tbody>{chk_rows}</tbody></table>"
                "<table><thead><tr>"
                "<th>Service</th><th>Emulator</th><th>Fidelity Score</th><th>Unsupported APIs</th>"
                f"</tr></thead><tbody>{fid_rows}</tbody></table>"
            )
        sim_heading = (
            "القسم 3: فحوصات المحاكاة السحابية المحلية ودرجات الدقة (SIMULATED)"
            if is_ar
            else "Section 3: Local Cloud Emulation Checks & Fidelity Scores (SIMULATED)"
        )
        emulation_section = (
            f"<h2>{sim_heading} "
            '<span class="tag-simulated">SIMULATED — NOT SECURITY / NOT PROD</span></h2>'
            + "".join(emu_blocks)
        )

    screenshots_section = ""
    if report.screenshots:
        shot_cards = "".join(
            '<div style="border:1px solid #d1d5db;border-radius:6px;padding:8px;margin:8px 0;'
            'page-break-inside:avoid;">'
            f'<div class="label"><bdi dir="ltr">{html.escape(s.id)} · {html.escape(s.viewport)}</'
            "bdi></div>"
            f'<div style="font-weight:700;margin:3px 0 6px 0;">'
            f"{html.escape(s.label_ar if is_ar else s.label_en)}</div>"
            f'<img src="{html.escape(s.data_uri)}" alt="{html.escape(s.label_en)}" '
            'style="max-width:100%;border:1px solid #e5e7eb;border-radius:4px;" />'
            "</div>"
            for s in report.screenshots
        )
        shot_heading = (
            "القسم 4: لقطات شاشة إثبات الواجهة (Playwright)"
            if is_ar
            else "Section 4: Visual UI/UX Evidence Screenshots (Playwright)"
        )
        screenshots_section = (
            f'<h2>{shot_heading} <span class="tag-measured">MEASURED CAPTURE</span></h2>'
            + shot_cards
        )

    from faultlab_engines.estimation import ProjectEstimationRequest, build_project_estimation

    est = build_project_estimation(
        ProjectEstimationRequest(
            service_count=max(1, len(report.stack.languages)),
            has_database=bool(report.stack.databases),
            exchange_rate_lyd_per_usd=report.exchange_rate_lyd_per_usd,
        )
    )
    est_heading = (
        "القسم 5: تقديرات الفريق والخوادم والتكلفة (تشغيل مقابل إنتاج — USD/LYD)"
        if is_ar
        else "Section 5: Explicit Project Estimations (Team, Server Capacity, Run vs Prod USD/LYD)"
    )
    estimation_section = (
        f'<h2>{est_heading} <span class="tag-predicted">PREDICTED (ASSUMPTIONS EXPLICIT)</span></'
        "h2>"
        "<table><thead><tr>"
        f"<th>{'البعد التقديري' if is_ar else 'Dimension'}</th>"
        f"<th>{'النطاق / المواصفات' if is_ar else 'Estimated Range / Specs'}</th>"
        f"<th>{'الافتراضات' if is_ar else 'Assumptions'}</th>"
        "</tr></thead><tbody>"
        "<tr>"
        f"<td><strong>{'حجم الفريق' if is_ar else 'Team Size'}</strong></td>"
        f'<td><bdi dir="ltr">{est.team.total_min}-{est.team.total_max} people '
        f"(likely {est.team.total_likely}, {est.team.estimated_delivery_weeks_range})</bdi></td>"
        f"<td>{html.escape('; '.join(est.team.assumptions[:2]))}</td>"
        "</tr>"
        "<tr>"
        f"<td><strong>{'سعة الخادم الإنتاجي' if is_ar else 'Production Server Specs'}</strong></td>"
        f'<td><bdi dir="ltr">{est.production_server.vcpu} vCPU / {est.production_server.ram_gb} '
        "GB RAM / "
        f"{est.production_server.nvme_ssd_gb} GB NVMe · "
        f"{est.production_server.recommended_topology}</bdi></td>"
        f'<td><bdi dir="ltr">Staging: {est.staging_server.vcpu} vCPU / '
        f"{est.staging_server.ram_gb} GB RAM</bdi></td>"
        "</tr>"
        "<tr>"
        f"<td><strong>{'تكلفة التشغيل مقابل الإنتاج' if is_ar else 'Money: Test Run vs Prod'}"
        "</strong></td>"
        f'<td><bdi dir="ltr">Local Run: ${est.money.qa_test_run_local_usd:.2f} (0.00 LYD) · '
        f"Prod Budget: ${est.money.prod_budget_monthly_usd:.2f}/mo "
        f"({est.money.prod_budget_monthly_lyd:.2f} LYD) · "
        f"Prod Rec: ${est.money.prod_recommended_monthly_usd:.2f}/mo "
        f"({est.money.prod_recommended_monthly_lyd:.2f} LYD)</bdi></td>"
        f"<td>{html.escape(est.money.assumptions[0])}</td>"
        "</tr>"
        "</tbody></table>"
    )

    return f"""<!DOCTYPE html>
<html lang="{lang}" dir="{direction}">
<head>
  <meta charset="utf-8" />
  <title>{html.escape(title)}</title>
  <style>
    @page {{ size: A4; margin: 16mm; }}
    body {{
      font-family: "Noto Naskh Arabic", "Noto Sans Arabic", "Noto Sans", "DejaVu Sans", sans-serif;
      color: #111827;
      font-size: 10.5pt;
      line-height: 1.5;
      direction: {direction};
    }}
    h1 {{ font-size: 18pt; margin: 0 0 6px 0; }}
    h2 {{
      font-size: 12.5pt;
      margin: 18px 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1.5px solid #e5e7eb;
    }}
    .verdict {{
      border: 1.5px solid {fg};
      background: {bg};
      color: {fg};
      padding: 12px 14px;
      border-radius: 6px;
      margin: 12px 0;
    }}
    .grid {{
      display: table;
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
    }}
    .cell {{
      display: table-cell;
      width: 25%;
      border: 1px solid #e5e7eb;
      padding: 8px 10px;
      vertical-align: top;
    }}
    .label {{ font-size: 8.5pt; color: #6b7280; text-transform: uppercase; }}
    .val {{ font-size: 11.5pt; font-weight: 700; margin-top: 3px; }}
    table {{ width: 100%; border-collapse: collapse; font-size: 9pt; margin-top: 6px; }}
    th, td {{
      border: 1px solid #d1d5db; padding: 6px 7px; text-align: start; vertical-align: top;
    }}
    th {{ background: #f3f4f6; font-weight: 700; }}
    code {{ font-family: "DejaVu Sans Mono", monospace; font-size: 8.5pt; }}
    .muted {{ color: #6b7280; }}
    .badge {{ padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 8pt; }}
    .sev-critical, .sev-high {{ background: #fee2e2; color: #991b1b; }}
    .sev-medium {{ background: #fef3c7; color: #92400e; }}
    .sev-low, .sev-info {{ background: #e5e7eb; color: #374151; }}
    .tag-measured {{
      background: #dbeafe; color: #1e40af; padding: 2px 6px; border-radius: 4px; font-size: 8.5pt;
    }}
    .tag-predicted {{
      background: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-size: 8.5pt;
    }}
    .tag-simulated {{
      background: #ede9fe; color: #5b21b6; padding: 2px 6px; border-radius: 4px; font-size: 8.5pt;
    }}
    .sim-banner {{
      border: 1px solid #8b5cf6; background: #f5f3ff; color: #4c1d95;
      padding: 8px 10px; border-radius: 5px; margin: 8px 0; font-size: 9pt;
    }}
  </style>
</head>
<body>
  <h1>{html.escape(title)}</h1>
  <p class="muted">
    <bdi dir="ltr">{meta_line}</bdi>
  </p>

  <div class="verdict">
    <strong>{"الحكم الهندسي للتصميم:" if is_ar else "Design Verdict:"}</strong>
    <bdi dir="ltr"><code>{report.design_verdict.value}</code></bdi><br/>
    {html.escape(verdict_summary)}
  </div>

  <div class="grid">
    <div class="cell">
      <div class="label">{"التقنيات المكتشفة" if is_ar else "Detected Stack"}</div>
      <div class="val"><bdi dir="ltr">{html.escape(langs)}</bdi></div>
      <div class="muted"><bdi dir="ltr">DB: {html.escape(dbs)}</bdi></div>
    </div>
    <div class="cell">
      <div class="label">{"التكلفة الدنيا (USD)" if is_ar else "Minimal Cost (USD)"}</div>
      <div class="val"><bdi dir="ltr">${report.monthly_cost_usd:.2f}/mo</bdi></div>
      <div class="muted"><bdi dir="ltr">{html.escape(report.stack.lowest_cost_tier)}</bdi></div>
    </div>
    <div class="cell">
      <div class="label">{"التكلفة بالدينار الليبي" if is_ar else "Estimated Cost (LYD)"}</div>
      <div class="val"><bdi dir="ltr">{report.monthly_cost_lyd:.2f} LYD/mo</bdi></div>
      <div class="muted"><bdi dir="ltr">@ {report.exchange_rate_lyd_per_usd:.2f} LYD/USD</bdi></div>
    </div>
    <div class="cell">
      <div class="label">{"موارد الفحص / SBOM" if is_ar else "Scan Usage / SBOM"}</div>
      <div class="val"><bdi dir="ltr">{scan_line}</bdi></div>
      <div class="muted"><bdi dir="ltr">{sbom_count} CycloneDX components</bdi></div>
    </div>
  </div>

  <h2>
    {measured_heading}
    <span class="tag-measured">MEASURED / STATIC_ANALYSIS</span>
  </h2>
  <table>
    <thead>
      <tr>
        <th>{"المعرّف" if is_ar else "ID"}</th>
        <th>{"الخطورة" if is_ar else "Severity"}</th>
        <th>{"نوع الدليل" if is_ar else "Evidence Type"}</th>
        <th>{"الدليل المقاس" if is_ar else "Measured Evidence"}</th>
        <th>{"الإصلاح المقترح" if is_ar else "Recommended Fix"}</th>
        <th>{"التكلفة / إعادة الفحص" if is_ar else "Cost / Retest"}</th>
      </tr>
    </thead>
    <tbody>{measured_rows}</tbody>
  </table>

  <h2>
    {predicted_heading}
    <span class="tag-predicted">PREDICTED (ESTIMATE ONLY)</span>
  </h2>
  <table>
    <thead>
      <tr>
        <th>{"المعرّف" if is_ar else "ID"}</th>
        <th>{"الخطورة" if is_ar else "Severity"}</th>
        <th>{"النوع" if is_ar else "Kind"}</th>
        <th>{"الأساس التوقعي" if is_ar else "Modeled Basis"}</th>
        <th>{"التحسين المقترح" if is_ar else "Recommended Optimization"}</th>
        <th>{"الأثر المالي / الحالة" if is_ar else "Cost Impact / State"}</th>
      </tr>
    </thead>
    <tbody>{predicted_rows}</tbody>
  </table>

  {qa_section}
  {emulation_section}
  {screenshots_section}
  {estimation_section}
</body>
</html>"""


def render_report_pdf(req: AssuranceReportRequest) -> tuple[bytes, str]:
    """Generates a real bilingual EN/AR PDF using WeasyPrint (full RTL on Linux/Docker)."""
    # First attempt native WeasyPrint
    try:
        import weasyprint  # type: ignore[import-untyped]

        report = build_assurance_report(req, renderer="weasyprint")
        html_doc = render_report_html(report)
        pdf_bytes = bytes(weasyprint.HTML(string=html_doc).write_pdf())
        return pdf_bytes, "weasyprint"
    except OSError:
        # On Linux/Docker WeasyPrint libraries MUST exist — never silently swallow on Linux
        if sys.platform != "win32":
            raise
        # On Windows host without GTK DLLs, use Playwright Chromium PDF so local PDF export works
        from playwright.sync_api import sync_playwright

        report = build_assurance_report(req, renderer="playwright_chromium_pdf")
        html_doc = render_report_html(report)
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                page = browser.new_page()
                page.set_content(html_doc, wait_until="load")
                pdf_bytes = page.pdf(format="A4", print_background=True)
            finally:
                browser.close()
        return bytes(pdf_bytes), "playwright_chromium_pdf"


def run_reports_scaffold(req: EngineJobRequest) -> list[Finding]:
    _ = render_bilingual_html(
        "FaultLab Assurance Report",
        "تقرير ضمان FaultLab",
        req.locale,
    )
    return []
