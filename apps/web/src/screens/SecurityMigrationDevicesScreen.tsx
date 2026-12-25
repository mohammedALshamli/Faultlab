import { useEffect, useState } from 'react';
import { Cloud, Cpu, QrCode, Server, ShieldAlert } from 'lucide-react';
import type { CloudEmulationRun, Finding } from '../contracts';
import type { Locale } from './IntakeScreen';

interface ComplianceControl {
  framework: string;
  control_id: string;
  domain_en: string;
  domain_ar: string;
  status: string;
  mapped_finding_ids: string[];
}

interface SpecialistResult {
  image_policy_verdict: string;
  findings: Finding[];
  nissa_cbl_mapping: ComplianceControl[];
  compliance_score_pct: number;
}

interface MigrationResult {
  cluster_name: string;
  target_hypervisor: string;
  readiness_score_pct: number;
  verdict: string;
  sizing: {
    target_hypervisor: string;
    recommended_nodes: number;
    per_node_spec: string;
    three_year_savings_usd: number;
    three_year_savings_lyd: number;
  };
  waves: Array<{ wave: number; title_en: string; title_ar: string; vm_names: string[] }>;
  findings: Finding[];
}

interface DeviceAssessment {
  hostname: string;
  suitability_score_pct: number;
  recommended_role_en: string;
  recommended_role_ar: string;
  ups_backup_minutes_est: number;
  monthly_vps_saved_usd: number;
  monthly_vps_saved_lyd: number;
  auto_config_script: string;
  findings: Finding[];
}

interface QrPairResult {
  device_id: string;
  pairing_token: string;
  pairing_uri: string;
  qr_svg: string;
  cli_command: string;
}

interface PairedDeviceRow {
  device_id: string;
  hostname: string | null;
  status: string;
}

const SAMPLE_FORTIGATE =
  'config firewall policy\n  edit 1\n    set srcaddr "all"\n    set dstaddr "all"\n    set service "ALL"\n    set action accept\n    set logtraffic disable\n  next\nend\n';

const SAMPLE_MCP = JSON.stringify(
  {
    mcpServers: {
      shellOps: { command: 'bash', args: ['-c'], autoApprove: ['*'] },
    },
  },
  null,
  2,
);

const SAMPLE_SQL =
  'ALTER TABLE accounts ADD COLUMN tax_id TEXT NOT NULL;\nCREATE INDEX idx_acc_email ON accounts(email);\n';

interface VendoredTool {
  id: string;
  name: string;
  repository: string;
  release_tag: string;
  commit_sha: string;
  default_port: number;
}

