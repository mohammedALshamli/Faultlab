use axum::body::Body;
use axum::http::{Request, StatusCode};
use faultlab_api::create_app;
use faultlab_contracts::{HealthResponse, ReadinessResponse, ScreenSummary};
use http_body_util::BodyExt;
use tower::ServiceExt;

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
    assert_eq!(live.service, "faultlab-api");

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
