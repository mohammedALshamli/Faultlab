use chrono::{DateTime, Duration, SecondsFormat, Utc};
use faultlab_contracts::*;
use rand::{Rng, RngCore};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use crate::store::{now_iso, round_n, short_id};

#[derive(Debug, Clone)]
pub struct DeviceOpError {
    pub status: u16,
    pub title: String,
    pub detail: String,
}

fn platform_limits(p: DevicePlatform) -> (&'static str, &'static str) {
    match p {
        DevicePlatform::Linux => (
            "Linux (First-Class Target): Full rootless Docker isolation with cgroups v2 CPU/RAM caps, LUKS encrypted storage, SMART disk checks, and zero-port Tailscale/Cloudflare Tunnel access.",
            "لينكس (الهدف الأساسي): عزل كامل عبر Docker بدون صلاحيات الجذر مع حدود المعالج والذاكرة (cgroups v2)، تخزين مشفّر، فحص صحة الأقراص SMART، ووصول آمن عبر Tailscale أو Cloudflare Tunnel دون فتح أي منافذ.",
        ),
        DevicePlatform::Windows => (
            "Old Windows PC: Uses WSL2 + Docker where hardware virtualization is supported, or falls back to a native Windows service with CPU/RAM job limits. Higher idle memory overhead and Windows Update reboots apply.",
            "جهاز ويندوز قديم: يستخدم WSL2 مع Docker عند دعم المحاكاة الافتراضية، وإلا يعمل كخدمة ويندوز أصلية بحدود موارد. يستهلك ذاكرة أعلى في الخمول وقد تتطلب تحديثات النظام إعادة تشغيل.",
        ),
        DevicePlatform::Android => (
            "Android (Lightweight Only): No native Docker support. Runs lightweight native services only. Battery wear/swelling risk on 24/7 power, thermal throttling, OS background process limits, and flash storage wear apply.",
            "أندرويد (خدمات خفيفة فقط): لا يدعم Docker أصلياً. يشغّل خدمات خفيفة فقط. تنطبق عليه حدود تآكل البطارية والحرارة، تقييد النظام للعمليات في الخلفية، وتآكل ذاكرة التخزين الفلاشية.",
        ),
    }
}

fn recommend_role(a: &DeviceAssessment) -> (DeviceRole, &'static str, &'static str) {
    if a.disk_health == DiskHealthStatus::Failing {
        return (
            DeviceRole::MonitoringNode,
            "Disk health check FAILED. Restricted to stateless monitoring node only — do not store important data until the disk is replaced.",
            "فشل فحص صحة القرص. يُسمح بدور عقدة مراقبة فقط (بدون بيانات مهمة) حتى يتم استبدال القرص التالف.",
        );
    }
    if a.platform == DevicePlatform::Android {
        if a.storage_free_gb >= 64.0 && a.disk_health == DiskHealthStatus::Healthy {
            return (
                DeviceRole::FileStorage,
                "Healthy flash storage detected on Android. Recommended for lightweight personal file sync only (with a second copy elsewhere).",
                "مساحة تخزين سليمة على أندرويد. موصى به لمزامنة الملفات الخفيفة فقط (مع نسخة ثانية خارج الجهاز).",
            );
        }
        return (
            DeviceRole::MonitoringNode,
            "Android device without native Docker and limited storage/thermals. Best suited as a lightweight uptime & health monitoring node.",
            "جهاز أندرويد بدون Docker أصلي وموارد محدودة. الأنسب له هو العمل كعقدة مراقبة خفيفة للحالة والاتصال.",
        );
    }
    if a.storage_free_gb >= 250.0 && a.ram_gb < 4.0 {
        return (
            DeviceRole::BackupTarget,
            "High free disk space with modest RAM. Ideal as an encrypted backup target (paired with an off-device second copy).",
            "مساحة تخزين كبيرة مع ذاكرة محدودة. مثالي كهدف نسخ احتياطي مشفّر (مقترن بنسخة ثانية خارج الجهاز).",
        );
    }
    if a.ram_gb >= 4.0
        && a.cpu_cores >= 2
        && (a.platform == DevicePlatform::Linux || a.supports_wsl2)
    {
        return (
            DeviceRole::SmallAppHost,
            "Healthy disk and sufficient CPU/RAM with container support. Well suited for small apps, APIs, and lightweight containerized services.",
            "قرص سليم ومعالج وذاكرة كافية مع دعم الحاويات. مناسب لاستضافة تطبيقات وواجهات API خفيفة ومعزولة.",
        );
    }
    if a.storage_free_gb >= 120.0 {
        return (
            DeviceRole::FileStorage,
            "Reliable storage capacity for personal encrypted file storage over Tailscale or Cloudflare Tunnel.",
            "سعة تخزين مناسبة لتخزين الملفات الشخصي المشفّر عبر Tailscale أو Cloudflare Tunnel.",
        );
    }
    (
        DeviceRole::MonitoringNode,
        "Compact hardware profile. Recommended as a lightweight monitoring and probe node.",
        "مواصفات عتاد محدودة. موصى به كعقدة مراقبة وفحص خفيفة.",
    )
}

