pub mod db;

use axum::{
    extract::{MatchedPath, Path, Query, Request, State},
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use chrono::{SecondsFormat, Utc};
use db::{ApprovalRecord, Database, PairedDeviceRecord};
use faultlab_contracts::{
    CloudEmulationRun, EvidenceKind, Finding, HealthResponse, IntakeAnalysisResult, IntakeRequest,
    IntakeRunRecord, ProblemDetails, ReadinessResponse, ReportScreenshot, RetestFindingRequest,
    RetestFindingResponse, ScreenSummary, StreamTick, TimelineEvent,
};
use futures_core::Stream;
use serde::Deserialize;
use std::convert::Infallible;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use std::time::{Duration, Instant};
use tokio::sync::broadcast;
use tokio_stream::{wrappers::IntervalStream, StreamExt};
use tower_http::{
    cors::{Any, CorsLayer},
    limit::RequestBodyLimitLayer,
};

#[derive(Clone)]
pub struct AppState {
    started_at: Instant,
    requests_total: Arc<AtomicU64>,
    run_counter: Arc<AtomicU64>,
    engines_service_url: String,
    http_client: reqwest::Client,
    db: Database,
    progress_tx: broadcast::Sender<StreamTick>,
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn problem_response(status: StatusCode, title: &str, detail: String) -> Response {
    let body = ProblemDetails {
        problem_type: format!("https://faultlab.dev/problems/{}", status.as_u16()),
        title: title.to_string(),
        status: status.as_u16(),
        detail,
    };
    let json = serde_json::to_string(&body).unwrap_or_else(|_| "{}".to_string());
    (
        status,
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("application/problem+json"),
        )],
        json,
    )
        .into_response()
}

async fn count_requests(State(state): State<AppState>, req: Request, next: Next) -> Response {
    let _route = req
        .extensions()
        .get::<MatchedPath>()
        .map(|p| p.as_str().to_string());
    let response = next.run(req).await;
    state.requests_total.fetch_add(1, Ordering::Relaxed);
    response
}

pub fn create_app() -> Router {
    let engines_url =
        std::env::var("ENGINES_URL").unwrap_or_else(|_| "http://127.0.0.1:8000".to_string());
    let db_path = std::env::var("FAULTLAB_DB_PATH").unwrap_or_else(|_| "data/faultlab.db".into());
    create_app_with_config(engines_url, db_path)
}

pub fn create_app_with_engines_url(engines_service_url: String) -> Router {
    create_app_with_config(engines_service_url, ":memory:".to_string())
}

pub fn create_app_with_config(engines_service_url: String, db_path: String) -> Router {
    let db = Database::open(&db_path).expect("initialize SQLite database");
    let initial_seq = db.next_run_seq().saturating_sub(1);
    let (progress_tx, _) = broadcast::channel(64);

    let state = AppState {
        started_at: Instant::now(),
        requests_total: Arc::new(AtomicU64::new(0)),
        run_counter: Arc::new(AtomicU64::new(initial_seq)),
        engines_service_url,
        http_client: reqwest::Client::builder()
            .timeout(Duration::from_secs(120))
            .build()
            .expect("build HTTP client"),
        db,
        progress_tx,
    };

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers(Any);

    Router::new()
        .route("/health/live", get(health_live))
        .route("/health/ready", get(health_ready))
        .route("/metrics", get(metrics))
        .route("/api/v1/screens", get(list_screens))
        .route("/api/v1/stream", get(stream_telemetry))
        .route(
            "/api/v1/intake/runs",
            get(list_intake_runs).post(create_intake_run),
        )
        .route("/api/v1/intake/runs/{run_id}", get(get_intake_run))
        .route(
            "/api/v1/intake/runs/{run_id}/retest/{finding_id}",
            post(retest_intake_finding),
        )
        .route("/api/v1/runs/{run_id}/replay", get(get_run_replay))
        .route("/api/v1/reports/{run_id}", get(get_assurance_report))
        .route(
            "/api/v1/reports/{run_id}/pdf",
            get(get_assurance_report_pdf),
        )
        .route("/api/v1/security/scan", post(proxy_security_scan))
        .route("/api/v1/qa/run", post(proxy_qa_run))
        .route("/api/v1/docker/validate", post(proxy_docker_validate))
        // Day 2 Module 9: Load/Failure, Timing Waterfall & Scale Lab
        .route("/api/v1/load/ramp", post(proxy_load_ramp))
        .route("/api/v1/load/waterfall", post(proxy_load_waterfall))
        .route("/api/v1/load/recovery", post(proxy_load_recovery))
        .route("/api/v1/scale/simulate", post(proxy_scale_simulate))
        // Day 2 Module 11: VPS Sizing & CI Cost Gate
        .route("/api/v1/cost/vps-sizing", post(proxy_vps_sizing))
        .route("/api/v1/cost/gate", post(proxy_cost_gate))
        // Day 2 Module 12: Deployment Intelligence + Explicit Approval Gate
        .route("/api/v1/deploy/free-hosting", post(proxy_free_hosting))
        .route("/api/v1/deploy/dokploy/plan", post(create_dokploy_plan))
        .route(
            "/api/v1/deploy/dokploy/execute",
            post(execute_dokploy_approved),
        )
        .route("/api/v1/deploy/backup-advisor", post(proxy_backup_advisor))
        .route("/api/v1/deploy/firebase-lab", post(proxy_firebase_lab))
        // Day 2 Module 13: Specialist Security & NISSA/CBL
        .route(
            "/api/v1/security/specialist",
            post(proxy_specialist_security),
        )
        // Day 2 Module 14: VMware -> Proxmox/ZStack Migration
        .route("/api/v1/migration/vmware", post(proxy_vmware_migration))
        // Day 2 Module 15: Visual Fault Injection
        .route("/api/v1/faults/catalog", get(proxy_fault_catalog))
        .route("/api/v1/faults/inject", post(proxy_fault_inject))
        // Day 2 Module 16: Repurposed Device Server & QR Pairing
        .route("/api/v1/devices", get(list_paired_devices))
        .route("/api/v1/devices/local-probe", get(proxy_device_local_probe))
        .route("/api/v1/devices/assess", post(proxy_device_assess))
        .route("/api/v1/devices/pair/init", post(init_device_pairing))
        .route(
            "/api/v1/devices/pair/complete",
            post(complete_device_pairing),
        )
        // Modules 13b & 13d: AWS Local Emulation & Floci Multi-Cloud Emulators
        .route("/api/v1/emulators/vendors", get(proxy_emulator_vendors))
        .route(
            "/api/v1/emulators/aws/fidelity",
            get(proxy_aws_emulator_fidelity),
        )
        .route(
            "/api/v1/emulators/run",
            post(run_and_attach_cloud_emulation),
        )
        // Gap Closure Modules (Items 1-6, 8-17)
        .route("/api/v1/runner/capabilities", get(get_runner_capabilities))
        .route(
            "/api/v1/runner/capabilities/evaluate",
            post(evaluate_runner_target),
        )
        .route("/api/v1/intake/zip", post(create_zip_intake_run))
        .route("/api/v1/ui-ux/audit", post(run_and_attach_ui_ux_audit))
        .route("/api/v1/db/query-test", post(proxy_db_query_test))
        .route("/api/v1/docs/generate", post(proxy_docs_generate))
        .route(
            "/api/v1/branches/compare-gate",
            post(compare_branches_and_gate),
        )
        .route("/api/v1/k8s/test", post(proxy_k8s_test))
        .route("/api/v1/vps/config-bundle", post(proxy_vps_config_bundle))
        .route("/api/v1/estimation/project", post(proxy_project_estimation))
        .route("/api/v1/iac/plan-review", post(create_iac_plan_review))
        .route(
            "/api/v1/iac/approve-execute",
            post(execute_iac_approved_plan),
        )
        .route("/api/v1/cloud/providers", get(proxy_cloud_providers_list))
        .route(
            "/api/v1/cloud/providers/plan",
            post(proxy_cloud_provider_plan),
        )
        .route("/api/v1/benchmarks", get(proxy_benchmarks_list))
        .route(
            "/api/v1/benchmarks/{id}/profile/{profile}",
            get(proxy_benchmark_profile),
        )
        .route(
            "/api/v1/security/linux-hardening",
            post(proxy_linux_hardening),
        )
        .route("/api/v1/qa/mutation-test", post(proxy_mutation_test))
        .route("/api/v1/deploy/swarm-validate", post(proxy_swarm_validate))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            count_requests,
        ))
        .layer(RequestBodyLimitLayer::new(16 * 1024 * 1024))
        .layer(cors)
        .with_state(state)
}

