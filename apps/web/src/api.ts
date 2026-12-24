import type {
  ApprovalRequest,
  ApproveDeviceDeployInput,
  AssuranceRun,
  CreateDeploymentPlanInput,
  DeploymentPlanRecord,
  EstimationInput,
  FaultInjectionInput,
  FirebaseNotificationTestInput,
  FortiGateAnalyzeInput,
  McpAuditInput,
  NormalizedFinding,
  PairDeviceInput,
  PairingSession,
  Project,
  RepoAnalysisReport,
  RepurposedDevice,
  RestoreTestResult,
  ScaleLabInput,
} from '@faultlab/contracts';

export interface ReadyResponse {
  status: string;
  mode: string;
  offline_lightweight_mode?: boolean;
  pilot_project?: string;
  launch_target?: string;
  planes: { control_plane: string; execution_contract: string };
  fx_reference_date: string;
}

export interface FullEstimationResponse {
  profile: string;
  project_type: string;
  evidence_kind: 'PREDICTED';
  fx: { rate_type: string; usd_to_lyd: number; effective_date: string };
  free_hosting_advisor: Array<{
    provider: string;
    recommended: boolean;
    monthly_usd: number;
    free_limits: string;
    best_for_en: string;
    best_for_ar: string;
  }>;
  capacity_tiers: Array<{
    tier: string;
    label_ar: string;
    vcpu: number;
    ram_gb: number;
    storage_gb: number;
    disk_iops: string;
    bandwidth_tb: number;
    monthly_usd: number;
    monthly_lyd: number;
    notes_en: string;
    notes_ar: string;
  }>;
  money_breakdown: {
    run_dev_test: { monthly_usd: number; monthly_lyd: number; note_en: string; note_ar: string };
    production: {
      monthly_usd: number;
      monthly_lyd: number;
      cost_per_10k_requests_usd: number;
      note_en: string;
      note_ar: string;
    };
  };
  scenarios: {
    low: { usd: number; lyd: number };
    typical: { usd: number; lyd: number };
    high: { usd: number; lyd: number };
  };
  object_storage_comparison: Array<{
    provider: string;
    monthly_usd: number;
    monthly_lyd: number;
    egress_note: string;
  }>;
  team_estimation: {
    headcount_min: number;
    headcount_recommended: number;
    roles: Array<{ role: string; count: number }>;
    rationale_en: string;
    rationale_ar: string;
  };
}

export interface ScaleLabResponse {
  rps: number;
  evidence_kind: 'MEASURED';
  active_bottleneck: 'NONE' | 'DATABASE' | 'CACHE' | 'LOAD_BALANCER' | 'QUEUES';
  p95_latency_ms: number;
  error_rate_pct: number;
  stages: {
    database_util_pct: number;
    cache_util_pct: number;
    load_balancer_util_pct: number;
    queues_util_pct: number;
  };
  sizing_recommendation: {
    estimated_monthly_usd: number;
    estimated_monthly_lyd: number;
    summary_en: string;
    summary_ar: string;
  };
}

export interface WaterfallResponse {
  run_id: string;
  evidence_kind: 'MEASURED';
  requests: Array<{
    endpoint: string;
    status: number;
    dns_ms: number;
    tcp_connect_ms: number;
    tls_ms: number;
    server_ttfb_ms: number;
    download_ms: number;
    total_ms: number;
    cost_per_10k_usd: number;
  }>;
}

export interface ReplayResponse {
  run_id: string;
  frames: Array<{
    step: number;
    timestamp_offset_s: number;
    active_node: string;
    sequence_event: string;
    inspector_metrics: { cpu_pct: number; ram_mb: number; rps: number; error_pct: number };
    log_excerpt: string;
  }>;
}

export interface FaultCatalogItem {
  id: string;
  name_en: string;
  name_ar: string;
  target_node: string;
  severity: string;
  execution_command: string;
  simulation_impact: {
    latency_multiplier: number;
    error_rate_pct: number;
    cpu_delta_pct: number;
    affected_stage: string;
  };
  explanation_en: string;
  explanation_ar: string;
  remediation_en: string;
  remediation_ar: string;
}

export interface RedfishRackResponse {
  phase_status: string;
  protocol: string;
  rack_name: string;
  nodes: Array<{
    slot: string;
    hostname: string;
    model: string;
    power_watts: number;
    temp_c: number;
    firmware: string;
    disks: Array<{ bay: string; status: string; wear_pct: number }>;
  }>;
}

export interface FortiGateResponse {
  fortios_version: string;
  lines_parsed: number;
  mode: string;
  evidence_kind: string;
  findings_count: number;
  findings: Array<{
    rule_id: string;
    severity: string;
    confidence: string;
    nissa_cbl_control: string;
    title_en: string;
    title_ar: string;
    remediation_en: string;
    remediation_ar: string;
  }>;
}

export interface McpAuditResponse {
  server_name: string;
  tools_inventoried: string[];
  ai_generated_code_pct: number;
  residual_risk_disclosure_en: string;
  residual_risk_disclosure_ar: string;
  risks: Array<{
    rule_id: string;
    severity: string;
    title_en: string;
    title_ar: string;
    remediation_en: string;
    remediation_ar: string;
  }>;
}

