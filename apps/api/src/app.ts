import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import pino from 'pino';
import { pinoHttp } from 'pino-http';
import client from 'prom-client';
import {
  ApprovalDecisionInputSchema,
  CostAdvisorInputSchema,
  CreateProjectInputSchema,
  CreateRunInputSchema,
} from '@faultlab/contracts';
import { ControlPlaneStore } from './store.js';
import { openApiSpec } from './openapi.js';

export function createApp(options?: { loggerLevel?: string }) {
  const app = express();
  const store = new ControlPlaneStore();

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
      mode: 'phase0-local-memory',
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

  // --- USD / LYD Cost & Object Storage Advisor ---

  app.post('/api/v1/advisor/cost', (req, res, next) => {
    const parsed = CostAdvisorInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return next({
        status: 400,
        title: 'Invalid cost advisor input',
        detail: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
    }

    const { profile, monthly_users, storage_gb, egress_gb, fx_rate_type, custom_lyd_rate } = parsed.data;
    const fxRate =
      fx_rate_type === 'CUSTOM' && custom_lyd_rate
        ? custom_lyd_rate
        : fx_rate_type === 'MARKET'
          ? store.fx.market_lyd
          : store.fx.official_lyd;

    const computeUsd =
      profile === 'single_vps'
        ? 18 + Math.ceil(monthly_users / 10000) * 6
        : profile === 'multi_vps'
          ? 52 + Math.ceil(monthly_users / 10000) * 14
          : 135 + Math.ceil(monthly_users / 10000) * 28;

    const storageOptions = [
      {
        provider: 'Cloudflare R2',
        monthly_usd: Number((storage_gb * 0.015).toFixed(2)), // $0 egress
        egress_note: 'Zero egress fees',
      },
      {
        provider: 'Backblaze B2',
        monthly_usd: Number((storage_gb * 0.006 + Math.max(0, egress_gb - storage_gb * 3) * 0.01).toFixed(2)),
        egress_note: 'Free egress up to 3x stored data',
      },
      {
        provider: 'Amazon S3 Standard',
        monthly_usd: Number((storage_gb * 0.023 + egress_gb * 0.09).toFixed(2)),
        egress_note: 'Standard internet egress ~$0.09/GB',
      },
    ].map((opt) => ({
      ...opt,
      monthly_lyd: Number((opt.monthly_usd * fxRate).toFixed(2)),
    }));

    const bestStorage = [...storageOptions].sort((a, b) => a.monthly_usd - b.monthly_usd)[0];
    const typicalUsd = Number((computeUsd + bestStorage.monthly_usd).toFixed(2));

    res.json({
      data: {
        profile,
        fx: {
          rate_type: fx_rate_type,
          usd_to_lyd: fxRate,
          effective_date: store.fx.effective_date,
        },
        scenarios: {
          low: { usd: Number((typicalUsd * 0.8).toFixed(2)), lyd: Number((typicalUsd * 0.8 * fxRate).toFixed(2)) },
          typical: { usd: typicalUsd, lyd: Number((typicalUsd * fxRate).toFixed(2)) },
          high: { usd: Number((typicalUsd * 1.45).toFixed(2)), lyd: Number((typicalUsd * 1.45 * fxRate).toFixed(2)) },
        },
        object_storage_comparison: storageOptions,
      },
    });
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