async fn health_live() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok".into(),
        service: "faultlab-api".into(),
        version: env!("CARGO_PKG_VERSION").into(),
        timestamp: now_iso(),
    })
}

async fn health_ready(State(state): State<AppState>) -> Json<ReadinessResponse> {
    Json(ReadinessResponse {
        status: "ready".into(),
        control_plane: "up".into(),
        engines_service_url: state.engines_service_url,
        minimal_cost_mode: true,
        timestamp: now_iso(),
    })
}

async fn metrics(State(state): State<AppState>) -> impl IntoResponse {
    let uptime = state.started_at.elapsed().as_secs_f64();
    let total = state.requests_total.load(Ordering::Relaxed);
    let runs_count = state.db.list_intake_runs().map(|r| r.len()).unwrap_or(0);
    let body = format!(
        "# HELP faultlab_api_uptime_seconds Control Plane API uptime in seconds.\n\
         # TYPE faultlab_api_uptime_seconds gauge\n\
         faultlab_api_uptime_seconds {uptime:.3}\n\
         # HELP faultlab_api_http_requests_total Total HTTP requests handled.\n\
         # TYPE faultlab_api_http_requests_total counter\n\
         faultlab_api_http_requests_total {total}\n\
         # HELP faultlab_intake_runs_stored Total assurance runs stored in SQLite.\n\
         # TYPE faultlab_intake_runs_stored gauge\n\
         faultlab_intake_runs_stored {runs_count}\n"
    );
    (
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/plain; version=0.0.4; charset=utf-8"),
        )],
        body,
    )
}

async fn list_screens() -> Json<Vec<ScreenSummary>> {
    Json(vec![
        ScreenSummary {
            id: "intake".into(),
            index: 1,
            title_en: "GitHub Intake & Assurance".into(),
            title_ar: "استلام المستودع والفحص".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "scale_lab".into(),
            index: 2,
            title_en: "Scale Lab".into(),
            title_ar: "مختبر التوسّع".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "run_replay".into(),
            index: 3,
            title_en: "Run Replay".into(),
            title_ar: "إعادة تشغيل المسار".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "observability".into(),
            index: 4,
            title_en: "Observability & Faults".into(),
            title_ar: "المراقبة وحقن الأعطال".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "vps_sizing".into(),
            index: 5,
            title_en: "Minimal-Cost VPS & Deploy".into(),
            title_ar: "تحجيم VPS والنشر".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "security_migration".into(),
            index: 6,
            title_en: "Security, Migration & Devices".into(),
            title_ar: "الأمن والترحيل والأجهزة".into(),
            status: "active".into(),
        },
        ScreenSummary {
            id: "assurance_report".into(),
            index: 7,
            title_en: "Assurance Report (EN/AR)".into(),
            title_ar: "تقرير الضمان (عربي/إنجليزي)".into(),
            status: "active".into(),
        },
    ])
}