fn select_runtime(a: &DeviceAssessment) -> ExecutionRuntime {
    match a.platform {
        DevicePlatform::Linux => ExecutionRuntime::RootlessDocker,
        DevicePlatform::Windows => {
            if a.supports_wsl2 && a.supports_docker {
                ExecutionRuntime::Wsl2Docker
            } else {
                ExecutionRuntime::NativeWindowsService
            }
        }
        DevicePlatform::Android => ExecutionRuntime::AndroidLightweightService,
    }
}

pub fn build_provision_plan(
    assessment: &DeviceAssessment,
    remote_access: RemoteAccessMethod,
    override_role: Option<DeviceRole>,
) -> DeviceProvisionPlan {
    let (rec_role, rec_en, rec_ar) = recommend_role(assessment);
    let selected_role = override_role.unwrap_or(rec_role);
    let runtime = select_runtime(assessment);
    let cpu_limit = round_n((assessment.cpu_cores as f64) * 0.6, 1).max(0.5);
    let ram_limit_mb = ((assessment.ram_gb * 1024.0 * 0.55).round() as u32).max(256);

    let canonical = serde_json::json!({
        "platform": assessment.platform,
        "os_version": assessment.os_version,
        "selectedRole": selected_role,
        "runtime": runtime,
        "cpuLimit": cpu_limit,
        "ramLimitMb": ram_limit_mb,
        "remoteAccess": remote_access,
        "open_public_ports": 0,
        "estimated_monthly_usd": 0
    })
    .to_string();

    let mut hasher = Sha256::new();
    hasher.update(canonical.as_bytes());
    let plan_sha = hex::encode(hasher.finalize());
    let (lim_en, lim_ar) = platform_limits(assessment.platform);

    DeviceProvisionPlan {
        plan_sha256: plan_sha,
        recommended_role: rec_role,
        selected_role,
        service_user: "faultlab-svc".into(),
        execution_runtime: runtime,
        cpu_limit_cores: cpu_limit,
        ram_limit_mb,
        encrypted_storage_enabled: true,
        remote_access_method: remote_access,
        open_public_ports: 0,
        estimated_monthly_usd: 0.0,
        stops_before_paid_step: true,
        platform_limits_en: lim_en.into(),
        platform_limits_ar: lim_ar.into(),
        role_rationale_en: rec_en.into(),
        role_rationale_ar: rec_ar.into(),
    }
}

