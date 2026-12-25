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


class _WasmProxyHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args: object, **kwargs: object) -> None:
        super().__init__(*args, directory=str(DIST_DIR), **kwargs)  # type: ignore[arg-type]

    def log_message(self, format: str, *args: object) -> None:
        return

    def do_GET(self) -> None:
        if self.path.startswith(("/api/", "/health/", "/metrics")):
            self._proxy_to_api("GET")
            return
        if self.path.endswith(".wasm"):
            self.extensions_map[".wasm"] = "application/wasm"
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
            with urlopen(req, timeout=15) as upstream:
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

    assert DIST_DIR.exists(), f"Missing Leptos WASM dist directory: {DIST_DIR}"
    server = ThreadingHTTPServer(("127.0.0.1", 0), _WasmProxyHandler)
    port = server.server_address[1]
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.shutdown()
        server.server_close()


def test_leptos_wasm_renders_connects_api_and_switches_rtl_ltr(
    page: Page, web_base_url: str
) -> None:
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
    expect(page.get_by_test_id("active-screen-title")).to_have_text(
        "تقرير الضمان (عربي/إنجليزي)"
    )

    page.get_by_test_id("locale-toggle").click()
    expect(shell).to_have_attribute("dir", "ltr")
    expect(page.locator("html")).to_have_attribute("dir", "ltr")
    expect(page.get_by_test_id("active-screen-title")).to_have_text("Assurance Report (EN/AR)")

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"


def test_screen_1_intake_live_python_engine_and_retest(page: Page, web_base_url: str) -> None:
    page_errors: list[str] = []
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(web_base_url, wait_until="networkidle")
    expect(page.get_by_test_id("intake-screen")).to_be_visible(timeout=15000)

    # Submit vulnerable sample -> live Rust API -> live Python Analysis Engine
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

    assert page_errors == [], f"Unexpected browser page errors: {page_errors}"