async fn list_intake_runs(State(state): State<AppState>) -> Response {
    match state.db.list_intake_runs() {
        Ok(runs) => Json(runs).into_response(),
        Err(err) => problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Database read error",
            err,
        ),
    }
}

async fn get_intake_run(State(state): State<AppState>, Path(run_id): Path<String>) -> Response {
    match state.db.get_intake_run(&run_id) {
        Ok(Some(run)) => Json(run).into_response(),
        Ok(None) => problem_response(
            StatusCode::NOT_FOUND,
            "Run not found",
            format!("No intake run '{run_id}' found in database."),
        ),
        Err(err) => problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Database read error",
            err,
        ),
    }
}

fn is_valid_repo_ref(repo: &str) -> bool {
    (repo.starts_with("https://")
        || repo.starts_with("http://")
        || repo.starts_with("file://")
        || std::path::Path::new(repo).exists())
        && repo.len() >= 4
}

fn emit_stage_tick(state: &AppState, run_id: &str, stage: &str, status: &str) {
    let _ = state.progress_tx.send(StreamTick {
        seq: state.requests_total.load(Ordering::Relaxed) + 1,
        cpu_pct: 18.5,
        ram_mb: 16,
        status: status.to_string(),
        timestamp: now_iso(),
        active_run_id: Some(run_id.to_string()),
        stage: Some(stage.to_string()),
    });
}

async fn create_intake_run(
    State(state): State<AppState>,
    Json(req): Json<IntakeRequest>,
) -> Response {
    let repo = req.repo_url.trim();
    if !is_valid_repo_ref(repo) {
        return problem_response(
            StatusCode::BAD_REQUEST,
            "Invalid repository URL",
            "repo_url must be a valid http://, https://, file:// URL, or existing local git repo path."
                .into(),
        );
    }
    if req.branch.trim().is_empty() {
        return problem_response(
            StatusCode::BAD_REQUEST,
            "Invalid branch name",
            "branch must not be empty.".into(),
        );
    }

    let seq = state.run_counter.fetch_add(1, Ordering::Relaxed) + 1;
    let run_id = format!("run_{seq:04}");
    emit_stage_tick(&state, &run_id, "intake_dispatched", "running");

    let endpoint = format!(
        "{}/v1/analysis/intake",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&endpoint).json(&req).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            let status = resp.status();
            let err_body = resp.text().await.unwrap_or_default();
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Analysis engine returned error",
                format!("Python engines service responded with HTTP {status}: {err_body}"),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Analysis engine unavailable",
                format!("Could not reach Python engines service at {endpoint}: {err}"),
            );
        }
    };

    let analysis: IntakeAnalysisResult = match upstream.json().await {
        Ok(parsed) => parsed,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid engine response",
                format!("Failed to decode analysis payload: {err}"),
            );
        }
    };

    let commit_sha = analysis
        .stack
        .commit_sha
        .clone()
        .or_else(|| req.commit_sha.clone());

    let mut timeline = analysis.timeline;
    if timeline.is_empty() {
        timeline.push(TimelineEvent {
            seq: 1,
            timestamp: now_iso(),
            stage: "intake_completed".into(),
            node_id: "control_plane".into(),
            from_actor: "Web UI".into(),
            to_actor: "Rust Control Plane".into(),
            action: "POST /api/v1/intake/runs".into(),
            status: "ok".into(),
            evidence_kind: EvidenceKind::Measured,
            detail: format!(
                "Analyzed {} ({} findings in {}ms)",
                repo,
                analysis.findings.len(),
                analysis.resource_usage.duration_ms
            ),
            latency_ms: analysis.resource_usage.duration_ms,
            payload_json: String::new(),
        });
    }

    let record = IntakeRunRecord {
        id: run_id.clone(),
        repo_url: repo.to_string(),
        branch: req.branch.trim().to_string(),
        commit_sha,
        status: "completed".into(),
        stack: analysis.stack,
        findings: analysis.findings,
        resource_usage: analysis.resource_usage,
        sbom: analysis.sbom,
        qa_result: analysis.qa_result,
        docker_metrics: analysis.docker_metrics,
        emulation_runs: Vec::new(),
        screenshots: Vec::new(),
        timeline,
        created_at: now_iso(),
    };

    if let Err(err) = state.db.save_intake_run(&record) {
        return problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to persist run",
            err,
        );
    }

    emit_stage_tick(&state, &run_id, "intake_completed", "healthy");
    (StatusCode::CREATED, Json(record)).into_response()
}

