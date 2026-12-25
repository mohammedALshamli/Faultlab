"""Day 2 Real Module Tests: Items 9 through 16 (zero mocks presented as real)."""

from __future__ import annotations

import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from fastapi.testclient import TestClient

from faultlab_engines.app import app

client = TestClient(app)


class _OkHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        body = b'{"status":"ok","service":"target"}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args: object) -> None:
        return


def test_item9_load_ramp_timing_waterfall_recovery_and_scale_lab() -> None:
    server = HTTPServer(("127.0.0.1", 0), _OkHandler)
    port = server.server_address[1]
    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        url = f"http://127.0.0.1:{port}/health"

        # 1. Real HTTP ramp + k6 script generation
        ramp = client.post(
            "/v1/load/ramp",
            json={"target_url": url, "stages": [2, 4], "requests_per_stage": 6},
        )
        assert ramp.status_code == 200, ramp.text
        rdata = ramp.json()
        assert rdata["evidence_kind"] == "MEASURED"
        assert "k6/http" in rdata["k6_script"]
        assert len(rdata["stages"]) == 2
        assert rdata["stages"][0]["succeeded"] == 6
        assert rdata["peak_rps"] > 0

        # 2. Real socket-level Request Timing Waterfall
        wf = client.post("/v1/load/waterfall", json={"target_url": url})
        assert wf.status_code == 200, wf.text
        wdata = wf.json()
        assert wdata["status_code"] == 200
        assert wdata["bytes_received"] > 10
        assert wdata["total_ms"] >= 0
        assert wdata["evidence_kind"] == "MEASURED"
    finally:
        server.shutdown()
        server.server_close()

    # 3. Real process-kill recovery drill
    rec = client.post("/v1/load/recovery", json={"sandbox_recovery_drill": True})
    assert rec.status_code == 200, rec.text
    rec_data = rec.json()
    assert rec_data["pre_kill_ok"] is True
    assert rec_data["post_kill_recovered"] is True
    assert rec_data["recovery_ms"] >= 1
    assert rec_data["evidence_kind"] == "MEASURED"

    # 4. Scale Lab 4-stage progression (explicitly PREDICTED)
    scale = client.post(
        "/v1/scale/simulate",
        json={"baseline_latency_ms": 25.0, "baseline_cpu_ms_per_req": 5.0, "baseline_ram_mb": 160},
    )
    assert scale.status_code == 200
    sdata = scale.json()
    assert sdata["evidence_kind"] == "PREDICTED"
    assert len(sdata["stages"]) == 4
    assert sdata["stages"][3]["break_point_rps"] > sdata["stages"][0]["break_point_rps"]


def test_item10_observability_compose_prometheus_loki_grafana_files_valid() -> None:
    obs_dir = Path(__file__).resolve().parents[2] / "deploy" / "observability"
    compose = (obs_dir / "docker-compose.observability.yml").read_text(encoding="utf-8")
    prom = (obs_dir / "prometheus.yml").read_text(encoding="utf-8")
    loki = (obs_dir / "loki-config.yml").read_text(encoding="utf-8")
    ds = (obs_dir / "grafana" / "provisioning" / "datasources" / "datasources.yml").read_text(
        encoding="utf-8"
    )
    dash = json.loads(
        (obs_dir / "grafana" / "dashboards" / "faultlab-overview.json").read_text(encoding="utf-8")
    )

    assert "prom/prometheus:" in compose
    assert "grafana/loki:" in compose
    assert "grafana/grafana:" in compose
    assert "api:4000" in prom
    assert "schema: v13" in loki
    assert "http://prometheus:9090" in ds and "http://loki:3100" in ds
    assert dash["uid"] == "faultlab-overview"
    assert len(dash["panels"]) >= 4


def test_item11_vps_sizing_usd_lyd_waste_and_ci_cost_gate() -> None:
    res = client.post(
        "/v1/cost/vps-sizing",
        json={
            "measured_ram_mb": 150.0,
            "measured_cpu_ms_per_req": 4.0,
            "peak_rps": 30.0,
            "monthly_requests": 4_000_000,
            "current_vcpu": 4,
            "current_ram_mb": 4096.0,
            "current_monthly_usd": 24.0,
            "image_size_mb": 650.0,
            "exchange_rate_lyd_per_usd": 4.85,
        },
    )
    assert res.status_code == 200, res.text
    data = res.json()
    assert [t["tier"] for t in data["tiers"]] == ["Budget", "Recommended", "Growth"]
    assert data["tiers"][0]["monthly_lyd"] == round(data["tiers"][0]["monthly_usd"] * 4.85, 2)
    assert data["tiers"][0]["cost_per_million_usd"] > 0
    assert data["potential_monthly_savings_usd"] > 0
    waste_ids = {f["id"] for f in data["waste_findings"]}
    assert "FL-COST-RAM-WASTE" in waste_ids
    assert "FL-COST-IMAGE-BLOAT" in waste_ids

    allow = client.post(
        "/v1/cost/gate",
        json={"projected_monthly_usd": 6.0, "budget_ceiling_usd": 10.0},
    ).json()
    assert allow["verdict"] == "ALLOW" and allow["exit_code"] == 0

    block = client.post(
        "/v1/cost/gate",
        json={"projected_monthly_usd": 18.0, "budget_ceiling_usd": 10.0},
    ).json()
    assert block["verdict"] == "BLOCK" and block["exit_code"] == 1


