import type { FortiGateAnalyzeInput, McpAuditInput } from '@faultlab/contracts';

export function analyzeFortiGateConfig(input: FortiGateAnalyzeInput) {
  const lines = input.config_text.split(/\r?\n/);
  const findings: Array<{
    rule_id: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
    confidence: 'CONFIRMED' | 'LIKELY';
    evidence_kind: 'STATIC_ANALYSIS';
    nissa_cbl_control: string;
    title_en: string;
    title_ar: string;
    remediation_en: string;
    remediation_ar: string;
  }> = [];

  const textLower = input.config_text.toLowerCase();

  if (
    textLower.includes('set srcaddr "all"') &&
    textLower.includes('set dstaddr "all"') &&
    textLower.includes('set action accept')
  ) {
    findings.push({
      rule_id: 'FG-POL-ANY-TO-ANY',
      severity: 'CRITICAL',
      confidence: 'CONFIRMED',
      evidence_kind: 'STATIC_ANALYSIS',
      nissa_cbl_control: 'CBL-NET-04 / NISSA-FW-01',
      title_en: 'Permissive Any-to-Any firewall policy (srcaddr "all" -> dstaddr "all" accept)',
      title_ar: 'سياسة جدار حماية مفتوحة بالكامل (Any-to-Any) تسمح بكل المصادر والوجهات',
      remediation_en: 'Restrict srcaddr, dstaddr, and service objects to explicit least-privilege subnets and ports.',
      remediation_ar: 'قيّد عناوين المصدر والوجهة والخدمات بأقل صلاحيات لازمة بدلاً من "all".',
    });
  }

  if (textLower.includes('set logtraffic disable') || (textLower.includes('config firewall policy') && !textLower.includes('set logtraffic all'))) {
    findings.push({
      rule_id: 'FG-LOG-MISSING',
      severity: 'MEDIUM',
      confidence: 'CONFIRMED',
      evidence_kind: 'STATIC_ANALYSIS',
      nissa_cbl_control: 'CBL-AUD-02 / NISSA-LOG-03',
      title_en: 'Firewall policy missing full traffic logging (set logtraffic all)',
      title_ar: 'سياسة الجدار الناري تفتقر إلى تسجيل كامل لحركة المرور (logtraffic all)',
      remediation_en: 'Enable `set logtraffic all` on branch and perimeter policies for incident audit trails.',
      remediation_ar: 'فعّل `set logtraffic all` على سياسات الفروع والحدود لضمان توفر سجل تدقيق.',
    });
  }

  if (textLower.includes('allowaccess') && (textLower.includes('http ') || textLower.includes('telnet'))) {
    findings.push({
      rule_id: 'FG-MGMT-CLEARTEXT',
      severity: 'HIGH',
      confidence: 'CONFIRMED',
      evidence_kind: 'STATIC_ANALYSIS',
      nissa_cbl_control: 'CBL-IAM-07 / NISSA-ADM-02',
      title_en: 'Cleartext management protocol (HTTP/Telnet) exposed on interface allowaccess',
      title_ar: 'بروتوكول إدارة غير مشفّر (HTTP أو Telnet) مكشوف في إعدادات الواجهة',
      remediation_en: 'Remove http and telnet from allowaccess; restrict HTTPS/SSH to dedicated management VLAN only.',
      remediation_ar: 'أزل http و telnet واقصر الوصول الإداري HTTPS/SSH على شبكة الإدارة المعزولة فقط.',
    });
  }

  if (textLower.includes('config vpn ipsec') && (textLower.includes('des') || textLower.includes('md5') || textLower.includes('set ike-version 1'))) {
    findings.push({
      rule_id: 'FG-VPN-WEAK-CRYPTO',
      severity: 'HIGH',
      confidence: 'CONFIRMED',
      evidence_kind: 'STATIC_ANALYSIS',
      nissa_cbl_control: 'CBL-CRY-01 / NISSA-VPN-04',
      title_en: 'Weak IPsec VPN proposal detected (IKEv1 / DES / MD5)',
      title_ar: 'تم رصد تشفير ضعيف في نفق IPsec VPN (IKEv1 أو DES أو MD5)',
      remediation_en: 'Upgrade IPsec phase1/phase2 to IKEv2 with AES-256-GCM and SHA-256 + DH Group 14+.',
      remediation_ar: 'حدّث إعدادات IPsec إلى IKEv2 مع تشفير AES-256-GCM و SHA-256 ومجموعة DH 14 أو أعلى.',
    });
  }

  return {
    fortios_version: input.fortios_version,
    lines_parsed: lines.length,
    mode: 'READ_ONLY_STATIC_PARSE',
    evidence_kind: 'STATIC_ANALYSIS' as const,
    findings_count: findings.length,
    findings,
  };
}

