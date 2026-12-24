import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  HardDrive,
  Laptop,
  Lock,
  Monitor,
  QrCode,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wifi,
} from 'lucide-react';
import type {
  DeviceAssessment,
  DeviceRole,
  PairingSession,
  RemoteAccessMethod,
  RepurposedDevice,
} from '@faultlab/contracts';
import { api } from '../api';
import { SegmentedBarMeter } from './Charts';
import type { Locale } from '../i18n';

interface Props {
  locale: Locale;
  devices: RepurposedDevice[];
  onRefresh: () => Promise<void>;
}

const deviceCopy = {
  en: {
    subtitle: 'Turn an old Linux PC, Windows machine, or spare Android device into a private VPS-like server — without writing a single command.',
    pairBtn: 'Pair Old Device',
    closePair: 'Close Pairing',
    kpiNodes: 'Repurposed nodes',
    kpiStorage: 'Available free space',
    kpiAlerts: 'Health & safety alerts',
    kpiPorts: 'Public internet ports open',
    zeroPortNote: 'Tailscale / Cloudflare Tunnel only',
    fleetTitle: 'Paired Device Fleet',
    qrTitle: 'Zero-Command Device Pairing',
    qrDesc: 'Scan the QR code in the FaultLab mobile/desktop agent, enter the pairing code, or run a preset hardware simulation below.',
    pairingCode: 'Pairing Code',
    installers: 'One-click agent installers',
    simulateTitle: 'Simulate Device Agent Check-in (Demo)',
    deviceStatus: 'Device Status',
    freeSpace: 'Free Space',
    lastBackup: 'Last Backup',
    never: 'Not yet backed up',
    testedRestore: 'Tested Restore',
    runRestore: 'Run Tested Restore',
    runningRestore: 'Verifying restore...',
    platformLimits: 'Honest Platform Limits',
    hardwareAssessment: 'Hardware & Disk Health Assessment',
    autoConfig: 'Automated Configuration Plan (Zero Commands)',
    approvalGate: 'Explicit Human Approval Gate ($0 Free Tier)',
    approvalNote: 'Deployment runs only after one explicit approval and stops before any paid step.',
    approveDeploy: 'Approve & Deploy ($0/mo)',
    secondCopyLabel: 'Secondary off-device backup target (recommended/required for storage)',
    secondCopyPlaceholder: 'e.g., Cloudflare R2, Backblaze B2, or Second Home PC',
    singleCopyAck: 'I understand a single old device is never a complete backup by itself.',
    singleCopyBanner: 'Incomplete Backup (Single Copy): Never rely on one old device alone — configure a second off-device copy.',
    multiCopyBanner: 'Multi-Copy Backup Configured',
    healthAlerts: 'Health & Safety Alerts',
    noAlerts: 'All device health & safety checks passed.',
    roleLabel: 'Assigned Role',
    tunnelLabel: 'Private Remote Access',
    roles: {
      file_storage: 'File Storage',
      backup_target: 'Backup Target',
      small_app_host: 'Small App / API Host',
      monitoring_node: 'Monitoring Node',
    },
  },
  ar: {
    subtitle: 'حوّل جهاز لينكس قديم أو كمبيوتر ويندوز أو هاتف أندرويد إلى خادم شخصي شبيه بـ VPS لتخزين البيانات وتشغيل خدمات خفيفة — دون كتابة أمر واحد.',
    pairBtn: 'ربط جهاز قديم',
    closePair: 'إغلاق الربط',
    kpiNodes: 'الأجهزة المُعاد توظيفها',
    kpiStorage: 'المساحة الحرة المتاحة',
    kpiAlerts: 'تنبيهات الصحة والسلامة',
    kpiPorts: 'المنافذ المفتوحة للإنترنت',
    zeroPortNote: 'عبر Tailscale أو Cloudflare Tunnel فقط',
    fleetTitle: 'قائمة الأجهزة المربوطة',
    qrTitle: 'ربط الجهاز بدون أوامر',
    qrDesc: 'امسح رمز QR من تطبيق وكيل FaultLab، أو أدخل رمز الربط، أو جرّب محاكاة فحص جهاز أدناه.',
    pairingCode: 'رمز الربط',
    installers: 'مثبتات الوكيل بنقرة واحدة',
    simulateTitle: 'محاكاة تسجيل جهاز عبر الوكيل (تجريبي)',
    deviceStatus: 'حالة الجهاز',
    freeSpace: 'المساحة الحرة',
    lastBackup: 'آخر نسخة احتياطية',
    never: 'لم يتم النسخ بعد',
    testedRestore: 'الاستعادة المُختبرة',
    runRestore: 'تشغيل اختبار الاستعادة',
    runningRestore: 'جاري التحقق من الاستعادة...',
    platformLimits: 'حدود المنصة بشفافية',
    hardwareAssessment: 'تقييم العتاد وصحة القرص',
    autoConfig: 'خطة الإعداد التلقائي (بدون أوامر)',
    approvalGate: 'بوابة الموافقة البشرية الصريحة (مجاني $0)',
    approvalNote: 'لا يتم النشر إلا بعد موافقة صريحة واحدة، ويتوقف تلقائياً قبل أي خطوة مدفوعة.',
    approveDeploy: 'موافقة ونشر ($0/شهرياً)',
    secondCopyLabel: 'وجهة النسخة الاحتياطية الثانية خارج الجهاز (مطلوبة/موصى بها للتخزين)',
    secondCopyPlaceholder: 'مثال: Cloudflare R2 أو Backblaze B2 أو جهاز ثانٍ',
    singleCopyAck: 'أفهم أن جهازاً قديماً واحداً لا يُعدّ أبداً نسخة احتياطية كاملة بمفرده.',
    singleCopyBanner: 'نسخة غير مكتملة (جهاز واحد فقط): لا تعتمد أبداً على جهاز قديم وحده — أضف نسخة ثانية في مكان آخر.',
    multiCopyBanner: 'نسخ احتياطي متعدد النسخ مفعّل',
    healthAlerts: 'تنبيهات الصحة والسلامة',
    noAlerts: 'جميع فحوصات صحة وسلامة الجهاز سليمة.',
    roleLabel: 'الدور الموصى به / المختار',
    tunnelLabel: 'الوصول البعيد الآمن',
    roles: {
      file_storage: 'تخزين ملفات',
      backup_target: 'وجهة نسخ احتياطي',
      small_app_host: 'استضافة تطبيق / API خفيف',
      monitoring_node: 'عقدة مراقبة',
    },
  },
} as const;

