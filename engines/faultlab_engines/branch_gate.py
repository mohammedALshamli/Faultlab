"""Item 4: Dev Branch Workflow — Test `dev`, compare `dev` vs `main`, gate promotion.

Computes exact finding deltas, cost regressions (USD/LYD), and Assurance Report
Design Verdict changes to decide APPROVE_PROMOTION | HOLD_FOR_FIXES | BLOCK_PROMOTION.
"""

from __future__ import annotations

from pydantic import BaseModel, Field

from faultlab_engines.models import (
    DesignVerdict,
    EvidenceKind,
    IntakeRunRecord,
    RetestState,
    Severity,
)
from faultlab_engines.reports import compute_design_verdict


class BranchCompareGateRequest(BaseModel):
    dev_run: IntakeRunRecord
    main_run: IntakeRunRecord
    max_monthly_cost_increase_usd: float = Field(default=10.0, ge=0.0)
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)


class BranchCompareGateResult(BaseModel):
    dev_branch: str
    main_branch: str
    dev_verdict: DesignVerdict
    main_verdict: DesignVerdict
    gate_decision: str  # "APPROVE_PROMOTION" | "HOLD_FOR_FIXES" | "BLOCK_PROMOTION"
    new_finding_ids: list[str]
    resolved_finding_ids: list[str]
    new_critical_or_high: list[str]
    cost_delta_usd: float
    cost_delta_lyd: float
    reasons_en: list[str]
    reasons_ar: list[str]


def evaluate_branch_promotion_gate(req: BranchCompareGateRequest) -> BranchCompareGateResult:
    dev_verdict, _, _ = compute_design_verdict(req.dev_run.findings)
    main_verdict, _, _ = compute_design_verdict(req.main_run.findings)

    def _open_map(run: IntakeRunRecord) -> dict[str, Severity]:
        return {
            f.id: f.severity
            for f in run.findings
            if f.retest_state != RetestState.PASSED_RETEST
            and f.evidence_kind != EvidenceKind.SIMULATED
        }

    dev_open = _open_map(req.dev_run)
    main_open = _open_map(req.main_run)

    new_ids = sorted(set(dev_open) - set(main_open))
    resolved_ids = sorted(set(main_open) - set(dev_open))
    new_crit_high = [fid for fid in new_ids if dev_open[fid] in {Severity.CRITICAL, Severity.HIGH}]

    cost_delta_usd = round(
        req.dev_run.stack.estimated_monthly_usd - req.main_run.stack.estimated_monthly_usd, 2
    )
    cost_delta_lyd = round(cost_delta_usd * req.exchange_rate_lyd_per_usd, 2)

    reasons_en: list[str] = []
    reasons_ar: list[str] = []

    if dev_verdict == DesignVerdict.BLOCKED_CRITICAL_RISK or new_crit_high:
        decision = "BLOCK_PROMOTION"
        reasons_en.append(
            f"Blocked promotion: dev verdict is {dev_verdict.value} with "
            f"{len(new_crit_high)} new CRITICAL/HIGH regressions ({new_crit_high})."
        )
        reasons_ar.append(
            f"تم إيقاف الترقية إلى main: حكم فرع dev هو {dev_verdict.value} مع "
            f"{len(new_crit_high)} تراجعات حرجة/عالية جديدة ({new_crit_high})."
        )
    elif cost_delta_usd > req.max_monthly_cost_increase_usd:
        decision = "BLOCK_PROMOTION"
        reasons_en.append(
            f"Blocked promotion: monthly hosting cost increased by +${cost_delta_usd:.2f}/mo "
            f"(limit +${req.max_monthly_cost_increase_usd:.2f}/mo)."
        )
        reasons_ar.append(
            f"تم إيقاف الترقية: ارتفعت تكلفة الاستضافة الشهرية بمقدار +${cost_delta_usd:.2f}/شهر "
            f"(الحد الأقصى +${req.max_monthly_cost_increase_usd:.2f}/شهر)."
        )
    elif new_ids or dev_verdict == DesignVerdict.CONDITIONAL_WITH_FIXES:
        decision = "HOLD_FOR_FIXES"
        reasons_en.append(
            f"Hold promotion: {len(new_ids)} new medium/low findings introduced on dev; "
            f"fix and retest before merging to {req.main_run.branch}."
        )
        reasons_ar.append(
            f"تعليق الترقية مؤقتاً: ظهرت {len(new_ids)} ملاحظات متوسطة/منخفضة جديدة على dev؛ "
            f"أصلحها وأعد الفحص قبل الدمج في {req.main_run.branch}."
        )
    else:
        decision = "APPROVE_PROMOTION"
        reasons_en.append(
            f"Approved promotion: 0 regressions vs {req.main_run.branch}, "
            f"{len(resolved_ids)} finding(s) resolved, cost delta ${cost_delta_usd:+.2f}/mo."
        )
        reasons_ar.append(
            f"الترقية معتمدة: لا توجد تراجعات مقارنة بفرع {req.main_run.branch}، "
            f"تم حل {len(resolved_ids)} ملاحظة، وفارق التكلفة ${cost_delta_usd:+.2f}/شهر."
        )

    return BranchCompareGateResult(
        dev_branch=req.dev_run.branch,
        main_branch=req.main_run.branch,
        dev_verdict=dev_verdict,
        main_verdict=main_verdict,
        gate_decision=decision,
        new_finding_ids=new_ids,
        resolved_finding_ids=resolved_ids,
        new_critical_or_high=new_crit_high,
        cost_delta_usd=cost_delta_usd,
        cost_delta_lyd=cost_delta_lyd,
        reasons_en=reasons_en,
        reasons_ar=reasons_ar,
    )
