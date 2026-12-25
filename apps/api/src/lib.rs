use axum::{
    extract::{MatchedPath, Request, State},
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::get,
    Json, Router,
};
use chrono::{SecondsFormat, Utc};
use faultlab_contracts::{HealthResponse, ReadinessResponse, ScreenSummary, StreamTick};
use futures_core::Stream;
use std::convert::Infallible;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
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
    engines_service_url: String,
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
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
    let engines_service_url =
        std::env::var("ENGINES_URL").unwrap_or_else(|_| "http://127.0.0.1:8000".to_string());

    let state = AppState {
        started_at: Instant::now(),
        requests_total: Arc::new(AtomicU64::new(0)),
        engines_service_url,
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
            status: "scaffold".into(),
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
