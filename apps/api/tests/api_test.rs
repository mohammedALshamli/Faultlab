use axum::body::Body;
use axum::http::{Request, StatusCode};
use faultlab_api::create_app;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use tower::ServiceExt;

async fn send_req(
    app: &axum::Router,
    method: &str,
    uri: &str,
    body: Option<Value>,
) -> (StatusCode, String, String) {
    let req_body = match body {
        Some(v) => Body::from(v.to_string()),
        None => Body::empty(),
    };
    let req = Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", "application/json")
        .body(req_body)
        .unwrap();
    let res = app.clone().oneshot(req).await.unwrap();
    let status = res.status();
    let content_type = res
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let text = String::from_utf8(bytes.to_vec()).unwrap();
    (status, content_type, text)
}

async fn send_json(
    app: &axum::Router,
    method: &str,
    uri: &str,
    body: Option<Value>,
) -> (StatusCode, String, Value) {
    let (status, ct, text) = send_req(app, method, uri, body).await;
    let val: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    (status, ct, val)
}

#[tokio::test]
async fn responds_to_health_live_and_ready() {
    let app = create_app();
    let (status, _, live) = send_json(&app, "GET", "/health/live", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(live["status"], "ok");

    let (status, _, ready) = send_json(&app, "GET", "/health/ready", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(ready["status"], "ready");
}

#[tokio::test]
async fn exposes_prometheus_metrics() {
    let app = create_app();
    let _ = send_req(&app, "GET", "/health/live", None).await;
    let (status, _, text) = send_req(&app, "GET", "/metrics", None).await;
    assert_eq!(status, StatusCode::OK);
    assert!(text.contains("faultlab_api_http_requests_total"));
}

#[tokio::test]
async fn creates_project_and_triggers_assurance_run() {
    let app = create_app();
    let (status, _, proj) = send_json(
        &app,
        "POST",
        "/api/v1/projects",
        Some(json!({
            "name": "Checkout Service",
            "source_type": "git_repo",
            "repo_url": "https://github.com/example/checkout-service",
            "default_branch": "main",
            "default_mode": "expert"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let proj_id = proj["data"]["id"].as_str().unwrap().to_string();

    let (status, _, run) = send_json(
        &app,
        "POST",
        &format!("/api/v1/projects/{proj_id}/runs"),
        Some(json!({ "user_mode": "expert", "fidelity_level": "L1_LOCAL_COMPOSE" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(run["data"]["status"], "RUNNING");
}

#[tokio::test]
async fn returns_bilingual_normalized_findings_for_seeded_run() {
    let app = create_app();
    let (status, _, res) = send_json(
        &app,
        "GET",
        "/api/v1/runs/run_0194f1a0/findings?severity=CRITICAL",
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(res["data"].as_array().unwrap().len(), 1);
    assert!(res["data"][0]["title_ar"].is_string());
}

#[tokio::test]
async fn calculates_usd_lyd_and_storage_costs() {
    let app = create_app();
    let (status, _, res) = send_json(
        &app,
        "POST",
        "/api/v1/advisor/cost",
        Some(json!({
            "profile": "single_vps",
            "monthly_users": 5000,
            "storage_gb": 100,
            "egress_gb": 500,
            "fx_rate_type": "CUSTOM",
            "custom_lyd_rate": 6.5
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(res["data"]["fx"]["usd_to_lyd"], 6.5);
    assert_eq!(res["data"]["object_storage_comparison"].as_array().unwrap().len(), 3);
}

#[tokio::test]
async fn returns_rfc_9457_problem_details_on_invalid_payload() {
    let app = create_app();
    let (status, ct, body) = send_json(&app, "POST", "/api/v1/projects", Some(json!({ "name": "x" }))).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert!(ct.contains("application/problem+json"));
    assert_eq!(body["status"], 400);
}

#[tokio::test]
async fn repurposed_device_pairing_approval_and_restore_flow() {
    let app = create_app();
    let (status, _, pair_sess) = send_json(&app, "POST", "/api/v1/repurposed-devices/pairing", None).await;
    assert_eq!(status, StatusCode::CREATED);
    let code = pair_sess["data"]["pairing_code"].as_str().unwrap().to_string();
    assert!(code.starts_with("FL-"));
    assert_eq!(code.len(), 12);

    let (status, _, paired) = send_json(
        &app,
        "POST",
        "/api/v1/repurposed-devices/pair",
        Some(json!({
            "pairing_code": code,
            "name": "Pixel 5 Spare",
            "paired_via": "qr_code",
            "remote_access_method": "tailscale",
            "assessment": {
                "platform": "android",
                "os_version": "Android 13",
                "cpu_cores": 8,
                "cpu_model": "Snapdragon 765G",
                "ram_gb": 8,
                "storage_total_gb": 128,
                "storage_free_gb": 82,
                "disk_type": "emmc_flash",
                "disk_health": "HEALTHY",
                "smart_summary": "Flash wear nominal",
                "power_state": "battery_charging",
                "battery_pct": 85,
                "thermal_celsius": 36,
                "network_type": "wifi",
                "network_mbps": 120,
                "supports_docker": false,
                "supports_wsl2": false
            }
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    let dev = &paired["data"];
    let dev_id = dev["id"].as_str().unwrap();
    assert_eq!(dev["status"], "AWAITING_APPROVAL");
    assert_eq!(dev["plan"]["execution_runtime"], "android_lightweight_service");
    assert_eq!(dev["plan"]["open_public_ports"], 0);
    assert_eq!(dev["plan"]["stops_before_paid_step"], true);
    assert_eq!(dev["backup_completeness"], "INCOMPLETE_SINGLE_COPY");

    let (status, _, _) = send_json(
        &app,
        "POST",
        &format!("/api/v1/repurposed-devices/{dev_id}/approve"),
        Some(json!({ "approved_by": "hamsha@faultlab.local" })),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);

    let (status, _, approved) = send_json(
        &app,
        "POST",
        &format!("/api/v1/repurposed-devices/{dev_id}/approve"),
        Some(json!({
            "approved_by": "hamsha@faultlab.local",
            "secondary_copy_target": "Backblaze B2 (offsite-bucket)"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(approved["data"]["status"], "ONLINE");
    assert_eq!(approved["data"]["backup_completeness"], "COMPLETE_MULTI_COPY");

    let (status, _, restore) = send_json(
        &app,
        "POST",
        &format!("/api/v1/repurposed-devices/{dev_id}/test-restore"),
        None,
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(restore["data"]["restore_test"]["status"], "PASSED");
    assert!(restore["data"]["restore_test"]["checksum_sha256"].is_string());
}

#[tokio::test]
async fn failing_disk_blocks_data_roles_but_permits_monitoring_node() {
    let app = create_app();
    let (status, _, blocked) = send_json(
        &app,
        "POST",
        "/api/v1/repurposed-devices/dev_optiplex_failing/approve",
        Some(json!({
            "approved_by": "hamsha@faultlab.local",
            "selected_role": "backup_target",
            "secondary_copy_target": "Cloudflare R2"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(blocked["title"].as_str().unwrap().contains("Disk health gate"));

    let (status, _, allowed) = send_json(
        &app,
        "POST",
        "/api/v1/repurposed-devices/dev_optiplex_failing/approve",
        Some(json!({
            "approved_by": "hamsha@faultlab.local",
            "selected_role": "monitoring_node"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(allowed["data"]["plan"]["selected_role"], "monitoring_node");
    assert_eq!(allowed["data"]["status"], "ONLINE");
}

#[tokio::test]
async fn analysis_estimation_deployment_interactive_and_security_modules() {
    let app = create_app();

    // Analysis
    let (status, _, analysis) = send_json(&app, "GET", "/api/v1/projects/proj_demo_pilot/analysis", None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(analysis["data"]["zero_code_rewrite_verified"], true);
    assert!(!analysis["data"]["db_query_checks"].as_array().unwrap().is_empty());
    assert!(!analysis["data"]["ui_ux_audit"]["checks"].as_array().unwrap().is_empty());
    assert!(analysis["data"]["generated_docs_markdown"]
        .as_str()
        .unwrap()
        .contains("Demo Pilot App"));

    // Estimation
    let (status, _, est) = send_json(
        &app,
        "POST",
        "/api/v1/advisor/cost",
        Some(json!({
            "project_type": "spa_frontend",
            "profile": "single_vps",
            "monthly_users": 12000,
            "storage_gb": 80,
            "egress_gb": 300,
            "services_count": 4,
            "fx_rate_type": "MARKET"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(est["data"]["free_hosting_advisor"].as_array().unwrap().len(), 4);
    let tier_names: Vec<&str> = est["data"]["capacity_tiers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["tier"].as_str().unwrap())
        .collect();
    assert_eq!(tier_names, vec!["Budget", "Recommended", "Growth-ready"]);
    assert!(est["data"]["money_breakdown"]["run_dev_test"]["monthly_usd"].is_number());
    assert!(est["data"]["team_estimation"]["headcount_recommended"].as_u64().unwrap() > 0);

    // Deployment + Firebase Lab
    let (status, _, plan_res) = send_json(
        &app,
        "POST",
        "/api/v1/deployments/plan",
        Some(json!({ "project_id": "proj_demo_pilot", "target": "dokploy", "branch": "dev" })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(plan_res["data"]["status"], "AWAITING_APPROVAL");
    assert_eq!(plan_res["data"]["stops_before_paid_step"], true);
    assert!(plan_res["data"]["generated_dockerfile"].as_str().unwrap().contains("USER node"));
    let dep_id = plan_res["data"]["id"].as_str().unwrap();

    let (status, _, dep_app) = send_json(
        &app,
        "POST",
        &format!("/api/v1/deployments/{dep_id}/approve"),
        Some(json!({ "approved_by": "mohammed@faultlab.local" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(dep_app["data"]["status"], "DEPLOYED_VERIFIED");
    assert_eq!(dep_app["data"]["live_verification"]["health_http_status"], 200);

    let (status, _, fcm) = send_json(
        &app,
        "POST",
        "/api/v1/firebase-lab/test",
        Some(json!({
            "project_id": "demo-pilot-app",
            "target_type": "topic",
            "target_value": "announcements",
            "title": "Test Push",
            "body": "Verified via FaultLab",
            "dry_run": true
        })),
    )
    .await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(fcm["data"]["status"], "DELIVERED_DRY_RUN");

    // Interactive Scale Lab, Waterfall, Fault Catalog
    let (status, _, scale_db) = send_json(
        &app,
        "POST",
        "/api/v1/interactive/scale-lab",
        Some(json!({ "rps": 220, "cache_enabled": false, "load_balancer_replicas": 1, "async_queue_enabled": false })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(scale_db["data"]["active_bottleneck"], "DATABASE");

    let (status, _, scale_lb) = send_json(
        &app,
        "POST",
        "/api/v1/interactive/scale-lab",
        Some(json!({ "rps": 360, "cache_enabled": true, "load_balancer_replicas": 1, "async_queue_enabled": false })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(scale_lb["data"]["active_bottleneck"], "LOAD_BALANCER");

    let (status, _, wf) = send_json(&app, "GET", "/api/v1/interactive/waterfall/run_0194f1a0", None).await;
    assert_eq!(status, StatusCode::OK);
    assert!(!wf["data"]["requests"].as_array().unwrap().is_empty());

    let (status, _, fault) = send_json(
        &app,
        "POST",
        "/api/v1/interactive/faults/inject",
        Some(json!({ "fault_id": "db_pool_exhaustion", "mode": "simulation" })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(fault["data"]["evidence_kind"], "PREDICTED");

    // Security Analyzers + Assurance Report
    let (status, _, fg) = send_json(
        &app,
        "POST",
        "/api/v1/security/fortigate/analyze",
        Some(json!({
            "fortios_version": "7.4",
            "config_text": "config firewall policy\n  edit 1\n    set srcaddr \"all\"\n    set dstaddr \"all\"\n    set action accept\n    set logtraffic disable\n  next\nend\nconfig system interface\n  edit \"wan1\"\n    set allowaccess ping https http telnet\n  next\nend"
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(fg["data"]["findings_count"].as_u64().unwrap() >= 3);

    let (status, _, mcp) = send_json(
        &app,
        "POST",
        "/api/v1/security/mcp/audit",
        Some(json!({
            "server_name": "local-dev-mcp",
            "tools": ["run_shell", "read_file"],
            "allows_shell_exec": true,
            "allows_unscoped_fs": true,
            "ai_generated_code_pct": 80
        })),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert!(mcp["data"]["risks"].as_array().unwrap().len() >= 3);

    let (status, _, report) = send_json(&app, "GET", "/api/v1/runs/run_0194f1a0/report", None).await;
    assert_eq!(status, StatusCode::OK);
    assert!(report["data"]["epistemology_notice_en"]
        .as_str()
        .unwrap()
        .contains("never a guarantee"));
    assert!(report["data"]["measured_summary"].is_object());
    assert!(report["data"]["static_analysis_summary"].is_object());
    assert!(report["data"]["predicted_summary"].is_object());
}
