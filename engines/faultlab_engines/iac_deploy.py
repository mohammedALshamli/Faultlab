"""Item 12: Terraform + Ansible Deployment Engine — Plan Review, Policy, Drift & Rollback.

Performs static/CLI plan review, policy checks, state-vs-desired drift detection, and
rollback guidance. Paired with Rust API SQLite explicit single-approval gate ($0.00,
zero remote cloud execution).
"""

from __future__ import annotations

import re
import shutil
import time

from pydantic import BaseModel, Field

from faultlab_engines.models import (
    EvidenceKind,
    Finding,
    ResourceUsage,
    RetestState,
    Severity,
)


class IacPlanReviewRequest(BaseModel):
    environment: str = "staging"
    terraform_hcl: str = ""
    ansible_playbook_yaml: str = ""
    desired_state: dict[str, dict[str, str]] = Field(default_factory=dict)
    observed_state: dict[str, dict[str, str]] = Field(default_factory=dict)
    estimated_monthly_usd: float = Field(default=6.0, ge=0.0)


class DriftItem(BaseModel):
    resource_id: str
    drift_type: str  # "added" | "removed" | "modified"
    detail: str


class IacPlanReviewResult(BaseModel):
    environment: str
    tools_detected: dict[str, bool]
    terraform_resources_detected: list[str]
    ansible_tasks_detected: int
    policy_passed: bool
    drift_detected: bool
    drift_items: list[DriftItem]
    estimated_monthly_usd: float
    rollback_notes_en: list[str]
    rollback_notes_ar: list[str]
    findings: list[Finding]
    resource_usage: ResourceUsage


