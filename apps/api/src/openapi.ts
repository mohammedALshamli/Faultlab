export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'FaultLab Control Plane API',
    version: '0.1.0',
    description:
      'Reliability Engineering for AI-Built Software — Phase 0 Control Plane REST & SSE API.',
  },
  servers: [{ url: 'http://localhost:4000', description: 'Local Development' }],
  paths: {
    '/health/live': {
      get: { summary: 'Liveness probe', responses: { '200': { description: 'Alive' } } },
    },
    '/health/ready': {
      get: { summary: 'Readiness probe', responses: { '200': { description: 'Ready' } } },
    },
    '/metrics': {
      get: { summary: 'Prometheus metrics scrape endpoint', responses: { '200': { description: 'Metrics text' } } },
    },
    '/api/v1/projects': {
      get: { summary: 'List registered projects', responses: { '200': { description: 'Project list' } } },
      post: { summary: 'Register a Git repo or ZIP project', responses: { '201': { description: 'Created' } } },
    },
    '/api/v1/runs': {
      get: { summary: 'List assurance runs', responses: { '200': { description: 'Run list' } } },
    },
    '/api/v1/projects/{id}/runs': {
      post: { summary: 'Trigger a new assurance run', responses: { '201': { description: 'Run queued/started' } } },
    },
    '/api/v1/runs/{id}/findings': {
      get: { summary: 'Get normalized bilingual findings for a run', responses: { '200': { description: 'Findings list' } } },
    },
    '/api/v1/runs/{id}/stream': {
      get: { summary: 'SSE stream of stage transitions and CPU/RAM metering ticks', responses: { '200': { description: 'text/event-stream' } } },
    },
    '/api/v1/approvals': {
      get: { summary: 'List human approval gates', responses: { '200': { description: 'Approvals list' } } },
    },
    '/api/v1/approvals/{id}/approve': {
      post: { summary: 'Approve a pending mutating action bound to plan_sha256', responses: { '200': { description: 'Approved' } } },
    },
    '/api/v1/approvals/{id}/reject': {
      post: { summary: 'Reject a pending mutating action safely', responses: { '200': { description: 'Rejected' } } },
    },
    '/api/v1/advisor/cost': {
      post: { summary: 'Estimate hosting & object storage costs in USD and LYD', responses: { '200': { description: 'Cost breakdown' } } },
    },
  },
} as const;
