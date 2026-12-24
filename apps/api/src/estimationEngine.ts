import type { EstimationInput } from '@faultlab/contracts';
import type { FxConfig } from './store.js';

export function buildFullEstimation(input: EstimationInput, fx: FxConfig) {
  const {
    project_type,
    profile,
    monthly_users,
    storage_gb,
    egress_gb,
    services_count,
    fx_rate_type,
    custom_lyd_rate,
  } = input;

  const fxRate =
    fx_rate_type === 'CUSTOM' && custom_lyd_rate
      ? custom_lyd_rate
      : fx_rate_type === 'MARKET'
        ? fx.market_lyd
        : fx.official_lyd;

  const toLyd = (usd: number) => Number((usd * fxRate).toFixed(2));

  // 1. Free Hosting Advisor (Firebase, Vercel, or Cloudflare chosen by project type)
  const freeHostingCatalog = [
    {
      provider: 'Cloudflare Pages + Workers',
      recommended: project_type === 'static_site' || project_type === 'spa_frontend',
      monthly_usd: 0,
      free_limits: 'Unlimited static bandwidth, 100k Workers req/day, R2 10 GB free (0 egress)',
      best_for_en: 'Static sites, React/Vite SPAs, and edge APIs with zero egress surprises.',
      best_for_ar: 'المواقع الثابتة وتطبيقات React/Vite وواجهات Edge بدون رسوم نقل بيانات.',
    },
    {
      provider: 'Vercel Hobby',
      recommended: project_type === 'fullstack_ssr',
      monthly_usd: 0,
      free_limits: '100 GB bandwidth/mo, Serverless SSR functions, automatic PR/dev previews',
      best_for_en: 'Next.js / Fullstack SSR apps needing instant dev-branch preview deployments.',
      best_for_ar: 'تطبيقات SSR الكاملة التي تحتاج معاينات فورية لفروع التطوير.',
    },
    {
      provider: 'Firebase Spark (Hosting + Auth + FCM)',
      recommended: project_type === 'realtime_mobile',
      monthly_usd: 0,
      free_limits: '10 GB hosting, Auth, Firestore 1 GB, and free FCM push notifications',
      best_for_en: 'Mobile/realtime apps requiring Auth, Firestore, and Firebase Push Notifications.',
      best_for_ar: 'تطبيقات الجوال والوقت الحقيقي التي تحتاج المصادقة وإشعارات Firebase.',
    },
    {
      provider: 'Repurposed Old PC / Linux VPS + Cloudflare Tunnel',
      recommended: project_type === 'api_backend',
      monthly_usd: 0,
      free_limits: 'Zero cloud rent on repurposed hardware; $0 Tailscale / Cloudflare Tunnel (0 open ports)',
      best_for_en: 'Always-on backend APIs, PostgreSQL DBs, and Docker workloads at minimal cost.',
      best_for_ar: 'واجهات API وقواعد بيانات PostgreSQL وحاويات Docker بأقل تكلفة ممكنة.',
    },
  ];

  // 2. VPS & Server Capacity Sizing (Budget, Recommended, Growth-ready)
  const loadFactor = Math.max(1, Math.ceil(monthly_users / 10000));
  const capacityTiers = [
    {
      tier: 'Budget',
      label_ar: 'اقتصادي (أقل تكلفة ناجحة)',
      vcpu: Math.max(1, loadFactor),
      ram_gb: Math.max(2, loadFactor * 2),
      storage_gb: Math.max(40, Math.round(storage_gb * 1.2)),
      disk_iops: '3,000 IOPS NVMe',
      bandwidth_tb: 2,
      monthly_usd: Number((6 + (loadFactor - 1) * 4).toFixed(2)),
      monthly_lyd: toLyd(6 + (loadFactor - 1) * 4),
      notes_en: 'Lowest passing configuration from benchmark metrics (Single VPS + Docker Compose).',
      notes_ar: 'أقل مواصفات اجتازت اختبارات الأداء (خادم VPS واحد مع Docker Compose).',
    },
    {
      tier: 'Recommended',
      label_ar: 'موصى به (متوازن)',
      vcpu: Math.max(2, loadFactor * 2),
      ram_gb: Math.max(4, loadFactor * 4),
      storage_gb: Math.max(80, Math.round(storage_gb * 1.5)),
      disk_iops: '6,000 IOPS NVMe + Daily Off-Site R2 Backup',
      bandwidth_tb: 5,
      monthly_usd: Number((18 + (loadFactor - 1) * 9).toFixed(2)),
      monthly_lyd: toLyd(18 + (loadFactor - 1) * 9),
      notes_en: 'Headroom for traffic spikes, Redis cache, and zero-downtime Dokploy/Compose deploys.',
      notes_ar: 'هامش أمان لذروة الزيارات مع Redis ونشر بدون توقف عبر Dokploy أو Compose.',
    },
    {
      tier: 'Growth-ready',
      label_ar: 'جاهز للنمو (توسّع عالٍ)',
      vcpu: Math.max(4, loadFactor * 4),
      ram_gb: Math.max(8, loadFactor * 8),
      storage_gb: Math.max(160, Math.round(storage_gb * 2.5)),
      disk_iops: '12,000 IOPS Multi-AZ Managed DB',
      bandwidth_tb: 10,
      monthly_usd: Number((58 + (loadFactor - 1) * 24).toFixed(2)),
      monthly_lyd: toLyd(58 + (loadFactor - 1) * 24),
      notes_en: 'Multi-VPS or Managed Cloud HA (separate DB node, load balancer, auto-backups).',
      notes_ar: 'عدة خوادم VPS أو سحابة مُدارة عالية التوافر مع قاعدة بيانات منفصلة.',
    },
  ];

  // 3. Object Storage / Backup Advisor (R2 vs B2 vs S3 — always paired with tested restore)
  const storageOptions = [
    {
      provider: 'Cloudflare R2',
      monthly_usd: Number((Math.max(0, storage_gb - 10) * 0.015).toFixed(2)),
      egress_note: '10 GB free + $0 egress fees • Pair with FaultLab Tested Restore',
    },
    {
      provider: 'Backblaze B2',
      monthly_usd: Number(
        (Math.max(0, storage_gb - 10) * 0.006 + Math.max(0, egress_gb - storage_gb * 3) * 0.01).toFixed(2),
      ),
      egress_note: 'Free egress up to 3x stored data • Pair with FaultLab Tested Restore',
    },
    {
      provider: 'Amazon S3 Standard',
      monthly_usd: Number((storage_gb * 0.023 + egress_gb * 0.09).toFixed(2)),
      egress_note: 'Standard internet egress ~$0.09/GB • Pair with FaultLab Tested Restore',
    },
  ].map((opt) => ({
    ...opt,
    monthly_lyd: toLyd(opt.monthly_usd),
  }));

  const bestStorage = [...storageOptions].sort((a, b) => a.monthly_usd - b.monthly_usd)[0];

  // 4. Money: Run (Dev/Test) vs. Production Breakdown
  const prodComputeUsd =
    profile === 'single_vps'
      ? capacityTiers[1].monthly_usd
      : profile === 'multi_vps'
        ? capacityTiers[2].monthly_usd
        : Number((125 + loadFactor * 28).toFixed(2));

  const prodTypicalUsd = Number((prodComputeUsd + bestStorage.monthly_usd).toFixed(2));
  const runDevTestUsd = Number(Math.max(0, Math.min(12, prodTypicalUsd * 0.18)).toFixed(2));

  // 5. Team Number Estimation (headcount + roles)
  const teamComplexity =
    services_count <= 2 && profile === 'single_vps'
      ? 'solo'
      : services_count <= 6 && profile !== 'managed_cloud'
        ? 'small'
        : 'scale';

  const teamEstimation =
    teamComplexity === 'solo'
      ? {
          headcount_min: 1,
          headcount_recommended: 2,
          roles: [
            { role: 'Full-Stack Builder / Owner', count: 1 },
            { role: 'Part-Time QA & Release Reviewer (or FaultLab Automated Gate)', count: 1 },
          ],
          rationale_en:
            'A single-VPS monolith with FaultLab automated gates can be safely operated by 1–2 engineers.',
          rationale_ar:
            'يمكن تشغيل نظام على خادم VPS واحد بأمان بواسطة 1–2 مهندسين مع بوابات الفحص التلقائية في FaultLab.',
        }
      : teamComplexity === 'small'
        ? {
            headcount_min: 2,
            headcount_recommended: 3,
            roles: [
              { role: 'Backend / Full-Stack Engineers', count: 1 },
              { role: 'DevOps, Infra & Security Lead', count: 1 },
              { role: 'QA & Reliability Lead', count: 1 },
            ],
            rationale_en:
              'Multi-service architecture requires clear separation between feature delivery, DevOps/Security, and independent QA.',
            rationale_ar:
              'البنية متعددة الخدمات تتطلب فصلاً واضحاً بين التطوير وهندسة البنية والأمن وضمان الجودة المستقل.',
          }
        : {
            headcount_min: 4,
            headcount_recommended: 6,
            roles: [
              { role: 'Backend & Frontend Engineers', count: 3 },
              { role: 'DevOps / Cloud / SRE Engineers', count: 2 },
              { role: 'Dedicated QA & Security Engineer', count: 1 },
            ],
            rationale_en:
              'Managed cloud / microservices with >6 services require dedicated SRE on-call rotation and security governance.',
            rationale_ar:
              'الخدمات المصغرة على السحابة المُدارة تتطلب فريق SRE مخصص ومهندس جودة وأمن معلومات.',
          };

  return {
    profile,
    project_type,
    evidence_kind: 'PREDICTED' as const,
    fx: {
      rate_type: fx_rate_type,
      usd_to_lyd: fxRate,
      effective_date: fx.effective_date,
    },
    free_hosting_advisor: freeHostingCatalog,
    capacity_tiers: capacityTiers,
    money_breakdown: {
      run_dev_test: {
        monthly_usd: runDevTestUsd,
        monthly_lyd: toLyd(runDevTestUsd),
        note_en: 'Ephemeral CI sandboxes + local Docker/repurposed dev testing ($0 if run locally).',
        note_ar: 'بيئات الاختبار المؤقتة وتشغيل التطوير المحلي ($0 عند التشغيل محلياً).',
      },
      production: {
        monthly_usd: prodTypicalUsd,
        monthly_lyd: toLyd(prodTypicalUsd),
        cost_per_10k_requests_usd: Number(((prodTypicalUsd / Math.max(1000, monthly_users * 12)) * 10000).toFixed(4)),
        note_en: 'Production compute + lowest-cost off-site encrypted backup storage.',
        note_ar: 'تكلفة خوادم الإنتاج + أرخص تخزين نسخ احتياطي مشفّر خارجي.',
      },
    },
    scenarios: {
      low: { usd: Number((prodTypicalUsd * 0.8).toFixed(2)), lyd: toLyd(prodTypicalUsd * 0.8) },
      typical: { usd: prodTypicalUsd, lyd: toLyd(prodTypicalUsd) },
      high: { usd: Number((prodTypicalUsd * 1.45).toFixed(2)), lyd: toLyd(prodTypicalUsd * 1.45) },
    },
    object_storage_comparison: storageOptions,
    team_estimation: teamEstimation,
  };
}
