use faultlab_contracts::*;
use serde::Serialize;
use crate::store::{round_n, FxConfig};

#[derive(Debug, Clone, Serialize)]
pub struct FxSummary {
    pub rate_type: FxRateType,
    pub usd_to_lyd: f64,
    pub effective_date: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FreeHostingOption {
    pub provider: String,
    pub recommended: bool,
    pub monthly_usd: f64,
    pub free_limits: String,
    pub best_for_en: String,
    pub best_for_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct CapacityTier {
    pub tier: String,
    pub label_ar: String,
    pub vcpu: u64,
    pub ram_gb: u64,
    pub storage_gb: u64,
    pub disk_iops: String,
    pub bandwidth_tb: u64,
    pub monthly_usd: f64,
    pub monthly_lyd: f64,
    pub notes_en: String,
    pub notes_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct StorageOption {
    pub provider: String,
    pub monthly_usd: f64,
    pub monthly_lyd: f64,
    pub egress_note: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RunDevTestMoney {
    pub monthly_usd: f64,
    pub monthly_lyd: f64,
    pub note_en: String,
    pub note_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductionMoney {
    pub monthly_usd: f64,
    pub monthly_lyd: f64,
    pub cost_per_10k_requests_usd: f64,
    pub note_en: String,
    pub note_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MoneyBreakdown {
    pub run_dev_test: RunDevTestMoney,
    pub production: ProductionMoney,
}

#[derive(Debug, Clone, Serialize)]
pub struct CurrencyPair {
    pub usd: f64,
    pub lyd: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CostScenarios {
    pub low: CurrencyPair,
    pub typical: CurrencyPair,
    pub high: CurrencyPair,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeamRoleCount {
    pub role: String,
    pub count: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct TeamEstimation {
    pub headcount_min: u32,
    pub headcount_recommended: u32,
    pub roles: Vec<TeamRoleCount>,
    pub rationale_en: String,
    pub rationale_ar: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FullEstimationResponse {
    pub profile: HostingProfile,
    pub project_type: ProjectType,
    pub evidence_kind: EvidenceKind,
    pub fx: FxSummary,
    pub free_hosting_advisor: Vec<FreeHostingOption>,
    pub capacity_tiers: Vec<CapacityTier>,
    pub money_breakdown: MoneyBreakdown,
    pub scenarios: CostScenarios,
    pub object_storage_comparison: Vec<StorageOption>,
    pub team_estimation: TeamEstimation,
}

pub fn build_full_estimation(input: &EstimationInput, fx: &FxConfig) -> FullEstimationResponse {
    let fx_rate = match (input.fx_rate_type, input.custom_lyd_rate) {
        (FxRateType::Custom, Some(rate)) => rate,
        (FxRateType::Market, _) => fx.market_lyd,
        _ => fx.official_lyd,
    };

    let to_lyd = |usd: f64| round_n(usd * fx_rate, 2);

    let free_hosting_catalog = vec![
        FreeHostingOption {
            provider: "Cloudflare Pages + Workers".into(),
            recommended: matches!(
                input.project_type,
                ProjectType::StaticSite | ProjectType::SpaFrontend
            ),
            monthly_usd: 0.0,
            free_limits: "Unlimited static bandwidth, 100k Workers req/day, R2 10 GB free (0 egress)".into(),
            best_for_en: "Static sites, React/Vite SPAs, and edge APIs with zero egress surprises.".into(),
            best_for_ar: "المواقع الثابتة وتطبيقات React/Vite وواجهات Edge بدون رسوم نقل بيانات.".into(),
        },
        FreeHostingOption {
            provider: "Vercel Hobby".into(),
            recommended: input.project_type == ProjectType::FullstackSsr,
            monthly_usd: 0.0,
            free_limits: "100 GB bandwidth/mo, Serverless SSR functions, automatic PR/dev previews".into(),
            best_for_en: "Next.js / Fullstack SSR apps needing instant dev-branch preview deployments.".into(),
            best_for_ar: "تطبيقات SSR الكاملة التي تحتاج معاينات فورية لفروع التطوير.".into(),
        },
        FreeHostingOption {
            provider: "Firebase Spark (Hosting + Auth + FCM)".into(),
            recommended: input.project_type == ProjectType::RealtimeMobile,
            monthly_usd: 0.0,
            free_limits: "10 GB hosting, Auth, Firestore 1 GB, and free FCM push notifications".into(),
            best_for_en: "Mobile/realtime apps requiring Auth, Firestore, and Firebase Push Notifications.".into(),
            best_for_ar: "تطبيقات الجوال والوقت الحقيقي التي تحتاج المصادقة وإشعارات Firebase.".into(),
        },
        FreeHostingOption {
            provider: "Repurposed Old PC / Linux VPS + Cloudflare Tunnel".into(),
            recommended: input.project_type == ProjectType::ApiBackend,
            monthly_usd: 0.0,
            free_limits: "Zero cloud rent on repurposed hardware; $0 Tailscale / Cloudflare Tunnel (0 open ports)".into(),
            best_for_en: "Always-on backend APIs, PostgreSQL DBs, and Docker workloads at minimal cost.".into(),
            best_for_ar: "واجهات API وقواعد بيانات PostgreSQL وحاويات Docker بأقل تكلفة ممكنة.".into(),
        },
    ];

    let load_factor = ((input.monthly_users as f64) / 10000.0).ceil().max(1.0) as u64;
    let budget_usd = round_n(6.0 + ((load_factor - 1) as f64) * 4.0, 2);
    let rec_usd = round_n(18.0 + ((load_factor - 1) as f64) * 9.0, 2);
    let growth_usd = round_n(58.0 + ((load_factor - 1) as f64) * 24.0, 2);

    let capacity_tiers = vec![
        CapacityTier {
            tier: "Budget".into(),
            label_ar: "اقتصادي (أقل تكلفة ناجحة)".into(),
            vcpu: load_factor.max(1),
            ram_gb: (load_factor * 2).max(2),
            storage_gb: ((input.storage_gb * 1.2).round() as u64).max(40),
            disk_iops: "3,000 IOPS NVMe".into(),
            bandwidth_tb: 2,
            monthly_usd: budget_usd,
            monthly_lyd: to_lyd(budget_usd),
            notes_en: "Lowest passing configuration from benchmark metrics (Single VPS + Docker Compose).".into(),
            notes_ar: "أقل مواصفات اجتازت اختبارات الأداء (خادم VPS واحد مع Docker Compose).".into(),
        },
        CapacityTier {
            tier: "Recommended".into(),
            label_ar: "موصى به (متوازن)".into(),
            vcpu: (load_factor * 2).max(2),
            ram_gb: (load_factor * 4).max(4),
            storage_gb: ((input.storage_gb * 1.5).round() as u64).max(80),
            disk_iops: "6,000 IOPS NVMe + Daily Off-Site R2 Backup".into(),
            bandwidth_tb: 5,
            monthly_usd: rec_usd,
            monthly_lyd: to_lyd(rec_usd),
            notes_en: "Headroom for traffic spikes, Redis cache, and zero-downtime Dokploy/Compose deploys.".into(),
            notes_ar: "هامش أمان لذروة الزيارات مع Redis ونشر بدون توقف عبر Dokploy أو Compose.".into(),
        },
        CapacityTier {
            tier: "Growth-ready".into(),
            label_ar: "جاهز للنمو (توسّع عالٍ)".into(),
            vcpu: (load_factor * 4).max(4),
            ram_gb: (load_factor * 8).max(8),
            storage_gb: ((input.storage_gb * 2.5).round() as u64).max(160),
            disk_iops: "12,000 IOPS Multi-AZ Managed DB".into(),
            bandwidth_tb: 10,
            monthly_usd: growth_usd,
            monthly_lyd: to_lyd(growth_usd),
            notes_en: "Multi-VPS or Managed Cloud HA (separate DB node, load balancer, auto-backups).".into(),
            notes_ar: "عدة خوادم VPS أو سحابة مُدارة عالية التوافر مع قاعدة بيانات منفصلة.".into(),
        },
    ];

    let r2_usd = round_n((input.storage_gb - 10.0).max(0.0) * 0.015, 2);
    let b2_usd = round_n(
        (input.storage_gb - 10.0).max(0.0) * 0.006
            + (input.egress_gb - input.storage_gb * 3.0).max(0.0) * 0.01,
        2,
    );
    let s3_usd = round_n(input.storage_gb * 0.023 + input.egress_gb * 0.09, 2);

    let storage_options = vec![
        StorageOption {
            provider: "Cloudflare R2".into(),
            monthly_usd: r2_usd,
            monthly_lyd: to_lyd(r2_usd),
            egress_note: "10 GB free + $0 egress fees • Pair with FaultLab Tested Restore".into(),
        },
        StorageOption {
            provider: "Backblaze B2".into(),
            monthly_usd: b2_usd,
            monthly_lyd: to_lyd(b2_usd),
            egress_note: "Free egress up to 3x stored data • Pair with FaultLab Tested Restore".into(),
        },
        StorageOption {
            provider: "Amazon S3 Standard".into(),
            monthly_usd: s3_usd,
            monthly_lyd: to_lyd(s3_usd),
            egress_note: "Standard internet egress ~$0.09/GB • Pair with FaultLab Tested Restore".into(),
        },
    ];

    let best_storage_usd = storage_options
        .iter()
        .map(|o| o.monthly_usd)
        .fold(f64::INFINITY, f64::min);

    let prod_compute_usd = match input.profile {
        HostingProfile::SingleVps => capacity_tiers[1].monthly_usd,
        HostingProfile::MultiVps => capacity_tiers[2].monthly_usd,
        HostingProfile::ManagedCloud => round_n(125.0 + (load_factor as f64) * 28.0, 2),
    };

    let prod_typical_usd = round_n(prod_compute_usd + best_storage_usd, 2);
    let run_dev_test_usd = round_n((prod_typical_usd * 0.18).min(12.0).max(0.0), 2);
    let denom = ((input.monthly_users * 12).max(1000)) as f64;

    let team_estimation = if input.services_count <= 2 && input.profile == HostingProfile::SingleVps {
        TeamEstimation {
            headcount_min: 1,
            headcount_recommended: 2,
            roles: vec![
                TeamRoleCount { role: "Full-Stack Builder / Owner".into(), count: 1 },
                TeamRoleCount { role: "Part-Time QA & Release Reviewer (or FaultLab Automated Gate)".into(), count: 1 },
            ],
            rationale_en: "A single-VPS monolith with FaultLab automated gates can be safely operated by 1–2 engineers.".into(),
            rationale_ar: "يمكن تشغيل نظام على خادم VPS واحد بأمان بواسطة 1–2 مهندسين مع بوابات الفحص التلقائية في FaultLab.".into(),
        }
    } else if input.services_count <= 6 && input.profile != HostingProfile::ManagedCloud {
        TeamEstimation {
            headcount_min: 2,
            headcount_recommended: 3,
            roles: vec![
                TeamRoleCount { role: "Backend / Full-Stack Engineers".into(), count: 1 },
                TeamRoleCount { role: "DevOps, Infra & Security Lead".into(), count: 1 },
                TeamRoleCount { role: "QA & Reliability Lead".into(), count: 1 },
            ],
            rationale_en: "Multi-service architecture requires clear separation between feature delivery, DevOps/Security, and independent QA.".into(),
            rationale_ar: "البنية متعددة الخدمات تتطلب فصلاً واضحاً بين التطوير وهندسة البنية والأمن وضمان الجودة المستقل.".into(),
        }
    } else {
        TeamEstimation {
            headcount_min: 4,
            headcount_recommended: 6,
            roles: vec![
                TeamRoleCount { role: "Backend & Frontend Engineers".into(), count: 3 },
                TeamRoleCount { role: "DevOps / Cloud / SRE Engineers".into(), count: 2 },
                TeamRoleCount { role: "Dedicated QA & Security Engineer".into(), count: 1 },
            ],
            rationale_en: "Managed cloud / microservices with >6 services require dedicated SRE on-call rotation and security governance.".into(),
            rationale_ar: "الخدمات المصغرة على السحابة المُدارة تتطلب فريق SRE مخصص ومهندس جودة وأمن معلومات.".into(),
        }
    };

    FullEstimationResponse {
        profile: input.profile,
        project_type: input.project_type,
        evidence_kind: EvidenceKind::Predicted,
        fx: FxSummary {
            rate_type: input.fx_rate_type,
            usd_to_lyd: fx_rate,
            effective_date: fx.effective_date.clone(),
        },
        free_hosting_advisor: free_hosting_catalog,
        capacity_tiers,
        money_breakdown: MoneyBreakdown {
            run_dev_test: RunDevTestMoney {
                monthly_usd: run_dev_test_usd,
                monthly_lyd: to_lyd(run_dev_test_usd),
                note_en: "Ephemeral CI sandboxes + local Docker/repurposed dev testing ($0 if run locally).".into(),
                note_ar: "بيئات الاختبار المؤقتة وتشغيل التطوير المحلي ($0 عند التشغيل محلياً).".into(),
            },
            production: ProductionMoney {
                monthly_usd: prod_typical_usd,
                monthly_lyd: to_lyd(prod_typical_usd),
                cost_per_10k_requests_usd: round_n((prod_typical_usd / denom) * 10000.0, 4),
                note_en: "Production compute + lowest-cost off-site encrypted backup storage.".into(),
                note_ar: "تكلفة خوادم الإنتاج + أرخص تخزين نسخ احتياطي مشفّر خارجي.".into(),
            },
        },
        scenarios: CostScenarios {
            low: CurrencyPair {
                usd: round_n(prod_typical_usd * 0.8, 2),
                lyd: to_lyd(prod_typical_usd * 0.8),
            },
            typical: CurrencyPair {
                usd: prod_typical_usd,
                lyd: to_lyd(prod_typical_usd),
            },
            high: CurrencyPair {
                usd: round_n(prod_typical_usd * 1.45, 2),
                lyd: to_lyd(prod_typical_usd * 1.45),
            },
        },
        object_storage_comparison: storage_options,
        team_estimation,
    }
}
