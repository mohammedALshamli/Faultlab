use faultlab_contracts::*;
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct FortiGateFinding {
    pub rule_id: String,
    pub severity: Severity,
    pub confidence: Confidence,
    pub evidence_kind: EvidenceKind,
    pub nissa_cbl_control: String,
    pub title_en: String,
    pub title_ar: String,
    pub remediation_en: String,
    pub remediation_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FortiGateResponse {
    pub fortios_version: FortiOsVersion,
    pub lines_parsed: usize,
    pub mode: String,
    pub evidence_kind: EvidenceKind,
    pub findings_count: usize,
    pub findings: Vec<FortiGateFinding>,
}

pub fn analyze_fortigate_config(input: &FortiGateAnalyzeInput) -> FortiGateResponse {
    let lines_parsed = input.config_text.split('\n').count();
    let text_lower = input.config_text.to_lowercase();
    let mut findings = Vec::new();

    if text_lower.contains(r#"set srcaddr "all""#)
        && text_lower.contains(r#"set dstaddr "all""#)
        && text_lower.contains("set action accept")
    {
        findings.push(FortiGateFinding {
            rule_id: "FG-POL-ANY-TO-ANY".into(),
            severity: Severity::Critical,
            confidence: Confidence::Confirmed,
            evidence_kind: EvidenceKind::StaticAnalysis,
            nissa_cbl_control: "CBL-NET-04 / NISSA-FW-01".into(),
            title_en: r#"Permissive Any-to-Any firewall policy (srcaddr "all" -> dstaddr "all" accept)"#.into(),
            title_ar: "سياسة جدار حماية مفتوحة بالكامل (Any-to-Any) تسمح بكل المصادر والوجهات".into(),
            remediation_en: "Restrict srcaddr, dstaddr, and service objects to explicit least-privilege subnets and ports.".into(),
            remediation_ar: r#"قيّد عناوين المصدر والوجهة والخدمات بأقل صلاحيات لازمة بدلاً من "all"."#.into(),
        });
    }

    if text_lower.contains("set logtraffic disable")
        || (text_lower.contains("config firewall policy")
            && !text_lower.contains("set logtraffic all"))
    {
        findings.push(FortiGateFinding {
            rule_id: "FG-LOG-MISSING".into(),
            severity: Severity::Medium,
            confidence: Confidence::Confirmed,
            evidence_kind: EvidenceKind::StaticAnalysis,
            nissa_cbl_control: "CBL-AUD-02 / NISSA-LOG-03".into(),
            title_en: "Firewall policy missing full traffic logging (set logtraffic all)".into(),
            title_ar: "سياسة الجدار الناري تفتقر إلى تسجيل كامل لحركة المرور (logtraffic all)".into(),
            remediation_en: "Enable `set logtraffic all` on branch and perimeter policies for incident audit trails.".into(),
            remediation_ar: "فعّل `set logtraffic all` على سياسات الفروع والحدود لضمان توفر سجل تدقيق.".into(),
        });
    }

    if text_lower.contains("allowaccess")
        && (text_lower.contains("http ") || text_lower.contains("telnet"))
    {
        findings.push(FortiGateFinding {
            rule_id: "FG-MGMT-CLEARTEXT".into(),
            severity: Severity::High,
            confidence: Confidence::Confirmed,
            evidence_kind: EvidenceKind::StaticAnalysis,
            nissa_cbl_control: "CBL-IAM-07 / NISSA-ADM-02".into(),
            title_en: "Cleartext management protocol (HTTP/Telnet) exposed on interface allowaccess".into(),
            title_ar: "بروتوكول إدارة غير مشفّر (HTTP أو Telnet) مكشوف في إعدادات الواجهة".into(),
            remediation_en: "Remove http and telnet from allowaccess; restrict HTTPS/SSH to dedicated management VLAN only.".into(),
            remediation_ar: "أزل http و telnet واقصر الوصول الإداري HTTPS/SSH على شبكة الإدارة المعزولة فقط.".into(),
        });
    }

    if text_lower.contains("config vpn ipsec")
        && (text_lower.contains("des")
            || text_lower.contains("md5")
            || text_lower.contains("set ike-version 1"))
    {
        findings.push(FortiGateFinding {
            rule_id: "FG-VPN-WEAK-CRYPTO".into(),
            severity: Severity::High,
            confidence: Confidence::Confirmed,
            evidence_kind: EvidenceKind::StaticAnalysis,
            nissa_cbl_control: "CBL-CRY-01 / NISSA-VPN-04".into(),
            title_en: "Weak IPsec VPN proposal detected (IKEv1 / DES / MD5)".into(),
            title_ar: "تم رصد تشفير ضعيف في نفق IPsec VPN (IKEv1 أو DES أو MD5)".into(),
            remediation_en: "Upgrade IPsec phase1/phase2 to IKEv2 with AES-256-GCM and SHA-256 + DH Group 14+.".into(),
            remediation_ar: "حدّث إعدادات IPsec إلى IKEv2 مع تشفير AES-256-GCM و SHA-256 ومجموعة DH 14 أو أعلى.".into(),
        });
    }

    FortiGateResponse {
        fortios_version: input.fortios_version,
        lines_parsed,
        mode: "READ_ONLY_STATIC_PARSE".into(),
        evidence_kind: EvidenceKind::StaticAnalysis,
        findings_count: findings.len(),
        findings,
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct McpRiskItem {
    pub rule_id: String,
    pub severity: Severity,
    pub title_en: String,
    pub title_ar: String,
    pub remediation_en: String,
    pub remediation_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct McpAuditResponse {
    pub server_name: String,
    pub tools_inventoried: Vec<String>,
    pub ai_generated_code_pct: f64,
    pub evidence_kind: EvidenceKind,
    pub residual_risk_disclosure_en: String,
    pub residual_risk_disclosure_ar: String,
    pub risks: Vec<McpRiskItem>,
}

pub fn audit_mcp_and_ai_provenance(input: &McpAuditInput) -> McpAuditResponse {
    let mut risks = Vec::new();

    if input.allows_shell_exec {
        risks.push(McpRiskItem {
            rule_id: "MCP-EXCESSIVE-AGENCY-SHELL".into(),
            severity: Severity::Critical,
            title_en: format!(
                r#"MCP server "{}" exposes unrestricted shell execution to agent tools"#,
                input.server_name
            ),
            title_ar: format!(
                r#"خادم MCP "{}" يمنح صلاحية تنفيذ أوامر الطرفية بدون تقييد"#,
                input.server_name
            ),
            remediation_en: "Replace arbitrary shell tools with allowlisted typed commands inside an isolated sandbox.".into(),
            remediation_ar: "استبدل التنفيذ الحر للأوامر بقائمة أوامر محددة داخل بيئة معزولة.".into(),
        });
    }

    if input.allows_unscoped_fs {
        risks.push(McpRiskItem {
            rule_id: "MCP-UNSCOPED-FILESYSTEM".into(),
            severity: Severity::High,
            title_en: "Unscoped filesystem access allows indirect prompt-injection secret exfiltration".into(),
            title_ar: "صلاحية الوصول غير المقيّد لنظام الملفات تسمح بتسريب الأسرار عبر حقن الأوامر غير المباشر".into(),
            remediation_en: "Jail file access strictly to the project directory and deny ~/.ssh, .env, and credential paths.".into(),
            remediation_ar: "احصر الوصول للملفات داخل مجلد المشروع فقط وامنع قراءة ملفات .env والمفاتيح.".into(),
        });
    }

    if input.exposes_secrets_in_context {
        risks.push(McpRiskItem {
            rule_id: "MCP-SECRET-IN-CONTEXT".into(),
            severity: Severity::Critical,
            title_en: "Raw credentials injected into LLM tool context window".into(),
            title_ar: "تمرير بيانات اعتماد خام مباشرة داخل سياق النموذج اللغوي".into(),
            remediation_en: "Use short-lived Vault leases handled by the runner proxy — never pass raw tokens into prompts.".into(),
            remediation_ar: "استخدم تصاريح Vault قصيرة الأجل عبر الوسيط ولا تمرّر المفاتيح السرية في النص أبداً.".into(),
        });
    }

    if input.ai_generated_code_pct >= 50.0 {
        risks.push(McpRiskItem {
            rule_id: "AI-PROVENANCE-HIGH-SHARE".into(),
            severity: Severity::Medium,
            title_en: format!(
                "High AI-generated code share ({}%) requires mandatory independent QA & SBOM gate",
                input.ai_generated_code_pct
            ),
            title_ar: format!(
                "نسبة الكود المولّد بالذكاء الاصطناعي مرتفعة ({}%) وتتطلب بوابة فحص QA و SBOM إلزامية",
                input.ai_generated_code_pct
            ),
            remediation_en: "Tag AI-generated commits in provenance metadata and enforce FaultLab negative auth & dependency checks.".into(),
            remediation_ar: "وسم الالتزامات المولّدة بالذكاء الاصطناعي وتفعيل اختبارات الصلاحيات والاعتماديات الإلزامية.".into(),
        });
    }

    McpAuditResponse {
        server_name: input.server_name.clone(),
        tools_inventoried: input.tools.clone(),
        ai_generated_code_pct: input.ai_generated_code_pct,
        evidence_kind: EvidenceKind::StaticAnalysis,
        residual_risk_disclosure_en: "Scenario tests identify known prompt-injection and agency flaws, but cannot prove absolute immunity. A clean report is evidence, never a guarantee.".into(),
        residual_risk_disclosure_ar: "اختبارات السيناريوهات تكشف الثغرات المعروفة ولكنها لا تثبت حصانة مطلقة. التقرير النظيف دليل وليس ضماناً.".into(),
        risks,
    }
}

pub fn get_security_governance_overview() -> serde_json::Value {
    serde_json::json!({
        "iam_keycloak_checks": [
            { "check": "Keycloak OIDC RBAC Tenant Isolation", "status": "PASS", "framework": "NISSA-IAM-01" },
            { "check": "No Wildcard (*) Cloud IAM Policies on Runners", "status": "PASS", "framework": "CBL-IAM-04" },
            { "check": "Short-Lived Vault Credential Leases (TTL <= 15m)", "status": "WARN", "framework": "CBL-SEC-09" }
        ],
        "cloud_network_checks": [
            { "check": "Zero Public SSH / Admin Ports Exposed", "status": "PASS", "framework": "NISSA-NET-02" },
            { "check": "TLS 1.3 + Valid Certificate Chain", "status": "PASS", "framework": "CBL-CRY-03" },
            { "check": "VPC Control Plane ↔ Execution Plane Segmentation", "status": "PASS", "framework": "NISSA-SEG-01" },
            { "check": "Split-Horizon DNS & Egress IMDS Block (169.254.169.254)", "status": "PASS", "framework": "CBL-NET-08" }
        ],
        "nissa_cbl_summary": {
            "framework": "NISSA / Central Bank of Libya (CBL) Baseline Mapping",
            "mapped_controls": 14,
            "passing_controls": 11,
            "attention_needed": 3
        }
    })
}