async fn retest_intake_finding(
    State(state): State<AppState>,
    Path((run_id, finding_id)): Path<(String, String)>,
    Json(mut req): Json<RetestFindingRequest>,
) -> Response {
    let mut run = match state.db.get_intake_run(&run_id) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Run not found",
                format!("No run '{run_id}' found."),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Database read error",
                err,
            );
        }
    };

    if !run.findings.iter().any(|f| f.id == finding_id) {
        return problem_response(
            StatusCode::NOT_FOUND,
            "Finding not found",
            format!("No finding '{finding_id}' found inside run '{run_id}'."),
        );
    }

    req.finding_id = finding_id.clone();
    let endpoint = format!(
        "{}/v1/analysis/retest",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&endpoint).json(&req).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Retest engine error",
                format!(
                    "Python engines service responded with HTTP {}",
                    resp.status()
                ),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Retest engine unavailable",
                format!("Could not reach Python engines service at {endpoint}: {err}"),
            );
        }
    };

    let retest: RetestFindingResponse = match upstream.json().await {
        Ok(parsed) => parsed,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid retest response",
                format!("Failed to decode retest payload: {err}"),
            );
        }
    };

    if let Some(finding) = run.findings.iter_mut().find(|f| f.id == finding_id) {
        finding.retest_state = retest.retest_state;
        finding.measured_evidence = retest.measured_evidence.clone();
    }

    let next_seq = run.timeline.last().map(|e| e.seq + 1).unwrap_or(1);
    run.timeline.push(TimelineEvent {
        seq: next_seq,
        timestamp: now_iso(),
        stage: "finding_retested".into(),
        node_id: "python_engines".into(),
        from_actor: "Rust Control Plane".into(),
        to_actor: "Analysis Engine".into(),
        action: format!("RETEST {finding_id}"),
        status: format!("{:?}", retest.retest_state),
        evidence_kind: EvidenceKind::Measured,
        detail: retest.measured_evidence,
        latency_ms: retest.resource_usage.duration_ms,
        payload_json: String::new(),
    });

    if let Err(err) = state.db.save_intake_run(&run) {
        return problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to persist retest update",
            err,
        );
    }

    emit_stage_tick(&state, &run_id, "finding_retested", "healthy");
    (StatusCode::OK, Json(run)).into_response()
}

async fn get_run_replay(State(state): State<AppState>, Path(run_id): Path<String>) -> Response {
    match state.db.get_timeline(&run_id) {
        Ok(events) if !events.is_empty() => Json(events).into_response(),
        Ok(_) => match state.db.get_intake_run(&run_id) {
            Ok(Some(run)) => Json(run.timeline).into_response(),
            Ok(None) => problem_response(
                StatusCode::NOT_FOUND,
                "Run not found",
                format!("No run '{run_id}' found for replay."),
            ),
            Err(err) => problem_response(StatusCode::INTERNAL_SERVER_ERROR, "Database error", err),
        },
        Err(err) => problem_response(StatusCode::INTERNAL_SERVER_ERROR, "Database error", err),
    }
}

#[derive(Deserialize)]
struct LocaleQuery {
    #[serde(default = "default_en")]
    locale: String,
    #[serde(default = "default_lyd_rate")]
    lyd_rate: f64,
}

fn default_en() -> String {
    "en".to_string()
}

fn default_lyd_rate() -> f64 {
    4.85
}

async fn get_assurance_report(
    State(state): State<AppState>,
    Path(run_id): Path<String>,
    Query(query): Query<LocaleQuery>,
) -> Response {
    let run = match state.db.get_intake_run(&run_id) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Run not found",
                format!("No run '{run_id}' found to generate report."),
            );
        }
        Err(err) => {
            return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "Database error", err);
        }
    };

    let endpoint = format!(
        "{}/v1/reports/generate",
        state.engines_service_url.trim_end_matches('/')
    );
    let payload = serde_json::json!({
        "run": run,
        "locale": query.locale,
        "exchange_rate_lyd_per_usd": query.lyd_rate,
    });
    proxy_json_post(&state, &endpoint, &payload).await
}

async fn get_assurance_report_pdf(
    State(state): State<AppState>,
    Path(run_id): Path<String>,
    Query(query): Query<LocaleQuery>,
) -> Response {
    let run = match state.db.get_intake_run(&run_id) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Run not found",
                format!("No run '{run_id}' found to generate PDF."),
            );
        }
        Err(err) => {
            return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "Database error", err);
        }
    };

    let endpoint = format!(
        "{}/v1/reports/pdf",
        state.engines_service_url.trim_end_matches('/')
    );
    let payload = serde_json::json!({
        "run": run,
        "locale": query.locale,
        "exchange_rate_lyd_per_usd": query.lyd_rate,
    });

    match state
        .http_client
        .post(&endpoint)
        .json(&payload)
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => {
            let renderer = resp
                .headers()
                .get("x-faultlab-pdf-renderer")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("weasyprint")
                .to_string();
            match resp.bytes().await {
                Ok(pdf_bytes) => {
                    let safe_locale = if query.locale.to_lowercase().starts_with("ar") {
                        "ar"
                    } else {
                        "en"
                    };
                    let disposition =
                        format!("inline; filename=\"faultlab-{run_id}-{safe_locale}.pdf\"");
                    (
                        StatusCode::OK,
                        [
                            (
                                header::CONTENT_TYPE,
                                HeaderValue::from_static("application/pdf"),
                            ),
                            (
                                header::CONTENT_DISPOSITION,
                                HeaderValue::from_str(&disposition)
                                    .unwrap_or_else(|_| HeaderValue::from_static("inline")),
                            ),
                            (
                                header::HeaderName::from_static("x-faultlab-pdf-renderer"),
                                HeaderValue::from_str(&renderer)
                                    .unwrap_or_else(|_| HeaderValue::from_static("weasyprint")),
                            ),
                        ],
                        pdf_bytes,
                    )
                        .into_response()
                }
                Err(err) => problem_response(
                    StatusCode::BAD_GATEWAY,
                    "Failed to read PDF bytes",
                    err.to_string(),
                ),
            }
        }
        Ok(resp) => {
            let code = resp.status();
            let text = resp.text().await.unwrap_or_default();
            problem_response(
                StatusCode::BAD_GATEWAY,
                "PDF generator error",
                format!("Engines PDF service returned HTTP {code}: {text}"),
            )
        }
        Err(err) => problem_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "PDF generator unavailable",
            err.to_string(),
        ),
    }
}

