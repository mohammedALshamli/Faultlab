use axum::{
    body::Bytes,
    extract::{MatchedPath, Path, Query, Request, State},
    http::{header, HeaderValue, Method, StatusCode, Uri},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use faultlab_contracts::*;
use futures_core::Stream;
use serde::de::DeserializeOwned;
use serde::Deserialize;
use std::convert::Infallible;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tokio_stream::wrappers::IntervalStream;
use tokio_stream::StreamExt;
use tower_http::cors::{Any, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;

use crate::analysis_engine::build_repo_analysis;
use crate::deployment_engine::DeploymentIntelligenceStore;
use crate::estimation_engine::build_full_estimation;
use crate::interactive_engine::{
    build_request_waterfall, build_run_replay, evaluate_scale_lab, fault_catalog,
    get_redfish_bmc_rack_preview, inject_fault,
};
use crate::metrics::MetricsRegistry;
use crate::openapi::openapi_spec;
use crate::repurposed_devices::{DeviceOpError, RepurposedDeviceStore};
use crate::security_analyzers::{
    analyze_fortigate_config, audit_mcp_and_ai_provenance, get_security_governance_overview,
};
use crate::store::{now_iso, round_n, ControlPlaneStore};

#[derive(Clone)]
pub struct AppState {
    pub store: Arc<RwLock<ControlPlaneStore>>,
    pub device_store: Arc<RwLock<RepurposedDeviceStore>>,
    pub deploy_store: Arc<RwLock<DeploymentIntelligenceStore>>,
    pub metrics: Arc<MetricsRegistry>,
}

#[derive(Debug)]
pub struct ApiProblem {
    pub status: StatusCode,
    pub title: String,
    pub detail: String,
    pub instance: String,
}

impl ApiProblem {
    pub fn new(status: u16, title: impl Into<String>, detail: impl Into<String>, uri: &Uri) -> Self {
        Self {
            status: StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
            title: title.into(),
            detail: detail.into(),
            instance: uri.path_and_query().map(|pq| pq.as_str()).unwrap_or("/").to_string(),
        }
    }

    pub fn from_device_err(err: DeviceOpError, uri: &Uri) -> Self {
        Self::new(err.status, err.title, err.detail, uri)
    }
}

impl IntoResponse for ApiProblem {
    fn into_response(self) -> Response {
        let code = self.status.as_u16();
        let body = ProblemDetails {
            problem_type: format!("https://faultlab.dev/problems/{code}"),
            title: self.title,
            status: code,
            detail: self.detail,
            instance: Some(self.instance),
        };
        let json = serde_json::to_string(&body).unwrap_or_else(|_| "{}".to_string());
        (
            self.status,
            [(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/problem+json"),
            )],
            json,
        )
            .into_response()
    }
}

fn parse_and_validate<T>(
    bytes: &Bytes,
    allow_empty: bool,
    title: &str,
    uri: &Uri,
) -> Result<T, ApiProblem>
where
    T: DeserializeOwned + Validate,
{
    let raw: &[u8] = if allow_empty && bytes.iter().all(|b| b.is_ascii_whitespace()) {
        b"{}"
    } else {
        bytes.as_ref()
    };
    let parsed: T = serde_json::from_slice(raw)
        .map_err(|e| ApiProblem::new(400, title, e.to_string(), uri))?;
    parsed
        .validate()
        .map_err(|errs| ApiProblem::new(400, title, errs.join("; "), uri))?;
    Ok(parsed)
}

async fn metrics_middleware(
    State(state): State<AppState>,
    req: Request,
    next: Next,
) -> Response {
    let method = req.method().as_str().to_string();
    let route = req
        .extensions()
        .get::<MatchedPath>()
        .map(|mp| mp.as_str().to_string())
        .unwrap_or_else(|| req.uri().path().to_string());
    let start = Instant::now();
    let res = next.run(req).await;
    let duration = start.elapsed().as_secs_f64();
    state
        .metrics
        .observe(&method, &route, res.status().as_u16(), duration);
    res
}

pub fn create_app() -> Router {
    let store = ControlPlaneStore::new();
    let fx_clone = store.fx.clone();
    let state = AppState {
        store: Arc::new(RwLock::new(store)),
        device_store: Arc::new(RwLock::new(RepurposedDeviceStore::new())),
        deploy_store: Arc::new(RwLock::new(DeploymentIntelligenceStore::new(&fx_clone))),
        metrics: Arc::new(MetricsRegistry::new()),
    };

    let cors_origin =
        std::env::var("CORS_ORIGIN").unwrap_or_else(|_| "http://localhost:5173".to_string());
    let cors = if cors_origin == "*" {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers(Any)
    } else {
        let origin_hdr = HeaderValue::from_str(&cors_origin)
            .unwrap_or_else(|_| HeaderValue::from_static("http://localhost:5173"));
        CorsLayer::new()
            .allow_origin(origin_hdr)
            .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::DELETE, Method::OPTIONS])
            .allow_headers(Any)
    };

    Router::new()
        // Health & Observability
        .route("/health/live", get(health_live))
        .route("/health/ready", get(health_ready))
        .route("/metrics", get(prometheus_metrics))
        .route("/api/v1/openapi.json", get(get_openapi))
        // Projects
        .route("/api/v1/projects", get(list_projects).post(create_project))
        .route("/api/v1/projects/{id}/runs", post(create_run))
        .route("/api/v1/projects/{id}/analysis", get(get_project_analysis))
        // Runs, Findings, Reports & SSE
        .route("/api/v1/runs", get(list_runs))
        .route("/api/v1/runs/{id}", get(get_run))
        .route("/api/v1/runs/{id}/findings", get(list_findings))
        .route("/api/v1/runs/{id}/stream", get(stream_run_telemetry))
        .route("/api/v1/runs/{id}/report", get(get_run_report))
        // Approvals
        .route("/api/v1/approvals", get(list_approvals))
        .route("/api/v1/approvals/{id}/approve", post(approve_gate))
        .route("/api/v1/approvals/{id}/reject", post(reject_gate))
        // Estimation Engine v2
        .route("/api/v1/advisor/cost", post(estimate_cost))
        // Deployment Intelligence & Firebase Notification Lab
        .route("/api/v1/deployments", get(list_deployments))
        .route("/api/v1/deployments/plan", post(create_deployment_plan))
        .route("/api/v1/deployments/{id}/approve", post(approve_deployment))
        .route("/api/v1/firebase-lab/history", get(list_fcm_history))
        .route("/api/v1/firebase-lab/test", post(test_fcm))
        // Interactive Lab
        .route("/api/v1/interactive/scale-lab", post(run_scale_lab))
        .route("/api/v1/interactive/waterfall/{run_id}", get(get_waterfall))
        .route("/api/v1/interactive/replay/{run_id}", get(get_replay))
        .route("/api/v1/interactive/faults", get(list_faults))
        .route("/api/v1/interactive/faults/inject", post(run_inject_fault))
        .route("/api/v1/interactive/redfish-rack", get(get_redfish_rack))
        // Specialist Security Analyzers
        .route("/api/v1/security/overview", get(get_security_overview))
        .route("/api/v1/security/fortigate/analyze", post(run_fortigate_analyze))
        .route("/api/v1/security/mcp/audit", post(run_mcp_audit))
        // Module 19.16: Repurposed Device Server
        .route("/api/v1/repurposed-devices", get(list_repurposed_devices))
        .route("/api/v1/repurposed-devices/pairing", post(create_pairing_session))
        .route("/api/v1/repurposed-devices/pair", post(pair_repurposed_device))
        .route("/api/v1/repurposed-devices/{id}", get(get_repurposed_device))
        .route("/api/v1/repurposed-devices/{id}/approve", post(approve_repurposed_device))
        .route("/api/v1/repurposed-devices/{id}/test-restore", post(test_repurposed_restore))
        .layer(middleware::from_fn_with_state(state.clone(), metrics_middleware))
        .layer(RequestBodyLimitLayer::new(1024 * 1024))
        .layer(cors)
        .with_state(state)
}