def test_item12_deployment_intelligence_hosting_dokploy_tested_restore_and_fcm() -> None:
    host = client.post(
        "/v1/deploy/free-hosting",
        json={"project_type": "static_spa", "has_database": False, "monthly_bandwidth_gb": 20},
    ).json()
    assert "Cloudflare" in host["best_zero_cost_provider"]
    assert any(o["provider"] == "Vercel" for o in host["options"])
    assert any("Firebase" in o["provider"] for o in host["options"])

    dok = client.post(
        "/v1/deploy/dokploy/plan",
        json={
            "app_name": "my-vibe-api",
            "image": "ghcr.io/demo/api:1.0",
            "port": 4000,
            "include_postgres": True,
            "vps_monthly_usd": 6.0,
        },
    ).json()
    assert "postgres:16-alpine" in dok["compose_yaml"]
    assert "POSTGRES_PASSWORD=" in dok["env_example"]
    assert dok["paid_step_requires_approval"] is True

    bak = client.post(
        "/v1/deploy/backup-advisor",
        json={"db_size_gb": 3.0, "media_size_gb": 5.0, "run_tested_restore": True},
    ).json()
    assert bak["cheapest_provider"] in {"Cloudflare R2", "Backblaze B2"}
    assert bak["restore_drill"]["executed"] is True
    assert bak["restore_drill"]["restore_verified"] is True
    assert bak["restore_drill"]["rows_verified"] == 25
    assert bak["restore_drill"]["source_sha256"] == bak["restore_drill"]["restored_sha256"]

    fcm_ok = client.post(
        "/v1/deploy/firebase-lab",
        json={
            "target_type": "topic",
            "target_value": "alerts",
            "title": "تنبيه FaultLab",
            "body": "اكتمل فحص الأمان",
            "locale": "ar",
        },
    ).json()
    assert fcm_ok["valid"] is True
    assert fcm_ok["cost_usd"] == 0.0
    assert fcm_ok["fcm_v1_payload"]["message"]["webpush"]["notification"]["dir"] == "rtl"