async fn proxy_json_post(
    state: &AppState,
    endpoint: &str,
    payload: &serde_json::Value,
) -> Response {
    match state.http_client.post(endpoint).json(payload).send().await {
        Ok(resp) => {
            let status =
                StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
            let body = resp.bytes().await.unwrap_or_default();
            (
                status,
                [(
                    header::CONTENT_TYPE,
                    HeaderValue::from_static("application/json"),
                )],
                body,
            )
                .into_response()
        }
        Err(err) => problem_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "Engine service unavailable",
            format!("Failed calling {endpoint}: {err}"),
        ),
    }
}

async fn proxy_security_scan(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let endpoint = format!(
        "{}/v1/security/scan",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &endpoint, &payload).await
}

async fn proxy_qa_run(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let endpoint = format!(
        "{}/v1/qa/run",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &endpoint, &payload).await
}

async fn proxy_docker_validate(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let endpoint = format!(
        "{}/v1/docker/validate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &endpoint, &payload).await
}

async fn proxy_json_get(state: &AppState, endpoint: &str) -> Response {
    match state.http_client.get(endpoint).send().await {
        Ok(resp) => {
            let status =
                StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
            let body = resp.bytes().await.unwrap_or_default();
            (
                status,
                [(
                    header::CONTENT_TYPE,
                    HeaderValue::from_static("application/json"),
                )],
                body,
            )
                .into_response()
        }
        Err(err) => problem_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "Engine service unavailable",
            format!("Failed calling {endpoint}: {err}"),
        ),
    }
}

async fn proxy_load_ramp(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/load/ramp",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_load_waterfall(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/load/waterfall",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_load_recovery(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/load/recovery",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_scale_simulate(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/scale/simulate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_vps_sizing(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/cost/vps-sizing",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_cost_gate(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/cost/gate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_free_hosting(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/deploy/free-hosting",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_backup_advisor(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/deploy/backup-advisor",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_firebase_lab(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/deploy/firebase-lab",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn create_dokploy_plan(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/deploy/dokploy/plan",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&ep).json(&payload).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Dokploy planner error",
                format!("Engine returned HTTP {}", resp.status()),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Dokploy planner unavailable",
                err.to_string(),
            );
        }
    };
    let mut plan: serde_json::Value = match upstream.json().await {
        Ok(v) => v,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid planner payload",
                err.to_string(),
            );
        }
    };

    let seq = state.requests_total.load(Ordering::Relaxed) + 1;
    let token = format!("apr_{}_{seq}", Utc::now().timestamp_millis());
    let est_usd = plan
        .get("estimated_monthly_usd")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let app_name = plan
        .get("app_name")
        .and_then(|v| v.as_str())
        .unwrap_or("faultlab-app")
        .to_string();

    let rec = ApprovalRecord {
        token: token.clone(),
        target: app_name,
        estimated_monthly_usd: est_usd,
        approved: false,
        plan_json: plan.to_string(),
        created_at: now_iso(),
    };
    if let Err(err) = state.db.save_approval(&rec) {
        return problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed storing approval token",
            err,
        );
    }

    if let Some(obj) = plan.as_object_mut() {
        obj.insert("approval_token".into(), serde_json::Value::String(token));
        obj.insert(
            "status".into(),
            serde_json::Value::String("awaiting_explicit_approval".into()),
        );
    }
    (StatusCode::CREATED, Json(plan)).into_response()
}

#[derive(Deserialize)]
struct DokployExecuteRequest {
    approval_token: String,
    explicit_user_approval: bool,
    confirmed_monthly_usd: f64,
}

async fn execute_dokploy_approved(
    State(state): State<AppState>,
    Json(req): Json<DokployExecuteRequest>,
) -> Response {
    let mut record = match state.db.get_approval(&req.approval_token) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Unknown approval token",
                "Generate a Dokploy deployment plan first to obtain a valid approval token.".into(),
            );
        }
        Err(err) => {
            return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err);
        }
    };

    if !req.explicit_user_approval {
        return problem_response(
            StatusCode::FORBIDDEN,
            "Explicit user approval required",
            format!(
                "Stopped before deploy: estimated cost is ${:.2}/mo. Set explicit_user_approval=true after reviewing cost.",
                record.estimated_monthly_usd
            ),
        );
    }

    if req.confirmed_monthly_usd + 0.001 < record.estimated_monthly_usd {
        return problem_response(
            StatusCode::CONFLICT,
            "Cost confirmation mismatch",
            format!(
                "Confirmed ${:.2}/mo is below planned cost ${:.2}/mo.",
                req.confirmed_monthly_usd, record.estimated_monthly_usd
            ),
        );
    }

    record.approved = true;
    let _ = state.db.save_approval(&record);

    (
        StatusCode::OK,
        Json(serde_json::json!({
            "approval_token": record.token,
            "target": record.target,
            "approved": true,
            "estimated_monthly_usd": record.estimated_monthly_usd,
            "status": "approved_ready_for_dokploy_apply",
            "paid_cloud_api_called": false,
            "detail": "Explicit approval recorded in SQLite. Apply the generated docker-compose.yml and .env to your Dokploy host."
        })),
    )
        .into_response()
}