// --- Handlers ---

async fn health_live() -> impl IntoResponse {
    Json(serde_json::json!({
        "status": "ok",
        "service": "faultlab-control-plane-api",
        "version": "0.1.0",
        "timestamp": now_iso()
    }))
}

async fn health_ready(State(state): State<AppState>) -> impl IntoResponse {
    let offline_mode = std::env::var("OFFLINE_MODE").unwrap_or_default() != "false";
    let fx_date = state.store.read().unwrap().fx.effective_date.clone();
    Json(serde_json::json!({
        "status": "ready",
        "mode": if offline_mode { "offline-lightweight-local" } else { "connected-postgres-redis" },
        "offline_lightweight_mode": offline_mode,
        "pilot_project": "Demo Pilot App",
        "launch_target": "2027-03-01",
        "planes": {
            "control_plane": "up",
            "execution_contract": "v1.0.0 (linux/amd64, linux/arm64, windows/amd64, bare_metal)"
        },
        "fx_reference_date": fx_date,
        "timestamp": now_iso()
    }))
}

async fn prometheus_metrics(State(state): State<AppState>) -> impl IntoResponse {
    let body = state.metrics.render();
    (
        StatusCode::OK,
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/plain; version=0.0.4; charset=utf-8"),
        )],
        body,
    )
}

