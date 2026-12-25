use axum::{
    extract::{MatchedPath, Path, Request, State},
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
use faultlab_contracts::{
    HealthResponse, IntakeAnalysisResult, IntakeRequest, IntakeRunRecord, ProblemDetails,
    ReadinessResponse, RetestFindingRequest, RetestFindingResponse, ScreenSummary, StreamTick,
};
use futures_core::Stream;
use std::convert::Infallible;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, RwLock,
};
use std::time::{Duration, Instant};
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
    intake_runs: Arc<RwLock<Vec<IntakeRunRecord>>>,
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
    create_app_with_engines_url(engines_url)
}

pub fn create_app_with_engines_url(engines_service_url: String) -> Router {
    let state = AppState {
        started_at: Instant::now(),
        requests_total: Arc::new(AtomicU64::new(0)),
        run_counter: Arc::new(AtomicU64::new(0)),
        engines_service_url,
        http_client: reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .expect("build HTTP client"),
        intake_runs: Arc::new(RwLock::new(Vec::new())),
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
        .route(
            "/api/v1/intake/runs/{run_id}/retest/{finding_id}",
            post(retest_intake_finding),
        )
        .layer(middleware::from_fn_with_state(
            state.clone(),
            count_requests,
        ))
        .layer(RequestBodyLimitLayer::new(1024 * 1024))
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
    let body = format!(
        "# HELP faultlab_api_uptime_seconds Control Plane API uptime in seconds.\n\
         # TYPE faultlab_api_uptime_seconds gauge\n\
         faultlab_api_uptime_seconds {uptime:.3}\n\
         # HELP faultlab_api_http_requests_total Total HTTP requests handled.\n\
         # TYPE faultlab_api_http_requests_total counter\n\
         faultlab_api_http_requests_total {total}\n"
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
            status: "scaffold".into(),
        },
        ScreenSummary {
            id: "run_replay".into(),
            index: 3,
            title_en: "Run Replay".into(),
            title_ar: "إعادة تشغيل المسار".into(),
            status: "scaffold".into(),
        },
        ScreenSummary {
            id: "observability".into(),
            index: 4,
            title_en: "Observability & SVG Charts".into(),
            title_ar: "المراقبة والرسوم البيانية".into(),
            status: "scaffold".into(),
        },
        ScreenSummary {
            id: "vps_sizing".into(),
            index: 5,
            title_en: "Minimal-Cost VPS Sizing".into(),
            title_ar: "تحجيم الخوادم بأقل تكلفة".into(),
            status: "scaffold".into(),
        },
        ScreenSummary {
            id: "security_migration".into(),
            index: 6,
            title_en: "Security & Migration".into(),
            title_ar: "الأمن والترحيل".into(),
            status: "scaffold".into(),
        },
        ScreenSummary {
            id: "assurance_report".into(),
            index: 7,
            title_en: "Assurance Report (EN/AR)".into(),
            title_ar: "تقرير الضمان (عربي/إنجليزي)".into(),
            status: "scaffold".into(),
        },
    ])
}

async fn list_intake_runs(State(state): State<AppState>) -> Json<Vec<IntakeRunRecord>> {
    let runs = state.intake_runs.read().expect("read intake runs").clone();
    Json(runs)
}

async fn create_intake_run(
    State(state): State<AppState>,
    Json(req): Json<IntakeRequest>,
) -> Response {
    let repo = req.repo_url.trim();
    if !(repo.starts_with("https://") || repo.starts_with("http://")) || repo.len() < 12 {
        return problem_response(
            StatusCode::BAD_REQUEST,
            "Invalid repository URL",
            "repo_url must be a valid http:// or https:// URL.".into(),
        );
    }
    if req.branch.trim().is_empty() {
        return problem_response(
            StatusCode::BAD_REQUEST,
            "Invalid branch name",
            "branch must not be empty.".into(),
        );
    }

    let endpoint = format!(
        "{}/v1/analysis/intake",
        state.engines_service_url.trim_end_matches('/')
    );
    let upstream = match state.http_client.post(&endpoint).json(&req).send().await {
        Ok(resp) if resp.status().is_success() => resp,
        Ok(resp) => {
            return problem_response(
                StatusCode::BAD_GATEWAY,
                "Analysis engine returned error",
                format!(
                    "Python engines service responded with HTTP {}",
                    resp.status()
                ),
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

    let seq = state.run_counter.fetch_add(1, Ordering::Relaxed) + 1;
    let record = IntakeRunRecord {
        id: format!("run_{seq:04}"),
        repo_url: repo.to_string(),
        branch: req.branch.trim().to_string(),
        status: "completed".into(),
        stack: analysis.stack,
        findings: analysis.findings,
        resource_usage: analysis.resource_usage,
        created_at: now_iso(),
    };

    state
        .intake_runs
        .write()
        .expect("write intake runs")
        .insert(0, record.clone());

    (StatusCode::CREATED, Json(record)).into_response()
}

async fn retest_intake_finding(
    State(state): State<AppState>,
    Path((run_id, finding_id)): Path<(String, String)>,
    Json(mut req): Json<RetestFindingRequest>,
) -> Response {
    let exists = state
        .intake_runs
        .read()
        .expect("read intake runs")
        .iter()
        .any(|r| r.id == run_id && r.findings.iter().any(|f| f.id == finding_id));

    if !exists {
        return problem_response(
            StatusCode::NOT_FOUND,
            "Run or finding not found",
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

    let mut runs = state.intake_runs.write().expect("write intake runs");
    if let Some(run) = runs.iter_mut().find(|r| r.id == run_id) {
        if let Some(finding) = run.findings.iter_mut().find(|f| f.id == finding_id) {
            finding.retest_state = retest.retest_state;
            finding.measured_evidence = retest.measured_evidence;
        }
        return (StatusCode::OK, Json(run.clone())).into_response();
    }

    problem_response(
        StatusCode::NOT_FOUND,
        "Run not found",
        format!("Run '{run_id}' disappeared."),
    )
}

async fn stream_telemetry() -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let mut seq: u64 = 0;
    let stream =
        IntervalStream::new(tokio::time::interval(Duration::from_secs(2))).map(move |_| {
            seq += 1;
            let tick = StreamTick {
                seq,
                cpu_pct: 12.0 + ((seq % 7) as f64) * 1.5,
                ram_mb: 14 + (seq % 4),
                status: "healthy".into(),
                timestamp: now_iso(),
            };
            let data = serde_json::to_string(&tick).unwrap_or_else(|_| "{}".into());
            Ok(Event::default()
                .id(seq.to_string())
                .event("telemetry")
                .data(data))
        });

    Sse::new(stream).keep_alive(KeepAlive::default())
}