const SIM_PRESETS: Array<{
  label: string;
  name: string;
  assessment: DeviceAssessment;
}> = [
  {
    label: 'Old Linux Laptop (Healthy SSD)',
    name: 'Lenovo T460 (Ubuntu LTS)',
    assessment: {
      platform: 'linux',
      os_version: 'Ubuntu 24.04 LTS',
      cpu_cores: 4,
      cpu_model: 'Intel Core i5-6300U',
      ram_gb: 8,
      storage_total_gb: 480,
      storage_free_gb: 390,
      disk_type: 'ssd',
      disk_health: 'HEALTHY',
      smart_summary: 'SMART PASSED • 93% life remaining',
      power_state: 'ac_only',
      battery_pct: null,
      thermal_celsius: 44,
      network_type: 'ethernet',
      network_mbps: 1000,
      supports_docker: true,
      supports_wsl2: false,
    },
  },
  {
    label: 'Old Windows 10 PC (No WSL2)',
    name: 'Acer Aspire Old PC',
    assessment: {
      platform: 'windows',
      os_version: 'Windows 10 Home 22H2',
      cpu_cores: 2,
      cpu_model: 'Intel Core i3-4130',
      ram_gb: 4,
      storage_total_gb: 500,
      storage_free_gb: 310,
      disk_type: 'hdd',
      disk_health: 'WARNING',
      smart_summary: 'SMART WARNING • 4 reallocated sectors',
      power_state: 'ac_only',
      battery_pct: null,
      thermal_celsius: 54,
      network_type: 'ethernet',
      network_mbps: 100,
      supports_docker: false,
      supports_wsl2: false,
    },
  },
  {
    label: 'Spare Android Phone',
    name: 'OnePlus 7T (Spare Phone)',
    assessment: {
      platform: 'android',
      os_version: 'Android 12',
      cpu_cores: 8,
      cpu_model: 'Snapdragon 855+',
      ram_gb: 8,
      storage_total_gb: 128,
      storage_free_gb: 78,
      disk_type: 'emmc_flash',
      disk_health: 'HEALTHY',
      smart_summary: 'Flash wear nominal • 15% used',
      power_state: 'battery_charging',
      battery_pct: 82,
      thermal_celsius: 39,
      network_type: 'wifi',
      network_mbps: 180,
      supports_docker: false,
      supports_wsl2: false,
    },
  },
  {
    label: 'Failing Disk PC (Safety Gate Test)',
    name: 'Old Tower (Failing HDD)',
    assessment: {
      platform: 'linux',
      os_version: 'Debian 12',
      cpu_cores: 2,
      cpu_model: 'Intel Pentium G3258',
      ram_gb: 4,
      storage_total_gb: 500,
      storage_free_gb: 420,
      disk_type: 'hdd',
      disk_health: 'FAILING',
      smart_summary: 'SMART FAILED • 210 bad sectors',
      power_state: 'ac_only',
      battery_pct: null,
      thermal_celsius: 51,
      network_type: 'ethernet',
      network_mbps: 100,
      supports_docker: true,
      supports_wsl2: false,
    },
  },
];