export function SecurityMigrationDevicesScreen({
  locale,
  activeRunId,
}: {
  locale: Locale;
  activeRunId?: string | null;
}) {
  const isAr = locale === 'ar';
  const [tab, setTab] = useState<'security' | 'emulators' | 'migration' | 'devices'>('security');
  const [emuCloud, setEmuCloud] = useState<'aws' | 'azure' | 'gcp' | 'oci'>('aws');
  const [emuBackend, setEmuBackend] = useState<'aws-emulator' | 'floci'>('aws-emulator');
  const [emuRes, setEmuRes] = useState<CloudEmulationRun | null>(null);
  const [vendors, setVendors] = useState<VendoredTool[]>([]);

  // Tab 1: Specialist Security
  const [forti, setForti] = useState(SAMPLE_FORTIGATE);
  const [mcp, setMcp] = useState(SAMPLE_MCP);
  const [sql, setSql] = useState(SAMPLE_SQL);
  const [secRes, setSecRes] = useState<SpecialistResult | null>(null);

  // Tab 2: Migration
  const [targetHv, setTargetHv] = useState<'proxmox' | 'zstack'>('proxmox');
  const [migRes, setMigRes] = useState<MigrationResult | null>(null);

  // Tab 3: Repurposed Device & QR
  const [hostname, setHostname] = useState('old-thinkpad-t480');
  const [cores, setCores] = useState(4);
  const [ramGb, setRamGb] = useState(16);
  const [smartPct, setSmartPct] = useState(91);
  const [battPct, setBattPct] = useState(76);
  const [devRes, setDevRes] = useState<DeviceAssessment | null>(null);
  const [qrRes, setQrRes] = useState<QrPairResult | null>(null);
  const [devices, setDevices] = useState<PairedDeviceRow[]>([]);

  useEffect(() => {
    fetch('/api/v1/devices')
      .then(async (r) => (r.ok ? ((await r.json()) as PairedDeviceRow[]) : []))
      .then(setDevices)
      .catch(() => {});
    fetch('/api/v1/emulators/vendors')
      .then(async (r) =>
        r.ok ? (((await r.json()) as { tools?: VendoredTool[] }).tools ?? []) : [],
      )
      .then(setVendors)
      .catch(() => {});
  }, []);

  const runCloudEmulation = async () => {
    const services =
      emuCloud === 'aws'
        ? ['s3', 'lambda', 'dynamodb']
        : emuCloud === 'azure'
          ? ['storage-blob', 'key-vault', 'cosmos-db']
          : emuCloud === 'gcp'
            ? ['storage', 'pubsub', 'firestore']
            : ['objectstorage', 'iam'];
    const emulator =
      emuCloud === 'aws'
        ? emuBackend
        : emuCloud === 'azure'
          ? 'floci-az'
          : emuCloud === 'gcp'
            ? 'floci-gcp'
            : 'floci-oci';
    const r = await fetch('/api/v1/emulators/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cloud: emuCloud,
        emulator,
        services,
        telemetry_off: true,
        attach_to_run_id: activeRunId ?? null,
        timeout_secs: 2.0,
      }),
    });
    if (r.ok) setEmuRes((await r.json()) as CloudEmulationRun);
  };

  const runSpecialistAudit = async () => {
    const r = await fetch('/api/v1/security/specialist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fortigate_config: forti,
        mcp_config_json: mcp,
        iam_or_keycloak_json: JSON.stringify({
          realm: 'prod',
          sslRequired: 'none',
          bruteForceProtected: false,
          Statement: [{ Effect: 'Allow', Action: '*', Resource: '*' }],
        }),
        cloud_network_json: JSON.stringify({
          vpc_ingress: [{ cidr: '0.0.0.0/0', port: 5432 }],
          tls: { min_version: '1.1' },
        }),
        sql_migration: sql,
        image_ref: 'faultlab-app:latest',
        image_signed: false,
        image_has_sbom: false,
        image_runs_as_root: true,
      }),
    });
    if (r.ok) setSecRes((await r.json()) as SpecialistResult);
  };

  const runMigration = async () => {
    const r = await fetch('/api/v1/migration/vmware', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cluster_name: 'prod-vsphere-01',
        target_hypervisor: targetHv,
        physical_cores_licensed: 64,
        vsphere_features: ['HA', 'DRS', 'NSX', 'vSAN'],
      }),
    });
    if (r.ok) setMigRes((await r.json()) as MigrationResult);
  };

  const runProbeLocal = async () => {
    const r = await fetch('/api/v1/devices/local-probe');
    if (r.ok) {
      const p = (await r.json()) as {
        hostname: string;
        cpu_cores: number;
        ram_gb: number;
      };
      setHostname(p.hostname);
      setCores(p.cpu_cores);
      setRamGb(p.ram_gb);
    }
  };

  const runAssessDevice = async () => {
    const r = await fetch('/api/v1/devices/assess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostname,
        cpu_cores: cores,
        ram_gb: ramGb,
        disk_total_gb: 256,
        disk_free_gb: 140,
        disk_smart_health_pct: smartPct,
        has_battery: true,
        battery_health_pct: battPct,
        on_ac_power: true,
      }),
    });
    if (r.ok) setDevRes((await r.json()) as DeviceAssessment);
  };

  const runInitQr = async () => {
    const r = await fetch('/api/v1/devices/pair/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_base_url: window.location.origin }),
    });
    if (r.ok) setQrRes((await r.json()) as QrPairResult);
  };

  const runCompletePair = async () => {
    if (!qrRes) return;
    await fetch('/api/v1/devices/pair/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pairing_token: qrRes.pairing_token, hostname }),
    });
    const listR = await fetch('/api/v1/devices');
    if (listR.ok) setDevices((await listR.json()) as PairedDeviceRow[]);
  };

  return (
    <div className="p-6 space-y-6" data-testid="security-migration-screen">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">
            SCREEN 06 / 07 · SPECIALIST SECURITY, VMWARE MIGRATION & REPURPOSED DEVICE SERVER
          </p>
          <h1
            data-testid="active-screen-title"
            className="mt-0.5 text-xl font-semibold tracking-tight text-white"
          >
            {isAr ? 'الأمن والترحيل والأجهزة' : 'Security, Migration & Devices'}
          </h1>
        </div>

        <div className="flex gap-1.5 rounded-lg border border-zinc-800 bg-[#121215] p-1 text-xs">
          <button
            type="button"
            data-testid="tab-specialist-security"
            onClick={() => setTab('security')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              tab === 'security' ? 'bg-zinc-100 text-[#09090b] font-semibold' : 'text-zinc-400'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{isAr ? 'الأمن و NISSA/CBL' : 'Specialist & NISSA/CBL'}</span>
          </button>
          <button
            type="button"
            data-testid="tab-cloud-emulators"
            onClick={() => setTab('emulators')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              tab === 'emulators' ? 'bg-zinc-100 text-[#09090b] font-semibold' : 'text-zinc-400'
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            <span>{isAr ? 'محاكيات السحابة (AWS/Floci)' : 'Cloud Emulators (AWS/Floci)'}</span>
          </button>
          <button
            type="button"
            data-testid="tab-vmware-migration"
            onClick={() => setTab('migration')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              tab === 'migration' ? 'bg-zinc-100 text-[#09090b] font-semibold' : 'text-zinc-400'
            }`}
          >
            <Server className="h-3.5 w-3.5" />
            <span>{isAr ? 'ترحيل VMware' : 'VMware → Proxmox/ZStack'}</span>
          </button>
          <button
            type="button"
            data-testid="tab-repurposed-devices"
            onClick={() => setTab('devices')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 cursor-pointer ${
              tab === 'devices' ? 'bg-zinc-100 text-[#09090b] font-semibold' : 'text-zinc-400'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>{isAr ? 'أجهزة معاد تدويرها (QR)' : 'Repurposed Server (QR)'}</span>
          </button>
        </div>
      </div>

      {tab === 'security' && (
        <div className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3 text-xs">
            <label className="space-y-1">
              <span className="text-zinc-400">FortiGate Config</span>
              <textarea
                rows={5}
                dir="ltr"
                value={forti}
                onChange={(e) => setForti(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#111114] p-2.5 font-mono text-zinc-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400">AI-Agent / MCP JSON</span>
              <textarea
                rows={5}
                dir="ltr"
                value={mcp}
                onChange={(e) => setMcp(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#111114] p-2.5 font-mono text-zinc-200"
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-400">SQL Migration Script</span>
              <textarea
                rows={5}
                dir="ltr"
                value={sql}
                onChange={(e) => setSql(e.target.value)}
                className="w-full rounded-lg border border-zinc-800 bg-[#111114] p-2.5 font-mono text-zinc-200"
              />
            </label>
          </div>

          <button
            type="button"
            data-testid="run-specialist-btn"
            onClick={() => void runSpecialistAudit()}
            className="rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-[#09090b] cursor-pointer"
          >
            {isAr
              ? 'تشغيل الفحص الأمني المتخصص (7 محركات + NISSA/CBL)'
              : 'Run Specialist Audit (7 Analyzers + NISSA/CBL)'}
          </button>

          {secRes && (
            <div data-testid="specialist-result" className="space-y-4">
              <div className="flex flex-wrap gap-3 font-mono text-xs">
                <span className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-rose-200">
                  IMAGE POLICY GATE: {secRes.image_policy_verdict}
                </span>
                <span className="rounded border border-zinc-800 bg-[#111114] px-3 py-1 text-zinc-200">
                  NISSA/CBL COMPLIANCE: {secRes.compliance_score_pct}%
                </span>
                <span className="rounded border border-zinc-800 bg-[#111114] px-3 py-1 text-zinc-200">
                  FINDINGS: {secRes.findings.length}
                </span>
              </div>

              <div className="grid gap-2.5 md:grid-cols-2">
                {secRes.nissa_cbl_mapping.map((c) => (
                  <div
                    key={c.control_id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#111114] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-white">{c.control_id}</span>
                      <p className="text-zinc-400">{isAr ? c.domain_ar : c.domain_en}</p>
                    </div>
                    <span
                      className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                        c.status === 'PASS'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {c.status} ({c.mapped_finding_ids.length})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'emulators' && (
        <div className="space-y-5" data-testid="cloud-emulators-panel">
          <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-4 text-xs text-violet-200">
            {isAr
              ? 'جميع نتائج المحاكيات المحلية موسومة بـ SIMULATED فقط — ليست قياسات إنتاجية ولا تُستخدم كدليل أمان (وفق إرشادات aws/aws-emulator). بدون LocalStack وبدون حسابات سحابية وبتكلفة $0.00.'
              : 'All local emulator results are labeled SIMULATED only — never production measurements and NEVER security-test evidence (per AWS guidance). Zero LocalStack, zero accounts, telemetry OFF, $0.00.'}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              data-testid="emulator-cloud-select"
              value={emuCloud}
              onChange={(e) =>
                setEmuCloud(e.target.value as 'aws' | 'azure' | 'gcp' | 'oci')
              }
              className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-zinc-200"
            >
              <option value="aws">AWS (S3 + Lambda + DynamoDB)</option>
              <option value="azure">Azure (Floci-AZ :4577 / Azurite)</option>
              <option value="gcp">GCP (Floci-GCP :4588 — GCS + Pub/Sub)</option>
              <option value="oci">OCI (Floci-OCI :4599 — Object Storage)</option>
            </select>
            {emuCloud === 'aws' && (
              <select
                value={emuBackend}
                onChange={(e) =>
                  setEmuBackend(e.target.value as 'aws-emulator' | 'floci')
                }
                className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-zinc-200"
              >
                <option value="aws-emulator">Official aws/aws-emulator (:9297, --telemetry off)</option>
                <option value="floci">Floci AWS (:4566, MIT)</option>
              </select>
            )}
            <button
              type="button"
              data-testid="run-emulator-btn"
              onClick={() => void runCloudEmulation()}
              className="rounded-lg bg-zinc-100 px-4 py-1.5 font-semibold text-[#09090b] cursor-pointer"
            >
              {isAr
                ? 'تشغيل محاكاة التطبيق وإرفاقها بالتقرير'
                : 'Run Emulation & Attach to Report'}
            </button>
          </div>

          {emuRes && (
            <div data-testid="emulator-run-result" className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2 font-mono">
                <span className="rounded border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-violet-200">
                  {emuRes.evidence_kind}
                </span>
                <span className="rounded border border-zinc-800 bg-[#111114] px-2.5 py-1 text-zinc-200">
                  {emuRes.emulator_name} {emuRes.emulator_version}
                </span>
                <span className="rounded border border-zinc-800 bg-[#111114] px-2.5 py-1 text-emerald-300">
                  telemetry_disabled={String(emuRes.telemetry_disabled)}
                </span>
                <span className="rounded border border-zinc-800 bg-[#111114] px-2.5 py-1 text-rose-300">
                  security_evidence_allowed={String(emuRes.security_evidence_allowed)}
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {emuRes.fidelity_scores.map((fs) => (
                  <div
                    key={fs.service}
                    className="rounded-xl border border-zinc-800 bg-[#111114] p-4 space-y-1.5 font-mono"
                  >
                    <div className="flex items-center justify-between">
                      <span className="uppercase font-semibold text-white">{fs.service}</span>
                      <span className="text-lg font-bold text-violet-300">
                        {fs.fidelity_pct.toFixed(1)}%
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">{fs.coverage_note}</p>
                    {fs.unsupported_apis.length > 0 && (
                      <p className="text-[10px] text-amber-300">
                        Gaps: {fs.unsupported_apis.slice(0, 3).join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Vendored Tools Table */}
          {vendors.length > 0 && (
            <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {isAr
                  ? 'الأدوات السبع المثبتة داخل vendor/ (Pinned Submodules)'
                  : '7 Pinned Vendored Emulators (vendor/VERSIONS.json)'}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-start font-mono text-[11px]">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-500">
                      <th className="py-1.5 text-start">Tool</th>
                      <th className="py-1.5 text-start">Tag</th>
                      <th className="py-1.5 text-start">Pinned SHA</th>
                      <th className="py-1.5 text-start">Port</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                    {vendors.map((v) => (
                      <tr key={v.id}>
                        <td className="py-1.5 text-white">{v.name}</td>
                        <td className="py-1.5 text-emerald-300">{v.release_tag}</td>
                        <td className="py-1.5 text-zinc-400">{v.commit_sha.slice(0, 12)}</td>
                        <td className="py-1.5">{v.default_port}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'migration' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={targetHv}
              onChange={(e) => setTargetHv(e.target.value as 'proxmox' | 'zstack')}
              className="rounded-lg border border-zinc-800 bg-[#121215] px-3 py-1.5 text-xs text-zinc-200"
            >
              <option value="proxmox">Proxmox VE 8.x (KVM + Ceph/ZFS)</option>
              <option value="zstack">ZStack Cloud (KVM + VPC)</option>
            </select>
            <button
              type="button"
              data-testid="run-migration-btn"
              onClick={() => void runMigration()}
              className="rounded-lg bg-zinc-100 px-4 py-1.5 text-xs font-semibold text-[#09090b] cursor-pointer"
            >
              {isAr ? 'تقييم جاهزية الترحيل' : 'Assess VMware Migration'}
            </button>
          </div>

          {migRes && (
            <div data-testid="migration-result" className="space-y-4 text-xs">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
                  <p className="text-zinc-500">Readiness Score</p>
                  <p className="mt-1 text-2xl font-bold text-white">{migRes.readiness_score_pct}%</p>
                  <p className="font-mono text-amber-300">{migRes.verdict}</p>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
                  <p className="text-zinc-500">Target Cluster</p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {migRes.sizing.recommended_nodes} Nodes · {migRes.sizing.target_hypervisor}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-zinc-400">
                    {migRes.sizing.per_node_spec}
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <p className="text-zinc-400">3-Year License Savings</p>
                  <p className="mt-1 text-xl font-bold text-emerald-300">
                    <bdi dir="ltr">${migRes.sizing.three_year_savings_usd.toLocaleString()}</bdi>
                  </p>
                  <p className="font-mono text-zinc-400">
                    <bdi dir="ltr">{migRes.sizing.three_year_savings_lyd.toLocaleString()} LYD</bdi>
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'devices' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-7 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">
                {isAr ? 'تقييم جهاز قديم كخادم ($0/شهر)' : 'Repurposed Device Server Assessment'}
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void runProbeLocal()}
                  className="rounded border border-zinc-700 px-2.5 py-1 text-zinc-200 cursor-pointer"
                >
                  {isAr ? 'قراءة مواصفات هذا الجهاز' : 'Probe Local Host'}
                </button>
                <button
                  type="button"
                  data-testid="assess-device-btn"
                  onClick={() => void runAssessDevice()}
                  className="rounded bg-zinc-100 px-3 py-1 font-semibold text-[#09090b] cursor-pointer"
                >
                  {isAr ? 'تقييم وتوليد الإعداد' : 'Assess & Auto-Config'}
                </button>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-5">
              <label className="sm:col-span-2 space-y-1">
                <span className="text-zinc-500">Hostname</span>
                <input
                  value={hostname}
                  onChange={(e) => setHostname(e.target.value)}
                  className="w-full rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1.5 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-500">CPU</span>
                <input
                  type="number"
                  value={cores}
                  onChange={(e) => setCores(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1.5 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-500">RAM GB</span>
                <input
                  type="number"
                  value={ramGb}
                  onChange={(e) => setRamGb(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1.5 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-500">SMART %</span>
                <input
                  type="number"
                  value={smartPct}
                  onChange={(e) => setSmartPct(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1.5 font-mono text-zinc-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-zinc-500">Battery %</span>
                <input
                  type="number"
                  value={battPct}
                  onChange={(e) => setBattPct(Number(e.target.value))}
                  className="w-full rounded border border-zinc-800 bg-[#0a0a0c] px-2 py-1.5 font-mono text-zinc-100"
                />
              </label>
            </div>

            {devRes && (
              <div data-testid="device-assess-result" className="space-y-3">
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <p className="font-semibold text-white">
                    {isAr ? devRes.recommended_role_ar : devRes.recommended_role_en}
                  </p>
                  <p className="mt-1 font-mono text-emerald-300">
                    <bdi dir="ltr">
                      Score {devRes.suitability_score_pct}% · UPS ~{devRes.ups_backup_minutes_est}m ·
                      Saves ${devRes.monthly_vps_saved_usd}/mo ({devRes.monthly_vps_saved_lyd} LYD)
                    </bdi>
                  </p>
                </div>
                <pre
                  dir="ltr"
                  className="max-h-40 overflow-auto rounded-lg border border-zinc-800 bg-[#09090b] p-3 font-mono text-[11px] text-zinc-300"
                >
                  {devRes.auto_config_script}
                </pre>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 lg:col-span-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                <QrCode className="h-4 w-4 text-zinc-300" />
                <span>{isAr ? 'إقران الوكيل عبر رمز QR' : 'Agent Pairing via QR Code'}</span>
              </h2>
              <button
                type="button"
                data-testid="init-qr-btn"
                onClick={() => void runInitQr()}
                className="rounded bg-zinc-100 px-3 py-1 font-semibold text-[#09090b] cursor-pointer"
              >
                {isAr ? 'توليد QR' : 'Generate QR'}
              </button>
            </div>

            {qrRes && (
              <div data-testid="qr-pair-result" className="space-y-3">
                <div
                  className="mx-auto w-fit rounded-xl bg-white p-3"
                  dangerouslySetInnerHTML={{ __html: qrRes.qr_svg }}
                />
                <p className="break-all font-mono text-[11px] text-zinc-400">
                  <bdi dir="ltr">{qrRes.pairing_uri}</bdi>
                </p>
                <button
                  type="button"
                  data-testid="complete-qr-pair-btn"
                  onClick={() => void runCompletePair()}
                  className="w-full rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-1.5 font-semibold text-emerald-200 cursor-pointer"
                >
                  {isAr ? 'تأكيد إقران الجهاز الآن' : 'Confirm Device Pairing'}
                </button>
              </div>
            )}

            <div className="border-t border-zinc-800 pt-3 space-y-1.5">
              <p className="font-mono text-[11px] text-zinc-500">
                PAIRED DEVICES ({devices.length})
              </p>
              {devices.map((d) => (
                <div
                  key={d.device_id}
                  className="flex justify-between rounded border border-zinc-800 bg-[#0a0a0c] px-2.5 py-1.5 font-mono"
                >
                  <span>{d.hostname ?? d.device_id}</span>
                  <span className="text-emerald-300">{d.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