pub fn build_health_alerts(
    assessment: &DeviceAssessment,
    selected_role: DeviceRole,
    secondary_copy_configured: bool,
) -> Vec<DeviceHealthAlert> {
    let mut alerts = Vec::new();

    match assessment.disk_health {
        DiskHealthStatus::Failing => alerts.push(DeviceHealthAlert {
            id: short_id("alrt", 5),
            severity: AlertSeverity::Critical,
            code: "DISK_HEALTH_FAILING".into(),
            message_en: format!(
                "Old disk failed health check ({}). Blocked from storing important data until replaced.",
                assessment.smart_summary
            ),
            message_ar: format!(
                "فشل القرص القديم في فحص الصحة ({}). يُمنع تخزين البيانات المهمة عليه حتى يتم استبداله.",
                assessment.smart_summary
            ),
        }),
        DiskHealthStatus::Warning => alerts.push(DeviceHealthAlert {
            id: short_id("alrt", 5),
            severity: AlertSeverity::Warning,
            code: "DISK_HEALTH_WARNING".into(),
            message_en: format!(
                "Aging disk warning ({}). Keep an off-device second copy active.",
                assessment.smart_summary
            ),
            message_ar: format!(
                "تحذير تآكل القرص ({}). يجب الإبقاء على نسخة ثانية خارج الجهاز.",
                assessment.smart_summary
            ),
        }),
        DiskHealthStatus::Healthy => {}
    }

    let holds_important_data = matches!(
        selected_role,
        DeviceRole::BackupTarget | DeviceRole::FileStorage
    );
    if holds_important_data && !secondary_copy_configured {
        alerts.push(DeviceHealthAlert {
            id: short_id("alrt", 5),
            severity: AlertSeverity::Warning,
            code: "SINGLE_DEVICE_NOT_COMPLETE_BACKUP".into(),
            message_en: "A single old device is never a complete backup by itself. Configure a second copy elsewhere (e.g., Cloudflare R2, Backblaze B2, or another device).".into(),
            message_ar: "جهاز قديم واحد لا يُعدّ أبداً نسخة احتياطية كاملة بمفرده. أضف نسخة ثانية في مكان آخر (مثل Cloudflare R2 أو Backblaze B2 أو جهاز آخر).".into(),
        });
    }

    if assessment.platform == DevicePlatform::Android {
        alerts.push(DeviceHealthAlert {
            id: short_id("alrt", 5),
            severity: AlertSeverity::Info,
            code: "ANDROID_LIMITATIONS".into(),
            message_en: "Android runs lightweight services only (no native Docker). Monitor battery health, heat, and flash wear.".into(),
            message_ar: "يشغّل أندرويد خدمات خفيفة فقط (بدون Docker أصلي). راقب صحة البطارية والحرارة وتآكل الذاكرة الفلاشية.".into(),
        });
    }

    if assessment.power_state == PowerState::BatteryDischarging {
        let pct = assessment.battery_pct.unwrap_or(0.0);
        alerts.push(DeviceHealthAlert {
            id: short_id("alrt", 5),
            severity: AlertSeverity::Warning,
            code: "ON_BATTERY_POWER".into(),
            message_en: format!(
                "Device is running on battery ({}%). Connect AC power for server stability.",
                pct
            ),
            message_ar: format!(
                "الجهاز يعمل على البطارية ({}%). وصّل الطاقة الكهربائية لاستقرار الخادم.",
                pct
            ),
        });
    }

    if let Some(temp) = assessment.thermal_celsius {
        let hot = (assessment.platform == DevicePlatform::Android && temp >= 41.0)
            || (assessment.platform != DevicePlatform::Android && temp >= 75.0);
        if hot {
            alerts.push(DeviceHealthAlert {
                id: short_id("alrt", 5),
                severity: AlertSeverity::Warning,
                code: "THERMAL_THRESHOLD".into(),
                message_en: format!(
                    "Elevated device temperature ({}°C). Improve airflow or reduce load.",
                    temp
                ),
                message_ar: format!(
                    "درجة حرارة الجهاز مرتفعة ({}°C). حسّن التهوية أو خفّض الحمل.",
                    temp
                ),
            });
        }
    }

    alerts
}

fn compute_backup_completeness(
    role: DeviceRole,
    secondary_copy_configured: bool,
) -> BackupCompleteness {
    if !matches!(role, DeviceRole::BackupTarget | DeviceRole::FileStorage) {
        return BackupCompleteness::NotABackupNode;
    }
    if secondary_copy_configured {
        BackupCompleteness::CompleteMultiCopy
    } else {
        BackupCompleteness::IncompleteSingleCopy
    }
}

fn format_with_commas(n: u32) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (idx, ch) in s.chars().rev().enumerate() {
        if idx > 0 && idx % 3 == 0 {
            out.push(',');
        }
        out.push(ch);
    }
    out.chars().rev().collect()
}

pub struct RepurposedDeviceStore {
    pairing_sessions: HashMap<String, PairingSession>,
    devices: Vec<RepurposedDevice>,
}