export interface SecurityGovernanceResponse {
  iam_keycloak_checks: Array<{ check: string; status: string; framework: string }>;
  cloud_network_checks: Array<{ check: string; status: string; framework: string }>;
  nissa_cbl_summary: {
    framework: string;
    mapped_controls: number;
    passing_controls: number;
    attention_needed: number;
  };
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  healthReady: () => fetchJson<ReadyResponse>('/health/ready'),
  listProjects: async () => (await fetchJson<{ data: Project[] }>('/api/v1/projects')).data,
  createProject: async (payload: { name: string; repo_url?: string; default_mode: 'guided' | 'expert' }) =>
    (await fetchJson<{ data: Project }>('/api/v1/projects', { method: 'POST', body: JSON.stringify(payload) })).data,
  listRuns: async () => (await fetchJson<{ data: AssuranceRun[] }>('/api/v1/runs')).data,
  createRun: async (projectId: string, userMode: 'guided' | 'expert') =>
    (
      await fetchJson<{ data: AssuranceRun }>(`/api/v1/projects/${projectId}/runs`, {
        method: 'POST',
        body: JSON.stringify({ user_mode: userMode, fidelity_level: 'L1_LOCAL_COMPOSE' }),
      })
    ).data,
  listFindings: async (runId: string, severity?: string) => {
    const q = severity && severity !== 'ALL' ? `?severity=${encodeURIComponent(severity)}` : '';
    return (await fetchJson<{ data: NormalizedFinding[] }>(`/api/v1/runs/${runId}/findings${q}`)).data;
  },
  getAssuranceReport: async (runId: string) =>
    (await fetchJson<{ data: Record<string, unknown> }>(`/api/v1/runs/${runId}/report`)).data,
  listApprovals: async () => (await fetchJson<{ data: ApprovalRequest[] }>('/api/v1/approvals')).data,
  decideApproval: async (id: string, action: 'approve' | 'reject', reason: string) =>
    (
      await fetchJson<{ data: ApprovalRequest }>(`/api/v1/approvals/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
    ).data,
  estimateCost: async (payload: EstimationInput) =>
    (
      await fetchJson<{ data: FullEstimationResponse }>('/api/v1/advisor/cost', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  getRepoAnalysis: async (projectId: string) =>
    (await fetchJson<{ data: RepoAnalysisReport }>(`/api/v1/projects/${projectId}/analysis`)).data,
  listDeployments: async () =>
    (await fetchJson<{ data: DeploymentPlanRecord[] }>('/api/v1/deployments')).data,
  createDeploymentPlan: async (payload: CreateDeploymentPlanInput) =>
    (
      await fetchJson<{ data: DeploymentPlanRecord }>('/api/v1/deployments/plan', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  approveDeployment: async (id: string, approvedBy: string) =>
    (
      await fetchJson<{ data: DeploymentPlanRecord }>(`/api/v1/deployments/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ approved_by: approvedBy }),
      })
    ).data,
  testFirebaseNotification: async (payload: FirebaseNotificationTestInput) =>
    (
      await fetchJson<{
        data: {
          id: string;
          status: string;
          latency_ms: number;
          message_id: string;
          payload_bytes: number;
          fcm_v1_payload_preview: string;
          checklist_en: string[];
        };
      }>('/api/v1/firebase-lab/test', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  runScaleLab: async (payload: ScaleLabInput) =>
    (
      await fetchJson<{ data: ScaleLabResponse }>('/api/v1/interactive/scale-lab', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  getWaterfall: async (runId: string) =>
    (await fetchJson<{ data: WaterfallResponse }>(`/api/v1/interactive/waterfall/${runId}`)).data,
  getReplay: async (runId: string) =>
    (await fetchJson<{ data: ReplayResponse }>(`/api/v1/interactive/replay/${runId}`)).data,
  listFaultCatalog: async () =>
    (await fetchJson<{ data: FaultCatalogItem[] }>('/api/v1/interactive/faults')).data,
  injectFault: async (payload: FaultInjectionInput) =>
    (
      await fetchJson<{
        data: {
          injected_at: string;
          mode: string;
          evidence_kind: string;
          warning_en: string;
          fault: FaultCatalogItem;
        };
      }>('/api/v1/interactive/faults/inject', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  getRedfishRack: async () =>
    (await fetchJson<{ data: RedfishRackResponse }>('/api/v1/interactive/redfish-rack')).data,
  getSecurityOverview: async () =>
    (await fetchJson<{ data: SecurityGovernanceResponse }>('/api/v1/security/overview')).data,
  analyzeFortiGate: async (payload: FortiGateAnalyzeInput) =>
    (
      await fetchJson<{ data: FortiGateResponse }>('/api/v1/security/fortigate/analyze', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  auditMcp: async (payload: McpAuditInput) =>
    (
      await fetchJson<{ data: McpAuditResponse }>('/api/v1/security/mcp/audit', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  listRepurposedDevices: async () =>
    (await fetchJson<{ data: RepurposedDevice[] }>('/api/v1/repurposed-devices')).data,
  createPairingSession: async () =>
    (await fetchJson<{ data: PairingSession }>('/api/v1/repurposed-devices/pairing', { method: 'POST' })).data,
  pairDevice: async (payload: PairDeviceInput) =>
    (
      await fetchJson<{ data: RepurposedDevice }>('/api/v1/repurposed-devices/pair', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  approveDeviceDeploy: async (id: string, payload: ApproveDeviceDeployInput) =>
    (
      await fetchJson<{ data: RepurposedDevice }>(`/api/v1/repurposed-devices/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
  testDeviceRestore: async (id: string) =>
    (
      await fetchJson<{ data: { device: RepurposedDevice; restore_test: RestoreTestResult } }>(
        `/api/v1/repurposed-devices/${id}/test-restore`,
        { method: 'POST' },
      )
    ).data,
};