async fn proxy_specialist_security(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/security/specialist",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_vmware_migration(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/migration/vmware",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_fault_catalog(State(state): State<AppState>) -> Response {
    let ep = format!(
        "{}/v1/faults/catalog",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

async fn proxy_fault_inject(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/faults/inject",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_device_local_probe(State(state): State<AppState>) -> Response {
    let ep = format!(
        "{}/v1/devices/local-probe",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

async fn proxy_device_assess(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/devices/assess",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

#[derive(Deserialize)]
struct PairInitRequest {
    #[serde(default = "default_api_base")]
    api_base_url: String,
}

fn default_api_base() -> String {
    "http://127.0.0.1:4000".to_string()
}

async fn init_device_pairing(
    State(state): State<AppState>,
    Json(req): Json<PairInitRequest>,
) -> Response {
    let seq = state.requests_total.load(Ordering::Relaxed) + 1;
    let ts = Utc::now().timestamp_millis();
    let device_id = format!("dev_{seq:04}");
    let pairing_token = format!("flp_{ts:x}_{seq}");

    let rec = PairedDeviceRecord {
        device_id: device_id.clone(),
        pairing_token: pairing_token.clone(),
        hostname: None,
        status: "pending_qr_scan".into(),
        assessment_json: None,
        created_at: now_iso(),
        paired_at: None,
    };
    if let Err(err) = state.db.save_device(&rec) {
        return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err);
    }

    let ep = format!(
        "{}/v1/devices/pair/qr",
        state.engines_service_url.trim_end_matches('/')
    );
    let payload = serde_json::json!({
        "device_id": device_id,
        "pairing_token": pairing_token,
        "api_base_url": req.api_base_url,
    });
    proxy_json_post(&state, &ep, &payload).await
}

#[derive(Deserialize)]
struct PairCompleteRequest {
    pairing_token: String,
    hostname: String,
    #[serde(default)]
    assessment: Option<serde_json::Value>,
}

async fn complete_device_pairing(
    State(state): State<AppState>,
    Json(req): Json<PairCompleteRequest>,
) -> Response {
    let mut rec = match state.db.get_device_by_token(&req.pairing_token) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Invalid pairing token",
                "No pending QR pairing session found for this token.".into(),
            );
        }
        Err(err) => {
            return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err);
        }
    };

    rec.hostname = Some(req.hostname);
    rec.status = "paired".into();
    rec.paired_at = Some(now_iso());
    rec.assessment_json = req.assessment.map(|v| v.to_string());
    if let Err(err) = state.db.save_device(&rec) {
        return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err);
    }
    (StatusCode::OK, Json(rec)).into_response()
}

async fn list_paired_devices(State(state): State<AppState>) -> Response {
    match state.db.list_devices() {
        Ok(list) => Json(list).into_response(),
        Err(err) => problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err),
    }
}

async fn proxy_emulator_vendors(State(state): State<AppState>) -> Response {
    let ep = format!(
        "{}/v1/emulators/vendors",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

#[derive(Deserialize)]
struct FidelityQuery {
    #[serde(default = "default_aws_services")]
    services: String,
}

fn default_aws_services() -> String {
    "s3,lambda,dynamodb".to_string()
}

async fn proxy_aws_emulator_fidelity(
    State(state): State<AppState>,
    Query(q): Query<FidelityQuery>,
) -> Response {
    let ep = format!(
        "{}/v1/emulators/aws/fidelity?services={}",
        state.engines_service_url.trim_end_matches('/'),
        q.services
    );
    proxy_json_get(&state, &ep).await
}

async fn run_and_attach_cloud_emulation(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let attach_run_id = payload
        .get("attach_to_run_id")
        .and_then(|v| v.as_str())
        .map(String::from);

    let ep = format!(
        "{}/v1/emulators/run",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&ep).json(&payload).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Cloud emulation engine error",
                format!("Engine responded with HTTP {}", resp.status()),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Cloud emulation engine unavailable",
                err.to_string(),
            );
        }
    };

    let emu_run: CloudEmulationRun = match upstream.json().await {
        Ok(parsed) => parsed,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid emulation payload",
                err.to_string(),
            );
        }
    };

    if let Some(run_id) = attach_run_id {
        if let Ok(Some(mut stored)) = state.db.get_intake_run(&run_id) {
            stored.emulation_runs.push(emu_run.clone());
            let next_seq = stored.timeline.last().map(|e| e.seq + 1).unwrap_or(1);
            stored.timeline.push(TimelineEvent {
                seq: next_seq,
                timestamp: now_iso(),
                stage: format!("emulation_{}", emu_run.cloud),
                node_id: "cloud_emulator".into(),
                from_actor: "Rust Control Plane".into(),
                to_actor: emu_run.emulator_name.clone(),
                action: format!("SIMULATED {} ({})", emu_run.cloud, emu_run.emulator_version),
                status: if emu_run.live_emulator_reached {
                    "ok".into()
                } else {
                    "offline".into()
                },
                evidence_kind: EvidenceKind::Simulated,
                detail: format!(
                    "Attached {} checks & {} fidelity scores (SIMULATED, not security evidence).",
                    emu_run.checks.len(),
                    emu_run.fidelity_scores.len()
                ),
                latency_ms: emu_run.checks.iter().map(|c| c.latency_ms).sum(),
                payload_json: String::new(),
            });
            let _ = state.db.save_intake_run(&stored);
        }
    }

    (StatusCode::OK, Json(emu_run)).into_response()
}

// --- Gap Closure Handlers (Items 1-6, 8-17) ---

async fn get_runner_capabilities() -> impl IntoResponse {
    Json(faultlab_runner::detect_capabilities())
}

#[derive(Deserialize)]
struct EvaluateTargetRequest {
    target_label: String,
}

