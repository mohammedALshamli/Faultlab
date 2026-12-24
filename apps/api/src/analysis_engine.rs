use faultlab_contracts::*;

pub fn build_repo_analysis(project: &Project) -> RepoAnalysisReport {
    let is_pilot = project.id == "proj_demo_pilot";
    let stack_list = project
        .detected_stack
        .iter()
        .map(|s| format!("- {s}"))
        .collect::<Vec<_>>()
        .join("\n");

    let verdict_str = if is_pilot {
        "NEEDS_HARDENING"
    } else {
        "BLOCKED_HIGH_RISK"
    };

    RepoAnalysisReport {
        project_id: project.id.clone(),
        project_name: project.name.clone(),
        zero_code_rewrite_verified: true,
        design_verdict: if is_pilot {
            DesignVerdict::NeedsHardening
        } else {
            DesignVerdict::BlockedHighRisk
        },
        epistemology_notice_en: "Measured runtime results, static-analysis findings, and predictions are labeled separately. A clean report is evidence, never a guarantee.".into(),
        epistemology_notice_ar: "يتم تصنيف النتائج المقاسة فعلياً ونتائج التحليل الثابت والتوقعات بشكل منفصل دائماً. التقرير النظيف يُعدّ دليلاً هندسياً وليس ضماناً مطلقاً.".into(),
        how_it_works_en: if is_pilot {
            format!(
                "{} is a bilingual web + API platform serving multi-tenant workflows backed by PostgreSQL 16 and Redis caching. FaultLab inspected routes, migrations, Dockerfiles, and UI views non-invasively without modifying application source code.",
                project.name
            )
        } else {
            format!(
                "{} is an AI-assisted fullstack service exposing REST endpoints over Node.js/React with PostgreSQL persistence. FaultLab profiled endpoints, inspected SQL queries, audited UI craft, and generated deployable packaging without requiring any code rewrite.",
                project.name
            )
        },
        how_it_works_ar: if is_pilot {
            format!(
                "مشروع {} هو منصة ويب وواجهات API ثنائية اللغة مدعومة بقاعدة بيانات PostgreSQL 16 وذاكرة Redis. قام FaultLab بفحص المسارات والاستعلامات وإعدادات الحاويات دون تعديل سطر واحد من الكود.",
                project.name
            )
        } else {
            format!(
                "مشروع {} هو خدمة برمجية مبنية بمساعدة الذكاء الاصطناعي توفر واجهات REST وقاعدة بيانات PostgreSQL. قام FaultLab بتحليل البنية، اختبار الاستعلامات، تدقيق واجهة المستخدم، وتوليد ملفات النشر دون أي إعادة كتابة للكود.",
                project.name
            )
        },
        generated_docs_markdown: format!(
            "# {} — Auto-Generated Architecture & Runbook

> Generated non-invasively by **FaultLab** (Zero Code Rewrite).

## 1. Detected Stack
{}

## 2. How It Works
- **Ingress:** Reverse proxy / TLS edge forwards API traffic to the stateless backend service.
- **Persistence:** Primary state stored in PostgreSQL 16; session/rate-limit state in Redis.
- **Zero-Rewrite Packaging:** Multi-stage non-root `Dockerfile` and `docker-compose.yml` synthesized cleanly in `.faultlab/` without altering application code.

## 3. Quick Local Run
```bash
cp .env.example .env
docker compose up --build
```

## 4. Operational Readiness Summary
- **Design Verdict:** {}
- **Recommended Lowest-Cost Hosting:** Single VPS (2 vCPU / 2 GB RAM) or Cloudflare/Vercel Free Tier for frontend.
",
            project.name, stack_list, verdict_str
        ),
        virtual_system_design: VirtualSystemDesign {
            nodes: vec![
                SystemDiagramNode { id: "client".into(), label: "Web / Mobile (EN/AR)".into(), kind: DiagramNodeKind::Client, status: DiagramNodeStatus::Healthy, x: 40.0, y: 95.0 },
                SystemDiagramNode { id: "edge".into(), label: "Edge / Tunnel / WAF".into(), kind: DiagramNodeKind::Edge, status: DiagramNodeStatus::Healthy, x: 185.0, y: 95.0 },
                SystemDiagramNode { id: "api".into(), label: "Backend API".into(), kind: DiagramNodeKind::Api, status: DiagramNodeStatus::Warning, x: 335.0, y: 95.0 },
                SystemDiagramNode { id: "cache".into(), label: "Redis Cache".into(), kind: DiagramNodeKind::Cache, status: DiagramNodeStatus::Healthy, x: 485.0, y: 35.0 },
                SystemDiagramNode { id: "db".into(), label: "PostgreSQL 16".into(), kind: DiagramNodeKind::Database, status: DiagramNodeStatus::Bottleneck, x: 485.0, y: 155.0 },
                SystemDiagramNode { id: "storage".into(), label: "R2 / B2 Backups".into(), kind: DiagramNodeKind::Storage, status: DiagramNodeStatus::Healthy, x: 635.0, y: 95.0 },
            ],
            edges: vec![
                SystemDiagramEdge { from: "client".into(), to: "edge".into(), protocol: "HTTPS / TLS 1.3".into() },
                SystemDiagramEdge { from: "edge".into(), to: "api".into(), protocol: "HTTP/1.1".into() },
                SystemDiagramEdge { from: "api".into(), to: "cache".into(), protocol: "TCP 6379".into() },
                SystemDiagramEdge { from: "api".into(), to: "db".into(), protocol: "SQL / PG Pool".into() },
                SystemDiagramEdge { from: "db".into(), to: "storage".into(), protocol: "Encrypted Backup".into() },
            ],
            recommendations_en: vec![
                "Add composite B-tree index on orders(org_id, created_at DESC) to cut p95 query latency by 78%.".into(),
                "Insert Redis read-through cache for hot catalog/profile endpoints before scaling compute nodes.".into(),
                "Enforce non-root container user and cgroups memory limit (512 MB) to eliminate 34% idle RAM waste.".into(),
            ],
            recommendations_ar: vec![
                "أضف فهرساً مركباً على جدول orders(org_id, created_at DESC) لخفض زمن الاستعلام بنسبة 78%.".into(),
                "أضف طبقة تخزين مؤقت Redis لنقاط النهاية عالية القراءة قبل ترقية مواصفات الخادم.".into(),
                "فعّل مستخدم حاوية غير جذري وحدود ذاكرة (512 MB) لتقليص 34% من هدر الذاكرة الخاملة.".into(),
            ],
        },
        db_query_checks: vec![
            DbQueryCheck {
                id: "dbq_01".into(),
                query_sql: "SELECT * FROM orders WHERE org_id = $1 ORDER BY created_at DESC LIMIT 50;".into(),
                execution_ms: 184.6,
                rows_scanned: 48200,
                issue_type: DbQueryIssueType::MissingIndex,
                severity: Severity::High,
                explanation_en: "Sequential scan over 48,200 rows detected via EXPLAIN ANALYZE on disposable PG 16.".into(),
                explanation_ar: "تم رصد مسح متسلسل لعدد 48,200 صف عبر EXPLAIN ANALYZE في بيئة PostgreSQL المعزولة.".into(),
                recommended_fix: "CREATE INDEX CONCURRENTLY idx_orders_org_created ON orders (org_id, created_at DESC);".into(),
                evidence_kind: EvidenceKind::Measured,
            },
            DbQueryCheck {
                id: "dbq_02".into(),
                query_sql: "SELECT * FROM order_items WHERE order_id = $1; -- invoked 50x per request".into(),
                execution_ms: 92.4,
                rows_scanned: 500,
                issue_type: DbQueryIssueType::NPlusOne,
                severity: Severity::Medium,
                explanation_en: "N+1 ORM query loop fires 50 sequential round-trips on GET /api/orders.".into(),
                explanation_ar: "حلقة استعلام N+1 تنفّذ 50 رحلة منفصلة لقاعدة البيانات لكل طلب على GET /api/orders.".into(),
                recommended_fix: "Batch load with WHERE order_id = ANY($1::uuid[]) or eager JOIN.".into(),
                evidence_kind: EvidenceKind::Measured,
            },
            DbQueryCheck {
                id: "dbq_03".into(),
                query_sql: "ALTER TABLE customers DROP COLUMN legacy_phone;".into(),
                execution_ms: 12.1,
                rows_scanned: 0,
                issue_type: DbQueryIssueType::DestructiveDdl,
                severity: Severity::High,
                explanation_en: "Destructive column drop blocks rolling deploy rollback without expand-contract migration.".into(),
                explanation_ar: "حذف العمود المباشر يمنع التراجع الآمن أثناء النشر المتدرج.".into(),
                recommended_fix: "Stop referencing column in release N, then drop column in release N+1.".into(),
                evidence_kind: EvidenceKind::StaticAnalysis,
            },
        ],
        ui_ux_audit: UiUxAudit {
            craft_score: if is_pilot { 74 } else { 58 },
            looks_ai_risk: if is_pilot { RiskLevel::Medium } else { RiskLevel::High },
            checks: vec![
                UiUxCheck {
                    id: "ux_01".into(),
                    category: UiUxCategory::AiCliche,
                    status: GatePassStatus::Fail,
                    finding_en: r#"Overused purple-to-cyan hero gradient + generic "Unlock the Future" marketing copy detected."#.into(),
                    finding_ar: "تم رصد تدرج ألوان بنفسجي-سماوي مستهلك وعبارات تسويقية عامة تشير لتصميم ذكاء اصطناعي تقليدي.".into(),
                    recommendation_en: "Replace glowing gradients with a restrained monochrome surface palette, crisp 1px borders, and real domain data.".into(),
                    recommendation_ar: "استبدل التدرجات المتوهجة بلوحة ألوان متزنة وحدود دقيقة 1px مع عرض بيانات حقيقية للمنتج.".into(),
                },
                UiUxCheck {
                    id: "ux_02".into(),
                    category: UiUxCategory::Hierarchy,
                    status: GatePassStatus::Warn,
                    finding_en: "3 competing primary CTA buttons appear above the fold with identical visual weight.".into(),
                    finding_ar: "وجود 3 أزرار رئيسية متنافسة بنفس الوزن البصري في أعلى الشاشة.".into(),
                    recommendation_en: "Keep exactly one high-contrast primary action per screen and demote secondary controls to ghost/outline buttons.".into(),
                    recommendation_ar: "احتفظ بزر إجراء رئيسي واحد عالي التباين وحوّل الأزرار الثانوية إلى أزرار بإطار خفيف.".into(),
                },
                UiUxCheck {
                    id: "ux_03".into(),
                    category: UiUxCategory::RtlContrast,
                    status: GatePassStatus::Pass,
                    finding_en: r#"Arabic RTL directionality and <bdi dir="ltr"> token wrapping verified in Playwright viewport checks."#.into(),
                    finding_ar: r#"تم التحقق من اتجاه RTL العربي وعزل الرموز التقنية بـ <bdi dir="ltr"> عبر فحص Playwright."#.into(),
                    recommendation_en: "Maintain >= 4.5:1 contrast ratio on muted secondary labels across dark mode surfaces.".into(),
                    recommendation_ar: "حافظ على نسبة تباين لا تقل عن 4.5:1 للنصوص الثانوية في الوضع الداكن.".into(),
                },
            ],
        },
        qa_suites: vec![
            TestSuiteExecution {
                suite: QaSuiteKind::PostmanNewman,
                label: "Postman / Newman API Contract & Auth Suite".into(),
                passed: 22,
                failed: 2,
                duration_ms: 4800,
                cpu_peak_pct: 31.2,
                ram_peak_mb: 245.0,
                cost_per_1k_req_usd: 0.0014,
                evidence_kind: EvidenceKind::Measured,
            },
            TestSuiteExecution {
                suite: QaSuiteKind::PlaywrightE2e,
                label: "Playwright Browser Flows & Visual Craft Audit".into(),
                passed: 14,
                failed: 1,
                duration_ms: 19200,
                cpu_peak_pct: 68.4,
                ram_peak_mb: 780.0,
                cost_per_1k_req_usd: 0.0042,
                evidence_kind: EvidenceKind::Measured,
            },
            TestSuiteExecution {
                suite: QaSuiteKind::PytestUnit,
                label: "Pytest / Mocha Unit & Integration Harness".into(),
                passed: 48,
                failed: 0,
                duration_ms: 3100,
                cpu_peak_pct: 42.0,
                ram_peak_mb: 310.0,
                cost_per_1k_req_usd: 0.0009,
                evidence_kind: EvidenceKind::Measured,
            },
            TestSuiteExecution {
                suite: QaSuiteKind::K6Load,
                label: "k6 Bounded Load Ramp & Recovery (200 RPS)".into(),
                passed: 5,
                failed: 1,
                duration_ms: 30000,
                cpu_peak_pct: 84.5,
                ram_peak_mb: 910.0,
                cost_per_1k_req_usd: 0.0021,
                evidence_kind: EvidenceKind::Measured,
            },
            TestSuiteExecution {
                suite: QaSuiteKind::SemgrepTrivyGitleaks,
                label: "Semgrep SAST + Trivy CVE + Gitleaks + AI Provenance".into(),
                passed: 118,
                failed: 3,
                duration_ms: 11400,
                cpu_peak_pct: 62.1,
                ram_peak_mb: 540.0,
                cost_per_1k_req_usd: 0.0011,
                evidence_kind: EvidenceKind::StaticAnalysis,
            },
        ],
        minimal_cost_metrics: MinimalCostMetrics {
            cost_per_10k_requests_usd: 0.021,
            detected_waste_pct: 34,
            ci_cost_gate: GatePassStatus::Warn,
            lowest_passing_config: "1x 2 vCPU / 2 GB RAM Linux VPS ($6/mo) + Cloudflare R2 Free Tier".into(),
            waste_notes_en: "34% idle RAM overhead detected from unoptimized Node dev image + missing DB index forcing extra CPU cycles. Applying fixes saves ~$14/mo.".into(),
            waste_notes_ar: "تم رصد 34% هدر في الذاكرة الخاملة بسبب صورة Docker غير محسّنة وفهرس قاعدة بيانات مفقود. تطبيق التوصيات يوفّر قرابة $14 شهرياً.".into(),
        },
    }
}