def test_item13_specialist_security_all_7_analyzers_and_nissa_cbl() -> None:
    resp = client.post(
        "/v1/security/specialist",
        json={
            "fortigate_config": (
                "config system interface\n"
                '  edit "port1"\n'
                "    set allowaccess ping https http telnet\n"
                "  next\n"
                "end\n"
                "config firewall policy\n"
                "  edit 1\n"
                '    set srcaddr "all"\n'
                '    set dstaddr "all"\n'
                '    set service "ALL"\n'
                "    set action accept\n"
                "    set logtraffic disable\n"
                "  next\n"
                "end\n"
                "config system admin\n"
                '  edit "admin"\n'
                "  next\n"
                "end\n"
            ),
            "mcp_config_json": json.dumps(
                {
                    "mcpServers": {
                        "ops": {
                            "command": "bash",
                            "args": ["-c"],
                            "url": "http://mcp.internal.example/sse",
                            "autoApprove": ["*"],
                            "env": {"OPENAI_API_KEY": "sk-plaintextsecret123456"},
                        }
                    }
                }
            ),
            "iam_or_keycloak_json": json.dumps(
                {
                    "realm": "prod",
                    "sslRequired": "none",
                    "bruteForceProtected": False,
                    "accessTokenLifespan": 3600,
                    "Statement": [{"Effect": "Allow", "Action": "*", "Resource": "*"}],
                }
            ),
            "cloud_network_json": json.dumps(
                {
                    "vpc_ingress": [{"cidr": "0.0.0.0/0", "port": 5432}],
                    "vpn": {"ike_version": "ikev1", "cipher": "3des-sha1"},
                    "dns": {"spf": False, "dmarc": False},
                    "tls": {"min_version": "1.0"},
                }
            ),
            "sql_migration": (
                "ALTER TABLE users ADD COLUMN national_id TEXT NOT NULL;\n"
                "CREATE INDEX idx_users_email ON users(email);\n"
                "DROP TABLE legacy_audit;\n"
            ),
            "image_ref": "myapp:latest",
            "image_signed": False,
            "image_has_sbom": False,
            "image_runs_as_root": True,
            "image_critical_cves": 2,
        },
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["image_policy_verdict"] == "BLOCK"
    ids = {f["id"] for f in data["findings"]}
    assert "FL-FGT-ANY-ANY-ALLOW" in ids
    assert "FL-FGT-CLEARTEXT-MGMT" in ids
    assert "FL-IAM-WILDCARD-ADMIN" in ids
    assert "FL-KC-SSL-NONE" in ids
    assert "FL-NET-PUBLIC-POSTGRESQL" in ids
    assert "FL-MIG-BLOCKING-INDEX" in ids
    assert "FL-IMG-UNSIGNED" in ids
    assert any(
        c["framework"] == "NISSA" and c["status"] == "GAP" for c in data["nissa_cbl_mapping"]
    )
    assert any(c["framework"] == "CBL" and c["status"] == "GAP" for c in data["nissa_cbl_mapping"])


def test_item14_vmware_to_proxmox_and_zstack_migration() -> None:
    res = client.post(
        "/v1/migration/vmware",
        json={
            "cluster_name": "tripoli-dc-01",
            "target_hypervisor": "proxmox",
            "physical_cores_licensed": 64,
            "vsphere_features": ["HA", "DRS", "NSX", "vSAN"],
            "vms": [
                {"name": "app-01", "vcpu": 4, "ram_gb": 8, "disk_gb": 80, "guest_os": "ubuntu"},
                {
                    "name": "win-ad",
                    "vcpu": 4,
                    "ram_gb": 16,
                    "disk_gb": 160,
                    "guest_os": "windows-server-2022",
                    "has_snapshots": True,
                },
                {
                    "name": "pg-core",
                    "vcpu": 8,
                    "ram_gb": 32,
                    "disk_gb": 500,
                    "guest_os": "debian",
                    "uses_rdm": True,
                    "tier": "db",
                },
            ],
        },
    ).json()
    assert res["total_vms"] == 3
    assert res["sizing"]["three_year_savings_usd"] > 10_000
    assert len(res["waves"]) == 3
    ids = {f["id"] for f in res["findings"]}
    assert "FL-VMW-NSX-SDN" in ids
    assert "FL-VMW-RDM-DISKS" in ids
    assert "FL-VMW-WINDOWS-VIRTIO" in ids


def test_item15_visual_fault_injection_single_def_triple_output() -> None:
    catalog = client.get("/v1/faults/catalog").json()
    assert len(catalog) >= 6

    inj = client.post(
        "/v1/faults/inject",
        json={"fault_id": "db_pool_exhaustion", "target_node": "primary_db", "intensity": 1.2},
    ).json()
    assert "command" in inj["execution"]
    assert "toxiproxy_toxic" in inj["execution"]
    assert len(inj["simulation"]) == 5
    primary = next(n for n in inj["simulation"] if n["node_id"] == "primary_db")
    assert primary["health"] == "failed"
    assert primary["injected_latency_ms"] > primary["baseline_latency_ms"]
    assert inj["explanation"]["mechanism_en"] and inj["explanation"]["mechanism_ar"]


def test_item16_repurposed_device_qr_svg_probe_assessment_and_autoconfig() -> None:
    probe = client.get("/v1/devices/local-probe").json()
    assert probe["cpu_cores"] >= 1
    assert probe["ram_gb"] > 0

    qr = client.post(
        "/v1/devices/pair/qr",
        json={
            "device_id": "dev_0001",
            "pairing_token": "flp_test_token_123",
            "api_base_url": "http://127.0.0.1:4000",
        },
    ).json()
    assert qr["qr_svg"].startswith("<svg ")
    assert "<rect " in qr["qr_svg"]
    assert "faultlab://pair?" in qr["pairing_uri"]

    assess = client.post(
        "/v1/devices/assess",
        json={
            "hostname": "old-thinkpad-t480",
            "cpu_cores": 4,
            "ram_gb": 16.0,
            "disk_total_gb": 512.0,
            "disk_free_gb": 320.0,
            "disk_smart_health_pct": 89,
            "has_battery": True,
            "battery_health_pct": 75,
            "on_ac_power": True,
        },
    ).json()
    assert assess["suitability_score_pct"] >= 80
    assert assess["ups_backup_minutes_est"] > 60
    assert assess["monthly_vps_saved_usd"] >= 8.0
    assert "charge_control_end_threshold" in assess["auto_config_script"]
    assert "HandleLidSwitch=ignore" in assess["auto_config_script"]
    assert "[Unit]" in assess["systemd_unit"]