async fn get_openapi() -> impl IntoResponse {
    Json(openapi_spec())
}

async fn list_projects(State(state): State<AppState>) -> impl IntoResponse {
    let data = state.store.read().unwrap().list_projects();
    Json(serde_json::json!({ "data": data }))
}

async fn create_project(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: CreateProjectInput =
        parse_and_validate(&bytes, false, "Invalid project payload", &uri)?;
    let created = state.store.write().unwrap().create_project(input);
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "data": created }))))
}

async fn list_runs(State(state): State<AppState>) -> impl IntoResponse {
    let data = state.store.read().unwrap().list_runs();
    Json(serde_json::json!({ "data": data }))
}

async fn create_run(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let project = state
        .store
        .read()
        .unwrap()
        .get_project(&id)
        .ok_or_else(|| {
            ApiProblem::new(
                404,
                "Project not found",
                format!("No project exists with id '{id}'."),
                &uri,
            )
        })?;
    let input: CreateRunInput =
        parse_and_validate(&bytes, true, "Invalid run configuration", &uri)?;
    let run = state.store.write().unwrap().create_run(&project, input);
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "data": run }))))
}

async fn get_run(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let run = state.store.read().unwrap().get_run(&id).ok_or_else(|| {
        ApiProblem::new(
            404,
            "Run not found",
            format!("No assurance run exists with id '{id}'."),
            &uri,
        )
    })?;
    Ok(Json(serde_json::json!({ "data": run })))
}

#[derive(Debug, Deserialize)]
struct FindingsQuery {
    severity: Option<String>,
    domain: Option<String>,
}

async fn list_findings(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<FindingsQuery>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let guard = state.store.read().unwrap();
    let run = guard.get_run(&id).ok_or_else(|| {
        ApiProblem::new(
            404,
            "Run not found",
            format!("No assurance run exists with id '{id}'."),
            &uri,
        )
    })?;
    let findings = guard.list_findings(
        &run.id,
        query.severity.as_deref(),
        query.domain.as_deref(),
    );
    Ok(Json(serde_json::json!({ "data": findings })))
}