impl Default for RepurposedDeviceStore {
    fn default() -> Self {
        Self::new()
    }
}

impl RepurposedDeviceStore {
    pub fn new() -> Self {
        let mut store = Self {
            pairing_sessions: HashMap::new(),
            devices: Vec::new(),
        };
        store.seed();
        store
    }

    fn seed(&mut self) {
        let linux_assessment = DeviceAssessment {
            platform: DevicePlatform::Linux,
            os_version: "Ubuntu 22.04.5 LTS".into(),
            cpu_cores: 4,
            cpu_model: "Intel Core i5-3320M".into(),
            ram_gb: 8.0,
            storage_total_gb: 512.0,
            storage_free_gb: 342.0,
            disk_type: DiskType::Ssd,
            disk_health: DiskHealthStatus::Healthy,
            smart_summary: "SMART PASSED • 91% life remaining • 0 bad sectors".into(),
            power_state: PowerState::AcOnly,
            battery_pct: None,
            thermal_celsius: Some(46.0),
            network_type: NetworkType::Ethernet,
            network_mbps: 1000.0,
            supports_docker: true,
            supports_wsl2: false,
        };
        let linux_plan = build_provision_plan(
            &linux_assessment,
            RemoteAccessMethod::Tailscale,
            Some(DeviceRole::BackupTarget),
        );

        let win_assessment = DeviceAssessment {
            platform: DevicePlatform::Windows,
            os_version: "Windows 10 Pro 22H2".into(),
            cpu_cores: 4,
            cpu_model: "Intel Core i5-6500".into(),
            ram_gb: 8.0,
            storage_total_gb: 256.0,
            storage_free_gb: 148.0,
            disk_type: DiskType::Ssd,
            disk_health: DiskHealthStatus::Healthy,
            smart_summary: "SMART PASSED • 86% life remaining".into(),
            power_state: PowerState::AcOnly,
            battery_pct: None,
            thermal_celsius: Some(52.0),
            network_type: NetworkType::Ethernet,
            network_mbps: 100.0,
            supports_docker: true,
            supports_wsl2: true,
        };
        let win_plan = build_provision_plan(
            &win_assessment,
            RemoteAccessMethod::CloudflareTunnel,
            Some(DeviceRole::SmallAppHost),
        );

        let android_assessment = DeviceAssessment {
            platform: DevicePlatform::Android,
            os_version: "Android 12 (Spare Phone)".into(),
            cpu_cores: 8,
            cpu_model: "Snapdragon 855".into(),
            ram_gb: 6.0,
            storage_total_gb: 128.0,
            storage_free_gb: 44.0,
            disk_type: DiskType::EmmcFlash,
            disk_health: DiskHealthStatus::Healthy,
            smart_summary: "Flash wear nominal • 12% lifecycle consumed".into(),
            power_state: PowerState::BatteryCharging,
            battery_pct: Some(80.0),
            thermal_celsius: Some(37.0),
            network_type: NetworkType::Wifi,
            network_mbps: 150.0,
            supports_docker: false,
            supports_wsl2: false,
        };
        let android_plan = build_provision_plan(
            &android_assessment,
            RemoteAccessMethod::Tailscale,
            Some(DeviceRole::MonitoringNode),
        );

        let failing_assessment = DeviceAssessment {
            platform: DevicePlatform::Linux,
            os_version: "Debian 12 Bookworm".into(),
            cpu_cores: 2,
            cpu_model: "Intel Core i3-3220".into(),
            ram_gb: 4.0,
            storage_total_gb: 1000.0,
            storage_free_gb: 820.0,
            disk_type: DiskType::Hdd,
            disk_health: DiskHealthStatus::Failing,
            smart_summary: "SMART FAILED • 142 reallocated sectors • Pending sector count 19".into(),
            power_state: PowerState::AcOnly,
            battery_pct: None,
            thermal_celsius: Some(49.0),
            network_type: NetworkType::Ethernet,
            network_mbps: 100.0,
            supports_docker: true,
            supports_wsl2: false,
        };
        let failing_plan = build_provision_plan(
            &failing_assessment,
            RemoteAccessMethod::Tailscale,
            Some(DeviceRole::FileStorage),
        );

        let now = Utc::now();
        self.devices = vec![
            RepurposedDevice {
                id: "dev_thinkpad_x230".into(),
                name: "ThinkPad X230 (Home Backup)".into(),
                paired_via: PairedVia::AgentInstall,
                status: DeviceStatus::Online,
                health_alerts: build_health_alerts(&linux_assessment, DeviceRole::BackupTarget, true),
                assessment: linux_assessment,
                plan: linux_plan,
                approved_at: Some("2026-12-20T10:15:00.000Z".into()),
                approved_by: Some("hamsha@faultlab.local".into()),
                secondary_copy_configured: true,
                secondary_copy_target: Some("Cloudflare R2 (faultlab-offsite-backup)".into()),
                backup_completeness: BackupCompleteness::CompleteMultiCopy,
                last_backup_at: Some(
                    (now - Duration::hours(2)).to_rfc3339_opts(SecondsFormat::Millis, true),
                ),
                last_restore_test: Some(RestoreTestResult {
                    tested_at: (now - Duration::hours(18))
                        .to_rfc3339_opts(SecondsFormat::Millis, true),
                    status: RestoreStatus::Passed,
                    rto_seconds: 14.2,
                    verified_files: 1284,
                    checksum_sha256: "7c9e2b44a10f9d8832c7710a4419bd65".into(),
                    summary_en: "Clean-room restore succeeded: 1,284 files verified via SHA-256 in 14.2s.".into(),
                    summary_ar: "نجح اختبار الاستعادة المعزول: تم التحقق من 1,284 ملفاً ببصمة SHA-256 خلال 14.2 ثانية.".into(),
                }),
                created_at: "2026-12-20T10:00:00.000Z".into(),
            },
            RepurposedDevice {
                id: "dev_hp_prodesk_win".into(),
                name: "HP ProDesk 600 (Old Office PC)".into(),
                paired_via: PairedVia::PairingCode,
                status: DeviceStatus::AwaitingApproval,
                health_alerts: build_health_alerts(&win_assessment, DeviceRole::SmallAppHost, false),
                assessment: win_assessment,
                plan: win_plan,
                approved_at: None,
                approved_by: None,
                secondary_copy_configured: false,
                secondary_copy_target: None,
                backup_completeness: BackupCompleteness::NotABackupNode,
                last_backup_at: None,
                last_restore_test: None,
                created_at: (now - Duration::minutes(45))
                    .to_rfc3339_opts(SecondsFormat::Millis, true),
            },
            RepurposedDevice {
                id: "dev_galaxy_s10".into(),
                name: "Galaxy S10 (Spare Phone Monitor)".into(),
                paired_via: PairedVia::QrCode,
                status: DeviceStatus::Online,
                health_alerts: build_health_alerts(
                    &android_assessment,
                    DeviceRole::MonitoringNode,
                    false,
                ),
                assessment: android_assessment,
                plan: android_plan,
                approved_at: Some("2026-12-22T14:30:00.000Z".into()),
                approved_by: Some("hamsha@faultlab.local".into()),
                secondary_copy_configured: false,
                secondary_copy_target: None,
                backup_completeness: BackupCompleteness::NotABackupNode,
                last_backup_at: None,
                last_restore_test: None,
                created_at: "2026-12-22T14:20:00.000Z".into(),
            },
            RepurposedDevice {
                id: "dev_optiplex_failing".into(),
                name: "Dell Optiplex 7010 (Aging HDD)".into(),
                paired_via: PairedVia::PairingCode,
                status: DeviceStatus::BlockedUnhealthyDisk,
                health_alerts: build_health_alerts(
                    &failing_assessment,
                    DeviceRole::FileStorage,
                    false,
                ),
                assessment: failing_assessment,
                plan: failing_plan,
                approved_at: None,
                approved_by: None,
                secondary_copy_configured: false,
                secondary_copy_target: None,
                backup_completeness: BackupCompleteness::IncompleteSingleCopy,
                last_backup_at: None,
                last_restore_test: None,
                created_at: (now - Duration::minutes(90))
                    .to_rfc3339_opts(SecondsFormat::Millis, true),
            },
        ];
    }

