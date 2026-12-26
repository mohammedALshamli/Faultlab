import os
from collections.abc import Generator
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest
from playwright.sync_api import Page, expect

DIST_DIR = Path(__file__).resolve().parents[2] / "apps" / "web" / "dist"
API_BASE = os.environ.get("FAULTLAB_API_URL", "http://127.0.0.1:4000")


class _WebProxyHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: object, **kwargs: object) -> None:
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)  # type: ignore[arg-type]

    def log_message(self, format: str, *args: object) -> None:
        return

    def do_GET(self) -> None:
        if self.path.startswith(("/api/", "/health/", "/metrics")):
            self._proxy_to_api("GET")
            return
        super().do_GET()

    def do_POST(self) -> None:
        if self.path.startswith(("/api/", "/health/")):
            self._proxy_to_api("POST")
            return
        self.send_error(405)

    def _proxy_to_api(self, method: str) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else None
        headers = {}
        if ctype := self.headers.get("Content-Type"):
            headers["Content-Type"] = ctype
        req = Request(f"{API_BASE}{self.path}", data=body, headers=headers, method=method)
        try:
            with urlopen(req, timeout=30) as upstream:
                self.send_response(upstream.status)
                resp_ctype = upstream.headers.get("Content-Type", "application/json")
                self.send_header("Content-Type", resp_ctype)
                self.send_header("Cache-Control", "no-cache")
                self.end_headers()
                if "text/event-stream" in resp_ctype:
                    for _ in range(6):
                        line = upstream.readline()
                        if not line:
                            break
                        self.wfile.write(line)
                        self.wfile.flush()
                else:
                    self.wfile.write(upstream.read())
        except HTTPError as err:
            self.send_response(err.code)
            self.send_header("Content-Type", err.headers.get("Content-Type", "application/json"))
            self.end_headers()
            self.wfile.write(err.read())


@pytest.fixture(scope="module")
def web_base_url() -> Generator[str, None, None]:
    explicit = os.environ.get("FAULTLAB_WEB_URL")
    if explicit:
        yield explicit
        return

    assert DIST_DIR.exists(), f"Missing React Vite dist directory: {DIST_DIR}"
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WebProxyHandler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.shutdown()
        server.server_close()


def test_shell_connects_api_sse_and_switches_rtl_ltr(page: Page, web_base_url: str) -> None:
    page_errors: list[str] = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(web_base_url, wait_until="networkidle")

    shell = page.get_by_test_id("faultlab-shell")
    expect(shell).to_be_visible(timeout=15000)
    expect(shell).to_have_attribute("dir", "ltr")

    expect(page.get_by_test_id("api-status-badge")).to_contain_text("API: ready", timeout=10000)
    expect(page.get_by_test_id("sse-status-badge")).to_contain_text("SSE #", timeout=10000)
    expect(page.get_by_test_id("telemetry-svg")).to_be_visible()

    page.get_by_test_id("nav-screen-scale_lab").click()
    expect(page.get_by_test_id("active-screen-title")).to_have_text("Scale Lab")

    page.get_by_test_id("nav-screen-run_replay").click()
    expect(page.get_by_test_id("active-screen-title")).to_have_text("Run Replay")

    page.get_by_test_id("locale-toggle").click()
    expect(shell).to_have_attribute("dir", "rtl")
    expect(page.locator("html")).to_have_attribute("dir", "rtl")
    expect(page.locator("html")).to_have_attribute("lang", "ar")
    expect(page.get_by_test_id("active-screen-title")).to_have_text("إعادة تشغيل المسار")

    page.get_by_test_id("nav-screen-assurance_report").click()
    expect(page.get_by_test_id("active-screen-title")).to_have_text("تقرير الضمان (عربي/إنجليزي)")

    page.get_by_test_id("locale-toggle").click()
    expect(shell).to_have_attribute("dir", "ltr")
    expect(page.locator("html")).to_have_attribute("dir", "ltr")
    expect(page.get_by_test_id("active-screen-title")).to_have_text("Assurance Report (EN/AR)")

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"


