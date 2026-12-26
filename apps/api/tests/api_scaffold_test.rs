use axum::body::Body;
use axum::http::{Request, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use faultlab_api::{create_app_with_config, create_app_with_engines_url};
use faultlab_contracts::{
    EvidenceKind, Finding, HealthResponse, IntakeAnalysisResult, IntakeRunRecord,
    ReadinessResponse, ResourceUsage, RetestFindingResponse, RetestState, ScreenSummary, Severity,
    StackProfile, TimelineEvent,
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
                        languages: vec!["Rust".into(), "Python".into()],
                        frameworks: vec!["Axum".into(), "FastAPI".into()],
                        databases: vec!["PostgreSQL".into()],
                        has_dockerfile: true,
                        has_docker_compose: true,
                        has_ci: false,
                        has_terraform: false,
                        commit_sha: Some("deadbeef1234567890".into()),
                        source_mode: "git_clone_pinned".into(),
                        detected_files: vec!["Dockerfile".into(), "Cargo.toml".into()],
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
                    sbom: None,
                    qa_result: None,
                    docker_metrics: None,
                    timeline: vec![TimelineEvent {
                        seq: 1,
                        timestamp: "2026-12-25T17:00:00Z".into(),
                        stage: "git_clone".into(),
                        node_id: "git_intake".into(),
                        from_actor: "Control Plane".into(),
                        to_actor: "Git Engine".into(),
                        action: "CLONE pinned commit".into(),
                        status: "ok".into(),
                        evidence_kind: EvidenceKind::Measured,
                        detail: "Cloned pinned commit deadbeef1234567890".into(),
                        latency_ms: 42,
                        payload_json: "{}".into(),
                    }],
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
        )
        .route(
            "/v1/deploy/dokploy/plan",
            post(|| async {
                Json(serde_json::json!({
                    "app_name": "demo-api",
                    "compose_yaml": "services: {}",
                    "env_example": "PORT=4000",
                    "estimated_monthly_usd": 6.0,
                    "estimated_monthly_lyd": 29.1,
                    "paid_step_requires_approval": true,
                    "approval_warning_en": "Stop before paid step",
                    "approval_warning_ar": "توقف قبل الخطوة المدفوعة"
                }))
            }),
        )
        .route(
            "/v1/iac/plan-review",
            post(|| async {
                Json(serde_json::json!({
                    "environment": "staging",
                    "tools_detected": {"terraform": false, "tofu": false, "ansible-playbook": false},
                    "terraform_resources_detected": ["alicloud_cs_managed_kubernetes.ack"],
                    "ansible_tasks_detected": 1,
                    "policy_passed": true,
                    "drift_detected": false,
                    "drift_items": [],
                    "estimated_monthly_usd": 8.0,
                    "rollback_notes_en": ["Snapshot state"],
                    "rollback_notes_ar": ["احفظ الحالة"],
                    "findings": [],
                    "resource_usage": {"cpu_ms": 1, "ram_peak_mb": 2.0, "duration_ms": 2, "estimated_cost_usd": 0.0}
                }))
            }),
        )
        .route(
            "/v1/devices/pair/qr",
            post(|Json(body): Json<serde_json::Value>| async move {
                Json(serde_json::json!({
                    "device_id": body["device_id"],
                    "pairing_token": body["pairing_token"],
                    "pairing_uri": format!("faultlab://pair?token={}", body["pairing_token"]),
                    "qr_svg": "<svg><rect width='1' height='1'/></svg>",
                    "cli_command": "curl -X POST /api/v1/devices/pair/complete"
                }))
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
    let app = create_app_with_engines_url("http://127.0.0.1:8000".into());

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
    let app = create_app_with_engines_url("http://127.0.0.1:8000".into());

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
    assert!(text.contains("faultlab_intake_runs_stored"));
}

#[tokio::test]
async fn sse_stream_emits_telemetry_event() {
    let app = create_app_with_engines_url("http://127.0.0.1:8000".into());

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
async fn intake_run_persists_in_sqlite_across_restarts_and_retests() {
    let engine_url = spawn_mock_python_engine().await;
    let db_file = std::env::temp_dir().join(format!("faultlab_test_{}.db", std::process::id()));
    let _ = std::fs::remove_file(&db_file);
    let db_path = db_file.to_string_lossy().to_string();

    let app1 = create_app_with_config(engine_url.clone(), db_path.clone());

    // Invalid URL returns RFC 9457 Problem Details
    let bad = app1
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/intake/runs")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"repo_url":"x","branch":"main"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad.status(), StatusCode::BAD_REQUEST);
    assert_eq!(
        bad.headers().get("content-type").unwrap(),
        "application/problem+json"
    );

    // Valid intake run dispatches to engine and persists in SQLite
    let created = app1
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
    assert_eq!(run.commit_sha.as_deref(), Some("deadbeef1234567890"));
    assert_eq!(run.findings.len(), 1);
    assert_eq!(run.findings[0].retest_state, RetestState::NotRetested);

    // Simulate process restart by opening a fresh app instance on the same SQLite DB
    let app2 = create_app_with_config(engine_url, db_path);
    let fetched = app2
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/api/v1/intake/runs/{}", run.id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(fetched.status(), StatusCode::OK);
    let fetched_bytes = fetched.into_body().collect().await.unwrap().to_bytes();
    let persisted: IntakeRunRecord = serde_json::from_slice(&fetched_bytes).unwrap();
    assert_eq!(persisted.id, run.id);
    assert_eq!(persisted.stack.databases, vec!["PostgreSQL".to_string()]);

    // Replay timeline is persisted in SQLite too
    let replay_res = app2
        .clone()
        .oneshot(
            Request::builder()
                .uri(format!("/api/v1/runs/{}/replay", run.id))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(replay_res.status(), StatusCode::OK);
    let replay_bytes = replay_res.into_body().collect().await.unwrap().to_bytes();
    let events: Vec<TimelineEvent> = serde_json::from_slice(&replay_bytes).unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].stage, "git_clone");

    // Retest transitions finding to PASSED_RETEST and persists
    let retested = app2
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
    assert_eq!(updated.timeline.len(), 2);

    let _ = std::fs::remove_file(&db_file);
}

#[tokio::test]
async fn dokploy_approval_gate_and_qr_device_pairing_enforce_persistence_and_safety() {
    let engine_url = spawn_mock_python_engine().await;
    let app = create_app_with_engines_url(engine_url);

    // 1. Create Dokploy plan -> receives approval_token
    let plan_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/deploy/dokploy/plan")
                .header("content-type", "application/json")
                .body(Body::from(
                    r#"{"app_name":"demo-api","vps_monthly_usd":6.0}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(plan_res.status(), StatusCode::CREATED);
    let plan_val: serde_json::Value =
        serde_json::from_slice(&plan_res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let token = plan_val["approval_token"].as_str().unwrap().to_string();

    // 2. Attempting deploy without explicit_user_approval is BLOCKED (403)
    let blocked = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/deploy/dokploy/execute")
                .header("content-type", "application/json")
                .body(Body::from(format!(
                    r#"{{"approval_token":"{token}","explicit_user_approval":false,"confirmed_monthly_usd":6.0}}"#
                )))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(blocked.status(), StatusCode::FORBIDDEN);

    // 3. Explicit approval with confirmed cost succeeds safely
    let ok = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/deploy/dokploy/execute")
                .header("content-type", "application/json")
                .body(Body::from(format!(
                    r#"{{"approval_token":"{token}","explicit_user_approval":true,"confirmed_monthly_usd":6.0}}"#
                )))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok.status(), StatusCode::OK);
    let ok_val: serde_json::Value =
        serde_json::from_slice(&ok.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(ok_val["approved"], true);
    assert_eq!(ok_val["paid_cloud_api_called"], false);

    // 4. QR Device Pairing Init -> Complete -> List
    let pair_init = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/devices/pair/init")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"api_base_url":"http://127.0.0.1:4000"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(pair_init.status(), StatusCode::OK);
    let pair_val: serde_json::Value =
        serde_json::from_slice(&pair_init.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let pair_token = pair_val["pairing_token"].as_str().unwrap();

    let pair_done = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/devices/pair/complete")
                .header("content-type", "application/json")
                .body(Body::from(format!(
                    r#"{{"pairing_token":"{pair_token}","hostname":"thinkpad-edge-01"}}"#
                )))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(pair_done.status(), StatusCode::OK);

    let list_res = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/devices")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(list_res.status(), StatusCode::OK);
    let devices: serde_json::Value =
        serde_json::from_slice(&list_res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(devices.as_array().unwrap().len(), 1);
    assert_eq!(devices[0]["status"], "paired");
}

#[tokio::test]
async fn runner_capabilities_and_iac_approval_gate_contracts_work() {
    let mock_url = spawn_mock_python_engine().await;
    let app = create_app_with_engines_url(mock_url);

    // Item 16: Runner capabilities contract (Windows, ARM64, bare_metal labels + unsupported reports)
    let caps_res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/v1/runner/capabilities")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(caps_res.status(), StatusCode::OK);
    let caps: serde_json::Value =
        serde_json::from_slice(&caps_res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let labels = caps["supported_targets"].as_array().unwrap();
    assert_eq!(labels.len(), 4);

    let eval_win = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/runner/capabilities/evaluate")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"target_label":"windows/amd64"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(eval_win.status(), StatusCode::OK);
    let win_json: serde_json::Value =
        serde_json::from_slice(&eval_win.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(win_json["supported"], false);
    assert_eq!(
        win_json["unsupported_report"]["reason_code"],
        "UNSUPPORTED_OS_LINUX_FIRST"
    );

    // Item 12: Terraform + Ansible explicit approval gate (HTTP 403 -> HTTP 200 dry-run)
    let plan_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/iac/plan-review")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"environment":"staging"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(plan_res.status(), StatusCode::CREATED);
    let plan_json: serde_json::Value =
        serde_json::from_slice(&plan_res.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let token = plan_json["approval_token"].as_str().unwrap();

    let blocked = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/iac/approve-execute")
                .header("content-type", "application/json")
                .body(Body::from(format!(
                    r#"{{"approval_token":"{token}","explicit_user_approval":false,"confirmed_monthly_usd":8.0}}"#
                )))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(blocked.status(), StatusCode::FORBIDDEN);

    let ok = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/iac/approve-execute")
                .header("content-type", "application/json")
                .body(Body::from(format!(
                    r#"{{"approval_token":"{token}","explicit_user_approval":true,"confirmed_monthly_usd":8.0}}"#
                )))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok.status(), StatusCode::OK);
    let ok_json: serde_json::Value =
        serde_json::from_slice(&ok.into_body().collect().await.unwrap().to_bytes()).unwrap();
    assert_eq!(ok_json["approved"], true);
    assert_eq!(ok_json["paid_step_executed"], false);
}