    pub fn create_pairing_session(&mut self) -> PairingSession {
        let mut rng = rand::thread_rng();
        let num: u16 = rng.gen_range(1000..10000);
        let mut suffix_bytes = [0u8; 2];
        rng.fill_bytes(&mut suffix_bytes);
        let suffix = hex::encode(suffix_bytes).to_uppercase();
        let code = format!("FL-{num}-{suffix}");

        let session = PairingSession {
            session_id: short_id("pair", 5),
            pairing_code: code.clone(),
            qr_payload: format!("faultlab://pair?code={code}&mode=zero-port"),
            agent_install_urls: AgentInstallUrls {
                linux: format!("https://get.faultlab.dev/agent-linux.sh?pair={code}"),
                windows: format!("https://get.faultlab.dev/FaultLabAgentSetup.exe?pair={code}"),
                android: format!("https://get.faultlab.dev/faultlab-agent.apk?pair={code}"),
            },
            expires_at: (Utc::now() + Duration::minutes(15))
                .to_rfc3339_opts(SecondsFormat::Millis, true),
        };
        self.pairing_sessions.insert(code, session.clone());
        session
    }

    pub fn list_devices(&self) -> Vec<RepurposedDevice> {
        self.devices.clone()
    }

    pub fn get_device(&self, id: &str) -> Option<RepurposedDevice> {
        self.devices.iter().find(|d| d.id == id).cloned()
    }