def test_day1_intake_retest_and_bilingual_pdf_report(page: Page, web_base_url: str) -> None:
    page_errors: list[str] = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(web_base_url, wait_until="networkidle")
    expect(page.get_by_test_id("intake-screen")).to_be_visible(timeout=15000)

    # Submit vulnerable sample -> live Rust API -> SQLite -> live Python Engine
    page.get_by_test_id("preset-vulnerable").click()
    page.get_by_test_id("intake-submit").click()

    expect(page.get_by_test_id("intake-results")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("finding-card-FL-DOCKER-ROOT-USER")).to_be_visible()
    expect(page.get_by_test_id("retest-state-FL-DOCKER-ROOT-USER")).to_have_text("NOT_RETESTED")

    # Toggle Arabic RTL and verify localized fix guidance renders cleanly
    page.get_by_test_id("locale-toggle").click()
    expect(page.locator("html")).to_have_attribute("dir", "rtl")
    expect(page.get_by_test_id("finding-card-FL-DOCKER-ROOT-USER")).to_contain_text("الحل:")

    # Apply hardened sample and click Retest -> verifies live transition to PASSED_RETEST
    page.get_by_test_id("preset-hardened").click()
    page.get_by_test_id("retest-btn-FL-DOCKER-ROOT-USER").click()
    expect(page.get_by_test_id("retest-state-FL-DOCKER-ROOT-USER")).to_have_text(
        "PASSED_RETEST", timeout=10000
    )

    # Open live Bilingual Assurance Report (Screen 7) & verify Measured vs Predicted + PDF export
    page.get_by_test_id("open-report-btn").click()
    expect(page.get_by_test_id("report-screen")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("report-verdict")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("report-measured-section")).to_be_visible()
    expect(page.get_by_test_id("report-predicted-section")).to_be_visible()

    pdf_href = page.get_by_test_id("download-pdf-ar").get_attribute("href")
    assert pdf_href is not None and "/pdf?locale=ar" in pdf_href
    pdf_resp = page.request.get(f"{web_base_url}{pdf_href}")
    assert pdf_resp.status == 200
    assert "application/pdf" in pdf_resp.headers.get("content-type", "")
    assert pdf_resp.body().startswith(b"%PDF-")

    # Verify Screen 3 Run Replay loads persisted SQLite events for this run
    page.get_by_test_id("nav-screen-run_replay").click()
    expect(page.get_by_test_id("replay-inspector")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("replay-active-stage")).not_to_have_text("-")

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"