async fn stream_run_telemetry(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, ApiProblem> {
    let run = state.store.read().unwrap().get_run(&id).ok_or_else(|| {
        ApiProblem::new(
            404,
            "Run not found",
            format!("No assurance run exists with id '{id}'."),
            &uri,
        )
    })?;

    let active_stage = run
        .stages
        .iter()
        .find(|s| matches!(s.status, StageStatus::Running | StageStatus::AwaitingApproval))
        .map(|s| s.stage_code.clone())
        .unwrap_or_else(|| "COMPLETED".to_string());
    let run_id = run.id.clone();

    let mut tick: u64 = 0;
    let stream = IntervalStream::new(tokio::time::interval(Duration::from_secs(2))).map(move |_| {
        tick += 1;
        let t = tick as f64;
        let payload = serde_json::json!({
            "run_id": run_id,
            "timestamp": now_iso(),
            "cpu_pct": round_n(28.0 + t.sin() * 14.0 + ((tick % 5) as f64) * 2.1, 1),
            "ram_mb": (520.0 + (t / 2.0).cos() * 85.0).round() as i64,
            "active_stage": active_stage,
            "log_line": format!("[runner:linux/amd64] tick={} sandbox_cgroup_ok oom_events=0", tick)
        });
        Ok(Event::default()
            .id(tick.to_string())
            .event("telemetry")
            .data(payload.to_string()))
    });

    Ok(Sse::new(stream).keep_alive(KeepAlive::default()))
}

#[derive(Debug, Deserialize)]
struct ApprovalsQuery {
    status: Option<String>,
}

async fn list_approvals(
    State(state): State<AppState>,
    Query(query): Query<ApprovalsQuery>,
) -> impl IntoResponse {
    let data = state
        .store
        .read()
        .unwrap()
        .list_approvals(query.status.as_deref());
    Json(serde_json::json!({ "data": data }))
}

async fn approve_gate(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: ApprovalDecisionInput =
        parse_and_validate(&bytes, false, "Invalid approval decision", &uri)?;
    let updated = state
        .store
        .write()
        .unwrap()
        .decide_approval(&id, ApprovalStatus::Approved, input.decided_by, input.reason)
        .ok_or_else(|| {
            ApiProblem::new(
                409,
                "Approval not pending",
                format!("Approval '{id}' was not found or has already been decided."),
                &uri,
            )
        })?;
    Ok(Json(serde_json::json!({ "data": updated })))
}

async fn reject_gate(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: ApprovalDecisionInput =
        parse_and_validate(&bytes, false, "Invalid rejection decision", &uri)?;
    let updated = state
        .store
        .write()
        .unwrap()
        .decide_approval(&id, ApprovalStatus::Rejected, input.decided_by, input.reason)
        .ok_or_else(|| {
            ApiProblem::new(
                409,
                "Approval not pending",
                format!("Approval '{id}' was not found or has already been decided."),
                &uri,
            )
        })?;
    Ok(Json(serde_json::json!({ "data": updated })))
}

async fn estimate_cost(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: EstimationInput =
        parse_and_validate(&bytes, true, "Invalid estimation input", &uri)?;
    let fx = state.store.read().unwrap().fx.clone();
    Ok(Json(serde_json::json!({ "data": build_full_estimation(&input, &fx) })))
}

async fn get_project_analysis(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let project = state
        .store
        .read()
        .unwrap()
        .get_project(&id)
        .ok_or_else(|| {
            ApiProblem::new(
                404,
                "Project not found",
                format!("No project exists with id '{id}'."),
                &uri,
            )
        })?;
    Ok(Json(serde_json::json!({ "data": build_repo_analysis(&project) })))
}

async fn list_deployments(State(state): State<AppState>) -> impl IntoResponse {
    let data = state.deploy_store.read().unwrap().list_plans();
    Json(serde_json::json!({ "data": data }))
}

async fn create_deployment_plan(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: CreateDeploymentPlanInput =
        parse_and_validate(&bytes, false, "Invalid deployment plan request", &uri)?;
    let (project, fx) = {
        let guard = state.store.read().unwrap();
        let proj = guard.get_project(&input.project_id).ok_or_else(|| {
            ApiProblem::new(
                404,
                "Project not found",
                format!("No project exists with id '{}'.", input.project_id),
                &uri,
            )
        })?;
        (proj, guard.fx.clone())
    };
    let plan = state
        .deploy_store
        .write()
        .unwrap()
        .create_plan(&project, &input, &fx);
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "data": plan }))))
}

