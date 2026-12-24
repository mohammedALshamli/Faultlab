import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import client from 'prom-client';
import {
  ApprovalDecisionInputSchema,
  ApproveDeviceDeployInputSchema,
  CreateDeploymentPlanInputSchema,
  CreateProjectInputSchema,
  CreateRunInputSchema,
  EstimationInputSchema,
  FaultInjectionInputSchema,
  FirebaseNotificationTestInputSchema,
  FortiGateAnalyzeInputSchema,
  McpAuditInputSchema,
  PairDeviceInputSchema,
  ScaleLabInputSchema,
} from '@faultlab/contracts';
import { ControlPlaneStore } from './store.js';
import { RepurposedDeviceStore } from './repurposedDevices.js';
import { buildRepoAnalysis } from './analysisEngine.js';
import { buildFullEstimation } from './estimationEngine.js';
import { DeploymentIntelligenceStore } from './deploymentEngine.js';
import {
  buildRequestWaterfall,
  buildRunReplay,
  evaluateScaleLab,
  FAULT_CATALOG,
  getRedfishBmcRackPreview,
  injectFault,
} from './interactiveEngine.js';
import {
  analyzeFortiGateConfig,
  auditMcpAndAiProvenance,
  getSecurityGovernanceOverview,
} from './securityAnalyzers.js';
import { openApiSpec } from './openapi.js';