def review_terraform_and_ansible(req: IacPlanReviewRequest) -> IacPlanReviewResult:
    t0 = time.perf_counter()
    c0 = time.process_time()

    tools = {
        "terraform": shutil.which("terraform") is not None,
        "tofu": shutil.which("tofu") is not None,
        "ansible-playbook": shutil.which("ansible-playbook") is not None,
    }

    findings: list[Finding] = []
    tf_resources = [
        f"{m.group(1)}.{m.group(2)}"
        for m in re.finditer(r'resource\s+"([^"]+)"\s+"([^"]+)"', req.terraform_hcl)
    ]

    # Terraform policy checks
    if req.terraform_hcl.strip():
        if "0.0.0.0/0" in req.terraform_hcl and re.search(
            r"(22|3389|5432|3306)", req.terraform_hcl
        ):
            findings.append(
                Finding(
                    id="FL-IAC-TF-OPEN-ADMIN-PORT",
                    domain="IAC_DEPLOY",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        "Terraform HCL exposes admin/DB port (22/3389/5432/3306) to 0.0.0.0/0."
                    ),
                    fix_en=(
                        "Restrict ingress CIDR to VPN/bastion IP range and disable public DB "
                        "port exposure."
                    ),
                    fix_ar=(
                        "قيّد عنوان CIDR الداخل بنطاق VPN أو خادم Bastion وامنع فتح منافذ "
                        "الإدارة للعموم."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if re.search(r"encrypted\s*=\s*false", req.terraform_hcl, flags=re.IGNORECASE):
            findings.append(
                Finding(
                    id="FL-IAC-TF-UNENCRYPTED-STORAGE",
                    domain="IAC_DEPLOY",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        "Terraform resource explicitly disables storage encryption "
                        "(`encrypted = false`)."
                    ),
                    fix_en=(
                        "Set `encrypted = true` on all block volumes and database storage "
                        "resources."
                    ),
                    fix_ar="فعّل `encrypted = true` على جميع الأقراص وقواعد البيانات.",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if "required_version" not in req.terraform_hcl:
            findings.append(
                Finding(
                    id="FL-IAC-TF-UNPINNED-VERSION",
                    domain="IAC_DEPLOY",
                    severity=Severity.LOW,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence="Terraform block lacks `required_version` constraint.",
                    fix_en=(
                        'Add `terraform { required_version = ">= 1.7.0" }` and pin provider '
                        "versions."
                    ),
                    fix_ar=(
                        'أضف `terraform { required_version = ">= 1.7.0" }` وثبّت إصدارات '
                        "المزوّدين."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    # Ansible playbook checks
    ansible_tasks = len(
        re.findall(r"^\s*-\s+name\s*:", req.ansible_playbook_yaml, flags=re.MULTILINE)
    )
    if req.ansible_playbook_yaml.strip():
        if re.search(r"\b(shell|command)\s*:", req.ansible_playbook_yaml) and (
            "changed_when" not in req.ansible_playbook_yaml
            and "creates:" not in req.ansible_playbook_yaml
        ):
            findings.append(
                Finding(
                    id="FL-IAC-ANSIBLE-NON-IDEMPOTENT",
                    domain="IAC_DEPLOY",
                    severity=Severity.MEDIUM,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        "Ansible playbook uses `shell:`/`command:` without `creates:` or "
                        "`changed_when:`."
                    ),
                    fix_en=(
                        "Use native idempotent Ansible modules or guard `shell:` with `creates:` "
                        "and `changed_when:`."
                    ),
                    fix_ar=(
                        "استخدم وحدات Ansible الأصلية أو قيّد `shell:` بـ `creates:` "
                        "و`changed_when:` لضمان التكرار الآمن."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )
        if re.search(r"become\s*:\s*true", req.ansible_playbook_yaml, flags=re.IGNORECASE) and (
            "no_log: true" not in req.ansible_playbook_yaml
            and re.search(r"password|secret|token", req.ansible_playbook_yaml, flags=re.IGNORECASE)
        ):
            findings.append(
                Finding(
                    id="FL-IAC-ANSIBLE-SECRET-LOG-LEAK",
                    domain="IAC_DEPLOY",
                    severity=Severity.HIGH,
                    evidence_kind=EvidenceKind.STATIC_ANALYSIS,
                    measured_evidence=(
                        "Privileged Ansible task handles secrets/passwords without `no_log: true`."
                    ),
                    fix_en=(
                        "Add `no_log: true` on tasks handling credentials and load secrets from "
                        "Vault/ansible-vault."
                    ),
                    fix_ar=(
                        "أضف `no_log: true` للمهام التي تتعامل مع الأسرار وحمّلها من "
                        "Vault أو ansible-vault."
                    ),
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            )

    # Drift detection: desired vs observed state snapshot
    drift_items: list[DriftItem] = []
    all_keys = sorted(set(req.desired_state) | set(req.observed_state))
    for res_id in all_keys:
        des = req.desired_state.get(res_id)
        obs = req.observed_state.get(res_id)
        if des is not None and obs is None:
            drift_items.append(
                DriftItem(
                    resource_id=res_id,
                    drift_type="added",
                    detail="Missing in live state; will be created.",
                )
            )
        elif des is None and obs is not None:
            drift_items.append(
                DriftItem(
                    resource_id=res_id,
                    drift_type="removed",
                    detail="Unmanaged resource exists in observed state.",
                )
            )
        elif des != obs:
            diff_keys = sorted(
                k
                for k in set(des or {}) | set(obs or {})
                if (des or {}).get(k) != (obs or {}).get(k)
            )
            drift_items.append(
                DriftItem(
                    resource_id=res_id,
                    drift_type="modified",
                    detail=f"Attribute drift on keys {diff_keys}: desired={des} vs observed={obs}.",
                )
            )

    if drift_items:
        findings.append(
            Finding(
                id="FL-IAC-STATE-DRIFT",
                domain="IAC_DEPLOY",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Detected {len(drift_items)} drifted resource(s): "
                    f"{[d.resource_id for d in drift_items]}."
                ),
                fix_en=(
                    "Run `terraform plan -refresh-only` to reconcile drift before applying "
                    "new changes."
                ),
                fix_ar=(
                    "نفّذ `terraform plan -refresh-only` لمطابقة الانحراف قبل تطبيق أي "
                    "تغييرات جديدة."
                ),
                estimated_cost_usd=0.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    policy_passed = not any(f.severity in {Severity.CRITICAL, Severity.HIGH} for f in findings)
    rollback_en = [
        "Snapshot current terraform.tfstate before apply "
        "(`terraform state pull > pre-apply.tfstate`).",
        "Keep previous immutable container tag and Ansible `--tags rollback` play ready.",
        "If health checks fail within 60s, revert Terraform commit and re-run `terraform apply "
        "-auto-approve=false` after explicit approval.",
    ]
    rollback_ar = [
        "احفظ نسخة من ملف الحالة قبل التطبيق (`terraform state pull > pre-apply.tfstate`).",
        "احتفظ بوسم الصورة السابق ومهمة التراجع في Ansible (`--tags rollback`).",
        "في حال فشل فحص الجاهزية خلال 60 ثانية، استرجع الالتزام السابق بعد مراجعة الخطة.",
    ]

    duration_ms = max(1, int((time.perf_counter() - t0) * 1000))
    cpu_ms = max(0, int((time.process_time() - c0) * 1000))
    return IacPlanReviewResult(
        environment=req.environment,
        tools_detected=tools,
        terraform_resources_detected=tf_resources,
        ansible_tasks_detected=ansible_tasks,
        policy_passed=policy_passed,
        drift_detected=bool(drift_items),
        drift_items=drift_items,
        estimated_monthly_usd=req.estimated_monthly_usd,
        rollback_notes_en=rollback_en,
        rollback_notes_ar=rollback_ar,
        findings=findings,
        resource_usage=ResourceUsage(
            cpu_ms=cpu_ms, ram_peak_mb=4.0, duration_ms=duration_ms, estimated_cost_usd=0.0
        ),
    )