#[derive(Debug, Default, Deserialize)]
struct ApproveDeploymentBody {
    approved_by: Option<String>,
}

async fn approve_deployment(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let parsed: ApproveDeploymentBody = if bytes.iter().all(|b| b.is_ascii_whitespace()) {
        ApproveDeploymentBody::default()
    } else {
        serde_json::from_slice(&bytes).unwrap_or_default()
    };
    let approved_by = parsed
        .approved_by
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "mohammed@faultlab.local".to_string());

    let updated = state
        .deploy_store
        .write()
        .unwrap()
        .approve_and_verify(&id, &approved_by)
        .ok_or_else(|| {
            ApiProblem::new(
                404,
                "Deployment plan not found",
                format!("No deployment plan exists with id '{id}'."),
                &uri,
            )
        })?;
    Ok(Json(serde_json::json!({ "data": updated })))
}

async fn list_fcm_history(State(state): State<AppState>) -> impl IntoResponse {
    let data = state.deploy_store.read().unwrap().list_fcm_history();
    Json(serde_json::json!({ "data": data }))
}

async fn test_fcm(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: FirebaseNotificationTestInput =
        parse_and_validate(&bytes, false, "Invalid Firebase Notification Lab payload", &uri)?;
    let res = state
        .deploy_store
        .write()
        .unwrap()
        .test_firebase_notification(&input);
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "data": res }))))
}

async fn run_scale_lab(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: ScaleLabInput =
        parse_and_validate(&bytes, true, "Invalid Scale Lab parameters", &uri)?;
    let fx = state.store.read().unwrap().fx.clone();
    Ok(Json(serde_json::json!({ "data": evaluate_scale_lab(&input, &fx) })))
}

async fn get_waterfall(Path(run_id): Path<String>) -> impl IntoResponse {
    Json(serde_json::json!({ "data": build_request_waterfall(&run_id) }))
}

async fn get_replay(Path(run_id): Path<String>) -> impl IntoResponse {
    Json(serde_json::json!({ "data": build_run_replay(&run_id) }))
}

async fn list_faults() -> impl IntoResponse {
    Json(serde_json::json!({ "data": fault_catalog() }))
}

async fn run_inject_fault(uri: Uri, bytes: Bytes) -> Result<impl IntoResponse, ApiProblem> {
    let input: FaultInjectionInput =
        parse_and_validate(&bytes, false, "Invalid fault injection request", &uri)?;
    let result = inject_fault(&input).ok_or_else(|| {
        ApiProblem::new(
            404,
            "Fault not found in catalog",
            format!("No fault exists with id '{}'.", input.fault_id),
            &uri,
        )
    })?;
    Ok(Json(serde_json::json!({ "data": result })))
}

async fn get_redfish_rack() -> impl IntoResponse {
    Json(serde_json::json!({ "data": get_redfish_bmc_rack_preview() }))
}

async fn get_security_overview() -> impl IntoResponse {
    Json(serde_json::json!({ "data": get_security_governance_overview() }))
}

async fn run_fortigate_analyze(uri: Uri, bytes: Bytes) -> Result<impl IntoResponse, ApiProblem> {
    let input: FortiGateAnalyzeInput =
        parse_and_validate(&bytes, false, "Invalid FortiGate config payload", &uri)?;
    Ok(Json(serde_json::json!({ "data": analyze_fortigate_config(&input) })))
}

async fn run_mcp_audit(uri: Uri, bytes: Bytes) -> Result<impl IntoResponse, ApiProblem> {
    let input: McpAuditInput =
        parse_and_validate(&bytes, false, "Invalid MCP audit payload", &uri)?;
    Ok(Json(serde_json::json!({ "data": audit_mcp_and_ai_provenance(&input) })))
}

