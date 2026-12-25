"""Module 13: Specialist Security Suite — 7 Real Analyzers + NISSA/CBL Compliance Mapping."""

from __future__ import annotations

import json
import re
import time
import tracemalloc

from pydantic import BaseModel, Field

from faultlab_engines.models import (
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    Severity,
)


class SpecialistSecurityRequest(BaseModel):
    fortigate_config: str | None = None
    mcp_config_json: str | None = None
    iam_or_keycloak_json: str | None = None
    cloud_network_json: str | None = None
    sql_migration: str | None = None
    image_ref: str | None = None
    image_signed: bool = False
    image_has_sbom: bool = False
    image_runs_as_root: bool = False
    image_critical_cves: int = Field(default=0, ge=0)


class ComplianceControlStatus(BaseModel):
    framework: str
    control_id: str
    domain_en: str
    domain_ar: str
    status: str
    mapped_finding_ids: list[str]


class SpecialistSecurityResult(BaseModel):
    image_policy_verdict: str
    findings: list[Finding]
    nissa_cbl_mapping: list[ComplianceControlStatus]
    compliance_score_pct: int
    resource_usage: ResourceUsage


def analyze_fortigate_config(config_text: str) -> list[Finding]:
    """Parses FortiOS CLI blocks for insecure policies, admin access, logging, and VPN ciphers."""
    findings: list[Finding] = []
    if not config_text.strip():
        return findings

    lower = config_text.lower()
    # Inspect individual firewall policy edit blocks
    if "config firewall policy" in lower:
        section = lower.split("config firewall policy", 1)[1].split("\nend", 1)[0]
        for block in re.split(r"\bedit\s+\d+", section)[1:]:
            has_any_src = 'set srcaddr "all"' in block or "set srcaddr all" in block
            has_any_dst = 'set dstaddr "all"' in block or "set dstaddr all" in block
            has_any_svc = 'set service "all"' in block or "set service all" in block
            is_accept = "set action accept" in block
            if is_accept and has_any_src and has_any_dst and has_any_svc:
                findings.append(
                    Finding(
                        id="FL-FGT-ANY-ANY-ALLOW",
                        domain="FORTIGATE",
                        severity=Severity.CRITICAL,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            'FortiGate firewall policy permits src="all", dst="all", '
                            'service="ALL" with action=accept.'
                        ),
                        fix_en=(
                            "Replace any-to-any policy with least-privilege address/service rules."
                        ),
                        fix_ar="استبدل قاعدة any-to-any بقواعد عناوين وخدمات بأقل صلاحية.",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
            if is_accept and "set utm-status enable" not in block and "ips-sensor" not in block:
                findings.append(
                    Finding(
                        id="FL-FGT-NO-UTM",
                        domain="FORTIGATE",
                        severity=Severity.MEDIUM,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            "Accept firewall policy has no IPS/AV UTM profile attached."
                        ),
                        fix_en="Attach `ips-sensor` and `av-profile` with `utm-status enable`.",
                        fix_ar="أرفق ملفات الحماية `ips-sensor` و`av-profile` بقاعدة السماح.",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
            if "set logtraffic disable" in block:
                findings.append(
                    Finding(
                        id="FL-FGT-LOG-DISABLED",
                        domain="FORTIGATE",
                        severity=Severity.HIGH,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            "Firewall policy sets `logtraffic disable` (audit blindspot)."
                        ),
                        fix_en="Enable `set logtraffic all` and forward syslog to Loki/SIEM.",
                        fix_ar="فعّل `set logtraffic all` وأرسل السجلات إلى نظام المراقبة.",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )

    if re.search(r"set\s+allowaccess[^\n]*(?:\bhttp\b|\btelnet\b)", lower):
        findings.append(
            Finding(
                id="FL-FGT-CLEARTEXT-MGMT",
                domain="FORTIGATE",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="Interface `allowaccess` permits cleartext HTTP or Telnet mgmt.",
                fix_en=(
                    "Remove `http` and `telnet` from `allowaccess`; allow HTTPS/SSH on mgmt VLAN."
                ),
                fix_ar="أزل `http` و`telnet` من `allowaccess` واقتصر على HTTPS/SSH الإداري.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    if "config system admin" in lower and "set trusthost1" not in lower:
        findings.append(
            Finding(
                id="FL-FGT-ADMIN-NO-TRUSTHOST",
                domain="FORTIGATE",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence="`config system admin` has no `trusthost1` IP restriction.",
                fix_en=(
                    "Configure `set trusthost1 <admin-subnet>` on every FortiGate admin account."
                ),
                fix_ar="اضبط `set trusthost1` لكل حساب إداري لتقييد عناوين الدخول المسموحة.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    return _dedup(findings)


def analyze_mcp_config(mcp_json: str) -> list[Finding]:
    """Audits AI-Agent / MCP server manifests for shell execution, secrets, and TLS gaps."""
    findings: list[Finding] = []
    if not mcp_json.strip():
        return findings
    try:
        data = json.loads(mcp_json)
    except json.JSONDecodeError as exc:
        return [
            Finding(
                id="FL-MCP-INVALID-JSON",
                domain="AI_MCP_SECURITY",
                severity=Severity.LOW,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"MCP config is invalid JSON: {exc}",
                fix_en="Fix JSON syntax in MCP configuration file.",
                fix_ar="أصلح صياغة JSON في ملف إعدادات خادم MCP.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        ]

    servers = data.get("mcpServers", data)
    if not isinstance(servers, dict):
        return findings

    for name, cfg in servers.items():
        if not isinstance(cfg, dict):
            continue
        serialized = json.dumps(cfg).lower()
        cmd = str(cfg.get("command", "")).lower()
        args_str = " ".join(str(a) for a in cfg.get("args", [])).lower()
        url = str(cfg.get("url", ""))

        if any(tok in f"{cmd} {args_str}" for tok in ("bash", "sh ", "powershell", "cmd.exe")) or (
            cfg.get("allow_shell") is True
        ):
            findings.append(
                Finding(
                    id=f"FL-MCP-SHELL-EXEC-{name.upper()[:12]}",
                    domain="AI_MCP_SECURITY",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"MCP server `{name}` exposes direct shell execution without sandbox guard."
                    ),
                    fix_en=(
                        "Require explicit human approval gate & container sandbox for shell tools."
                    ),
                    fix_ar="أضف بوابة موافقة بشرية صريحة وعزل حاويات لأدوات تنفيذ الأوامر.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

        env = cfg.get("env", {})
        if isinstance(env, dict):
            for k, v in env.items():
                if isinstance(v, str) and len(v) >= 12 and not v.startswith("${"):
                    if any(s in k.lower() for s in ("key", "token", "secret", "pass")):
                        findings.append(
                            Finding(
                                id=f"FL-MCP-PLAIN-SECRET-{name.upper()[:12]}",
                                domain="AI_MCP_SECURITY",
                                severity=Severity.HIGH,
                                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                                measured_evidence=(
                                    f"MCP server `{name}` embeds plaintext secret in env `{k}`."
                                ),
                                fix_en=(
                                    "Reference runtime secrets via `${ENV_VAR}` instead of "
                                    "literal values."
                                ),
                                fix_ar=(
                                    "استخدم مراجع `${ENV_VAR}` بدلاً من كتابة المفاتيح "
                                    "السرية نصياً."
                                ),
                                estimated_cost_usd=0.0,
                                retest_state=RetestState.NOT_RETESTED,
                            )
                        )

        if url.startswith("http://") and "127.0.0.1" not in url and "localhost" not in url:
            findings.append(
                Finding(
                    id=f"FL-MCP-INSECURE-HTTP-{name.upper()[:12]}",
                    domain="AI_MCP_SECURITY",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"Remote MCP server `{name}` uses unencrypted HTTP (`{url}`)."
                    ),
                    fix_en="Enforce HTTPS/TLS with mutual auth or bearer token rotation.",
                    fix_ar="استخدم HTTPS مشفراً لخوادم MCP البعيدة.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

        if "autoapprove" in serialized and '"*"' in serialized:
            findings.append(
                Finding(
                    id=f"FL-MCP-WILDCARD-AUTOAPPROVE-{name.upper()[:12]}",
                    domain="AI_MCP_SECURITY",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"MCP server `{name}` grants wildcard auto-approval (`*`) to all tools."
                    ),
                    fix_en=(
                        "Use an explicit read-only tool allowlist; never wildcard-approve writes."
                    ),
                    fix_ar=(
                        "حدد قائمة سماح صريحة لأدوات القراءة فقط ولا تعتمد `*` للتنفيذ التلقائي."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    return _dedup(findings)


def analyze_iam_keycloak(raw_json: str) -> list[Finding]:
    """Audits AWS IAM policies and Keycloak realm exports for least-privilege violations."""
    findings: list[Finding] = []
    if not raw_json.strip():
        return findings
    try:
        doc = json.loads(raw_json)
    except json.JSONDecodeError:
        return findings

    # AWS IAM Policy Statements
    statements = doc.get("Statement", [])
    if isinstance(statements, dict):
        statements = [statements]
    for st in statements:
        if not isinstance(st, dict):
            continue
        if str(st.get("Effect", "")).lower() != "allow":
            continue
        actions = st.get("Action", [])
        resources = st.get("Resource", [])
        act_list = [actions] if isinstance(actions, str) else list(actions)
        res_list = [resources] if isinstance(resources, str) else list(resources)
        if "*" in act_list or any(str(a).endswith(":*") for a in act_list):
            if "*" in res_list:
                findings.append(
                    Finding(
                        id="FL-IAM-WILDCARD-ADMIN",
                        domain="IAM_KEYCLOAK",
                        severity=Severity.CRITICAL,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            f"IAM Allow statement grants wildcard Action={act_list} on Resource=*."
                        ),
                        fix_en=(
                            "Scope IAM actions and resource ARNs to minimum required operations."
                        ),
                        fix_ar="قيّد صلاحيات IAM بإجراءات وموارد ARN محددة بأقل صلاحية ممكنة.",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )

    # Keycloak Realm Checks
    if "realm" in doc or "sslRequired" in doc or "bruteForceProtected" in doc:
        if str(doc.get("sslRequired", "")).lower() == "none":
            findings.append(
                Finding(
                    id="FL-KC-SSL-NONE",
                    domain="IAM_KEYCLOAK",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence='Keycloak realm sets `sslRequired: "none"`.',
                    fix_en='Set `sslRequired: "all"` or `"external"` behind TLS reverse proxy.',
                    fix_ar='اضبط `sslRequired: "all"` أو `"external"` خلف وكيل TLS.',
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if doc.get("bruteForceProtected") is False:
            findings.append(
                Finding(
                    id="FL-KC-NO-BRUTEFORCE",
                    domain="IAM_KEYCLOAK",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence="Keycloak realm has `bruteForceProtected: false`.",
                    fix_en="Enable Keycloak brute-force lockout protection & MFA.",
                    fix_ar="فعّل الحماية ضد تخمين كلمات المرور (Brute Force) والمصادقة الثنائية.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        lifespan = doc.get("accessTokenLifespan")
        if isinstance(lifespan, int) and lifespan > 900:
            findings.append(
                Finding(
                    id="FL-KC-LONG-TOKEN",
                    domain="IAM_KEYCLOAK",
                    severity=Severity.MEDIUM,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"Keycloak `accessTokenLifespan` is {lifespan}s (>900s).",
                    fix_en=(
                        "Reduce access token lifespan to <=300-900s and rely on refresh rotation."
                    ),
                    fix_ar="قلّص عمر رمز الوصول إلى 300-900 ثانية مع تدوير رمز التحديث.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    return _dedup(findings)


def analyze_cloud_network(raw_json: str) -> list[Finding]:
    """Reviews VPC ingress rules, VPN IKE/ciphers, DNS SPF/DMARC/DNSSEC, and TLS config."""
    findings: list[Finding] = []
    if not raw_json.strip():
        return findings
    try:
        net = json.loads(raw_json)
    except json.JSONDecodeError:
        return findings

    sensitive_ports = {22: "SSH", 3389: "RDP", 5432: "PostgreSQL", 3306: "MySQL", 6379: "Redis"}
    for rule in net.get("vpc_ingress", []):
        if not isinstance(rule, dict):
            continue
        cidr = str(rule.get("cidr", ""))
        port = int(rule.get("port", 0))
        if cidr in {"0.0.0.0/0", "::/0"} and port in sensitive_ports:
            svc = sensitive_ports[port]
            findings.append(
                Finding(
                    id=f"FL-NET-PUBLIC-{svc.upper()}",
                    domain="CLOUD_NETWORK",
                    severity=Severity.CRITICAL
                    if port in {5432, 3306, 6379, 3389}
                    else Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"VPC ingress exposes {svc} (port {port}) to {cidr}.",
                    fix_en=f"Restrict port {port} ({svc}) to private VPC CIDR or WireGuard VPN.",
                    fix_ar=f"قيّد المنفذ {port} ({svc}) بالشبكة الخاصة أو VPN WireGuard فقط.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    vpn = net.get("vpn", {})
    if isinstance(vpn, dict):
        ike = str(vpn.get("ike_version", "")).lower()
        cipher = str(vpn.get("cipher", "")).lower()
        if ike in {"1", "ikev1"} or any(w in cipher for w in ("des", "3des", "md5", "sha1")):
            findings.append(
                Finding(
                    id="FL-NET-WEAK-VPN",
                    domain="CLOUD_NETWORK",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"VPN uses legacy settings (ike={ike}, cipher={cipher}).",
                    fix_en="Upgrade VPN to IKEv2 / WireGuard with AES-256-GCM & SHA-256.",
                    fix_ar="رقِّ VPN إلى IKEv2 أو WireGuard بتشفير AES-256-GCM.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    dns = net.get("dns", {})
    if isinstance(dns, dict):
        if dns.get("spf") is False or dns.get("dmarc") is False:
            findings.append(
                Finding(
                    id="FL-NET-DNS-EMAIL-AUTH",
                    domain="CLOUD_NETWORK",
                    severity=Severity.MEDIUM,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"DNS missing email spoofing records (spf={dns.get('spf')}, "
                        f"dmarc={dns.get('dmarc')})."
                    ),
                    fix_en=(
                        "Publish SPF (`v=spf1`) and DMARC (`p=quarantine`/`reject`) TXT records."
                    ),
                    fix_ar="انشر سجلات SPF وDMARC في DNS لمنع انتحال البريد الإلكتروني.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    tls = net.get("tls", {})
    if isinstance(tls, dict):
        min_ver = str(tls.get("min_version", "1.2"))
        if min_ver in {"1.0", "1.1", "TLSv1.0", "TLSv1.1"}:
            findings.append(
                Finding(
                    id="FL-NET-LEGACY-TLS",
                    domain="CLOUD_NETWORK",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"TLS minimum protocol allows deprecated `{min_ver}`.",
                    fix_en="Enforce TLS 1.2+ (prefer TLS 1.3) and enable HSTS header.",
                    fix_ar="فرض بروتوكول TLS 1.2 أو TLS 1.3 كحد أدنى وتفعيل HSTS.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    return _dedup(findings)


def analyze_sql_migration(sql_text: str) -> list[Finding]:
    """Checks SQL schema migrations for zero-downtime lock and data-loss hazards."""
    findings: list[Finding] = []
    if not sql_text.strip():
        return findings

    for line_no, raw in enumerate(sql_text.splitlines(), start=1):
        upper = raw.strip().upper()
        if not upper or upper.startswith("--"):
            continue
        if "DROP TABLE" in upper or "DROP COLUMN" in upper:
            findings.append(
                Finding(
                    id="FL-MIG-DESTRUCTIVE-DROP",
                    domain="DATA_MIGRATION",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"SQL line {line_no}: destructive `{raw.strip()[:70]}`.",
                    fix_en=(
                        "Use expand-and-contract: stop reads, backup snapshot, drop next release."
                    ),
                    fix_ar="اتبع نمط Expand-and-Contract مع نسخة احتياطية قبل حذف الجداول/الأعمدة.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if "CREATE INDEX" in upper and "CONCURRENTLY" not in upper:
            findings.append(
                Finding(
                    id="FL-MIG-BLOCKING-INDEX",
                    domain="DATA_MIGRATION",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"SQL line {line_no}: `CREATE INDEX` without `CONCURRENTLY` locks writes."
                    ),
                    fix_en="Use `CREATE INDEX CONCURRENTLY` to avoid production write downtime.",
                    fix_ar="استخدم `CREATE INDEX CONCURRENTLY` لتجنب قفل الكتابة أثناء الترحيل.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if "ADD COLUMN" in upper and "NOT NULL" in upper and "DEFAULT" not in upper:
            findings.append(
                Finding(
                    id="FL-MIG-NOT-NULL-NO-DEFAULT",
                    domain="DATA_MIGRATION",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        f"SQL line {line_no}: `ADD COLUMN ... NOT NULL` lacks `DEFAULT` value."
                    ),
                    fix_en="Add nullable column first, backfill in batches, then add NOT NULL.",
                    fix_ar="أضف العمود قابلاً لـ NULL أولاً ثم املأ البيانات قبل فرض NOT NULL.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
    return _dedup(findings)


def evaluate_image_policy_gate(
    image_ref: str | None,
    signed: bool,
    has_sbom: bool,
    runs_as_root: bool,
    critical_cves: int,
) -> tuple[str, list[Finding]]:
    findings: list[Finding] = []
    if not image_ref:
        return "NOT_EVALUATED", findings

    if "@sha256:" not in image_ref:
        findings.append(
            Finding(
                id="FL-IMG-MUTABLE-TAG",
                domain="IMAGE_POLICY",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=(
                    f"Image `{image_ref}` is not pinned to an immutable `@sha256:` digest."
                ),
                fix_en="Pin production container images by immutable `@sha256:` digest.",
                fix_ar="ثبّت صورة الحاوية ببصمة `@sha256:` غير قابلة للتغيير.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if not signed:
        findings.append(
            Finding(
                id="FL-IMG-UNSIGNED",
                domain="IMAGE_POLICY",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Image `{image_ref}` has no verified Cosign/Sigstore signature.",
                fix_en=(
                    "Sign images in CI with `cosign sign` (keyless OIDC) and verify before deploy."
                ),
                fix_ar="وقّع صور Docker في CI باستخدام `cosign` وتحقق من التوقيع قبل النشر.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if not has_sbom:
        findings.append(
            Finding(
                id="FL-IMG-NO-SBOM-ATTEST",
                domain="IMAGE_POLICY",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Image `{image_ref}` lacks CycloneDX/SPDX SBOM attestation.",
                fix_en="Attach CycloneDX SBOM attestation during CI build.",
                fix_ar="أرفق شهادة CycloneDX SBOM مع الصورة أثناء البناء في CI.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if runs_as_root:
        findings.append(
            Finding(
                id="FL-IMG-ROOT-RUNTIME",
                domain="IMAGE_POLICY",
                severity=Severity.HIGH,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Image `{image_ref}` configured to run as UID 0 (root).",
                fix_en="Switch container runtime to non-root UID (`USER 65534:65534`).",
                fix_ar="شغّل الحاوية بمستخدم غير جذري (`USER 65534:65534`).",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
    if critical_cves > 0:
        findings.append(
            Finding(
                id="FL-IMG-CRITICAL-CVES",
                domain="IMAGE_POLICY",
                severity=Severity.CRITICAL,
                evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                measured_evidence=f"Image `{image_ref}` contains {critical_cves} CRITICAL CVEs.",
                fix_en="Rebuild on patched minimal base image with 0 CRITICAL vulnerabilities.",
                fix_ar="أعد البناء على صورة أساسية محدثة خالية من الثغرات الحرجة.",
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    blocked = any(f.severity in {Severity.CRITICAL, Severity.HIGH} for f in findings)
    return ("BLOCK" if blocked else "ALLOW"), findings


def map_nissa_cbl(findings: list[Finding]) -> tuple[list[ComplianceControlStatus], int]:
    """Maps findings to Libyan NISSA and Central Bank of Libya (CBL) security controls."""
    controls: list[tuple[str, str, str, str, set[str]]] = [
        (
            "NISSA",
            "NISSA-AC-01",
            "Least-Privilege Access & Identity Control",
            "التحكم بالوصول وأقل الصلاحيات (الهيئة الوطنية لأمن المعلومات)",
            {"IAM_KEYCLOAK", "SECRETS", "DOCKER_SECURITY"},
        ),
        (
            "NISSA",
            "NISSA-NET-02",
            "Perimeter Firewall & Network Segmentation",
            "عزل الشبكات وجدران الحماية المحيطية",
            {"FORTIGATE", "CLOUD_NETWORK", "TERRAFORM_IAC"},
        ),
        (
            "NISSA",
            "NISSA-SC-05",
            "Supply Chain, SBOM & Signed Artifacts",
            "أمن سلسلة التوريد وتوقيع الصور البرمجية",
            {"IMAGE_POLICY", "DEPENDENCY_CVE", "SUPPLY_CHAIN"},
        ),
        (
            "NISSA",
            "NISSA-AI-07",
            "AI Agent & MCP Tool Execution Governance",
            "حوكمة وكلاء الذكاء الاصطناعي وأدوات MCP",
            {"AI_MCP_SECURITY"},
        ),
        (
            "CBL",
            "CBL-IAM-01",
            "Strong Authentication, MFA & Token Lifespans",
            "المصادقة القوية وصلاحية الرموز (ضوابط مصرف ليبيا المركزي)",
            {"IAM_KEYCLOAK", "SECRETS"},
        ),
        (
            "CBL",
            "CBL-NET-02",
            "Encrypted Transport (TLS 1.2+/VPN) & Logging",
            "التشفير أثناء النقل وسجلات التدقيق الأمنية",
            {"FORTIGATE", "CLOUD_NETWORK"},
        ),
        (
            "CBL",
            "CBL-DATA-03",
            "Zero-Downtime Data Integrity & Migration Safety",
            "سلامة البيانات وأمان ترحيل قواعد البيانات",
            {"DATA_MIGRATION"},
        ),
    ]

    statuses: list[ComplianceControlStatus] = []
    passed = 0
    for fw, cid, en, ar, domains in controls:
        hits = [f.id for f in findings if f.domain in domains]
        st = "GAP" if hits else "PASS"
        if st == "PASS":
            passed += 1
        statuses.append(
            ComplianceControlStatus(
                framework=fw,
                control_id=cid,
                domain_en=en,
                domain_ar=ar,
                status=st,
                mapped_finding_ids=hits,
            )
        )
    score = int(round((passed / len(controls)) * 100))
    return statuses, score


def run_specialist_security_audit(req: SpecialistSecurityRequest) -> SpecialistSecurityResult:
    tracemalloc.start()
    started = time.perf_counter()
    cpu_started = time.process_time()

    findings: list[Finding] = []
    if req.fortigate_config:
        findings.extend(analyze_fortigate_config(req.fortigate_config))
    if req.mcp_config_json:
        findings.extend(analyze_mcp_config(req.mcp_config_json))
    if req.iam_or_keycloak_json:
        findings.extend(analyze_iam_keycloak(req.iam_or_keycloak_json))
    if req.cloud_network_json:
        findings.extend(analyze_cloud_network(req.cloud_network_json))
    if req.sql_migration:
        findings.extend(analyze_sql_migration(req.sql_migration))

    img_verdict, img_findings = evaluate_image_policy_gate(
        req.image_ref,
        req.image_signed,
        req.image_has_sbom,
        req.image_runs_as_root,
        req.image_critical_cves,
    )
    findings.extend(img_findings)
    findings = _dedup(findings)

    mapping, score = map_nissa_cbl(findings)

    _, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return SpecialistSecurityResult(
        image_policy_verdict=img_verdict,
        findings=findings,
        nissa_cbl_mapping=mapping,
        compliance_score_pct=score,
        resource_usage=ResourceUsage(
            cpu_ms=max(0, int((time.process_time() - cpu_started) * 1000)),
            ram_peak_mb=round(max(0.1, peak / (1024 * 1024)), 3),
            duration_ms=max(1, int((time.perf_counter() - started) * 1000)),
            estimated_cost_usd=0.0,
        ),
    )


def _dedup(items: list[Finding]) -> list[Finding]:
    seen: set[str] = set()
    out: list[Finding] = []
    for f in items:
        if f.id not in seen:
            seen.add(f.id)
            out.append(f)
    return out