async fn evaluate_runner_target(Json(req): Json<EvaluateTargetRequest>) -> Response {
    let caps = faultlab_runner::detect_capabilities();
    match faultlab_runner::evaluate_target_capability(&caps, &req.target_label) {
        Ok(cap) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "supported": true,
                "capability": cap,
            })),
        )
            .into_response(),
        Err(report) => (
            StatusCode::OK,
            Json(serde_json::json!({
                "supported": false,
                "unsupported_report": report,
            })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
struct ZipIntakeRequest {
    filename: String,
    zip_base64: String,
    #[serde(default = "default_branch_zip")]
    branch: String,
    #[serde(default = "default_en")]
    locale: String,
    #[serde(default = "default_true_flag")]
    run_security: bool,
}

fn default_branch_zip() -> String {
    "zip-upload".to_string()
}

fn default_true_flag() -> bool {
    true
}

async fn create_zip_intake_run(
    State(state): State<AppState>,
    Json(req): Json<ZipIntakeRequest>,
) -> Response {
    if req.filename.trim().is_empty() || req.zip_base64.trim().is_empty() {
        return problem_response(
            StatusCode::BAD_REQUEST,
            "Invalid ZIP upload payload",
            "Both filename and non-empty zip_base64 are required.".into(),
        );
    }
    let seq = state.run_counter.fetch_add(1, Ordering::Relaxed) + 1;
    let run_id = format!("run_{seq:04}");
    emit_stage_tick(&state, &run_id, "zip_intake_dispatched", "running");

    let endpoint = format!(
        "{}/v1/analysis/intake-zip",
        state.engines_service_url.trim_end_matches('/')
    );
    let body = serde_json::json!({
        "filename": req.filename,
        "zip_base64": req.zip_base64,
        "branch": req.branch,
        "locale": req.locale,
        "run_security": req.run_security,
    });
    let upstream = match state.http_client.post(&endpoint).json(&body).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            let status = resp.status();
            let err_body = resp.text().await.unwrap_or_default();
            return problem_response(
                StatusCode::BAD_REQUEST,
                "ZIP intake analysis failed",
                format!("Engine responded with HTTP {status}: {err_body}"),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "Analysis engine unavailable",
                format!("Could not reach Python engines service at {endpoint}: {err}"),
            );
        }
    };

    let analysis: IntakeAnalysisResult = match upstream.json().await {
        Ok(parsed) => parsed,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid ZIP analysis payload",
                format!("Failed to decode analysis payload: {err}"),
            );
        }
    };

    let record = IntakeRunRecord {
        id: run_id.clone(),
        repo_url: format!("zip://{}", req.filename.trim()),
        branch: req.branch,
        commit_sha: analysis.stack.commit_sha.clone(),
        status: "completed".into(),
        stack: analysis.stack,
        findings: analysis.findings,
        resource_usage: analysis.resource_usage,
        sbom: analysis.sbom,
        qa_result: analysis.qa_result,
        docker_metrics: analysis.docker_metrics,
        emulation_runs: Vec::new(),
        screenshots: Vec::new(),
        timeline: analysis.timeline,
        created_at: now_iso(),
    };

    if let Err(err) = state.db.save_intake_run(&record) {
        return problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to persist ZIP run",
            err,
        );
    }

    emit_stage_tick(&state, &run_id, "zip_intake_completed", "healthy");
    (StatusCode::CREATED, Json(record)).into_response()
}

async fn run_and_attach_ui_ux_audit(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let attach_run_id = payload
        .get("attach_to_run_id")
        .and_then(|v| v.as_str())
        .map(String::from);

    let ep = format!(
        "{}/v1/ui-ux/audit",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&ep).json(&payload).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            let err_txt = resp.text().await.unwrap_or_default();
            return problem_response(StatusCode::BAD_GATEWAY, "UI/UX audit engine error", err_txt);
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "UI/UX audit engine unavailable",
                err.to_string(),
            );
        }
    };

    let audit_val: serde_json::Value = match upstream.json().await {
        Ok(v) => v,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid UI/UX audit response",
                err.to_string(),
            );
        }
    };

    if let Some(run_id) = attach_run_id {
        if let Ok(Some(mut stored)) = state.db.get_intake_run(&run_id) {
            if let Some(shots_val) = audit_val.get("screenshots") {
                if let Ok(shots) =
                    serde_json::from_value::<Vec<ReportScreenshot>>(shots_val.clone())
                {
                    stored.screenshots.extend(shots);
                }
            }
            if let Some(f_val) = audit_val.get("findings") {
                if let Ok(findings) = serde_json::from_value::<Vec<Finding>>(f_val.clone()) {
                    stored.findings.extend(findings);
                }
            }
            let _ = state.db.save_intake_run(&stored);
        }
    }

    (StatusCode::OK, Json(audit_val)).into_response()
}

