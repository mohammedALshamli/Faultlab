from fastapi.testclient import TestClient

from faultlab_engines.app import app

client = TestClient(app)

VULNERABLE_DOCKERFILE = """FROM node:latest
WORKDIR /app
COPY . .
CMD ["node", "server.js"]
"""

HARDENED_DOCKERFILE = """FROM rust:1-alpine AS builder
WORKDIR /app
COPY . .
RUN cargo build --release

FROM debian:bookworm-slim
RUN useradd -r appuser
USER appuser
HEALTHCHECK CMD curl -fsS http://127.0.0.1:4000/health/live || exit 1
CMD ["/usr/local/bin/app"]
"""

GOOD_CI = """name: CI
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: cargo test --workspace
"""


def test_intake_detects_real_docker_and_ci_defects_with_evidence() -> None:
    response = client.post(
        "/v1/analysis/intake",
        json={
            "repo_url": "https://github.com/example/vibe-shop",
            "branch": "main",
            "dockerfile_content": VULNERABLE_DOCKERFILE,
            "ci_workflow_content": "",
            "locale": "en",
        },
    )
    assert response.status_code == 200
    body = response.json()
    ids = {f["id"] for f in body["findings"]}
    assert "FL-DOCKER-ROOT-USER" in ids
    assert "FL-DOCKER-LATEST-TAG" in ids
    assert "FL-DOCKER-HEAVY-BASE" in ids
    assert "FL-CI-MISSING" in ids
    for f in body["findings"]:
        assert f["measured_evidence"]
        assert f["fix_en"] and f["fix_ar"]
        assert f["retest_state"] == "NOT_RETESTED"
    assert body["stack"]["estimated_monthly_usd"] == 10.0
    assert body["resource_usage"]["duration_ms"] >= 1


def test_intake_clean_hardened_rust_app_gets_minimal_vps_tier() -> None:
    response = client.post(
        "/v1/analysis/intake",
        json={
            "repo_url": "https://github.com/mohammedALshamli/Faultlab",
            "branch": "main",
            "dockerfile_content": HARDENED_DOCKERFILE,
            "ci_workflow_content": GOOD_CI,
            "locale": "ar",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["findings"] == []
    assert body["stack"]["languages"] == ["Rust"]
    assert body["stack"]["estimated_monthly_usd"] == 4.0


def test_retest_transitions_finding_from_failing_to_passed() -> None:
    still = client.post(
        "/v1/analysis/retest",
        json={
            "finding_id": "FL-DOCKER-ROOT-USER",
            "dockerfile_content": VULNERABLE_DOCKERFILE,
            "ci_workflow_content": GOOD_CI,
        },
    )
    assert still.status_code == 200
    assert still.json()["retest_state"] == "STILL_FAILING"

    fixed = client.post(
        "/v1/analysis/retest",
        json={
            "finding_id": "FL-DOCKER-ROOT-USER",
            "dockerfile_content": HARDENED_DOCKERFILE,
            "ci_workflow_content": GOOD_CI,
        },
    )
    assert fixed.status_code == 200
    assert fixed.json()["retest_state"] == "PASSED_RETEST"
