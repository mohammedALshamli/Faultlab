pub fn openapi_spec() -> serde_json::Value {
    serde_json::json!({
        "openapi": "3.1.0",
        "info": {
            "title": "FaultLab Control Plane API",
            "version": "0.1.0",
            "description": "Reliability Engineering for AI-Built Software — Phase 0 Control Plane REST & SSE API."
        },
        "servers": [{ "url": "http://localhost:4000", "description": "Local Development" }],
        "paths": {
            "/health/live": {
                "get": { "summary": "Liveness probe", "responses": { "200": { "description": "Alive" } } }
            },
            "/health/ready": {
                "get": { "summary": "Readiness probe", "responses": { "200": { "description": "Ready" } } }
            },
            "/metrics": {
                "get": { "summary": "Prometheus metrics scrape endpoint", "responses": { "200": { "description": "Metrics text" } } }
            },
            "/api/v1/projects": {
                "get": { "summary": "List registered projects", "responses": { "200": { "description": "Project list" } } },
                "post": { "summary": "Register a Git repo or ZIP project", "responses": { "201": { "description": "Created" } } }
            },
            "/api/v1/runs": {
                "get": { "summary": "List assurance runs", "responses": { "200": { "description": "Run list" } } }
            },
            "/api/v1/projects/{id}/runs": {
                "post": { "summary": "Trigger a new assurance run", "responses": { "201": { "description": "Run queued/started" } } }
            },
            "/api/v1/runs/{id}/findings": {
                "get": { "summary": "Get normalized bilingual findings for a run", "responses": { "200": { "description": "Findings list" } } }
            },
            "/api/v1/runs/{id}/stream": {
                "get": { "summary": "SSE stream of stage transitions and CPU/RAM metering ticks", "responses": { "200": { "description": "text/event-stream" } } }
            },
            "/api/v1/approvals": {
                "get": { "summary": "List human approval gates", "responses": { "200": { "description": "Approvals list" } } }
            },
            "/api/v1/approvals/{id}/approve": {
                "post": { "summary": "Approve a pending mutating action bound to plan_sha256", "responses": { "200": { "description": "Approved" } } }
            },
            "/api/v1/approvals/{id}/reject": {
                "post": { "summary": "Reject a pending mutating action safely", "responses": { "200": { "description": "Rejected" } } }
            },
            "/api/v1/advisor/cost": {
                "post": { "summary": "Full Estimation Engine: Free Hosting Advisor, Capacity Specs, Run vs Prod USD/LYD, Team Size & R2/B2/S3", "responses": { "200": { "description": "Estimation breakdown" } } }
            },
            "/api/v1/projects/{id}/analysis": {
                "get": { "summary": "Zero-rewrite analysis: Virtual System Design (+PIC), How It Works, Repo Docs, DB Queries, UI/UX Anti-AI Audit & Minimal Cost", "responses": { "200": { "description": "Analysis report" } } }
            },
            "/api/v1/deployments/plan": {
                "post": { "summary": "Generate zero-rewrite Dockerfile/Compose plan for Dokploy, Dev Branch, Custom VPS, K8s, or AWS Sim", "responses": { "201": { "description": "Deployment plan" } } }
            },
            "/api/v1/deployments/{id}/approve": {
                "post": { "summary": "Single explicit user approval to deploy and verify live (stops before paid step)", "responses": { "200": { "description": "Verified deployment" } } }
            },
            "/api/v1/firebase-lab/test": {
                "post": { "summary": "Firebase Notification Lab push payload validation and delivery test", "responses": { "201": { "description": "FCM probe result" } } }
            },
            "/api/v1/interactive/scale-lab": {
                "post": { "summary": "Interactive Scale Lab bottleneck ramp (DB -> Cache -> LB -> Queues) with sizing & cost", "responses": { "200": { "description": "Scale lab telemetry" } } }
            },
            "/api/v1/interactive/waterfall/{runId}": {
                "get": { "summary": "Request Timing Waterfall (DNS, connect, TLS, server, download, cost/req)", "responses": { "200": { "description": "Waterfall timings" } } }
            },
            "/api/v1/interactive/replay/{runId}": {
                "get": { "summary": "Synchronized Run Replay frames across Topology, Sequence, and Inspector views", "responses": { "200": { "description": "Replay frames" } } }
            },
            "/api/v1/interactive/faults/inject": {
                "post": { "summary": "Inject fault from Unified Fault Catalog (execution, simulation & explanation)", "responses": { "200": { "description": "Fault result" } } }
            },
            "/api/v1/security/fortigate/analyze": {
                "post": { "summary": "Static read-only FortiGate policy & IPsec VPN config analyzer (NISSA/CBL mapped)", "responses": { "200": { "description": "FortiGate findings" } } }
            },
            "/api/v1/security/mcp/audit": {
                "post": { "summary": "AI Agent / MCP tool security & AI-generated code provenance audit", "responses": { "200": { "description": "MCP audit" } } }
            },
            "/api/v1/runs/{id}/report": {
                "get": { "summary": "Bilingual EN/AR Assurance Report separating Measured, Static Analysis, and Predicted results", "responses": { "200": { "description": "Assurance Report" } } }
            },
            "/api/v1/repurposed-devices": {
                "get": { "summary": "List paired repurposed device servers (Linux, Windows, Android)", "responses": { "200": { "description": "Device list" } } }
            },
            "/api/v1/repurposed-devices/pairing": {
                "post": { "summary": "Generate a short-lived QR code and pairing code for zero-command device enrollment", "responses": { "201": { "description": "Pairing session" } } }
            },
            "/api/v1/repurposed-devices/pair": {
                "post": { "summary": "Pair a device with hardware assessment and generate an approval-gated provisioning plan", "responses": { "201": { "description": "Paired device" } } }
            },
            "/api/v1/repurposed-devices/{id}/approve": {
                "post": { "summary": "Approve and deploy a repurposed device server (enforces disk health & 2nd-copy safety gates)", "responses": { "200": { "description": "Device online" } } }
            },
            "/api/v1/repurposed-devices/{id}/test-restore": {
                "post": { "summary": "Run a verified clean-room restore test with SHA-256 checksum and measured RTO", "responses": { "200": { "description": "Restore test result" } } }
            }
        }
    })
}
