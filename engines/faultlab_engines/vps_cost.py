"""Module 11: VPS Sizing & Minimal-Cost Engine (Budget/Recommended/Growth, USD/LYD, CI Gate)."""

from __future__ import annotations

import json
import math
import sys

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind, Finding, RetestState, Severity


class VpsSizingRequest(BaseModel):
    measured_ram_mb: float = Field(default=160.0, gt=1.0)
    measured_cpu_ms_per_req: float = Field(default=6.0, gt=0.1)
    peak_rps: float = Field(default=25.0, gt=0.1)
    monthly_requests: int = Field(default=5_000_000, ge=1)
    storage_gb: float = Field(default=15.0, ge=1.0)
    current_vcpu: int | None = None
    current_ram_mb: float | None = None
    current_monthly_usd: float | None = None
    image_size_mb: float | None = None
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class VpsTierPlan(BaseModel):
    tier: str
    tier_ar: str
    vcpu: int
    ram_gb: float
    nvme_gb: int
    monthly_usd: float
    monthly_lyd: float
    cost_per_request_usd: float
    cost_per_million_usd: float
    cost_per_request_lyd: float
    cost_per_million_lyd: float
    headroom_pct: int
    providers_example: str


class VpsSizingResult(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.MEASURED
    exchange_rate_lyd_per_usd: float
    tiers: list[VpsTierPlan]
    waste_findings: list[Finding]
    potential_monthly_savings_usd: float
    potential_monthly_savings_lyd: float


class CiCostGateRequest(BaseModel):
    projected_monthly_usd: float = Field(ge=0.0)
    budget_ceiling_usd: float = Field(default=10.0, gt=0.0)
    warn_ratio: float = Field(default=0.85, gt=0.0, le=1.0)
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class CiCostGateResult(BaseModel):
    verdict: str
    exit_code: int
    projected_monthly_usd: float
    projected_monthly_lyd: float
    budget_ceiling_usd: float
    budget_ceiling_lyd: float
    utilization_pct: float
    detail_en: str
    detail_ar: str


def _estimate_vps_usd(vcpu: int, ram_gb: float, storage_gb: float) -> float:
    # Real-world low-cost Linux VPS pricing baseline (Hetzner Cloud / Contabo / DO / Vultr)
    if vcpu <= 1 and ram_gb <= 1.0:
        base = 4.0
    elif vcpu <= 2 and ram_gb <= 2.0:
        base = 6.0
    elif vcpu <= 2 and ram_gb <= 4.0:
        base = 8.5
    elif vcpu <= 4 and ram_gb <= 8.0:
        base = 16.0
    else:
        base = round(vcpu * 3.5 + ram_gb * 1.25, 2)
    extra_storage = max(0.0, storage_gb - 40.0) * 0.08
    return round(base + extra_storage, 2)


def calculate_vps_sizing(req: VpsSizingRequest) -> VpsSizingResult:
    rate = req.exchange_rate_lyd_per_usd
    # CPU cores needed at peak RPS = (peak_rps * cpu_ms_per_req) / 1000
    raw_cores = (req.peak_rps * req.measured_cpu_ms_per_req) / 1000.0
    # Add OS + container baseline overhead (128 MB)
    raw_ram_gb = (req.measured_ram_mb + 128.0) / 1024.0

    def _build_tier(
        name: str,
        name_ar: str,
        mult: float,
        headroom: int,
        providers: str,
    ) -> VpsTierPlan:
        vcpu = max(1, math.ceil(raw_cores * mult))
        ram_gb = max(0.5, round(max(raw_ram_gb * mult, 0.5) * 2.0) / 2.0)
        if ram_gb > 1.0:
            ram_gb = float(math.ceil(ram_gb))
        nvme = max(20, int(math.ceil(req.storage_gb * mult / 10.0) * 10))
        usd = _estimate_vps_usd(vcpu, ram_gb, nvme)
        lyd = round(usd * rate, 2)
        cpr_usd = round(usd / req.monthly_requests, 9)
        cpm_usd = round((usd / req.monthly_requests) * 1_000_000.0, 4)
        cpr_lyd = round(lyd / req.monthly_requests, 9)
        cpm_lyd = round((lyd / req.monthly_requests) * 1_000_000.0, 4)
        return VpsTierPlan(
            tier=name,
            tier_ar=name_ar,
            vcpu=vcpu,
            ram_gb=ram_gb,
            nvme_gb=nvme,
            monthly_usd=usd,
            monthly_lyd=lyd,
            cost_per_request_usd=cpr_usd,
            cost_per_million_usd=cpm_usd,
            cost_per_request_lyd=cpr_lyd,
            cost_per_million_lyd=cpm_lyd,
            headroom_pct=headroom,
            providers_example=providers,
        )

    budget = _build_tier(
        "Budget",
        "اقتصادي (Budget)",
        1.15,
        15,
        "Hetzner CX22 / RackNerd / Low-Cost KVM",
    )
    recommended = _build_tier(
        "Recommended",
        "موصى به (Recommended)",
        1.65,
        65,
        "Hetzner CPX21 / DigitalOcean / Scaleway",
    )
    growth = _build_tier(
        "Growth",
        "نمو وتوسّع (Growth)",
        2.8,
        180,
        "2x App Nodes + Dedicated DB VPS",
    )

    waste_findings: list[Finding] = []
    savings_usd = 0.0

    if req.current_ram_mb is not None and req.current_ram_mb > req.measured_ram_mb * 3.0:
        idle_mb = round(req.current_ram_mb - req.measured_ram_mb, 1)
        est_save = (
            max(
                0.0,
                round((req.current_monthly_usd or recommended.monthly_usd) - budget.monthly_usd, 2),
            )
            if req.current_monthly_usd
            else 4.0
        )
        savings_usd += est_save
        waste_findings.append(
            Finding(
                id="FL-COST-RAM-WASTE",
                domain="MINIMAL_COST",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Provisioned {req.current_ram_mb:.0f} MB RAM vs measured peak "
                    f"{req.measured_ram_mb:.1f} MB ({idle_mb} MB idle RAM >3x headroom)."
                ),
                fix_en=(
                    f"Downsize VPS to {recommended.vcpu} vCPU / {recommended.ram_gb} GB RAM "
                    f"(${recommended.monthly_usd:.2f}/mo) to save ~${est_save:.2f}/mo."
                ),
                fix_ar=(
                    f"قلّص حجم الخادم إلى {recommended.vcpu} نواة / {recommended.ram_gb} GB "
                    f"(${recommended.monthly_usd:.2f}/شهر) لتوفير ~${est_save:.2f}/شهر."
                ),
                estimated_cost_usd=est_save,
                retest_state=RetestState.NOT_RETESTED,
            )
        )

    if req.current_vcpu is not None and req.current_vcpu > max(1, math.ceil(raw_cores * 2.5)):
        waste_findings.append(
            Finding(
                id="FL-COST-CPU-WASTE",
                domain="MINIMAL_COST",
                severity=Severity.LOW,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Provisioned {req.current_vcpu} vCPU while measured peak demand needs "
                    f"{raw_cores:.2f} vCPU."
                ),
                fix_en="Right-size vCPU allocation based on measured CPU ms/req profile.",
                fix_ar="اضبط عدد أنوية vCPU وفقاً للاستهلاك المقاس فعلياً للمعالج.",
                estimated_cost_usd=3.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
        savings_usd += 3.0

    if req.image_size_mb is not None and req.image_size_mb > 300.0:
        waste_findings.append(
            Finding(
                id="FL-COST-IMAGE-BLOAT",
                domain="MINIMAL_COST",
                severity=Severity.MEDIUM,
                evidence_kind=EvidenceKind.MEASURED,
                measured_evidence=(
                    f"Container image is {req.image_size_mb:.1f} MB (>300 MB budget); "
                    "slows rollouts and wastes registry/NVMe bandwidth."
                ),
                fix_en="Switch to multi-stage slim/alpine/scratch runtime (<80 MB target).",
                fix_ar="انتقل لبناء متعدد المراحل بقاعدة slim/alpine/scratch (<80 MB).",
                estimated_cost_usd=2.0,
                retest_state=RetestState.NOT_RETESTED,
            )
        )
        savings_usd += 2.0

    return VpsSizingResult(
        exchange_rate_lyd_per_usd=rate,
        tiers=[budget, recommended, growth],
        waste_findings=waste_findings,
        potential_monthly_savings_usd=round(savings_usd, 2),
        potential_monthly_savings_lyd=round(savings_usd * rate, 2),
    )


def evaluate_ci_cost_gate(req: CiCostGateRequest) -> CiCostGateResult:
    rate = req.exchange_rate_lyd_per_usd
    util = round((req.projected_monthly_usd / req.budget_ceiling_usd) * 100.0, 1)
    proj_lyd = round(req.projected_monthly_usd * rate, 2)
    ceil_lyd = round(req.budget_ceiling_usd * rate, 2)

    if req.projected_monthly_usd > req.budget_ceiling_usd:
        return CiCostGateResult(
            verdict="BLOCK",
            exit_code=1,
            projected_monthly_usd=req.projected_monthly_usd,
            projected_monthly_lyd=proj_lyd,
            budget_ceiling_usd=req.budget_ceiling_usd,
            budget_ceiling_lyd=ceil_lyd,
            utilization_pct=util,
            detail_en=(
                f"CI Cost Gate BLOCKED: projected ${req.projected_monthly_usd:.2f}/mo "
                f"exceeds ceiling ${req.budget_ceiling_usd:.2f}/mo ({util}%)."
            ),
            detail_ar=(
                f"بوابة التكلفة في CI أوقفت الدمج: المتوقع ${req.projected_monthly_usd:.2f} "
                f"يتجاوز السقف ${req.budget_ceiling_usd:.2f} ({util}%)."
            ),
        )
    if req.projected_monthly_usd >= req.budget_ceiling_usd * req.warn_ratio:
        return CiCostGateResult(
            verdict="WARN",
            exit_code=0,
            projected_monthly_usd=req.projected_monthly_usd,
            projected_monthly_lyd=proj_lyd,
            budget_ceiling_usd=req.budget_ceiling_usd,
            budget_ceiling_lyd=ceil_lyd,
            utilization_pct=util,
            detail_en=(
                f"CI Cost Gate WARNING: projected ${req.projected_monthly_usd:.2f}/mo "
                f"uses {util}% of ${req.budget_ceiling_usd:.2f}/mo ceiling."
            ),
            detail_ar=(
                f"تحذير بوابة التكلفة: التكلفة المتوقعة ${req.projected_monthly_usd:.2f} "
                f"تستهلك {util}% من سقف الميزانية."
            ),
        )
    return CiCostGateResult(
        verdict="ALLOW",
        exit_code=0,
        projected_monthly_usd=req.projected_monthly_usd,
        projected_monthly_lyd=proj_lyd,
        budget_ceiling_usd=req.budget_ceiling_usd,
        budget_ceiling_lyd=ceil_lyd,
        utilization_pct=util,
        detail_en=(
            f"CI Cost Gate PASSED: projected ${req.projected_monthly_usd:.2f}/mo "
            f"within ${req.budget_ceiling_usd:.2f}/mo ceiling ({util}%)."
        ),
        detail_ar=(
            f"بوابة التكلفة في CI ناجحة: التكلفة ${req.projected_monthly_usd:.2f}/شهر "
            f"ضمن السقف (${req.budget_ceiling_usd:.2f})."
        ),
    )


if __name__ == "__main__":
    proj = float(sys.argv[1]) if len(sys.argv) > 1 else 6.0
    ceiling = float(sys.argv[2]) if len(sys.argv) > 2 else 10.0
    res = evaluate_ci_cost_gate(
        CiCostGateRequest(projected_monthly_usd=proj, budget_ceiling_usd=ceiling)
    )
    print(json.dumps(res.model_dump(), indent=2))
    sys.exit(res.exit_code)