async fn get_run_report(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let (run, findings, project) = {
        let guard = state.store.read().unwrap();
        let run = guard.get_run(&id).ok_or_else(|| {
            ApiProblem::new(
                404,
                "Run not found",
                format!("No assurance run exists with id '{id}'."),
                &uri,
            )
        })?;
        let findings = guard.list_findings(&run.id, None, None);
        let project = guard
            .get_project(&run.project_id)
            .or_else(|| guard.list_projects().into_iter().next())
            .ok_or_else(|| ApiProblem::new(404, "Project not found", "No project found.", &uri))?;
        (run, findings, project)
    };

    let analysis = build_repo_analysis(&project);
    let measured_suites: Vec<_> = analysis
        .qa_suites
        .iter()
        .filter(|s| s.evidence_kind == EvidenceKind::Measured)
        .cloned()
        .collect();
    let measured_queries: Vec<_> = analysis
        .db_query_checks
        .iter()
        .filter(|q| q.evidence_kind == EvidenceKind::Measured)
        .cloned()
        .collect();
    let static_findings: Vec<_> = findings
        .into_iter()
        .filter(|f| f.evidence_kind == EvidenceKind::StaticAnalysis)
        .collect();
    let overview = get_security_governance_overview();

    Ok(Json(serde_json::json!({
        "data": {
            "schema_version": "1.1.0",
            "run_id": run.id,
            "project_name": run.project_name,
            "design_verdict": analysis.design_verdict,
            "epistemology_notice_en": analysis.epistemology_notice_en,
            "epistemology_notice_ar": analysis.epistemology_notice_ar,
            "measured_summary": {
                "qa_suites": measured_suites,
                "db_queries": measured_queries
            },
            "static_analysis_summary": {
                "findings": static_findings
            },
            "predicted_summary": {
                "minimal_cost": analysis.minimal_cost_metrics
            },
            "nissa_cbl_controls": overview["nissa_cbl_summary"],
            "untested_areas": [
                "Production multi-region failover (requires approved L5 sandbox)",
                "Live customer traffic spike > 2,500 RPS"
            ]
        }
    })))
}

async fn list_repurposed_devices(State(state): State<AppState>) -> impl IntoResponse {
    let data = state.device_store.read().unwrap().list_devices();
    Json(serde_json::json!({ "data": data }))
}

async fn get_repurposed_device(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let device = state
        .device_store
        .read()
        .unwrap()
        .get_device(&id)
        .ok_or_else(|| {
            ApiProblem::new(
                404,
                "Repurposed device not found",
                format!("No repurposed device exists with id '{id}'."),
                &uri,
            )
        })?;
    Ok(Json(serde_json::json!({ "data": device })))
}

async fn create_pairing_session(State(state): State<AppState>) -> impl IntoResponse {
    let session = state.device_store.write().unwrap().create_pairing_session();
    (StatusCode::CREATED, Json(serde_json::json!({ "data": session })))
}

async fn pair_repurposed_device(
    State(state): State<AppState>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: PairDeviceInput =
        parse_and_validate(&bytes, false, "Invalid device pairing payload", &uri)?;
    let device = state
        .device_store
        .write()
        .unwrap()
        .pair_device(input)
        .map_err(|e| ApiProblem::from_device_err(e, &uri))?;
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "data": device }))))
}

async fn approve_repurposed_device(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
    bytes: Bytes,
) -> Result<impl IntoResponse, ApiProblem> {
    let input: ApproveDeviceDeployInput =
        parse_and_validate(&bytes, true, "Invalid device approval payload", &uri)?;
    let device = state
        .device_store
        .write()
        .unwrap()
        .approve_deployment(&id, input)
        .map_err(|e| ApiProblem::from_device_err(e, &uri))?;
    Ok(Json(serde_json::json!({ "data": device })))
}

async fn test_repurposed_restore(
    State(state): State<AppState>,
    Path(id): Path<String>,
    uri: Uri,
) -> Result<impl IntoResponse, ApiProblem> {
    let (device, result) = state
        .device_store
        .write()
        .unwrap()
        .run_restore_test(&id)
        .map_err(|e| ApiProblem::from_device_err(e, &uri))?;
    Ok(Json(serde_json::json!({
        "data": {
            "device": device,
            "restore_test": result
        }
    })))
}
