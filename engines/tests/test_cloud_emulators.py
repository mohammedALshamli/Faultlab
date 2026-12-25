"""Tests for Modules 13b (aws/aws-emulator), 13d (Floci Azure/GCP/OCI) & 7 Vendored Tools."""

from __future__ import annotations

import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from faultlab_engines.app import app
from faultlab_engines.cloud_emulation import (
    CloudEmulationRequest,
    assert_not_security_evidence,
    get_aws_service_fidelity,
    run_cloud_emulation,
)
from faultlab_engines.models import (
    AssuranceReportRequest,
    EvidenceKind,
    Finding,
    IntakeRunRecord,
    ResourceUsage,
    RetestState,
    Severity,
    StackProfile,
)
from faultlab_engines.reports import build_assurance_report, render_report_html, render_report_pdf

REPO_ROOT = Path(__file__).resolve().parents[2]
client = TestClient(app)


class _MultiCloudWireHarness(BaseHTTPRequestHandler):
    """Real HTTP wire-protocol harness for offline unit tests (S3/DynamoDB/Lambda/Azure/GCP/OCI)."""

    objects: dict[str, bytes] = {}
    tables: dict[str, dict[str, dict[str, object]]] = {}
    functions: dict[str, dict[str, object]] = {}

    def log_message(self, format: str, *args: object) -> None:
        return

    def _read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length", "0"))
        return self.rfile.read(length) if length > 0 else b""

    def _send(self, code: int, body: bytes, ctype: str = "application/json") -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_PUT(self) -> None:
        body = self._read_body()
        # GCP Pub/Sub topic
        if "/topics/" in self.path:
            self._send(200, json.dumps({"name": self.path}).encode("utf-8"))
            return
        # Azure Blob container or BlockBlob
        if self.path.startswith("/devstoreaccount1/"):
            if "restype=container" in self.path:
                self._send(201, b"")
            else:
                self.objects[self.path] = body
                self._send(201, b"")
            return
        # AWS S3 CreateBucket / PutObject
        if body:
            self.objects[self.path] = body
        self._send(200, b"")

    def do_POST(self) -> None:
        body = self._read_body()
        target = self.headers.get("X-Amz-Target", "")
        # AWS DynamoDB JSON-RPC
        if target == "DynamoDB_20120810.CreateTable":
            doc = json.loads(body)
            self.tables[doc["TableName"]] = {}
            self._send(
                200, json.dumps({"TableDescription": {"TableName": doc["TableName"]}}).encode()
            )
            return
        if target == "DynamoDB_20120810.PutItem":
            doc = json.loads(body)
            tbl = self.tables.setdefault(doc["TableName"], {})
            key = doc["Item"]["order_id"]["S"]
            tbl[key] = doc["Item"]
            self._send(200, b"{}")
            return
        if target == "DynamoDB_20120810.GetItem":
            doc = json.loads(body)
            tbl = self.tables.get(doc["TableName"], {})
            item = tbl.get(doc["Key"]["order_id"]["S"])
            self._send(200, json.dumps({"Item": item}).encode())
            return
        # AWS Lambda CreateFunction
        if self.path.startswith("/2015-03-31/functions"):
            doc = json.loads(body)
            self.functions[doc["FunctionName"]] = doc
            self._send(
                201, json.dumps({"FunctionName": doc["FunctionName"], "State": "Active"}).encode()
            )
            return
        # GCP GCS Create Bucket
        if self.path.startswith("/storage/v1/b"):
            doc = json.loads(body)
            self._send(200, json.dumps({"name": doc["name"]}).encode())
            return
        # GCP GCS Upload Object
        if self.path.startswith("/upload/storage/v1/b/"):
            bucket = self.path.split("/")[5]
            name = self.path.split("name=")[-1]
            self.objects[f"gcs:{bucket}/{name}"] = body
            self._send(200, json.dumps({"name": name, "bucket": bucket}).encode())
            return
        self._send(404, b'{"error":"unknown"}')

    def do_GET(self) -> None:
        # OCI Object Storage namespace
        if self.path == "/n/":
            self._send(200, b'"floci-local"')
            return
        # AWS Lambda GetFunction
        if self.path.startswith("/2015-03-31/functions/"):
            fn = self.path.rsplit("/", 1)[-1]
            if fn in self.functions:
                self._send(200, json.dumps({"Configuration": {"FunctionName": fn}}).encode())
            else:
                self._send(404, b'{"message":"not found"}')
            return
        # GCP GCS Download Object
        if self.path.startswith("/storage/v1/b/") and "/o/" in self.path:
            parts = self.path.split("?")[0].split("/")
            key = f"gcs:{parts[4]}/{parts[6]}"
            data = self.objects.get(key)
            if data is not None:
                self._send(200, data)
            else:
                self._send(404, b"")
            return
        # AWS S3 / Azure Blob GET
        data = self.objects.get(self.path)
        if data is not None:
            self._send(200, data)
        else:
            self._send(404, b"")


