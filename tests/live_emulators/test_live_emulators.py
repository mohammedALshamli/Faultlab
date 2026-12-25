"""Live Docker Container Integration Tests for aws/aws-emulator & Floci (AWS/Azure/GCP/OCI).

Executed in GitHub Actions `cloud-emulators-live` job against REAL running emulator containers.
Zero cloud accounts, zero real credentials, zero paid steps ($0.00), telemetry OFF.
"""

from __future__ import annotations

import os

import pytest

from faultlab_engines.cloud_emulation import CloudEmulationRequest, run_cloud_emulation
from faultlab_engines.models import (
    AssuranceReportRequest,
    EvidenceKind,
    IntakeRunRecord,
    ResourceUsage,
    StackProfile,
)
from faultlab_engines.reports import build_assurance_report, render_report_pdf

AWS_EMU_URL = os.environ.get("FAULTLAB_AWS_EMULATOR_URL")
FLOCI_AWS_URL = os.environ.get("FAULTLAB_FLOCI_AWS_URL")
FLOCI_AZ_URL = os.environ.get("FAULTLAB_FLOCI_AZ_URL")
FLOCI_GCP_URL = os.environ.get("FAULTLAB_FLOCI_GCP_URL")


@pytest.mark.skipif(not AWS_EMU_URL, reason="Live official aws/aws-emulator URL not configured")
def test_live_official_aws_emulator_s3_dynamodb_lambda_and_report() -> None:
    run = run_cloud_emulation(
        CloudEmulationRequest(
            cloud="aws",
            emulator="aws-emulator",
            endpoint_url=AWS_EMU_URL,
            services=["s3", "lambda", "dynamodb"],
            telemetry_off=True,
            timeout_secs=12.0,
        )
    )
    assert run.live_emulator_reached is True
    assert run.evidence_kind == EvidenceKind.SIMULATED
    assert run.telemetry_disabled is True
    assert run.security_evidence_allowed is False
    # Verify S3 + DynamoDB + Lambda deployment checks ran against live official aws/aws-emulator
    by_op = {(c.service, c.operation): c for c in run.checks}
    details = {f"{c.service}.{c.operation}": f"{c.status} ({c.detail})" for c in run.checks}
    print("\nOFFICIAL AWS EMULATOR CHECKS:", details)
    assert by_op[("s3", "CreateBucket")].status == "passed", details
    assert by_op[("s3", "PutObject")].status == "passed", details
    assert by_op[("s3", "GetObject")].status == "passed", details
    assert by_op[("dynamodb", "CreateTable")].status == "passed", details
    assert by_op[("dynamodb", "PutItem")].status == "passed", details
    assert by_op[("dynamodb", "GetItem")].status == "passed", details
    assert by_op[("lambda", "CreateFunction")].status == "passed", details
    assert by_op[("lambda", "GetFunction")].status == "passed", details

    # Verify official fidelity scores appear in real WeasyPrint Assurance Report PDF
    record = IntakeRunRecord(
        id="run_live_aws_emu",
        repo_url="https://github.com/mohammedALshamli/Faultlab",
        branch="main",
        status="completed",
        stack=StackProfile(
            languages=["Python"],
            has_dockerfile=True,
            has_ci=True,
            lowest_cost_tier="1 vCPU / 512 MB Linux VPS",
            estimated_monthly_usd=4.0,
        ),
        findings=[],
        resource_usage=ResourceUsage(
            cpu_ms=5, ram_peak_mb=3.0, duration_ms=50, estimated_cost_usd=0.0
        ),
        emulation_runs=[run],
        created_at="2026-12-25T18:00:00Z",
    )
    report = build_assurance_report(AssuranceReportRequest(run=record, locale="ar"))
    assert len(report.emulation_runs) == 1
    assert {f.service for f in report.emulation_runs[0].fidelity_scores} == {
        "s3",
        "lambda",
        "dynamodb",
    }
    pdf, renderer = render_report_pdf(AssuranceReportRequest(run=record, locale="ar"))
    assert pdf.startswith(b"%PDF-") and renderer == "weasyprint"


@pytest.mark.skipif(not FLOCI_AWS_URL, reason="Live floci AWS URL not configured")
def test_live_floci_aws_s3_dynamodb_lambda() -> None:
    run = run_cloud_emulation(
        CloudEmulationRequest(
            cloud="aws",
            emulator="floci",
            endpoint_url=FLOCI_AWS_URL,
            services=["s3", "lambda", "dynamodb"],
            timeout_secs=12.0,
        )
    )
    assert run.live_emulator_reached is True
    assert run.evidence_kind == EvidenceKind.SIMULATED
    by_op = {(c.service, c.operation): c for c in run.checks}
    assert by_op[("s3", "GetObject")].status == "passed"
    assert by_op[("dynamodb", "GetItem")].status == "passed"


@pytest.mark.skipif(not FLOCI_AZ_URL, reason="Live floci-az URL not configured")
def test_live_floci_azure_blob_fixture() -> None:
    run = run_cloud_emulation(
        CloudEmulationRequest(
            cloud="azure",
            emulator="floci-az",
            endpoint_url=FLOCI_AZ_URL,
            services=["storage-blob", "key-vault", "cosmos-db"],
            timeout_secs=12.0,
        )
    )
    assert run.live_emulator_reached is True
    assert run.evidence_kind == EvidenceKind.SIMULATED
    assert run.security_evidence_allowed is False
    passed = [c for c in run.checks if c.status == "passed"]
    assert len(passed) >= 2


@pytest.mark.skipif(not FLOCI_GCP_URL, reason="Live floci-gcp URL not configured")
def test_live_floci_gcp_gcs_and_pubsub_fixture() -> None:
    run = run_cloud_emulation(
        CloudEmulationRequest(
            cloud="gcp",
            emulator="floci-gcp",
            endpoint_url=FLOCI_GCP_URL,
            services=["storage", "pubsub", "firestore"],
            timeout_secs=12.0,
        )
    )
    assert run.live_emulator_reached is True
    assert run.evidence_kind == EvidenceKind.SIMULATED
    assert run.security_evidence_allowed is False
    by_op = {(c.service, c.operation): c for c in run.checks}
    assert by_op[("storage", "objects.get")].status == "passed"
    assert by_op[("pubsub", "projects.topics.create")].status == "passed"