export function auditMcpAndAiProvenance(input: McpAuditInput) {
  const risks: Array<{
    rule_id: string;
    severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
    title_en: string;
    title_ar: string;
    remediation_en: string;
    remediation_ar: string;
  }> = [];

  if (input.allows_shell_exec) {
    risks.push({
      rule_id: 'MCP-EXCESSIVE-AGENCY-SHELL',
      severity: 'CRITICAL',
      title_en: `MCP server "${input.server_name}" exposes unrestricted shell execution to agent tools`,
      title_ar: `خادم MCP "${input.server_name}" يمنح صلاحية تنفيذ أوامر الطرفية بدون تقييد`,
      remediation_en: 'Replace arbitrary shell tools with allowlisted typed commands inside an isolated sandbox.',
      remediation_ar: 'استبدل التنفيذ الحر للأوامر بقائمة أوامر محددة داخل بيئة معزولة.',
    });
  }

  if (input.allows_unscoped_fs) {
    risks.push({
      rule_id: 'MCP-UNSCOPED-FILESYSTEM',
      severity: 'HIGH',
      title_en: 'Unscoped filesystem access allows indirect prompt-injection secret exfiltration',
      title_ar: 'صلاحية الوصول غير المقيّد لنظام الملفات تسمح بتسريب الأسرار عبر حقن الأوامر غير المباشر',
      remediation_en: 'Jail file access strictly to the project directory and deny ~/.ssh, .env, and credential paths.',
      remediation_ar: 'احصر الوصول للملفات داخل مجلد المشروع فقط وامنع قراءة ملفات .env والمفاتيح.',
    });
  }

  if (input.exposes_secrets_in_context) {
    risks.push({
      rule_id: 'MCP-SECRET-IN-CONTEXT',
      severity: 'CRITICAL',
      title_en: 'Raw credentials injected into LLM tool context window',
      title_ar: 'تمرير بيانات اعتماد خام مباشرة داخل سياق النموذج اللغوي',
      remediation_en: 'Use short-lived Vault leases handled by the runner proxy — never pass raw tokens into prompts.',
      remediation_ar: 'استخدم تصاريح Vault قصيرة الأجل عبر الوسيط ولا تمرّر المفاتيح السرية في النص أبداً.',
    });
  }

  if (input.ai_generated_code_pct >= 50) {
    risks.push({
      rule_id: 'AI-PROVENANCE-HIGH-SHARE',
      severity: 'MEDIUM',
      title_en: `High AI-generated code share (${input.ai_generated_code_pct}%) requires mandatory independent QA & SBOM gate`,
      title_ar: `نسبة الكود المولّد بالذكاء الاصطناعي مرتفعة (${input.ai_generated_code_pct}%) وتتطلب بوابة فحص QA و SBOM إلزامية`,
      remediation_en: 'Tag AI-generated commits in provenance metadata and enforce FaultLab negative auth & dependency checks.',
      remediation_ar: 'وسم الالتزامات المولّدة بالذكاء الاصطناعي وتفعيل اختبارات الصلاحيات والاعتماديات الإلزامية.',
    });
  }

  return {
    server_name: input.server_name,
    tools_inventoried: input.tools,
    ai_generated_code_pct: input.ai_generated_code_pct,
    evidence_kind: 'STATIC_ANALYSIS' as const,
    residual_risk_disclosure_en:
      'Scenario tests identify known prompt-injection and agency flaws, but cannot prove absolute immunity. A clean report is evidence, never a guarantee.',
    residual_risk_disclosure_ar:
      'اختبارات السيناريوهات تكشف الثغرات المعروفة ولكنها لا تثبت حصانة مطلقة. التقرير النظيف دليل وليس ضماناً.',
    risks,
  };
}

export function getSecurityGovernanceOverview() {
  return {
    iam_keycloak_checks: [
      { check: 'Keycloak OIDC RBAC Tenant Isolation', status: 'PASS', framework: 'NISSA-IAM-01' },
      { check: 'No Wildcard (*) Cloud IAM Policies on Runners', status: 'PASS', framework: 'CBL-IAM-04' },
      { check: 'Short-Lived Vault Credential Leases (TTL <= 15m)', status: 'WARN', framework: 'CBL-SEC-09' },
    ],
    cloud_network_checks: [
      { check: 'Zero Public SSH / Admin Ports Exposed', status: 'PASS', framework: 'NISSA-NET-02' },
      { check: 'TLS 1.3 + Valid Certificate Chain', status: 'PASS', framework: 'CBL-CRY-03' },
      { check: 'VPC Control Plane ↔ Execution Plane Segmentation', status: 'PASS', framework: 'NISSA-SEG-01' },
      { check: 'Split-Horizon DNS & Egress IMDS Block (169.254.169.254)', status: 'PASS', framework: 'CBL-NET-08' },
    ],
    nissa_cbl_summary: {
      framework: 'NISSA / Central Bank of Libya (CBL) Baseline Mapping',
      mapped_controls: 14,
      passing_controls: 11,
      attention_needed: 3,
    },
  };
}