async fn proxy_db_query_test(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/db/query-test",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_docs_generate(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/docs/generate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn compare_branches_and_gate(
    State(state): State<AppState>,
    Json(mut payload): Json<serde_json::Value>,
) -> Response {
    if let Some(obj) = payload.as_object_mut() {
        if let Some(dev_id) = obj
            .get("dev_run_id")
            .and_then(|v| v.as_str())
            .map(String::from)
        {
            if let Ok(Some(dev_run)) = state.db.get_intake_run(&dev_id) {
                if let Ok(val) = serde_json::to_value(dev_run) {
                    obj.insert("dev_run".into(), val);
                }
            }
        }
        if let Some(main_id) = obj
            .get("main_run_id")
            .and_then(|v| v.as_str())
            .map(String::from)
        {
            if let Ok(Some(main_run)) = state.db.get_intake_run(&main_id) {
                if let Ok(val) = serde_json::to_value(main_run) {
                    obj.insert("main_run".into(), val);
                }
            }
        }
    }
    let ep = format!(
        "{}/v1/branches/compare-gate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_k8s_test(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/k8s/test",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_vps_config_bundle(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/vps/config-bundle",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_project_estimation(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/estimation/project",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn create_iac_plan_review(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/iac/plan-review",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&ep).json(&payload).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "IaC review engine error",
                format!("Engine returned HTTP {}", resp.status()),
            );
        }
        Err(err) => {
            return problem_response(
                StatusCode::SERVICE_UNAVAILABLE,
                "IaC review engine unavailable",
                err.to_string(),
            );
        }
    };
    let mut plan: serde_json::Value = match upstream.json().await {
        Ok(v) => v,
        Err(err) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Invalid IaC review payload",
                err.to_string(),
            );
        }
    };

    let seq = state.requests_total.load(Ordering::Relaxed) + 1;
    let token = format!("iac_{}_{seq}", Utc::now().timestamp_millis());
    let est_usd = plan
        .get("estimated_monthly_usd")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.0);
    let target = plan
        .get("environment")
        .and_then(|v| v.as_str())
        .unwrap_or("staging")
        .to_string();

    let rec = ApprovalRecord {
        token: token.clone(),
        target,
        estimated_monthly_usd: est_usd,
        approved: false,
        plan_json: plan.to_string(),
        created_at: now_iso(),
    };
    if let Err(err) = state.db.save_approval(&rec) {
        return problem_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed storing IaC approval token",
            err,
        );
    }

    if let Some(obj) = plan.as_object_mut() {
        obj.insert("approval_token".into(), serde_json::Value::String(token));
        obj.insert(
            "gate_status".into(),
            serde_json::Value::String("awaiting_explicit_approval".into()),
        );
    }
    (StatusCode::CREATED, Json(plan)).into_response()
}

async fn execute_iac_approved_plan(
    State(state): State<AppState>,
    Json(req): Json<DokployExecuteRequest>,
) -> Response {
    let mut record = match state.db.get_approval(&req.approval_token) {
        Ok(Some(r)) => r,
        Ok(None) => {
            return problem_response(
                StatusCode::NOT_FOUND,
                "Unknown IaC approval token",
                "Run /api/v1/iac/plan-review first to obtain a valid approval token.".into(),
            );
        }
        Err(err) => {
            return problem_response(StatusCode::INTERNAL_SERVER_ERROR, "DB error", err);
        }
    };

    if !req.explicit_user_approval {
        return problem_response(
            StatusCode::FORBIDDEN,
            "Explicit IaC approval required",
            format!(
                "Blocked before terraform apply / ansible-playbook: planned cost ${:.2}/mo. Set explicit_user_approval=true after reviewing policy & drift findings.",
                record.estimated_monthly_usd
            ),
        );
    }
    if req.confirmed_monthly_usd + 0.001 < record.estimated_monthly_usd {
        return problem_response(
            StatusCode::CONFLICT,
            "IaC cost confirmation mismatch",
            format!(
                "Confirmed ${:.2}/mo is below planned ${:.2}/mo.",
                req.confirmed_monthly_usd, record.estimated_monthly_usd
            ),
        );
    }

    record.approved = true;
    let _ = state.db.save_approval(&record);
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "approval_token": record.token,
            "environment": record.target,
            "approved": true,
            "estimated_monthly_usd": record.estimated_monthly_usd,
            "status": "approved_dry_run_only",
            "cloud_resources_provisioned": false,
            "paid_step_executed": false,
            "detail": "Explicit Terraform/Ansible approval persisted in SQLite. Zero remote cloud deployment executed ($0.00)."
        })),
    )
        .into_response()
}

async fn proxy_cloud_providers_list(State(state): State<AppState>) -> Response {
    let ep = format!(
        "{}/v1/cloud/providers",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

async fn proxy_cloud_provider_plan(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/cloud/providers/plan",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_benchmarks_list(State(state): State<AppState>) -> Response {
    let ep = format!(
        "{}/v1/benchmarks",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

async fn proxy_benchmark_profile(
    State(state): State<AppState>,
    Path((id, profile)): Path<(String, String)>,
) -> Response {
    let ep = format!(
        "{}/v1/benchmarks/{id}/profile/{profile}",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_get(&state, &ep).await
}

async fn proxy_linux_hardening(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/security/linux-hardening",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_mutation_test(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/qa/mutation-test",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn proxy_swarm_validate(
    State(state): State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> Response {
    let ep = format!(
        "{}/v1/deploy/swarm-validate",
        state.engines_service_url.trim_end_matches('/')
    );
    proxy_json_post(&state, &ep, &payload).await
}

async fn stream_telemetry(
    State(state): State<AppState>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let mut seq: u64 = 0;
    let mut rx = state.progress_tx.subscribe();
    let stream =
        IntervalStream::new(tokio::time::interval(Duration::from_secs(2))).map(move |_| {
            seq += 1;
            let tick = match rx.try_recv() {
                Ok(mut live) => {
                    live.seq = seq;
                    live
                }
                Err(_) => StreamTick {
                    seq,
                    cpu_pct: 12.0 + ((seq % 7) as f64) * 1.5,
                    ram_mb: 14 + (seq % 4),
                    status: "healthy".into(),
                    timestamp: now_iso(),
                    active_run_id: None,
                    stage: None,
                },
            };
            let data = serde_json::to_string(&tick).unwrap_or_else(|_| "{}".into());
            Ok(Event::default()
                .id(seq.to_string())
                .event("telemetry")
                .data(data))
        });

    Sse::new(stream).keep_alive(KeepAlive::default())
}
