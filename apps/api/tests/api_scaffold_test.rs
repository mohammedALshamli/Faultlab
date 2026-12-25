use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use faultlab_api::{create_app, create_app_with_engines_url};
use faultlab_contracts::{
    EvidenceKind, Finding, HealthResponse, IntakeAnalysisResult, IntakeRunRecord,
    ReadinessResponse, ResourceUsage, RetestFindingResponse, RetestState, ScreenSummary, Severity,
    StackProfile,
};
use http_body_util::BodyExt;
use tower::ServiceExt;

async fn spawn_mock_python_engine() -> String {
    let mock = Router::new()
        .route(
            "/v1/analysis/intake",
            post(|| async {
                Json(IntakeAnalysisResult {
                    stack: StackProfile {
                        languages: vec!["Rust".into()],
                        has_dockerfile: true,
                        has_ci: false,
                        lowest_cost_tier: "1 vCPU / 512 MB RAM Linux VPS".into(),
                        estimated_monthly_usd: 4.0,
                    },
                    findings: vec![Finding {
                        id: "FL-DOCKER-ROOT-USER".into(),
                        domain: "DOCKER_SECURITY".into(),
                        severity: Severity::High,
                        evidence_kind: EvidenceKind::StaticAnalysis,
                        measured_evidence: "0 non-root USER directives found".into(),
                        fix_en: "Add non-root USER".into(),
                        fix_ar: "أضف مستخدماً غير جذري".into(),
                        estimated_cost_usd: 0.0,
                        retest_state: RetestState::NotRetested,
                    }],
                    resource_usage: ResourceUsage {
                        cpu_ms: 2,
                        ram_peak_mb: 0.4,
                        duration_ms: 5,
                        estimated_cost_usd: 0.0,
                    },
                })
            }),
        )
        .route(
            "/v1/analysis/retest",
            post(|| async {
                Json(RetestFindingResponse {
                    finding_id: "FL-DOCKER-ROOT-USER".into(),
                    retest_state: RetestState::PassedRetest,
                    measured_evidence: "Verified non-root USER present".into(),
                    resource_usage: ResourceUsage {
                        cpu_ms: 1,
                        ram_peak_mb: 0.3,
                        duration_ms: 3,
                        estimated_cost_usd: 0.0,
                    },
                })
            }),
        );

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock).await;
    });
    format!("http://{addr}")
}

#[tokio::test]
async fn health_live_and_ready_respond_ok() {
    let app = create_app();

    let live_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/health/live")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(live_res.status(), StatusCode::OK);
    let live_bytes = live_res.into_body().collect().await.unwrap().to_bytes();
    let live: HealthResponse = serde_json::from_slice(&live_bytes).unwrap();
    assert_eq!(live.status, "ok");

    let ready_res = app
        .oneshot(
            Request::builder()
                .uri("/health/ready")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ready_res.status(), StatusCode::OK);
    let ready_bytes = ready_res.into_body().collect().await.unwrap().to_bytes();
    let ready: ReadinessResponse = serde_json::from_slice(&ready_bytes).unwrap();
    assert_eq!(ready.status, "ready");
    assert!(ready.minimal_cost_mode);
}

#[tokio::test]
async fn metrics_and_seven_screens_manifest_work() {
    let app = create_app();

    let screens_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/screens")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(screens_res.status(), StatusCode::OK);
    let screens_bytes = screens_res.into_body().collect().await.unwrap().to_bytes();
    let screens: Vec<ScreenSummary> = serde_json::from_slice(&screens_bytes).unwrap();
    assert_eq!(screens.len(), 7);
    assert_eq!(screens[0].status, "active");

    let metrics_res = app
        .oneshot(
            Request::builder()
                .uri("/metrics")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(metrics_res.status(), StatusCode::OK);
    let text = String::from_utf8(
        metrics_res
            .into_body()
            .collect()
            .await
            .unwrap()
            .to_bytes()
            .to_vec(),
    )
    .unwrap();
    assert!(text.contains("faultlab_api_http_requests_total"));
}

#[tokio::test]
async fn sse_stream_emits_telemetry_event() {
    let app = create_app();

    let res = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/stream")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let content_type = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    assert!(content_type.contains("text/event-stream"));

    let mut body = res.into_body();
    let frame = body.frame().await.expect("first SSE frame").unwrap();
    let chunk = String::from_utf8(frame.into_data().unwrap().to_vec()).unwrap();
    assert!(chunk.contains("event: telemetry"));
    assert!(chunk.contains("\"status\":\"healthy\""));
}

#[tokio::test]
async fn intake_run_validates_dispatches_to_engine_and_retests() {
    let engine_url = spawn_mock_python_engine().await;
    let app = create_app_with_engines_url(engine_url);

    // Invalid URL returns RFC 9457 Problem Details
    let bad = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/intake/runs")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"repo_url":"not-a-url","branch":"main"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad.status(), StatusCode::BAD_REQUEST);
    assert_eq!(
        bad.headers().get("content-type").unwrap(),
        "application/problem+json"
    );

    // Valid intake run dispatches to engine and persists record
    let created = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/intake/runs")
                .header("content-type", "application/json")
                .body(Body::from(
                    r#"{"repo_url":"https://github.com/mohammedALshamli/Faultlab","branch":"main","dockerfile_content":"FROM node:latest"}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(created.status(), StatusCode::CREATED);
    let bytes = created.into_body().collect().await.unwrap().to_bytes();
    let run: IntakeRunRecord = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(run.findings.len(), 1);
    assert_eq!(run.findings[0].retest_state, RetestState::NotRetested);

    // Retest transitions finding to PASSED_RETEST
    let retested = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri(format!(
                    "/api/v1/intake/runs/{}/retest/FL-DOCKER-ROOT-USER",
                    run.id
                ))
                .header("content-type", "application/json")
                .body(Body::from(
                    r#"{"finding_id":"FL-DOCKER-ROOT-USER","dockerfile_content":"FROM debian:bookworm-slim\nUSER app"}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(retested.status(), StatusCode::OK);
    let rbytes = retested.into_body().collect().await.unwrap().to_bytes();
    let updated: IntakeRunRecord = serde_json::from_slice(&rbytes).unwrap();
    assert_eq!(updated.findings[0].retest_state, RetestState::PassedRetest);
}