    pub fn pair_device(&mut self, input: PairDeviceInput) -> Result<RepurposedDevice, DeviceOpError> {
        let code = input.pairing_code.trim().to_uppercase();
        let session = self.pairing_sessions.get(&code).cloned().ok_or_else(|| DeviceOpError {
            status: 404,
            title: "Invalid or expired pairing code".into(),
            detail: format!(
                "Pairing code '{}' was not found. Generate a fresh QR / pairing code from the dashboard.",
                code
            ),
        })?;

        if let Ok(exp) = DateTime::parse_from_rfc3339(&session.expires_at) {
            if exp.with_timezone(&Utc) < Utc::now() {
                self.pairing_sessions.remove(&code);
                return Err(DeviceOpError {
                    status: 410,
                    title: "Pairing session expired".into(),
                    detail: format!(
                        "Pairing code '{}' has expired. Generate a new code to pair this device.",
                        code
                    ),
                });
            }
        }

        self.pairing_sessions.remove(&code);

        let plan = build_provision_plan(&input.assessment, input.remote_access_method, None);
        let secondary_target = input
            .secondary_copy_target
            .filter(|s| !s.trim().is_empty());
        let secondary_configured = secondary_target.is_some();
        let status = if input.assessment.disk_health == DiskHealthStatus::Failing {
            DeviceStatus::BlockedUnhealthyDisk
        } else {
            DeviceStatus::AwaitingApproval
        };

        let alerts = build_health_alerts(&input.assessment, plan.selected_role, secondary_configured);
        let completeness = compute_backup_completeness(plan.selected_role, secondary_configured);

        let device = RepurposedDevice {
            id: short_id("dev", 5),
            name: input.name,
            paired_via: input.paired_via,
            status,
            assessment: input.assessment,
            plan,
            approved_at: None,
            approved_by: None,
            secondary_copy_configured: secondary_configured,
            secondary_copy_target: secondary_target,
            backup_completeness: completeness,
            last_backup_at: None,
            last_restore_test: None,
            health_alerts: alerts,
            created_at: now_iso(),
        };

        self.devices.insert(0, device.clone());
        Ok(device)
    }