export function createApp(options?: { loggerLevel?: string }) {
  const app = express();
  const store = new ControlPlaneStore();
  const deviceStore = new RepurposedDeviceStore();
  const deployStore = new DeploymentIntelligenceStore(store.fx);

  const logger = pino({
    level: options?.loggerLevel ?? process.env.LOG_LEVEL ?? 'info',
  });

  // Prometheus registry isolated per app instance (prevents duplicate registration in tests)
  const register = new client.Registry();
  client.collectDefaultMetrics({ register, prefix: 'faultlab_api_' });

  const httpRequestsTotal = new client.Counter({
    name: 'faultlab_api_http_requests_total',
    help: 'Total HTTP requests received by FaultLab Control Plane API',
    labelNames: ['method', 'route', 'status_code'] as const,
    registers: [register],
  });

  const httpRequestDuration = new client.Histogram({
    name: 'faultlab_api_http_request_duration_seconds',
    help: 'HTTP request latency in seconds',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
    registers: [register],
  });

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(pinoHttp({ logger, autoLogging: options?.loggerLevel !== 'silent' }));

  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durationSec = Number(process.hrtime.bigint() - start) / 1e9;
      const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
      const labels = {
        method: req.method,
        route,
        status_code: String(res.statusCode),
      };
      httpRequestsTotal.inc(labels);
      httpRequestDuration.observe(labels, durationSec);
    });
    next();
  });

  // --- Health & Observability ---

  app.get('/health/live', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'faultlab-control-plane-api',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/health/ready', (_req, res) => {
    res.json({
      status: 'ready',
      mode: process.env.OFFLINE_MODE === 'false' ? 'connected-postgres-redis' : 'offline-lightweight-local',
      offline_lightweight_mode: process.env.OFFLINE_MODE !== 'false',
      pilot_project: 'Demo Pilot App',
      launch_target: '2027-03-01',
      planes: {
        control_plane: 'up',
        execution_contract: 'v1.0.0 (linux/amd64, linux/arm64, windows/amd64, bare_metal)',
      },
      fx_reference_date: store.fx.effective_date,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });

  // --- Projects ---

  app.get('/api/v1/projects', (_req, res) => {
    res.json({ data: store.listProjects() });
  });

  app.post('/api/v1/projects', (req, res, next) => {
    const parsed = CreateProjectInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid project payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const created = store.createProject(parsed.data);
    res.status(201).json({ data: created });
  });

  // --- Assurance Runs & SSE ---

  app.get('/api/v1/runs', (_req, res) => {
    res.json({ data: store.listRuns() });
  });

  app.post('/api/v1/projects/:id/runs', (req, res, next) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      return next({
        status: 404,
        title: 'Project not found',
        detail: `No project exists with id '${req.params.id}'.`,
      });
    }
    const parsed = CreateRunInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid run configuration',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const run = store.createRun(project, parsed.data);
    res.status(201).json({ data: run });
  });

  app.get('/api/v1/runs/:id', (req, res, next) => {
    const run = store.getRun(req.params.id);
    if (!run) {
      return next({
        status: 404,
        title: 'Run not found',
        detail: `No assurance run exists with id '${req.params.id}'.`,
      });
    }
    res.json({ data: run });
  });

  app.get('/api/v1/runs/:id/findings', (req, res, next) => {
    const run = store.getRun(req.params.id);
    if (!run) {
      return next({
        status: 404,
        title: 'Run not found',
        detail: `No assurance run exists with id '${req.params.id}'.`,
      });
    }
    const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
    const domain = typeof req.query.domain === 'string' ? req.query.domain : undefined;
    res.json({ data: store.listFindings(run.id, { severity, domain }) });
  });

  app.get('/api/v1/runs/:id/stream', (req, res, next) => {
    const run = store.getRun(req.params.id);
    if (!run) {
      return next({
        status: 404,
        title: 'Run not found',
        detail: `No assurance run exists with id '${req.params.id}'.`,
      });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let tick = 0;
    const sendTick = () => {
      tick += 1;
      const payload = {
        run_id: run.id,
        timestamp: new Date().toISOString(),
        cpu_pct: Number((28 + Math.sin(tick) * 14 + (tick % 5) * 2.1).toFixed(1)),
        ram_mb: Math.round(520 + Math.cos(tick / 2) * 85),
        active_stage: run.stages.find((s) => s.status === 'RUNNING' || s.status === 'AWAITING_APPROVAL')?.stage_code ?? 'COMPLETED',
        log_line: `[runner:linux/amd64] tick=${tick} sandbox_cgroup_ok oom_events=0`,
      };
      res.write(`id: ${tick}\nevent: telemetry\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    sendTick();
    const interval = setInterval(sendTick, 2000);
    req.on('close', () => {
      clearInterval(interval);
      res.end();
    });
  });

  // --- Human Approval Gates ---

  app.get('/api/v1/approvals', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    res.json({ data: store.listApprovals(status) });
  });

  app.post('/api/v1/approvals/:id/approve', (req, res, next) => {
    const parsed = ApprovalDecisionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid approval decision',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const updated = store.decideApproval(req.params.id, 'APPROVED', parsed.data.decided_by, parsed.data.reason);
    if (!updated) {
      return next({
        status: 409,
        title: 'Approval not pending',
        detail: `Approval '${req.params.id}' was not found or has already been decided.`,
      });
    }
    res.json({ data: updated });
  });

  app.post('/api/v1/approvals/:id/reject', (req, res, next) => {
    const parsed = ApprovalDecisionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid rejection decision',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const updated = store.decideApproval(req.params.id, 'REJECTED', parsed.data.decided_by, parsed.data.reason);
    if (!updated) {
      return next({
        status: 409,
        title: 'Approval not pending',
        detail: `Approval '${req.params.id}' was not found or has already been decided.`,
      });
    }
    res.json({ data: updated });
  });

  // --- Estimation Engine v2 (Free Hosting + Capacity Specs + Run vs Prod + Team Size + R2/B2/S3) ---

  app.post('/api/v1/advisor/cost', (req, res, next) => {
    const parsed = EstimationInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid estimation input',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    res.json({ data: buildFullEstimation(parsed.data, store.fx) });
  });

  // --- Testing & Zero-Rewrite Benchmark Engine (System Design + How It Works + DB Queries + UI/UX Anti-AI) ---

  app.get('/api/v1/projects/:id/analysis', (req, res, next) => {
    const project = store.getProject(req.params.id);
    if (!project) {
      return next({
        status: 404,
        title: 'Project not found',
        detail: `No project exists with id '${req.params.id}'.`,
      });
    }
    res.json({ data: buildRepoAnalysis(project) });
  });

  // --- Deployment Intelligence (Dokploy, Dev Branch, Custom VPS, K8s, AWS Sim + Firebase Notification Lab) ---

  app.get('/api/v1/deployments', (_req, res) => {
    res.json({ data: deployStore.listPlans() });
  });

  app.post('/api/v1/deployments/plan', (req, res, next) => {
    const parsed = CreateDeploymentPlanInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid deployment plan request',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const project = store.getProject(parsed.data.project_id);
    if (!project) {
      return next({
        status: 404,
        title: 'Project not found',
        detail: `No project exists with id '${parsed.data.project_id}'.`,
      });
    }
    const plan = deployStore.createPlan(project, parsed.data, store.fx);
    res.status(201).json({ data: plan });
  });

  app.post('/api/v1/deployments/:id/approve', (req, res, next) => {
    const approvedBy =
      typeof req.body?.approved_by === 'string' && req.body.approved_by.trim()
        ? req.body.approved_by.trim()
        : 'mohammed@faultlab.local';
    const updated = deployStore.approveAndVerify(req.params.id, approvedBy);
    if (!updated) {
      return next({
        status: 404,
        title: 'Deployment plan not found',
        detail: `No deployment plan exists with id '${req.params.id}'.`,
      });
    }
    res.json({ data: updated });
  });

  app.get('/api/v1/firebase-lab/history', (_req, res) => {
    res.json({ data: deployStore.listFcmHistory() });
  });

  app.post('/api/v1/firebase-lab/test', (req, res, next) => {
    const parsed = FirebaseNotificationTestInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid Firebase Notification Lab payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    res.status(201).json({ data: deployStore.testFirebaseNotification(parsed.data) });
  });

  // --- Interactive Layer (Scale Lab, Request Timing Waterfall, Run Replay, Fault Catalog, Redfish Rack) ---

  app.post('/api/v1/interactive/scale-lab', (req, res, next) => {
    const parsed = ScaleLabInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid Scale Lab parameters',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    res.json({ data: evaluateScaleLab(parsed.data, store.fx) });
  });

  app.get('/api/v1/interactive/waterfall/:runId', (req, res) => {
    res.json({ data: buildRequestWaterfall(req.params.runId) });
  });

  app.get('/api/v1/interactive/replay/:runId', (req, res) => {
    res.json({ data: buildRunReplay(req.params.runId) });
  });

  app.get('/api/v1/interactive/faults', (_req, res) => {
    res.json({ data: FAULT_CATALOG });
  });

  app.post('/api/v1/interactive/faults/inject', (req, res, next) => {
    const parsed = FaultInjectionInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid fault injection request',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const result = injectFault(parsed.data);
    if (!result) {
      return next({
        status: 404,
        title: 'Fault not found in catalog',
        detail: `No fault exists with id '${parsed.data.fault_id}'.`,
      });
    }
    res.json({ data: result });
  });

  app.get('/api/v1/interactive/redfish-rack', (_req, res) => {
    res.json({ data: getRedfishBmcRackPreview() });
  });

  // --- Specialist Security Analyzers & Bilingual Assurance Report ---

  app.get('/api/v1/security/overview', (_req, res) => {
    res.json({ data: getSecurityGovernanceOverview() });
  });

  app.post('/api/v1/security/fortigate/analyze', (req, res, next) => {
    const parsed = FortiGateAnalyzeInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid FortiGate config payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    res.json({ data: analyzeFortiGateConfig(parsed.data) });
  });

  app.post('/api/v1/security/mcp/audit', (req, res, next) => {
    const parsed = McpAuditInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid MCP audit payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    res.json({ data: auditMcpAndAiProvenance(parsed.data) });
  });

  app.get('/api/v1/runs/:id/report', (req, res, next) => {
    const run = store.getRun(req.params.id);
    if (!run) {
      return next({
        status: 404,
        title: 'Run not found',
        detail: `No assurance run exists with id '${req.params.id}'.`,
      });
    }
    const findings = store.listFindings(run.id);
    const project = store.getProject(run.project_id) ?? store.listProjects()[0];
    const analysis = buildRepoAnalysis(project);
    res.json({
      data: {
        schema_version: '1.1.0',
        run_id: run.id,
        project_name: run.project_name,
        design_verdict: analysis.design_verdict,
        epistemology_notice_en: analysis.epistemology_notice_en,
        epistemology_notice_ar: analysis.epistemology_notice_ar,
        measured_summary: {
          qa_suites: analysis.qa_suites.filter((s) => s.evidence_kind === 'MEASURED'),
          db_queries: analysis.db_query_checks.filter((q) => q.evidence_kind === 'MEASURED'),
        },
        static_analysis_summary: {
          findings: findings.filter((f) => f.evidence_kind === 'STATIC_ANALYSIS'),
        },
        predicted_summary: {
          minimal_cost: analysis.minimal_cost_metrics,
        },
        nissa_cbl_controls: getSecurityGovernanceOverview().nissa_cbl_summary,
        untested_areas: [
          'Production multi-region failover (requires approved L5 sandbox)',
          'Live customer traffic spike > 2,500 RPS',
        ],
      },
    });
  });

  // --- Module 19.16: Repurposed Device Server ---

  app.get('/api/v1/repurposed-devices', (_req, res) => {
    res.json({ data: deviceStore.listDevices() });
  });

  app.get('/api/v1/repurposed-devices/:id', (req, res, next) => {
    const device = deviceStore.getDevice(req.params.id);
    if (!device) {
      return next({
        status: 404,
        title: 'Repurposed device not found',
        detail: `No repurposed device exists with id '${req.params.id}'.`,
      });
    }
    res.json({ data: device });
  });

  app.post('/api/v1/repurposed-devices/pairing', (_req, res) => {
    const session = deviceStore.createPairingSession();
    res.status(201).json({ data: session });
  });

  app.post('/api/v1/repurposed-devices/pair', (req, res, next) => {
    const parsed = PairDeviceInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid device pairing payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const { device, error } = deviceStore.pairDevice(parsed.data);
    if (error) return next(error);
    res.status(201).json({ data: device });
  });

  app.post('/api/v1/repurposed-devices/:id/approve', (req, res, next) => {
    const parsed = ApproveDeviceDeployInputSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid device approval payload',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }
    const { device, error } = deviceStore.approveDeployment(req.params.id, parsed.data);
    if (error) return next(error);
    res.json({ data: device });
  });

  app.post('/api/v1/repurposed-devices/:id/test-restore', (req, res, next) => {
    const { device, result, error } = deviceStore.runRestoreTest(req.params.id);
    if (error) return next(error);
    res.json({ data: { device, restore_test: result } });
  });

  // --- RFC 9457 Problem Details Error Handler ---

  app.use((err: { status?: number; title?: string; detail?: string }, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status ?? 500;
    res.status(status).type('application/problem+json').json({
      type: `https://faultlab.dev/problems/${status}`,
      title: err.title ?? 'Internal Server Error',
      status,
      detail: err.detail ?? 'An unexpected error occurred.',
      instance: req.originalUrl,
    });
  });

  return app;
}