@pytest.fixture(scope="module")
def wire_server_url() -> str:
    server = HTTPServer(("127.0.0.1", 0), _MultiCloudWireHarness)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{port}"
    server.shutdown()
    server.server_close()


def test_all_7_vendored_tools_pinned_and_licenses_preserved() -> None:
    manifest = json.loads((REPO_ROOT / "vendor" / "VERSIONS.json").read_text(encoding="utf-8"))
    assert manifest["policy"]["localstack_forbidden"] is True
    tools = manifest["tools"]
    assert len(tools) == 7
    expected_ids = {
        "aws-emulator",
        "floci",
        "floci-az",
        "floci-gcp",
        "floci-oci",
        "azurite",
        "firebase-tools",
    }
    assert {t["id"] for t in tools} == expected_ids

    # Full source vendoring policy: NO .gitmodules, root NOTICE + vendor-update.sh present,
    # zero nested .git dirs, and original LICENSE files intact inside every vendor/<tool>/.
    assert not (REPO_ROOT / ".gitmodules").exists()
    notice_txt = (REPO_ROOT / "NOTICE").read_text(encoding="utf-8")
    assert (REPO_ROOT / "vendor-update.sh").is_file()
    vendor_readme = (REPO_ROOT / "vendor" / "README.md").read_text(encoding="utf-8")
    assert "vendor-update.sh" in vendor_readme

    for t in tools:
        assert len(t["commit_sha"]) == 40
        vdir = REPO_ROOT / t["vendor_path"]
        assert vdir.is_dir(), f"Missing vendored directory {vdir}"
        assert not (vdir / ".git").exists(), f"Nested .git found inside {vdir}"
        assert (vdir / "LICENSE").is_file(), f"Missing original LICENSE in {vdir}"
        assert t["repository"] in notice_txt
        assert t["repository"] in vendor_readme
        for lic in t["licenses"]:
            assert (REPO_ROOT / lic["preserved_file"]).exists()
            if "notice_file" in lic:
                assert (REPO_ROOT / lic["notice_file"]).exists()

    # Verify BOTH CC0-1.0 (root) and Apache-2.0 (internal vendor/) kept intact for aws/aws-emulator
    aws_entry = next(t for t in tools if t["id"] == "aws-emulator")
    spdx_set = {lic["spdx"] for lic in aws_entry["licenses"]}
    assert spdx_set == {"CC0-1.0", "Apache-2.0"}
    assert (REPO_ROOT / "vendor" / "aws-emulator" / "LICENSE").is_file()
    assert (REPO_ROOT / "vendor" / "aws-emulator" / "vendor" / "LICENSE").is_file()
    assert (REPO_ROOT / "vendor" / "aws-emulator" / "vendor" / "NOTICE").is_file()


def test_emulators_compose_has_telemetry_off_and_zero_localstack() -> None:
    compose = (REPO_ROOT / "deploy" / "emulators" / "docker-compose.emulators.yml").read_text(
        encoding="utf-8"
    )
    assert "--telemetry" in compose and "off" in compose
    assert "EMULATOR_TELEMETRY" in compose
    assert "../../vendor/floci-az" in compose
    assert "../../vendor/floci" in compose
    assert "../../vendor/azurite" in compose
    assert "4566:4566" in compose
    assert "4577:4577" in compose
    assert "4588:4588" in compose
    assert "4599:4599" in compose
    assert "9297:9297" in compose
    assert "localstack/localstack" not in compose.lower()