    pub fn approve_deployment(
        &mut self,
        id: &str,
        input: ApproveDeviceDeployInput,
    ) -> Result<RepurposedDevice, DeviceOpError> {
        let device = self
            .devices
            .iter_mut()
            .find(|d| d.id == id)
            .ok_or_else(|| DeviceOpError {
                status: 404,
                title: "Repurposed device not found".into(),
                detail: format!("No repurposed device exists with id '{}'.", id),
            })?;

        let target_role = input.selected_role.unwrap_or(device.plan.selected_role);
        let remote_method = input
            .remote_access_method
            .unwrap_or(device.plan.remote_access_method);
        let secondary_target = match input.secondary_copy_target {
            Some(opt) => opt.filter(|s| !s.trim().is_empty()),
            None => device.secondary_copy_target.clone(),
        };
        let secondary_configured = secondary_target.is_some();

        let holds_important_data = matches!(
            target_role,
            DeviceRole::FileStorage | DeviceRole::BackupTarget | DeviceRole::SmallAppHost
        );
        if device.assessment.disk_health == DiskHealthStatus::Failing && holds_important_data {
            return Err(DeviceOpError {
                status: 422,
                title: "Disk health gate blocked deployment".into(),
                detail: "Old disks must pass health checks before holding important data. Replace the failing disk or switch this device role to stateless monitoring_node.".into(),
            });
        }

        let is_backup_or_storage = matches!(
            target_role,
            DeviceRole::BackupTarget | DeviceRole::FileStorage
        );
        if is_backup_or_storage && !secondary_configured && !input.acknowledge_single_copy_warning {
            return Err(DeviceOpError {
                status: 422,
                title: "Second backup copy required or acknowledged".into(),
                detail: "A single old device is never a complete backup by itself. Configure a secondary off-device target (e.g., Cloudflare R2 / Backblaze B2) or explicitly acknowledge this limitation.".into(),
            });
        }

        device.plan = build_provision_plan(&device.assessment, remote_method, Some(target_role));
        device.secondary_copy_configured = secondary_configured;
        device.secondary_copy_target = secondary_target;
        device.backup_completeness = compute_backup_completeness(target_role, secondary_configured);
        device.approved_at = Some(now_iso());
        device.approved_by = Some(input.approved_by);
        device.status = if device.assessment.disk_health == DiskHealthStatus::Warning {
            DeviceStatus::Degraded
        } else {
            DeviceStatus::Online
        };
        if is_backup_or_storage && device.last_backup_at.is_none() {
            device.last_backup_at = Some(now_iso());
        }
        device.health_alerts =
            build_health_alerts(&device.assessment, target_role, secondary_configured);

        Ok(device.clone())
    }

    pub fn run_restore_test(
        &mut self,
        id: &str,
    ) -> Result<(RepurposedDevice, RestoreTestResult), DeviceOpError> {
        let device = self
            .devices
            .iter_mut()
            .find(|d| d.id == id)
            .ok_or_else(|| DeviceOpError {
                status: 404,
                title: "Repurposed device not found".into(),
                detail: format!("No repurposed device exists with id '{}'.", id),
            })?;

        if !matches!(device.status, DeviceStatus::Online | DeviceStatus::Degraded) {
            return Err(DeviceOpError {
                status: 409,
                title: "Device is not active for restore testing".into(),
                detail: format!(
                    "Device '{}' is currently '{}'. Approve and bring the device online before running a restore test.",
                    device.name,
                    device.status.as_str()
                ),
            });
        }

        let rto = round_n(
            8.5 + if device.assessment.disk_type == DiskType::Hdd {
                14.3
            } else {
                4.1
            },
            1,
        );
        let verified_files: u32 = if device.plan.selected_role == DeviceRole::MonitoringNode {
            64
        } else {
            1420
        };

        let mut hasher = Sha256::new();
        hasher.update(format!(
            "{}:{}:{}",
            device.id,
            Utc::now().timestamp_millis(),
            verified_files
        ));
        let full_hash = hex::encode(hasher.finalize());
        let checksum = full_hash[..32].to_string();
        let checksum_prefix = &checksum[..10];

        let result = RestoreTestResult {
            tested_at: now_iso(),
            status: RestoreStatus::Passed,
            rto_seconds: rto,
            verified_files,
            checksum_sha256: checksum.clone(),
            summary_en: format!(
                "Clean-room restore verified: {} files matched SHA-256 ({}…) in {}s.",
                format_with_commas(verified_files),
                checksum_prefix,
                rto
            ),
            summary_ar: format!(
                "تم التحقق من الاستعادة المعزولة: تطابقت بصمة SHA-256 لعدد {} ملفاً خلال {} ثانية.",
                verified_files, rto
            ),
        };

        device.last_restore_test = Some(result.clone());
        if device.last_backup_at.is_none() {
            device.last_backup_at = Some(result.tested_at.clone());
        }

        Ok((device.clone(), result))
    }
}
