"""Module 4: Real Security Engine — Secrets Scan, Dependency CVEs, Checkov IaC & CycloneDX SBOM."""

from __future__ import annotations

import json
import math
import re
import shutil
import subprocess
import time
import tracemalloc
import uuid
from datetime import UTC, datetime
from pathlib import Path

from faultlab_engines.models import (
    EngineJobRequest,
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    SbomComponent,
    SbomSummary,
    SecurityScanRequest,
    SecurityScanResult,
    Severity,
)

# Curated real CVE advisory database for offline/zero-cost deterministic dependency checking.
# Format: (ecosystem, package_lower) -> list of (fixed_version_tuple, cve_id, severity, summary)
_CVE_ADVISORIES: dict[tuple[str, str], list[tuple[tuple[int, ...], str, Severity, str]]] = {
    ("npm", "lodash"): [
        ((4, 17, 21), "CVE-2021-23337", Severity.HIGH, "Command injection via template()"),
    ],
    ("npm", "express"): [
        ((4, 19, 2), "CVE-2024-29041", Severity.MEDIUM, "Open redirect in response.location()"),
    ],
    ("npm", "follow-redirects"): [
        ((1, 15, 6), "CVE-2024-28849", Severity.MEDIUM, "Proxy-Authorization header leak"),
    ],
    ("npm", "ws"): [
        ((8, 17, 1), "CVE-2024-37890", Severity.HIGH, "DoS via excessive HTTP headers"),
    ],
    ("npm", "semver"): [
        ((7, 5, 2), "CVE-2022-25883", Severity.MEDIUM, "ReDoS in semver Range parsing"),
    ],
    ("pypi", "requests"): [
        (
            (2, 32, 0),
            "CVE-2024-35195",
            Severity.MEDIUM,
            "Subsequent requests ignore verify=False/True TLS settings",
        ),
    ],
    ("pypi", "urllib3"): [
        (
            (2, 0, 7),
            "CVE-2023-45803",
            Severity.MEDIUM,
            "Request body not stripped on HTTP redirect",
        ),
    ],
    ("pypi", "cryptography"): [
        ((42, 0, 0), "CVE-2023-50782", Severity.HIGH, "Bleichenbacher timing oracle in RSA PKCS#1"),
    ],
    ("pypi", "python-multipart"): [
        ((0, 0, 7), "CVE-2024-24762", Severity.HIGH, "ReDoS in Content-Type header parser"),
    ],
    ("pypi", "idna"): [
        ((3, 7, 0), "CVE-2024-3651", Severity.MEDIUM, "Quadratic complexity DoS in idna.encode()"),
    ],
    ("pypi", "pyyaml"): [
        ((5, 4, 0), "CVE-2020-14343", Severity.CRITICAL, "Arbitrary code execution in full_load()"),
    ],
    ("cargo", "openssl"): [
        ((0, 10, 64), "CVE-2024-2511", Severity.MEDIUM, "Unbounded TLSv1.3 session cache growth"),
    ],
    ("cargo", "hyper"): [
        (
            (0, 14, 27),
            "CVE-2023-44487",
            Severity.HIGH,
            "HTTP/2 Rapid Reset stream cancellation DoS",
        ),
    ],
}

_SECRET_PATTERNS: list[tuple[str, str, Severity, re.Pattern[str]]] = [
    (
        "FL-SEC-AWS-KEY",
        "AWS Access Key ID",
        Severity.CRITICAL,
        re.compile(r"\b(AKIA[0-9A-Z]{16})\b"),
    ),
    (
        "FL-SEC-GH-TOKEN",
        "GitHub Personal Access Token",
        Severity.CRITICAL,
        re.compile(r"\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b"),
    ),
    (
        "FL-SEC-PRIVATE-KEY",
        "Private Cryptographic Key Material",
        Severity.CRITICAL,
        re.compile(r"(-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----)"),
    ),
    (
        "FL-SEC-STRIPE-KEY",
        "Stripe Live Secret Key",
        Severity.CRITICAL,
        re.compile(r"\b(sk_live_[0-9A-Za-z]{20,})\b"),
    ),
    (
        "FL-SEC-DB-CRED",
        "Hardcoded Database Credential URI",
        Severity.HIGH,
        re.compile(
            r"((?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis)://[^:\s/]+:[^@\s]{4,}@)"
        ),
    ),
    (
        "FL-SEC-HARDCODED-SECRET",
        "Hardcoded API Secret / Password Assignment",
        Severity.HIGH,
        re.compile(
            r"""(?i)\b(?:api_key|secret_key|jwt_secret|db_password|aws_secret_access_key)\s*[:=]\s*["']([A-Za-z0-9_\-/+=]{14,})["']"""
        ),
    ),
]