def test_13b_aws_sample_app_s3_lambda_dynamodb_fidelity_and_report_pdf(
    wire_server_url: str,
) -> None:
    # Verify real AWS Emulator v1.0.1391 fidelity index
    scores = get_aws_service_fidelity(["s3", "lambda", "dynamodb"])
    by_svc = {s.service: s for s in scores}
    assert by_svc["s3"].fidelity_pct > 80.0 and by_svc["s3"].total_units > 1000
    assert by_svc["lambda"].fidelity_pct > 80.0 and by_svc["lambda"].total_units > 1000
    assert by_svc["dynamodb"].fidelity_pct > 90.0 and by_svc["dynamodb"].total_units > 1000

    # Deploy sample app (S3 + DynamoDB + Lambda) against wire harness
    emu = run_cloud_emulation(
        CloudEmulationRequest(
            cloud="aws",
            emulator="aws-emulator",
            endpoint_url=wire_server_url,
            services=["s3", "lambda", "dynamodb"],
            telemetry_off=True,
        )
    )
    assert emu.live_emulator_reached is True
    assert emu.evidence_kind == EvidenceKind.SIMULATED
    assert emu.telemetry_disabled is True
    assert emu.security_evidence_allowed is False
    assert emu.estimated_cost_usd == 0.0
    assert len(emu.checks) == 8
    assert all(c.status == "passed" for c in emu.checks)
    assert all(c.evidence_kind == EvidenceKind.SIMULATED for c in emu.checks)
    assert len(emu.unsupported_apis) >= 1

    # Hard guard: SIMULATED findings MUST be rejected as security-test evidence
    with pytest.raises(ValueError, match="SIMULATED"):
        assert_not_security_evidence(
            [
                Finding(
                    id="FL-TEST-SIM",
                    domain="SECURITY",
                    severity=Severity.INFO,
                    evidence_kind=EvidenceKind.SIMULATED,
                    measured_evidence="Simulated IAM test",
                    fix_en="N/A",
                    fix_ar="N/A",
                    estimated_cost_usd=0.0,
                    retest_state=RetestState.NOT_RETESTED,
                )
            ]
        )

    # Embed into Assurance Report and verify JSON + EN/AR HTML + PDF render checks & fidelity
    run_record = IntakeRunRecord(
        id="run_aws_emu_01",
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
            cpu_ms=5, ram_peak_mb=2.1, duration_ms=12, estimated_cost_usd=0.0
        ),
        emulation_runs=[emu],
        created_at="2026-12-25T17:45:00Z",
    )

    rep_en = build_assurance_report(AssuranceReportRequest(run=run_record, locale="en"))
    rep_ar = build_assurance_report(AssuranceReportRequest(run=run_record, locale="ar"))
    assert len(rep_en.emulation_runs) == 1
    assert len(rep_en.emulation_runs[0].fidelity_scores) == 3

    html_en = render_report_html(rep_en)
    html_ar = render_report_html(rep_ar)
    assert "SIMULATED — NOT SECURITY / NOT PROD" in html_en
    assert "88.6%" in html_en and "86.1%" in html_en and "95.3%" in html_en
    assert "القسم 3:" in html_ar and 'dir="rtl"' in html_ar

    pdf_ar, renderer = render_report_pdf(AssuranceReportRequest(run=run_record, locale="ar"))
    assert pdf_ar.startswith(b"%PDF-") and len(pdf_ar) > 1500
    if sys.platform != "win32":
        assert renderer == "weasyprint"


def test_13d_floci_azure_gcp_and_oci_paths_simulated(wire_server_url: str) -> None:
    az = client.post(
        "/v1/emulators/run",
        json={
            "cloud": "azure",
            "emulator": "floci-az",
            "endpoint_url": wire_server_url,
            "services": ["storage-blob", "key-vault", "cosmos-db"],
        },
    ).json()
    assert az["live_emulator_reached"] is True
    assert az["evidence_kind"] == "SIMULATED"
    assert az["security_evidence_allowed"] is False
    assert all(c["status"] == "passed" for c in az["checks"])
    assert len(az["fidelity_scores"]) == 3

    gcp = client.post(
        "/v1/emulators/run",
        json={
            "cloud": "gcp",
            "emulator": "floci-gcp",
            "endpoint_url": wire_server_url,
            "services": ["storage", "pubsub", "firestore"],
        },
    ).json()
    assert gcp["live_emulator_reached"] is True
    assert gcp["evidence_kind"] == "SIMULATED"
    assert gcp["security_evidence_allowed"] is False
    assert len(gcp["checks"]) == 4
    assert all(c["status"] == "passed" for c in gcp["checks"])

    oci = client.post(
        "/v1/emulators/run",
        json={
            "cloud": "oci",
            "emulator": "floci-oci",
            "endpoint_url": wire_server_url,
            "services": ["objectstorage"],
        },
    ).json()
    assert oci["live_emulator_reached"] is True
    assert oci["evidence_kind"] == "SIMULATED"
    assert oci["checks"][0]["status"] == "passed"