function DeterministicQrSvg({ value }: { value: string }) {
  const size = 21;
  const cells = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const grid: boolean[][] = [];
    for (let r = 0; r < size; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < size; c++) {
        // Finder patterns in 3 corners
        const inTopLeft = r < 7 && c < 7;
        const inTopRight = r < 7 && c >= size - 7;
        const inBottomLeft = r >= size - 7 && c < 7;
        if (inTopLeft || inTopRight || inBottomLeft) {
          const lr = inBottomLeft ? r - (size - 7) : r;
          const lc = inTopRight ? c - (size - 7) : c;
          const border = lr === 0 || lr === 6 || lc === 0 || lc === 6;
          const center = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
          row.push(border || center);
        } else {
          const bit = ((hash >>> ((r * size + c) % 29)) ^ (r * 7 + c * 13)) & 1;
          row.push(bit === 1);
        }
      }
      grid.push(row);
    }
    return grid;
  }, [value]);

  return (
    <svg
      viewBox={`0 0 ${size + 2} ${size + 2}`}
      className="h-36 w-36 rounded-lg bg-white p-2"
      aria-label="Pairing QR Code"
    >
      {cells.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c + 1} y={r + 1} width="1" height="1" fill="#09090b" /> : null,
        ),
      )}
    </svg>
  );
}

function PlatformIcon({ platform }: { platform: RepurposedDevice['assessment']['platform'] }) {
  if (platform === 'linux') return <Laptop className="h-4 w-4 text-zinc-300" />;
  if (platform === 'windows') return <Monitor className="h-4 w-4 text-zinc-300" />;
  return <Smartphone className="h-4 w-4 text-zinc-300" />;
}