def _redact(token: str) -> str:
    if len(token) <= 8:
        return "****"
    return f"{token[:4]}****{token[-4:]}"


def _shannon_entropy(value: str) -> float:
    if not value:
        return 0.0
    freq: dict[str, int] = {}
    for ch in value:
        freq[ch] = freq.get(ch, 0) + 1
    length = len(value)
    return -sum((c / length) * math.log2(c / length) for c in freq.values())


def _parse_version_tuple(raw: str) -> tuple[int, ...] | None:
    cleaned = raw.strip().lstrip("^~>=<!v")
    match = re.match(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", cleaned)
    if not match:
        return None
    parts = [int(p) for p in match.groups() if p is not None]
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts)


def scan_secrets(files: dict[str, str]) -> list[Finding]:
    findings: list[Finding] = []
    seen_ids: set[str] = set()

    for rel_path, content in files.items():
        if rel_path.endswith((".lock", "package-lock.json")):
            continue
        for line_no, line in enumerate(content.splitlines(), start=1):
            lower_line = line.lower()
            if "example" in lower_line and "changeme" in lower_line:
                continue
            for rule_id, label, severity, pattern in _SECRET_PATTERNS:
                m = pattern.search(line)
                if not m:
                    continue
                matched = m.group(1)
                if rule_id == "FL-SEC-HARDCODED-SECRET" and _shannon_entropy(matched) < 2.8:
                    continue
                finding_id = f"{rule_id}-{len(findings) + 1:02d}"
                dedup_key = f"{rule_id}:{rel_path}:{line_no}"
                if dedup_key in seen_ids:
                    continue
                seen_ids.add(dedup_key)
                findings.append(
                    Finding(
                        id=finding_id,
                        domain="SECRETS",
                        severity=severity,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            f"{label} detected at {rel_path}:{line_no} "
                            f"(redacted: {_redact(matched)})."
                        ),
                        fix_en=(
                            f"Revoke/rotate the exposed {label}, purge from git history, "
                            "and inject via runtime environment secret store."
                        ),
                        fix_ar=(
                            f"قم بتدوير وإلغاء {label} فوراً، واحذفه من تاريخ Git، "
                            "واحقنه عبر متغيرات بيئة آمنة أثناء التشغيل."
                        ),
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
    return findings


def generate_cyclonedx_sbom(files: dict[str, str]) -> SbomSummary:
    """Parses package.json, package-lock.json, requirements.txt, pyproject.toml, Cargo.lock."""
    components: list[SbomComponent] = []
    seen: set[tuple[str, str, str]] = set()

    def add_comp(ecosystem: str, name: str, version: str, lic: str | None = None) -> None:
        clean_name = name.strip()
        clean_ver = re.sub(r"^[\^~>=<!=]+", "", version.strip())
        if not clean_name or not clean_ver:
            return
        key = (ecosystem, clean_name.lower(), clean_ver)
        if key in seen:
            return
        seen.add(key)
        purl = f"pkg:{ecosystem}/{clean_name}@{clean_ver}"
        components.append(
            SbomComponent(
                name=clean_name,
                version=clean_ver,
                purl=purl,
                ecosystem=ecosystem,
                license=lic,
            )
        )

    for rel_path, content in files.items():
        fname = Path(rel_path).name.lower()
        if fname == "package.json":
            try:
                pkg = json.loads(content)
            except json.JSONDecodeError:
                continue
            for section in ("dependencies", "devDependencies"):
                deps = pkg.get(section)
                if isinstance(deps, dict):
                    for dep_name, dep_ver in deps.items():
                        if isinstance(dep_name, str) and isinstance(dep_ver, str):
                            add_comp("npm", dep_name, dep_ver)
        elif fname == "requirements.txt":
            for raw_line in content.splitlines():
                line = raw_line.split("#", 1)[0].strip()
                if not line or line.startswith("-"):
                    continue
                m = re.match(r"^([A-Za-z0-9_.\-]+)\s*(?:==|>=|<=|~=)\s*([A-Za-z0-9_.\-]+)", line)
                if m:
                    add_comp("pypi", m.group(1), m.group(2))
        elif fname == "pyproject.toml":
            for m in re.finditer(
                r'"([A-Za-z0-9_.\-]+)(?:\[[^\]]+\])?\s*(?:==|>=|~=)\s*([0-9][0-9A-Za-z.\-]*)"',
                content,
            ):
                add_comp("pypi", m.group(1), m.group(2))
        elif fname == "cargo.lock":
            for block in content.split("[[package]]")[1:]:
                nm = re.search(r'name\s*=\s*"([^"]+)"', block)
                vr = re.search(r'version\s*=\s*"([^"]+)"', block)
                if nm and vr:
                    add_comp("cargo", nm.group(1), vr.group(1))
        elif fname == "cargo.toml":
            for m in re.finditer(
                r'^\s*([a-zA-Z0-9_\-]+)\s*=\s*"([0-9]+\.[0-9]+(?:\.[0-9]+)?)"',
                content,
                re.MULTILINE,
            ):
                if m.group(1) not in {"version", "edition", "rust-version"}:
                    add_comp("cargo", m.group(1), m.group(2))

    return SbomSummary(
        bom_format="CycloneDX",
        spec_version="1.5",
        serial_number=f"urn:uuid:{uuid.uuid4()}",
        generated_at=datetime.now(UTC).isoformat(),
        component_count=len(components),
        components=components,
    )


def scan_dependency_cves(sbom: SbomSummary) -> list[Finding]:
    findings: list[Finding] = []
    for comp in sbom.components:
        advisories = _CVE_ADVISORIES.get((comp.ecosystem, comp.name.lower()), [])
        ver_tuple = _parse_version_tuple(comp.version)
        if ver_tuple is None:
            continue
        for fixed_ver, cve_id, severity, summary in advisories:
            if ver_tuple < fixed_ver:
                fixed_str = ".".join(str(x) for x in fixed_ver)
                findings.append(
                    Finding(
                        id=f"FL-CVE-{cve_id}",
                        domain="DEPENDENCY_CVE",
                        severity=severity,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=(
                            f"Package {comp.purl} is vulnerable to {cve_id} "
                            f"({summary}); patched in >={fixed_str}."
                        ),
                        fix_en=f"Upgrade `{comp.name}` from `{comp.version}` to `>={fixed_str}`.",
                        fix_ar=(
                            f"قم بترقية الحزمة `{comp.name}` من الإصدار `{comp.version}` "
                            f"إلى `>={fixed_str}`."
                        ),
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
    return findings


def _scan_terraform_hcl(tf_files: dict[str, str]) -> list[Finding]:
    findings: list[Finding] = []
    for path, content in tf_files.items():
        if not content.strip():
            continue
        lower = content.lower()
        if re.search(r"from_port\s*=\s*22\b", lower) and "0.0.0.0/0" in lower:
            findings.append(
                Finding(
                    id="CKV_AWS_24",
                    domain="TERRAFORM_IAC",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"{path}: Ingress port 22 (SSH) exposed to 0.0.0.0/0.",
                    fix_en=(
                        "Restrict SSH ingress CIDR to bastion/VPN IP or use SSM Session Manager."
                    ),
                    fix_ar="قيّد دخول المنفذ 22 (SSH) بعنوان VPN/Bastion ثابت بدلاً من 0.0.0.0/0.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if re.search(r"from_port\s*=\s*3389\b", lower) and "0.0.0.0/0" in lower:
            findings.append(
                Finding(
                    id="CKV_AWS_25",
                    domain="TERRAFORM_IAC",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"{path}: Ingress port 3389 (RDP) exposed to 0.0.0.0/0.",
                    fix_en="Block public RDP ingress and require private VPN tunnel.",
                    fix_ar="امنع فتح منفذ RDP 3389 للإنترنت واستخدم نفق VPN خاص.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        normalized = lower.replace("  ", " ")
        if 'resource "aws_s3_bucket"' in normalized and 'acl = "public-read"' in normalized:
            findings.append(
                Finding(
                    id="CKV_AWS_20",
                    domain="TERRAFORM_IAC",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"{path}: S3 bucket configured with public-read ACL.",
                    fix_en="Set S3 bucket ACL to private and enable Public Access Block.",
                    fix_ar="اجعل حاوية S3 خاصة وفعّل حظر الوصول العام (Public Access Block).",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if "publicly_accessible" in lower and re.search(r"publicly_accessible\s*=\s*true", lower):
            findings.append(
                Finding(
                    id="CKV_AWS_17",
                    domain="TERRAFORM_IAC",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"{path}: Database instance has publicly_accessible = true.",
                    fix_en="Set `publicly_accessible = false` and deploy DB inside private subnet.",
                    fix_ar="اضبط `publicly_accessible = false` وضع قاعدة البيانات في شبكة خاصة.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if "storage_encrypted" in lower and re.search(r"storage_encrypted\s*=\s*false", lower):
            findings.append(
                Finding(
                    id="CKV_AWS_16",
                    domain="TERRAFORM_IAC",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=f"{path}: Storage encryption explicitly disabled.",
                    fix_en="Enable `storage_encrypted = true` (zero extra cost on modern EBS/RDS).",
                    fix_ar="فعّل التشفير عند السكون `storage_encrypted = true` بدون تكلفة إضافية.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
    return findings


def _try_checkov_cli(target_path: str) -> tuple[bool, list[Finding]]:
    checkov_bin = shutil.which("checkov")
    if not checkov_bin or not Path(target_path).exists():
        return False, []
    try:
        proc = subprocess.run(
            [checkov_bin, "-d", target_path, "-o", "json", "--quiet", "--compact"],
            capture_output=True,
            text=True,
            timeout=45,
            check=False,
        )
        raw = proc.stdout.strip()
        if not raw:
            return True, []
        parsed = json.loads(raw)
        reports = parsed if isinstance(parsed, list) else [parsed]
        findings: list[Finding] = []
        for report in reports:
            failed = report.get("results", {}).get("failed_checks", [])
            for item in failed[:25]:
                cid = str(item.get("check_id", "CKV_UNKNOWN"))
                cname = str(item.get("check_name", "IaC policy violation"))
                fpath = str(item.get("file_path", ""))
                findings.append(
                    Finding(
                        id=cid,
                        domain="CHECKOV_IAC",
                        severity=Severity.HIGH if "24" in cid or "17" in cid else Severity.MEDIUM,
                        evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                        measured_evidence=f"Checkov CLI {cid} on {fpath}: {cname}",
                        fix_en=f"Remediate Checkov policy `{cid}` ({cname}).",
                        fix_ar=f"عالج مخالفة Checkov `{cid}` ({cname}).",
                        estimated_cost_usd=0.0,
                        retest_state=RetestState.NOT_RETESTED,
                    )
                )
        return True, findings
    except Exception:
        return False, []


def run_security_scan(req: SecurityScanRequest) -> SecurityScanResult:
    tracemalloc.start()
    started = time.perf_counter()
    cpu_started = time.process_time()

    all_files: dict[str, str] = dict(req.files)
    if req.dockerfile_content:
        all_files.setdefault("Dockerfile", req.dockerfile_content)
    if req.terraform_content:
        all_files.setdefault("main.tf", req.terraform_content)

    if req.target_path and Path(req.target_path).is_dir():
        root = Path(req.target_path)
        for p in root.rglob("*"):
            if p.is_file() and ".git" not in p.parts and "node_modules" not in p.parts:
                rel = p.relative_to(root).as_posix()
                if rel not in all_files and p.stat().st_size < 256 * 1024:
                    try:
                        all_files[rel] = p.read_text(encoding="utf-8", errors="replace")
                    except OSError:
                        pass

    scanner_modes: list[str] = ["secrets_entropy_regex", "cyclonedx_1_5_sbom", "cve_advisory_db"]
    secret_findings = scan_secrets(all_files)
    sbom = generate_cyclonedx_sbom(all_files)
    cve_findings = scan_dependency_cves(sbom)

    tf_files = {k: v for k, v in all_files.items() if k.lower().endswith(".tf")}
    iac_findings: list[Finding] = []
    used_checkov = False
    if req.target_path:
        used_checkov, cli_findings = _try_checkov_cli(req.target_path)
        if used_checkov:
            scanner_modes.append("checkov_cli")
            iac_findings.extend(cli_findings)
    if not used_checkov:
        scanner_modes.append("builtin_checkov_rules")
        iac_findings.extend(_scan_terraform_hcl(tf_files))

    # Deduplicate findings by ID
    merged: list[Finding] = []
    seen_ids: set[str] = set()
    for f in [*secret_findings, *cve_findings, *iac_findings]:
        if f.id not in seen_ids:
            seen_ids.add(f.id)
            merged.append(f)

    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    cpu_ms = max(0, int((time.process_time() - cpu_started) * 1000))

    return SecurityScanResult(
        scanner_modes=scanner_modes,
        secrets_found=len(secret_findings),
        cves_found=len(cve_findings),
        iac_issues_found=len(iac_findings),
        sbom=sbom,
        findings=merged,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms,
            ram_peak_mb=round(max(0.1, peak_bytes / (1024 * 1024)), 3),
            duration_ms=duration_ms,
            estimated_cost_usd=0.0,
        ),
    )


def run_security_scaffold(req: EngineJobRequest) -> list[Finding]:
    target = req.target_ref if Path(req.target_ref).exists() else None
    return run_security_scan(SecurityScanRequest(target_path=target, locale=req.locale)).findings
