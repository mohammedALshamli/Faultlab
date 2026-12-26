"""Comprehensive Tests for FaultLab Gap-Closure Items (Items 1-6, 8-15, 17).

Item 7 (AWS/Floci emulators) is verified in `test_cloud_emulators.py` + `tests/live_emulators/`.
Item 10 (Guided vs Expert Mode) is verified in `tests/e2e/`.
Item 16 (Runner Capability Contracts) is verified in Rust `apps/runner` + `apps/api` tests.
"""

from __future__ import annotations

import base64
import io
import sys
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from faultlab_engines.app import app
from faultlab_engines.models import (
    AssuranceReportRequest,
    EvidenceKind,
    Finding,
    IntakeRunRecord,
    ReportScreenshot,
    ResourceUsage,
    RetestState,
    Severity,
    StackProfile,
)
from faultlab_engines.reports import build_assurance_report, render_report_html, render_report_pdf

client = TestClient(app)


def test_item1_and_item8_ui_ux_not_look_ai_with_real_playwright_screenshots_in_report() -> None:
    gif_b64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
    ai_slop_html = f"""<!DOCTYPE html>
    <html lang="en">
      <head>
        <style>
          body {{
            background: linear-gradient(135deg, #8b5cf6, #ec4899);
            color: white;
            font-family: Inter, sans-serif;
          }}
          .card {{ background: linear-gradient(90deg, purple, fuchsia); }}
        </style>
      </head>
      <body>
        <h1>🚀 Supercharge Your Workflow</h1>
        <h2>✨ Unleash the Power of AI</h2>
        <div class="card">
          <img src="data:image/gif;base64,{gif_b64}" /><button></button>
        </div>
      </body>
    </html>
    """
    resp = client.post(
        "/v1/ui-ux/audit",
        json={
            "html_content": ai_slop_html,
            "locale": "ar",
            "check_rtl": True,
            "capture_screenshots": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["target_rewritten"] is False
    assert data["ai_slop_score"] >= 50
    f_ids = {f["id"] for f in data["findings"]}
    assert "FL-UIUX-AI-GRADIENT" in f_ids
    assert "FL-UIUX-AI-COPY-EMOJI" in f_ids
    assert "FL-UIUX-A11Y-GAPS" in f_ids
    assert "FL-UIUX-RTL-LAYOUT" in f_ids
    assert len(data["screenshots"]) >= 1
    assert data["screenshots"][0]["data_uri"].startswith("data:image/png;base64,")

    # Item 8: Real Playwright screenshot embedded directly into EN/AR Assurance Report HTML & PDF
    run = IntakeRunRecord(
        id="run_uiux_shots",
        repo_url="https://github.com/mohammedALshamli/Faultlab",
        branch="main",
        status="completed",
        stack=StackProfile(
            languages=["TypeScript"],
            has_dockerfile=True,
            has_ci=True,
            lowest_cost_tier="1 vCPU / 512 MB VPS",
            estimated_monthly_usd=4.0,
        ),
        findings=[Finding(**f) for f in data["findings"]],
        resource_usage=ResourceUsage(
            cpu_ms=5, ram_peak_mb=4.0, duration_ms=10, estimated_cost_usd=0.0
        ),
        screenshots=[ReportScreenshot(**s) for s in data["screenshots"]],
        created_at="2026-12-25T20:00:00Z",
    )
    rep_ar = build_assurance_report(AssuranceReportRequest(run=run, locale="ar"))
    html_ar = render_report_html(rep_ar)
    assert "data:image/png;base64," in html_ar
    assert "القسم 4:" in html_ar
    assert "القسم 5:" in html_ar
    pdf_bytes, renderer = render_report_pdf(AssuranceReportRequest(run=run, locale="ar"))
    assert pdf_bytes.startswith(b"%PDF-") and len(pdf_bytes) > 5000
    if sys.platform != "win32":
        assert renderer == "weasyprint"


def test_item2_db_query_testing_sqlite_full_scan_retest_n_plus_one_and_postgres() -> None:
    resp = client.post(
        "/v1/db/query-test",
        json={
            "engine": "sqlite",
            "queries": [
                "SELECT * FROM orders WHERE customer_email = 'user2500@example.com'",
            ],
            "query_log": [f"SELECT * FROM line_items WHERE order_id = {i}" for i in range(1, 12)],
            "slow_threshold_ms": 0.1,
            "auto_retest_fixes": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["full_scans_found"] == 1
    assert len(data["n_plus_one_patterns"]) == 1
    m = data["measurements"][0]
    assert m["full_table_scan"] is True
    assert "CREATE INDEX" in m["suggested_index_sql"]
    assert m["retest_state"] == "PASSED_RETEST"
    assert m["retest_duration_ms"] is not None

    # Also verify PostgreSQL EXPLAIN ANALYZE JSON path
    pg = client.post(
        "/v1/db/query-test",
        json={
            "engine": "postgres_explain",
            "postgres_explain_json": [
                {
                    "Plan": {
                        "Node Type": "Seq Scan",
                        "Relation Name": "invoices",
                        "Actual Rows": 42000,
                    },
                    "Execution Time": 48.5,
                }
            ],
            "slow_threshold_ms": 10.0,
        },
    ).json()
    assert pg["full_scans_found"] == 1
    assert pg["findings"][0]["id"] == "FL-DB-PG-SCAN-01"


def test_item3_doc_generator_bilingual_artifacts_never_overwrite_target(tmp_path: Path) -> None:
    sample_py = tmp_path / "server.py"
    sample_py.write_text(
        '@app.get("/api/orders")\ndef list_orders(): return []\n', encoding="utf-8"
    )
    before_files = set(p.name for p in tmp_path.iterdir())

    resp = client.post(
        "/v1/docs/generate",
        json={"repo_name": "orders-api", "target_path": str(tmp_path)},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["target_modified"] is False
    assert "GET /api/orders" in data["detected_routes"]
    assert len(data["artifacts"]) == 8  # 4 docs x 2 locales (EN + AR)
    kinds = {(a["kind"], a["locale"]) for a in data["artifacts"]}
    assert kinds == {
        ("readme", "en"),
        ("readme", "ar"),
        ("architecture", "en"),
        ("architecture", "ar"),
        ("api", "en"),
        ("api", "ar"),
        ("runbook", "en"),
        ("runbook", "ar"),
    }
    # Confirm zero files written to target repo
    assert set(p.name for p in tmp_path.iterdir()) == before_files


def test_item4_dev_vs_main_branch_workflow_and_promotion_gate() -> None:
    base_stack = StackProfile(
        languages=["Python"],
        has_dockerfile=True,
        has_ci=True,
        lowest_cost_tier="1 vCPU / 512 MB VPS",
        estimated_monthly_usd=4.5,
    )
    main_run = IntakeRunRecord(
        id="run_main",
        repo_url="https://github.com/example/app",
        branch="main",
        status="completed",
        stack=base_stack,
        findings=[],
        resource_usage=ResourceUsage(
            cpu_ms=2, ram_peak_mb=2.0, duration_ms=5, estimated_cost_usd=0.0
        ),
        created_at="2026-12-25T20:00:00Z",
    )
    dev_regressed = main_run.model_copy(
        update={
            "id": "run_dev_bad",
            "branch": "dev",
            "findings": [
                Finding(
                    id="FL-SEC-NEW-CRITICAL",
                    domain="SECURITY",
                    severity=Severity.CRITICAL,
                    evidence_kind=EvidenceKind.MEASURED,
                    measured_evidence="Hardcoded AWS secret detected on dev branch",
                    fix_en="Remove secret",
                    fix_ar="أزل السر",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            ],
        }
    )

    blocked = client.post(
        "/v1/branches/compare-gate",
        json={"dev_run": dev_regressed.model_dump(), "main_run": main_run.model_dump()},
    ).json()
    assert blocked["gate_decision"] == "BLOCK_PROMOTION"
    assert "FL-SEC-NEW-CRITICAL" in blocked["new_critical_or_high"]

    approved = client.post(
        "/v1/branches/compare-gate",
        json={
            "dev_run": main_run.model_copy(
                update={"id": "run_dev_ok", "branch": "dev"}
            ).model_dump(),
            "main_run": main_run.model_dump(),
        },
    ).json()
    assert approved["gate_decision"] == "APPROVE_PROMOTION"


def test_item5_kubernetes_manifests_helm_limits_probes_rbac_netpol_and_sizing() -> None:
    k8s_yaml = """
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web-api
spec:
  replicas: 2
  template:
    spec:
      containers:
        - name: api
          image: myapp:latest
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: overly-broad
rules:
  - apiGroups: ["*"]
    resources: ["*"]
    verbs: ["*"]
"""
    resp = client.post(
        "/v1/k8s/test",
        json={
            "manifests_yaml": k8s_yaml,
            "helm_values_yaml": "replicaCount: 2\n",
            "local_cluster_driver": "k3d",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["manifests_parsed"] == 2
    assert data["helm_values_parsed"] is True
    assert data["has_network_policy"] is False
    ids = {f["id"] for f in data["findings"]}
    assert any("NO-LIMITS" in i for i in ids)
    assert any("NO-PROBES" in i for i in ids)
    assert any("RBAC-WILDCARD" in i for i in ids)
    assert "FL-K8S-MISSING-NETPOL" in ids
    assert data["predicted_sizing"]["evidence_kind"] == "PREDICTED"
    assert any(
        "k3d cluster create" in c for c in data["predicted_sizing"]["local_cluster_commands"]
    )


def test_item6_custom_vps_config_bundle_linux_windows_and_local_server() -> None:
    for target_os, expected_file in [
        ("linux", "firewall-ufw.sh"),
        ("windows", "firewall.ps1"),
        ("local_server", "backup-cron.txt"),
    ]:
        resp = client.post(
            "/v1/vps/config-bundle",
            json={
                "app_name": "shop-api",
                "domain": "shop.example.ly",
                "target_os": target_os,
                "reverse_proxy": "caddy",
                "include_postgres": True,
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        names = {f["filename"] for f in data["files"]}
        assert "docker-compose.prod.yml" in names
        assert "Caddyfile" in names
        assert expected_file in names
        if target_os == "local_server":
            assert data["estimated_vps_monthly_usd"] == 0.0


def test_item9_project_estimation_team_server_and_run_vs_prod_usd_lyd() -> None:
    resp = client.post(
        "/v1/estimation/project",
        json={
            "service_count": 4,
            "expected_daily_active_users": 5000,
            "peak_rps": 60.0,
            "has_database": True,
            "compliance_strict": True,
            "exchange_rate_lyd_per_usd": 4.85,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["evidence_kind"] == "PREDICTED"
    assert data["team"]["total_min"] <= data["team"]["total_likely"] <= data["team"]["total_max"]
    assert len(data["team"]["assumptions"]) >= 2
    assert data["production_server"]["vcpu"] >= 2
    assert data["money"]["qa_test_run_local_usd"] == 0.0
    assert data["money"]["prod_recommended_monthly_usd"] > 0.0
    assert data["money"]["prod_recommended_monthly_lyd"] == pytest.approx(
        data["money"]["prod_recommended_monthly_usd"] * 4.85, abs=0.05
    )


def test_item11_zip_upload_intake_and_zip_slip_blocking() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("Dockerfile", 'FROM node:latest\nWORKDIR /app\nCMD ["node", "index.js"]\n')
        zf.writestr("package.json", '{"name":"demo","dependencies":{"lodash":"4.17.15"}}')
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    resp = client.post(
        "/v1/analysis/intake-zip",
        json={"filename": "demo-app.zip", "zip_base64": b64},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["stack"]["source_mode"] == "zip_upload"
    assert data["stack"]["has_dockerfile"] is True
    assert len(data["findings"]) >= 1

    # Verify zip-slip traversal is strictly rejected
    bad_buf = io.BytesIO()
    with zipfile.ZipFile(bad_buf, "w") as zf:
        zf.writestr("../../etc/passwd", "root:x:0:0")
    bad_resp = client.post(
        "/v1/analysis/intake-zip",
        json={
            "filename": "evil.zip",
            "zip_base64": base64.b64encode(bad_buf.getvalue()).decode("ascii"),
        },
    )
    assert bad_resp.status_code == 400
    assert "Zip-slip" in bad_resp.text


def test_item12_terraform_ansible_plan_policy_drift_and_rollback() -> None:
    resp = client.post(
        "/v1/iac/plan-review",
        json={
            "environment": "staging",
            "terraform_hcl": (
                'resource "aws_security_group" "sg" {\n'
                '  ingress { from_port = 22 cidr_blocks = ["0.0.0.0/0"] }\n'
                "  encrypted = false\n"
                "}"
            ),
            "ansible_playbook_yaml": "- hosts: all\n  become: true\n  tasks:\n    - name: Run "
            "db script\n      shell: echo $DB_PASSWORD\n",
            "desired_state": {"vps.app": {"ram_mb": "1024"}},
            "observed_state": {"vps.app": {"ram_mb": "512"}},
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["policy_passed"] is False
    assert data["drift_detected"] is True
    assert len(data["rollback_notes_en"]) >= 2
    assert len(data["rollback_notes_ar"]) >= 2
    ids = {f["id"] for f in data["findings"]}
    assert "FL-IAC-TF-OPEN-ADMIN-PORT" in ids
    assert "FL-IAC-ANSIBLE-NON-IDEMPOTENT" in ids
    assert "FL-IAC-STATE-DRIFT" in ids


def test_item13_alibaba_cloud_alicloud_ack_common_provider_and_visible_gaps() -> None:
    providers = client.get("/v1/cloud/providers").json()
    ids = {p["provider_id"] for p in providers}
    assert {"aws", "azure", "gcp", "oci", "alibaba"}.issubset(ids)

    plan = client.post(
        "/v1/cloud/providers/plan",
        json={"provider_id": "alibaba", "cluster_name": "faultlab-ack", "region": "me-east-1"},
    ).json()
    assert plan["provider"]["terraform_provider_source"] == "aliyun/alicloud"
    assert plan["provider"]["local_emulation_supported"] is False
    assert "alicloud_cs_managed_kubernetes" in plan["terraform_hcl"]
    assert plan["paid_step_executed"] is False
    assert any("GAP-ALICLOUD-01" in g for g in plan["visible_gaps"])


def test_item14_benchmark_library_online_boutique_and_otel_demo_profiles() -> None:
    benches = client.get("/v1/benchmarks").json()
    ids = {b["id"] for b in benches}
    assert {"online-boutique", "opentelemetry-demo"}.issubset(ids)

    for wid in ("online-boutique", "opentelemetry-demo"):
        for prof in ("smoke", "load", "failure"):
            resp = client.get(f"/v1/benchmarks/{wid}/profile/{prof}")
            assert resp.status_code == 200
            d = resp.json()
            assert len(d["target_services"]) >= 10
            assert len(d["assertions_or_steps"]) >= 2
            if prof == "load":
                assert "k6/http" in d["k6_script"]
            if prof == "failure":
                assert len(d["fault_scenarios"]) >= 1


def test_item15_linux_hardening_cis_falco_and_vault_checks() -> None:
    resp = client.post(
        "/v1/security/linux-hardening",
        json={
            "sshd_config": "PermitRootLogin yes\nPasswordAuthentication yes\nMaxAuthTries 10\n",
            "sysctl_conf": "net.ipv4.ip_forward = 1\nkernel.randomize_va_space = 0\n",
            "falco_events": [
                {
                    "rule": "Terminal shell in container",
                    "priority": "CRITICAL",
                    "output": "Shell spawned in container web-1",
                }
            ],
            "vault_policy_hcl": 'path "*" { capabilities = ["sudo", "create"] }',
            "vault_config": {
                "max_lease_ttl_hours": 720,
                "dynamic_db_rotation": False,
                "audit_device_enabled": False,
            },
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["cis_controls_checked"] == 5
    assert data["cis_score_pct"] == 0.0
    assert data["falco_alerts_flagged"] == 1
    assert data["vault_rotation_compliant"] is False
    ids = {f["id"] for f in data["findings"]}
    assert "FL-CIS-5.2.8-ROOT-SSH" in ids
    assert "FL-FALCO-RUNTIME-01" in ids
    assert "FL-VAULT-WILDCARD-POLICY" in ids
    assert "FL-VAULT-ROTATION-TTL" in ids


def test_item17_real_ast_mutation_testing_and_docker_swarm_multi_node() -> None:
    mut = client.post(
        "/v1/qa/mutation-test",
        json={
            "module_name": "pricing.py",
            "source_code": "def discount(price: int, vip: bool) -> int:\n    if vip and price "
            "> 100:\n        return price - 10\n    return price\n",
            "test_code": "from pricing import discount\ndef test_basic():\n    assert discount(200,"
            " True) == 190\n",
            "min_mutation_score_pct": 85.0,
        },
    )
    assert mut.status_code == 200
    mdata = mut.json()
    assert mdata["baseline_passed"] is True
    assert mdata["total_mutants"] >= 2
    assert mdata["killed"] >= 1
    assert (
        mdata["survived"] >= 1
    )  # boundary `price > 100` -> `price >= 100` survives without boundary test!
    assert any(f["id"] == "FL-MUT-LOW-SCORE" for f in mdata["findings"])

    swarm = client.post(
        "/v1/deploy/swarm-validate",
        json={
            "manager_nodes": 2,
            "worker_nodes": 2,
            "stack_yaml": """
version: "3.8"
services:
  api:
    image: faultlab-api:1.0.0
    deploy:
      replicas: 1
networks:
  appnet:
    driver: overlay
""",
        },
    )
    assert swarm.status_code == 200
    sdata = swarm.json()
    assert sdata["quorum_valid"] is False
    assert sdata["encrypted_overlay_detected"] is False
    sids = {f["id"] for f in sdata["findings"]}
    assert "FL-SWARM-EVEN-MANAGERS" in sids
    assert "FL-SWARM-UNENCRYPTED-OVERLAY" in sids
    assert "FL-SWARM-NO-ROLLBACK-API" in sids
