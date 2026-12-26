"""Item 9: Explicit Project Estimation Engine (Team Size, Server Capacity, Run vs Prod Money).

Every figure is strictly labeled PREDICTED with explicit assumptions and min/likely/max
ranges, separating FaultLab QA/test run costs ($0.00 local) from production hosting costs
in both USD and LYD.
"""

from __future__ import annotations

import math

from pydantic import BaseModel, Field

from faultlab_engines.models import EvidenceKind


class ProjectEstimationRequest(BaseModel):
    service_count: int = Field(default=3, ge=1, le=200)
    expected_daily_active_users: int = Field(default=1000, ge=10, le=10_000_000)
    peak_rps: float = Field(default=25.0, gt=0.0)
    has_database: bool = True
    compliance_strict: bool = False  # e.g., NISSA / CBL / PCI
    exchange_rate_lyd_per_usd: float = Field(default=4.85, gt=0.0)
    ci_runs_per_month: int = Field(default=60, ge=1, le=10000)


class TeamRoleEstimate(BaseModel):
    role: str
    min_people: int
    likely_people: int
    max_people: int
    rationale: str


class TeamEstimationSection(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    total_min: int
    total_likely: int
    total_max: int
    estimated_delivery_weeks_range: str
    roles: list[TeamRoleEstimate]
    assumptions: list[str]


class ServerCapacityEstimate(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    tier_name: str
    vcpu: int
    ram_gb: float
    nvme_ssd_gb: int
    monthly_bandwidth_tb: float
    headroom_rps: float
    recommended_topology: str


class MoneyEstimationSection(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    exchange_rate_lyd_per_usd: float
    qa_test_run_local_usd: float
    qa_test_run_local_lyd: float
    ci_monthly_run_cost_usd: float
    ci_monthly_run_cost_lyd: float
    prod_budget_monthly_usd: float
    prod_budget_monthly_lyd: float
    prod_recommended_monthly_usd: float
    prod_recommended_monthly_lyd: float
    prod_recommended_annual_usd: float
    prod_recommended_annual_lyd: float
    assumptions: list[str]


class ProjectEstimationResult(BaseModel):
    evidence_kind: EvidenceKind = EvidenceKind.PREDICTED
    team: TeamEstimationSection
    staging_server: ServerCapacityEstimate
    production_server: ServerCapacityEstimate
    money: MoneyEstimationSection


def build_project_estimation(req: ProjectEstimationRequest) -> ProjectEstimationResult:
    rate = req.exchange_rate_lyd_per_usd
    complexity = 1 + (1 if req.service_count >= 5 else 0) + (1 if req.compliance_strict else 0)

    be_likely = max(1, math.ceil(req.service_count / 3))
    fe_likely = 1 if req.expected_daily_active_users < 50_000 else 2
    qa_devops_likely = 1 if complexity <= 2 else 2
    sec_likely = 1 if req.compliance_strict else 0

    roles = [
        TeamRoleEstimate(
            role="Backend / API Engineer",
            min_people=1,
            likely_people=be_likely,
            max_people=be_likely + 1,
            rationale=f"Covers {req.service_count} service(s) + DB schema/migrations.",
        ),
        TeamRoleEstimate(
            role="Frontend / UX Engineer",
            min_people=1,
            likely_people=fe_likely,
            max_people=fe_likely + 1,
            rationale="Bilingual EN/AR RTL UI + accessibility & visual polish.",
        ),
        TeamRoleEstimate(
            role="QA / DevOps / Minimal-Cost SRE",
            min_people=1,
            likely_people=qa_devops_likely,
            max_people=qa_devops_likely + 1,
            rationale="CI pipelines, container hardening, backup drills, and VPS tuning.",
        ),
        TeamRoleEstimate(
            role="Security / Compliance Engineer",
            min_people=sec_likely,
            likely_people=sec_likely,
            max_people=1,
            rationale=(
                "Required for NISSA/CBL/regulated workloads."
                if req.compliance_strict
                else "Part-time review via FaultLab automated gates."
            ),
        ),
    ]

    t_min = sum(r.min_people for r in roles)
    t_likely = sum(r.likely_people for r in roles)
    t_max = sum(r.max_people for r in roles)
    weeks_min = max(2, req.service_count * 2)
    weeks_max = weeks_min * 2 + (4 if req.compliance_strict else 2)

    prod_vcpu = (
        1
        if req.peak_rps <= 40
        else (2 if req.peak_rps <= 150 else (4 if req.peak_rps <= 500 else 8))
    )
    prod_ram = round(max(1.0, prod_vcpu * 2.0 + (1.0 if req.has_database else 0.0)), 1)
    prod_ssd = 40 if prod_ram <= 4 else (80 if prod_ram <= 8 else 160)
    prod_bw_tb = round(max(1.0, (req.expected_daily_active_users * 0.002) / 30.0), 2)

    budget_usd = 4.5 if prod_vcpu == 1 else (9.0 if prod_vcpu == 2 else 18.0)
    rec_usd = round(budget_usd * (1.8 if req.has_database else 1.4), 2)
    # Free tier GitHub Actions gives 2,000 min/mo -> $0.00 for <= 200 runs/mo
    ci_usd = 0.0 if req.ci_runs_per_month <= 200 else round((req.ci_runs_per_month - 200) * 0.08, 2)

    return ProjectEstimationResult(
        team=TeamEstimationSection(
            total_min=t_min,
            total_likely=t_likely,
            total_max=t_max,
            estimated_delivery_weeks_range=f"{weeks_min}-{weeks_max} weeks",
            roles=roles,
            assumptions=[
                f"Assumes {req.service_count} deployable service(s) with automated FaultLab CI "
                "gates.",
                "Ranges reflect min (experienced full-stack vibe-coding duo) to max (dedicated "
                "per-discipline).",
                "Compliance overhead included only when compliance_strict=true.",
            ],
        ),
        staging_server=ServerCapacityEstimate(
            tier_name="Minimal Staging / Dev VPS",
            vcpu=1,
            ram_gb=1.0 if not req.has_database else 2.0,
            nvme_ssd_gb=20,
            monthly_bandwidth_tb=1.0,
            headroom_rps=max(10.0, round(req.peak_rps * 0.35, 1)),
            recommended_topology="Single minimal Linux VPS with Docker Compose + Caddy TLS",
        ),
        production_server=ServerCapacityEstimate(
            tier_name="Production Minimal-Cost VPS",
            vcpu=prod_vcpu,
            ram_gb=prod_ram,
            nvme_ssd_gb=prod_ssd,
            monthly_bandwidth_tb=prod_bw_tb,
            headroom_rps=round(req.peak_rps * 2.5, 1),
            recommended_topology=(
                "Single hardened VPS + automated R2/B2 backups"
                if prod_vcpu <= 2
                else "2x App VPS behind reverse-proxy LB + dedicated PostgreSQL/Redis"
            ),
        ),
        money=MoneyEstimationSection(
            exchange_rate_lyd_per_usd=rate,
            qa_test_run_local_usd=0.0,
            qa_test_run_local_lyd=0.0,
            ci_monthly_run_cost_usd=ci_usd,
            ci_monthly_run_cost_lyd=round(ci_usd * rate, 2),
            prod_budget_monthly_usd=budget_usd,
            prod_budget_monthly_lyd=round(budget_usd * rate, 2),
            prod_recommended_monthly_usd=rec_usd,
            prod_recommended_monthly_lyd=round(rec_usd * rate, 2),
            prod_recommended_annual_usd=round(rec_usd * 12, 2),
            prod_recommended_annual_lyd=round(rec_usd * 12 * rate, 2),
            assumptions=[
                "Local FaultLab QA/Security/Emulator runs cost $0.00 (zero paid APIs, zero cloud "
                "accounts).",
                f"CI run cost assumes {req.ci_runs_per_month} runs/mo (GitHub Actions free tier "
                "covers <=200 runs/mo).",
                f"LYD figures converted at {rate:.2f} LYD/USD; verify current bank/market rate "
                "before procurement.",
            ],
        ),
    )