export function RepurposedDevicesView({ locale, devices, onRefresh }: Props) {
  const c = deviceCopy[locale];
  const isRtl = locale === 'ar';

  const [selectedId, setSelectedId] = useState<string>(devices[0]?.id ?? '');
  const [pairing, setPairing] = useState<PairingSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Approval form controls
  const [overrideRole, setOverrideRole] = useState<DeviceRole | ''>('');
  const [remoteMethod, setRemoteMethod] = useState<RemoteAccessMethod>('tailscale');
  const [secondaryTarget, setSecondaryTarget] = useState('');
  const [ackSingleCopy, setAckSingleCopy] = useState(false);

  const selected = devices.find((d) => d.id === selectedId) ?? devices[0];

  const totalFreeGb = devices.reduce((sum, d) => sum + d.assessment.storage_free_gb, 0);
  const totalAlerts = devices.reduce((sum, d) => sum + d.health_alerts.length, 0);

  const handleOpenPairing = async () => {
    setFeedback(null);
    if (pairing) {
      setPairing(null);
      return;
    }
    const sess = await api.createPairingSession();
    setPairing(sess);
  };

  const handleSimulatePair = async (preset: (typeof SIM_PRESETS)[number]) => {
    setBusy(true);
    setFeedback(null);
    try {
      const sess = pairing ?? (await api.createPairingSession());
      const created = await api.pairDevice({
        pairing_code: sess.pairing_code,
        name: preset.name,
        paired_via: 'qr_code',
        remote_access_method: 'tailscale',
        secondary_copy_target: null,
        assessment: preset.assessment,
      });
      await onRefresh();
      setSelectedId(created.id);
      setPairing(null);
      setOverrideRole('');
      setSecondaryTarget('');
      setAckSingleCopy(false);
      setFeedback({
        type: 'ok',
        text: `Paired "${created.name}". Hardware assessed — review limits and approve to deploy.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Pairing failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDeploy = async () => {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.approveDeviceDeploy(selected.id, {
        approved_by: 'hamsha@faultlab.local',
        selected_role: overrideRole || selected.plan.selected_role,
        remote_access_method: remoteMethod,
        secondary_copy_target: secondaryTarget.trim() || selected.secondary_copy_target || null,
        acknowledge_single_copy_warning: ackSingleCopy,
      });
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: `Approved & deployed "${selected.name}" ($0/mo, 0 open internet ports).`,
      });
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Approval blocked';
      const jsonIdx = msg.indexOf('{');
      if (jsonIdx !== -1) {
        try {
          const parsed = JSON.parse(msg.slice(jsonIdx)) as { title?: string; detail?: string };
          msg = `${parsed.title ?? 'Blocked'}: ${parsed.detail ?? msg}`;
        } catch {
          // keep original
        }
      }
      setFeedback({ type: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleTestRestore = async () => {
    if (!selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.testDeviceRestore(selected.id);
      await onRefresh();
      setFeedback({
        type: 'ok',
        text: isRtl ? res.restore_test.summary_ar : res.restore_test.summary_en,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Restore test failed' });
    } finally {
      setBusy(false);
    }
  };

  const usedPct = selected
    ? Math.round(
        ((selected.assessment.storage_total_gb - selected.assessment.storage_free_gb) /
          selected.assessment.storage_total_gb) *
          100,
      )
    : 0;

  return (
    <div className="flex flex-1 flex-col">
      {/* Top 4-cell KPI strip matching Obsidian Bento */}
      <div className="grid border-b border-zinc-800/80 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-b border-zinc-800/80 p-5 sm:border-e lg:border-b-0">
          <p className="text-xs text-zinc-500">{c.kpiNodes}</p>
          <p className="mt-1.5 text-2xl font-semibold text-white">
            <bdi dir="ltr">{devices.length}</bdi>
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">Linux • Windows • Android</p>
        </div>
        <div className="border-b border-zinc-800/80 p-5 lg:border-b-0 lg:border-e">
          <p className="text-xs text-zinc-500">{c.kpiStorage}</p>
          <p className="mt-1.5 text-2xl font-semibold text-white">
            <bdi dir="ltr">{totalFreeGb} GB</bdi>
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">LUKS / Encrypted Volumes</p>
        </div>
        <div className="border-b border-zinc-800/80 p-5 sm:border-b-0 sm:border-e">
          <p className="text-xs text-zinc-500">{c.kpiAlerts}</p>
          <p className="mt-1.5 text-2xl font-semibold text-white">
            <bdi dir="ltr">{totalAlerts}</bdi>
          </p>
          <p className="mt-1 text-[11px] text-amber-400">SMART • 2nd-Copy • Thermal</p>
        </div>
        <div className="flex items-center justify-between gap-3 p-5">
          <div>
            <p className="text-xs text-zinc-500">{c.kpiPorts}</p>
            <p className="mt-1.5 text-2xl font-semibold text-emerald-400">
              <bdi dir="ltr">0</bdi>
            </p>
            <p className="mt-1 text-[11px] text-zinc-500">{c.zeroPortNote}</p>
          </div>
          <button
            type="button"
            onClick={handleOpenPairing}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-[#09090b] hover:bg-white"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>{pairing ? c.closePair : c.pairBtn}</span>
          </button>
        </div>
      </div>

      {/* Zero-Command Pairing Drawer */}
      {pairing && (
        <div className="border-b border-zinc-800/80 bg-[#0d0d10] p-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="flex flex-col items-center gap-3 lg:col-span-3">
              <DeterministicQrSvg value={pairing.qr_payload} />
              <div className="text-center">
                <p className="text-[11px] text-zinc-500">{c.pairingCode}</p>
                <p className="mt-0.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1 text-sm font-bold tracking-widest text-white">
                  <bdi dir="ltr">{pairing.pairing_code}</bdi>
                </p>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-9">
              <div>
                <h3 className="text-sm font-semibold text-white">{c.qrTitle}</h3>
                <p className="mt-1 text-xs text-zinc-400">{c.qrDesc}</p>
              </div>

              <div>
                <p className="text-[11px] font-medium text-zinc-500">{c.installers}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-800 bg-[#111114] p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white">Linux Agent</span>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-400">
                        First-Class
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[10px] text-zinc-500">
                      <bdi dir="ltr">{pairing.agent_install_urls.linux}</bdi>
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#111114] p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white">Windows Installer</span>
                      <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                        WSL2 / Native
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[10px] text-zinc-500">
                      <bdi dir="ltr">{pairing.agent_install_urls.windows}</bdi>
                    </p>
                  </div>
                  <div className="rounded-lg border border-zinc-800 bg-[#111114] p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-white">Android APK</span>
                      <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                        Lightweight Only
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[10px] text-zinc-500">
                      <bdi dir="ltr">{pairing.agent_install_urls.android}</bdi>
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-medium text-zinc-500">{c.simulateTitle}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SIM_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSimulatePair(preset)}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-zinc-500 hover:bg-zinc-800 disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`border-b px-6 py-3 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Main Split: Fleet Sidebar + Selected Device Dashboard */}
      <div className="grid flex-1 lg:grid-cols-12">
        {/* Left Fleet List */}
        <div className="border-e border-zinc-800/80 p-5 lg:col-span-4">
          <p className="text-xs text-zinc-400">{c.subtitle}</p>
          <h2 className="mt-5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {c.fleetTitle}
          </h2>

          <div className="mt-3 space-y-2.5">
            {devices.map((d) => {
              const isSelected = selected?.id === d.id;
              const statusDot =
                d.status === 'ONLINE'
                  ? 'bg-emerald-400'
                  : d.status === 'BLOCKED_UNHEALTHY_DISK'
                    ? 'bg-rose-500'
                    : 'bg-amber-400';

              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                    setOverrideRole('');
                    setSecondaryTarget(d.secondary_copy_target ?? '');
                    setAckSingleCopy(false);
                    setFeedback(null);
                  }}
                  className={`w-full rounded-xl border p-3.5 text-start transition ${
                    isSelected
                      ? 'border-zinc-600 bg-[#141418]'
                      : 'border-zinc-800/80 bg-[#0d0d10] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlatformIcon platform={d.assessment.platform} />
                      <span className="truncate text-xs font-semibold text-white">{d.name}</span>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300">
                      <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
                      <bdi dir="ltr">{d.status}</bdi>
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{c.roles[d.plan.selected_role]}</span>
                    <bdi dir="ltr">
                      {d.assessment.storage_free_gb}/{d.assessment.storage_total_gb} GB free
                    </bdi>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detailed Device Dashboard */}
        <div className="space-y-5 p-6 lg:col-span-8">
          {selected && (
            <>
              {/* Device Header + Tested Restore Action */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800/80 pb-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-white">{selected.name}</h2>
                    <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300">
                      <bdi dir="ltr">{selected.assessment.os_version}</bdi>
                    </span>
                    <span className="rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400">
                      {c.roles[selected.plan.selected_role]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {isRtl ? selected.plan.role_rationale_ar : selected.plan.role_rationale_en}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busy || (selected.status !== 'ONLINE' && selected.status !== 'DEGRADED')}
                  onClick={() => void handleTestRestore()}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-[#141418] px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  <span>{busy ? c.runningRestore : c.runRestore}</span>
                </button>
              </div>

              {/* Simple Status Row: Free Space, Last Backup, Restore Status */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <div className="flex items-center justify-between text-xs text-zinc-500">
                    <span>{c.freeSpace}</span>
                    <HardDrive className="h-3.5 w-3.5" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-white">
                    <bdi dir="ltr">{selected.assessment.storage_free_gb} GB</bdi>{' '}
                    <span className="text-xs font-normal text-zinc-500">
                      <bdi dir="ltr">/ {selected.assessment.storage_total_gb} GB</bdi>
                    </span>
                  </p>
                  <SegmentedBarMeter percentage={100 - usedPct} />
                </div>

                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">{c.lastBackup}</p>
                  <p className="mt-1.5 text-sm font-semibold text-white">
                    {selected.last_backup_at ? (
                      <bdi dir="ltr">{new Date(selected.last_backup_at).toLocaleString()}</bdi>
                    ) : (
                      c.never
                    )}
                  </p>
                  <p className="mt-2 text-[11px] text-zinc-400">
                    {selected.secondary_copy_configured ? (
                      <span className="text-emerald-400">
                        {c.multiCopyBanner}: <bdi dir="ltr">{selected.secondary_copy_target}</bdi>
                      </span>
                    ) : selected.backup_completeness === 'INCOMPLETE_SINGLE_COPY' ? (
                      <span className="text-amber-400">{c.singleCopyBanner}</span>
                    ) : (
                      <span>Stateless / App Node</span>
                    )}
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4">
                  <p className="text-xs text-zinc-500">{c.testedRestore}</p>
                  {selected.last_restore_test ? (
                    <>
                      <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-emerald-400">
                        <CheckCircle2 className="h-4 w-4" />
                        <bdi dir="ltr">
                          {selected.last_restore_test.status} • {selected.last_restore_test.rto_seconds}s RTO
                        </bdi>
                      </p>
                      <p className="mt-1.5 text-[11px] text-zinc-400">
                        <bdi dir="ltr">
                          {selected.last_restore_test.verified_files} files • SHA-256{' '}
                          {selected.last_restore_test.checksum_sha256.slice(0, 10)}…
                        </bdi>
                      </p>
                    </>
                  ) : (
                    <p className="mt-1.5 text-xs text-zinc-500">No verified restore run yet.</p>
                  )}
                </div>
              </div>

              {/* Honest Platform Limits Notice */}
              <div className="rounded-xl border border-zinc-800 bg-[#111114] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  {c.platformLimits}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                  {isRtl ? selected.plan.platform_limits_ar : selected.plan.platform_limits_en}
                </p>
              </div>

              {/* Health & Safety Alerts */}
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-300">
                  <ShieldAlert className="h-4 w-4 text-zinc-400" />
                  <span>{c.healthAlerts}</span>
                </div>
                {selected.health_alerts.length === 0 ? (
                  <p className="text-xs text-emerald-400">{c.noAlerts}</p>
                ) : (
                  <div className="space-y-2">
                    {selected.health_alerts.map((al) => (
                      <div
                        key={al.id}
                        className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-xs ${
                          al.severity === 'CRITICAL'
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                            : al.severity === 'WARNING'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                              : 'border-zinc-800 bg-[#0c0c0f] text-zinc-300'
                        }`}
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <div>
                          <span className="font-semibold">
                            <bdi dir="ltr">[{al.code}]</bdi>{' '}
                          </span>
                          <span>{isRtl ? al.message_ar : al.message_en}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Hardware Assessment + Automated Zero-Command Config */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-zinc-300">
                    <Cpu className="h-4 w-4 text-zinc-400" />
                    <span>{c.hardwareAssessment}</span>
                  </div>
                  <div className="space-y-1.5 text-zinc-400">
                    <div className="flex justify-between">
                      <span>CPU / RAM</span>
                      <bdi dir="ltr" className="text-zinc-200">
                        {selected.assessment.cpu_cores} cores • {selected.assessment.ram_gb} GB RAM
                      </bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Disk Health</span>
                      <bdi
                        dir="ltr"
                        className={
                          selected.assessment.disk_health === 'HEALTHY'
                            ? 'font-semibold text-emerald-400'
                            : selected.assessment.disk_health === 'FAILING'
                              ? 'font-semibold text-rose-400'
                              : 'font-semibold text-amber-400'
                        }
                      >
                        {selected.assessment.disk_health} ({selected.assessment.disk_type})
                      </bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Power / Thermal</span>
                      <bdi dir="ltr" className="text-zinc-200">
                        {selected.assessment.power_state}
                        {selected.assessment.thermal_celsius !== null ? ` • ${selected.assessment.thermal_celsius}°C` : ''}
                      </bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Network</span>
                      <bdi dir="ltr" className="flex items-center gap-1 text-zinc-200">
                        <Wifi className="h-3 w-3" />
                        {selected.assessment.network_type} • {selected.assessment.network_mbps} Mbps
                      </bdi>
                    </div>
                    <p className="pt-1 text-[11px] text-zinc-500">
                      <bdi dir="ltr">{selected.assessment.smart_summary}</bdi>
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-zinc-300">
                    <Server className="h-4 w-4 text-zinc-400" />
                    <span>{c.autoConfig}</span>
                  </div>
                  <div className="space-y-1.5 text-zinc-400">
                    <div className="flex justify-between">
                      <span>Service User</span>
                      <bdi dir="ltr" className="text-zinc-200">{selected.plan.service_user}</bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Runtime</span>
                      <bdi dir="ltr" className="text-zinc-200">{selected.plan.execution_runtime}</bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Resource Caps</span>
                      <bdi dir="ltr" className="text-zinc-200">
                        {selected.plan.cpu_limit_cores} CPU • {selected.plan.ram_limit_mb} MB RAM
                      </bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Encrypted Storage</span>
                      <span className="flex items-center gap-1 text-emerald-400">
                        <Lock className="h-3 w-3" /> Enabled
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Remote Tunnel / Open Ports</span>
                      <bdi dir="ltr" className="text-zinc-200">
                        {selected.plan.remote_access_method} • 0 ports open
                      </bdi>
                    </div>
                    <div className="flex justify-between">
                      <span>Cost Guardrail</span>
                      <bdi dir="ltr" className="font-medium text-emerald-400">
                        $0/mo (stops before paid step)
                      </bdi>
                    </div>
                  </div>
                </div>
              </div>

              {/* One Explicit Human Approval Gate (shown when awaiting approval or blocked) */}
              {(selected.status === 'AWAITING_APPROVAL' || selected.status === 'BLOCKED_UNHEALTHY_DISK') && (
                <div className="rounded-xl border border-zinc-700 bg-[#131317] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-zinc-200" />
                    <h3 className="text-sm font-semibold text-white">{c.approvalGate}</h3>
                  </div>
                  <p className="text-xs text-zinc-400">{c.approvalNote}</p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs text-zinc-400">
                      <span>{c.roleLabel}</span>
                      <select
                        value={overrideRole || selected.plan.selected_role}
                        onChange={(e) => setOverrideRole(e.target.value as DeviceRole)}
                        className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
                      >
                        <option value="file_storage">{c.roles.file_storage}</option>
                        <option value="backup_target">{c.roles.backup_target}</option>
                        <option value="small_app_host">{c.roles.small_app_host}</option>
                        <option value="monitoring_node">{c.roles.monitoring_node}</option>
                      </select>
                    </label>

                    <label className="space-y-1 text-xs text-zinc-400">
                      <span>{c.tunnelLabel}</span>
                      <select
                        value={remoteMethod}
                        onChange={(e) => setRemoteMethod(e.target.value as RemoteAccessMethod)}
                        className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white"
                      >
                        <option value="tailscale">Tailscale (Zero Open Ports)</option>
                        <option value="cloudflare_tunnel">Cloudflare Tunnel (Zero Open Ports)</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1 text-xs text-zinc-400">
                    <span>{c.secondCopyLabel}</span>
                    <input
                      value={secondaryTarget}
                      onChange={(e) => setSecondaryTarget(e.target.value)}
                      placeholder={c.secondCopyPlaceholder}
                      className="w-full rounded-lg border border-zinc-800 bg-[#09090b] px-3 py-2 text-xs text-white placeholder-zinc-600"
                    />
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={ackSingleCopy}
                      onChange={(e) => setAckSingleCopy(e.target.checked)}
                      className="rounded border-zinc-700 bg-zinc-900"
                    />
                    <span>{c.singleCopyAck}</span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-zinc-500">
                      Plan SHA-256: <bdi dir="ltr">{selected.plan.plan_sha256.slice(0, 16)}…</bdi>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleApproveDeploy()}
                      className="rounded-lg bg-zinc-100 px-4 py-2 text-xs font-semibold text-[#09090b] hover:bg-white disabled:opacity-50"
                    >
                      {c.approveDeploy}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
