"""Day 1 Core Path real tests: Git pinned intake, Security, QA flaky/metering, Docker/CI, PDF."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from faultlab_engines.app import app
from faultlab_engines.docker_ci import validate_docker_and_ci
from faultlab_engines.models import (
    AssuranceReportRequest,
    DesignVerdict,
    DockerValidationRequest,
    EvidenceKind,
    IntakeRequest,
    IntakeRunRecord,
    QaRunRequest,
    SecurityScanRequest,
)
from faultlab_engines.qa import run_qa_suite
from faultlab_engines.reports import build_assurance_report, render_report_html, render_report_pdf
from faultlab_engines.security import run_security_scan


def _git(cwd: Path, *args: str) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=True,
    )
    return proc.stdout.strip()


def test_item3_github_intake_clones_pinned_commit_and_detects_full_stack(tmp_path: Path) -> None:
    repo = tmp_path / "sample_repo"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    _git(repo, "config", "user.email", "test@faultlab.dev")
    _git(repo, "config", "user.name", "FaultLab Test")

    (repo / "package.json").write_text(
        '{"name":"demo","dependencies":{"react":"19.1.0","lodash":"4.17.15"}}',
        encoding="utf-8",
    )
    (repo / "requirements.txt").write_text(
        "fastapi==0.115.0\npsycopg==3.2.0\nrequests==2.31.0\n",
        encoding="utf-8",
    )
    (repo / "Dockerfile").write_text(
        "FROM node:latest\nCMD ['node','index.js']\n",
        encoding="utf-8",
    )
    (repo / "docker-compose.yml").write_text(
        "services:\n  db:\n    image: postgres:16-alpine\n",
        encoding="utf-8",
    )
    (repo / "main.tf").write_text(
        'resource "aws_security_group" "sg" {\n'
        '  ingress { from_port = 22 to_port = 22 cidr_blocks = ["0.0.0.0/0"] }\n'
        "}\n",
        encoding="utf-8",
    )
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "initial commit with vulnerable manifests")
    sha1 = _git(repo, "rev-parse", "HEAD")

    # Add second commit removing Dockerfile to prove pinning to sha1 works
    (repo / "Dockerfile").unlink()
    _git(repo, "add", "-A")
    _git(repo, "commit", "-m", "second commit removes dockerfile")
    sha2 = _git(repo, "rev-parse", "HEAD")
    assert sha1 != sha2

    client = TestClient(app)
    resp = client.post(
        "/v1/analysis/intake",
        json=IntakeRequest(
            repo_url=str(repo),
            branch="main",
            commit_sha=sha1,
            clone_repo=True,
            run_security=True,
        ).model_dump(),
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["stack"]["commit_sha"] == sha1
    assert data["stack"]["source_mode"] == "git_clone_pinned"
    assert "Node.js" in data["stack"]["languages"]
    assert "Python" in data["stack"]["languages"]
    assert "PostgreSQL" in data["stack"]["databases"]
    assert data["stack"]["has_dockerfile"] is True
    assert data["stack"]["has_docker_compose"] is True
    assert data["stack"]["has_terraform"] is True
    assert data["sbom"]["bom_format"] == "CycloneDX"
    assert data["sbom"]["component_count"] >= 4
    finding_ids = {f["id"] for f in data["findings"]}
    assert "FL-DOCKER-ROOT-USER" in finding_ids
    assert "FL-CVE-CVE-2021-23337" in finding_ids
    assert "CKV_AWS_24" in finding_ids
    assert len(data["timeline"]) >= 3


def test_item4_security_engine_secrets_cves_terraform_and_sbom() -> None:
    fake_aws = "AKIA" + "IOSFODNN7EXAMPLE"
    res = run_security_scan(
        SecurityScanRequest(
            files={
                "app/config.py": f'AWS_KEY = "{fake_aws}"\nDB = "postgres://admin:SuperSecret99@db:5432/app"\n',
                "package.json": '{"dependencies":{"lodash":"4.17.15","express":"4.18.2"}}',
                "requirements.txt": "requests==2.31.0\ncryptography==41.0.0\n",
                "infra/main.tf": (
                    'resource "aws_db_instance" "db" {\n'
                    "  publicly_accessible = true\n"
                    "  storage_encrypted = false\n"
                    "}\n"
                ),
            }
        )
    )
    assert res.secrets_found >= 2
    assert res.cves_found >= 4
    assert res.iac_issues_found >= 2
    assert res.sbom.bom_format == "CycloneDX"
    assert res.sbom.spec_version == "1.5"
    assert res.sbom.component_count == 4

    # Verify secrets are redacted in measured_evidence (never leaked raw)
    for f in res.findings:
        assert fake_aws not in f.measured_evidence
        assert f.fix_en and f.fix_ar
        assert f.retest_state == "NOT_RETESTED"

    ids = {f.id for f in res.findings}
    assert "FL-CVE-CVE-2021-23337" in ids
    assert "FL-CVE-CVE-2023-50782" in ids
    assert "CKV_AWS_17" in ids
    assert "CKV_AWS_16" in ids


def test_item5_qa_engine_measures_per_test_resources_and_detects_flaky(tmp_path: Path) -> None:
    suite = tmp_path / "suite"
    suite.mkdir()
    marker = suite / "flaky_attempt.flag"
    (suite / "test_sample.py").write_text(
        "from pathlib import Path\n"
        f"MARKER = Path({str(marker)!r})\n\n"
        "def test_fast_pass():\n"
        "    data = [i * i for i in range(1000)]\n"
        "    assert len(data) == 1000\n\n"
        "def test_genuinely_flaky():\n"
        "    if not MARKER.exists():\n"
        "        MARKER.write_text('attempt1', encoding='utf-8')\n"
        "        assert False, 'transient failure on first run'\n"
        "    assert True\n\n"
        "def test_consistent_failure():\n"
        "    assert 1 == 2\n",
        encoding="utf-8",
    )

    result = run_qa_suite(QaRunRequest(target_path=str(suite), reruns=2, prefer_container=False))
    assert result.total_tests == 3
    assert result.passed == 1
    assert result.flaky_count == 1
    assert result.failed == 1

    by_name = {m.node_id.split("::")[-1]: m for m in result.per_test}
    assert by_name["test_fast_pass"].outcome == "passed"
    assert by_name["test_fast_pass"].duration_ms >= 1
    assert by_name["test_fast_pass"].ram_peak_mb > 0.0

    assert by_name["test_genuinely_flaky"].outcome == "flaky"
    assert by_name["test_genuinely_flaky"].rerun_outcomes == ["failed", "passed"]
    assert by_name["test_consistent_failure"].outcome == "failed"

    finding_domains = {f.domain for f in result.findings}
    assert "QA_RELIABILITY" in finding_domains
    assert "QA_EXECUTION" in finding_domains
    assert all(f.evidence_kind == EvidenceKind.MEASURED for f in result.findings)


def test_item6_docker_validation_static_and_honest_live_probe(tmp_path: Path) -> None:
    (tmp_path / "Dockerfile").write_text(
        'FROM python:3.12-slim\nCMD ["python", "-m", "http.server", "8080"]\n',
        encoding="utf-8",
    )
    res = validate_docker_and_ci(
        DockerValidationRequest(
            context_path=str(tmp_path),
            execute_live_build=False,
        )
    )
    assert res.metrics.executed_live is False
    assert res.metrics.reason == "static_validation_only"
    assert res.resource_usage.duration_ms >= 1


def test_item7_bilingual_en_ar_pdf_report_with_measured_vs_predicted_and_verdict() -> None:
    client = TestClient(app)
    intake = client.post(
        "/v1/analysis/intake",
        json={
            "repo_url": "https://github.com/mohammedALshamli/Faultlab",
            "branch": "main",
            "dockerfile_content": "FROM node:latest\nCMD ['node', 'app.js']\n",
            "ci_workflow_content": "",
            "extra_files": {"package.json": '{"dependencies":{"lodash":"4.17.15"}}'},
        },
    ).json()

    run_record = IntakeRunRecord(
        id="run_0001",
        repo_url="https://github.com/mohammedALshamli/Faultlab",
        branch="main",
        status="completed",
        stack=intake["stack"],
        findings=intake["findings"],
        resource_usage=intake["resource_usage"],
        sbom=intake["sbom"],
        timeline=intake["timeline"],
        created_at="2026-12-25T17:00:00Z",
    )

    en_report = build_assurance_report(AssuranceReportRequest(run=run_record, locale="en"))
    ar_report = build_assurance_report(AssuranceReportRequest(run=run_record, locale="ar"))

    assert en_report.design_verdict in {
        DesignVerdict.BLOCKED_CRITICAL_RISK,
        DesignVerdict.CONDITIONAL_WITH_FIXES,
    }
    assert len(en_report.measured_findings) >= 2
    assert len(en_report.predicted_findings) >= 1
    assert en_report.monthly_cost_lyd == round(en_report.monthly_cost_usd * 4.85, 2)

    ar_html = render_report_html(ar_report)
    assert 'dir="rtl"' in ar_html
    assert 'lang="ar"' in ar_html
    assert "القسم 1:" in ar_html
    assert "القسم 2:" in ar_html

    pdf_en, renderer_en = render_report_pdf(AssuranceReportRequest(run=run_record, locale="en"))
    pdf_ar, renderer_ar = render_report_pdf(AssuranceReportRequest(run=run_record, locale="ar"))
    assert pdf_en.startswith(b"%PDF-") and len(pdf_en) > 1000
    assert pdf_ar.startswith(b"%PDF-") and len(pdf_ar) > 1000
    if sys.platform != "win32":
        assert renderer_en == "weasyprint"
        assert renderer_ar == "weasyprint"
