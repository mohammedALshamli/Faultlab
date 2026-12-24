import type {
  ApprovalRequest,
  AssuranceRun,
  NormalizedFinding,
  Project,
} from '@faultlab/contracts';

export interface ReadyResponse {
  status: string;
  mode: string;
  planes: { control_plane: string; execution_contract: string };
  fx_reference_date: string;
}

export interface CostAdvisorResponse {
  profile: string;
  fx: { rate_type: string; usd_to_lyd: number; effective_date: string };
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
  listApprovals: async () => (await fetchJson<{ data: ApprovalRequest[] }>('/api/v1/approvals')).data,
  decideApproval: async (id: string, action: 'approve' | 'reject', reason: string) =>
    (
      await fetchJson<{ data: ApprovalRequest }>(`/api/v1/approvals/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      })
    ).data,
  estimateCost: async (payload: {
    profile: 'single_vps' | 'multi_vps' | 'managed_cloud';
    monthly_users: number;
    storage_gb: number;
    egress_gb: number;
    fx_rate_type: 'OFFICIAL' | 'MARKET' | 'CUSTOM';
    custom_lyd_rate?: number;
  }) =>
    (
      await fetchJson<{ data: CostAdvisorResponse }>('/api/v1/advisor/cost', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    ).data,
};
