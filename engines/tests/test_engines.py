from fastapi.testclient import TestClient

from faultlab_engines.app import app
from faultlab_engines.models import EngineKind, EvidenceKind, Finding, RetestState, Severity
from faultlab_engines.reports import render_bilingual_html

client = TestClient(app)


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "faultlab-engines"


def test_execute_all_four_engine_scaffolds() -> None:
    for engine in (
        EngineKind.QA,
        EngineKind.SECURITY,
        EngineKind.ANALYSIS,
        EngineKind.REPORTS,
    ):
        response = client.post(
            "/v1/jobs/execute",
            json={
                "job_id": f"job_{engine.value}",
                "engine": engine.value,
                "target_ref": "HEAD",
                "locale": "ar",
            },
        )
        assert response.status_code == 200
        body = response.json()
        assert body["engine"] == engine.value
        assert body["status"] == "scaffold_ok"
        assert body["resource_usage"]["estimated_cost_usd"] == 0.0


def test_evidence_finding_model_enforces_required_fields() -> None:
    finding = Finding(
        id="fnd_py_01",
        domain="SECURITY",
        severity=Severity.HIGH,
        evidence_kind=EvidenceKind.MEASURED,
        measured_evidence="Measured 0 open ports check failed",
        fix_en="Close public port",
        fix_ar="أغلق المنفذ العام",
        estimated_cost_usd=0.0,
        retest_state=RetestState.NOT_RETESTED,
    )
    assert finding.severity == Severity.HIGH
    assert finding.retest_state == RetestState.NOT_RETESTED


def test_bilingual_rtl_html_report_scaffold() -> None:
    html_ar = render_bilingual_html("Report", "تقرير الضمان", "ar")
    assert 'dir="rtl"' in html_ar
    assert 'lang="ar"' in html_ar
    assert 'dir="ltr"' in html_ar
    assert "تقرير الضمان" in html_ar

    html_en = render_bilingual_html("Report", "تقرير الضمان", "en")
    assert 'dir="ltr"' in html_en
    assert 'lang="en"' in html_en