def test_day2_all_remaining_screens_live_end_to_end(page: Page, web_base_url: str) -> None:
    page_errors: list[str] = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(web_base_url, wait_until="networkidle")

    # Screen 2: Scale Lab (Timing Waterfall + Scale Simulation)
    page.get_by_test_id("nav-screen-scale_lab").click()
    page.get_by_test_id("run-waterfall-btn").click()
    expect(page.get_by_test_id("waterfall-result")).to_be_visible(timeout=10000)
    page.get_by_test_id("run-scale-sim-btn").click()
    expect(page.get_by_test_id("scale-sim-result")).to_contain_text("PREDICTED", timeout=10000)

    # Screen 4: Observability & Visual Fault Injection
    page.get_by_test_id("nav-screen-observability").click()
    page.get_by_test_id("inject-fault-btn").click()
    expect(page.get_by_test_id("fault-injection-result")).to_contain_text(
        "EXECUTION ARTIFACT", timeout=10000
    )

    # Screen 5: VPS Sizing + Dokploy Explicit Approval Gate + Backup Tested Restore + FCM
    page.get_by_test_id("nav-screen-vps_sizing").click()
    page.get_by_test_id("run-vps-sizing-btn").click()
    expect(page.get_by_test_id("vps-sizing-result")).to_contain_text("LYD", timeout=10000)
    page.get_by_test_id("plan-dokploy-btn").click()
    expect(page.get_by_test_id("dokploy-plan-result")).to_be_visible(timeout=10000)
    page.get_by_test_id("dokploy-execute-btn").click()
    expect(page.get_by_test_id("dokploy-exec-msg")).to_contain_text("HTTP 403", timeout=10000)
    page.get_by_test_id("dokploy-approve-checkbox").check()
    page.get_by_test_id("dokploy-execute-btn").click()
    expect(page.get_by_test_id("dokploy-exec-msg")).to_contain_text("HTTP 200", timeout=10000)
    page.get_by_test_id("run-backup-btn").click()
    expect(page.get_by_test_id("backup-result")).to_contain_text(
        "RESTORE VERIFIED=true", timeout=10000
    )

    # Screen 6: Specialist Security (NISSA/CBL) + Cloud Emulators + VMware + Repurposed QR
    page.get_by_test_id("nav-screen-security_migration").click()
    page.get_by_test_id("run-specialist-btn").click()
    expect(page.get_by_test_id("specialist-result")).to_contain_text("NISSA", timeout=10000)
    page.get_by_test_id("tab-cloud-emulators").click()
    page.get_by_test_id("run-emulator-btn").click()
    expect(page.get_by_test_id("emulator-run-result")).to_contain_text("SIMULATED", timeout=10000)
    expect(page.get_by_test_id("emulator-run-result")).to_contain_text("88.6%", timeout=10000)
    page.get_by_test_id("tab-vmware-migration").click()
    page.get_by_test_id("run-migration-btn").click()
    expect(page.get_by_test_id("migration-result")).to_contain_text("Proxmox", timeout=10000)
    page.get_by_test_id("tab-repurposed-devices").click()
    page.get_by_test_id("assess-device-btn").click()
    expect(page.get_by_test_id("device-assess-result")).to_be_visible(timeout=10000)
    page.get_by_test_id("init-qr-btn").click()
    expect(page.get_by_test_id("qr-pair-result")).to_be_visible(timeout=10000)
    page.get_by_test_id("complete-qr-pair-btn").click()
    expect(page.get_by_test_id("security-migration-screen")).to_contain_text(
        "paired", timeout=10000
    )

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"


def test_guided_vs_expert_mode_and_zip_upload_intake(
    page: Page, web_base_url: str, tmp_path: Path
) -> None:
    import zipfile

    page_errors: list[str] = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(web_base_url, wait_until="networkidle")

    # Item 10: Verify Guided Mode default vs Expert Mode switching over shared foundation
    expect(page.get_by_test_id("guided-experience")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("intake-terraform")).to_be_hidden()

    page.get_by_test_id("mode-toggle").click()
    expect(page.get_by_test_id("expert-experience")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("intake-terraform")).to_be_visible()

    # Item 11: Real ZIP upload through UI -> Rust API /api/v1/intake/zip -> SQLite -> Python Engine
    zip_file = tmp_path / "sample-vibe-app.zip"
    with zipfile.ZipFile(zip_file, "w") as zf:
        zf.writestr("Dockerfile", 'FROM node:latest\nWORKDIR /app\nCMD ["node", "app.js"]\n')
        zf.writestr("package.json", '{"name":"vibe-zip","dependencies":{"lodash":"4.17.15"}}')

    page.get_by_test_id("zip-upload-input").set_input_files(str(zip_file))
    expect(page.get_by_test_id("intake-results")).to_be_visible(timeout=10000)
    expect(page.get_by_test_id("finding-card-FL-DOCKER-ROOT-USER")).to_be_visible()

    # Item 16: Live Rust Runner Capabilities contract endpoint
    caps_resp = page.request.get(f"{web_base_url}/api/v1/runner/capabilities")
    assert caps_resp.status == 200
    caps_json = caps_resp.json()
    assert len(caps_json["supported_targets"]) == 4

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"
