import crypto from 'node:crypto';
import type {
  ApprovalRequest,
  AssuranceRun,
  CreateProjectInput,
  CreateRunInput,
  NormalizedFinding,
  Project,
} from '@faultlab/contracts';

const nowIso = () => new Date().toISOString();
const shortId = (prefix: string) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

export interface FxConfig {
  official_lyd: number;
  market_lyd: number;
  effective_date: string;
}

export class ControlPlaneStore {
  public readonly fx: FxConfig = {
    official_lyd: Number(process.env.FX_OFFICIAL_LYD ?? 4.85),
    market_lyd: Number(process.env.FX_MARKET_LYD ?? 6.4),
    effective_date: '2026-12-24',
  };

  private projects: Project[] = [];
  private runs: AssuranceRun[] = [];
  private findings: NormalizedFinding[] = [];
  private approvals: ApprovalRequest[] = [];

  constructor() {
    this.seed();
  }

  private seed() {
    const projectId = 'proj_demo_shop';
    const runId = 'run_0194f1a0';

    this.projects = [
      {
        id: 'proj_demo_pilot',
        name: 'Demo Pilot App',
        source_type: 'git_repo',
        repo_url: 'https://github.com/example/demo-pilot-app',
        default_branch: 'dev',
        default_mode: 'guided',
        detected_stack: ['Node.js 22', 'React 18', 'PostgreSQL 16', 'Redis 7', 'Docker Compose'],
        created_at: nowIso(),
      },
      {
        id: projectId,
        name: 'AI-Built Commerce API',
        source_type: 'git_repo',
        repo_url: 'https://github.com/mohammedALshamli/Faultlab',
        default_branch: 'main',
        default_mode: 'guided',
        detected_stack: ['Node.js 22', 'React 18', 'PostgreSQL 16', 'Docker Compose', 'Terraform'],
        created_at: nowIso(),
      },
    ];

    this.runs = [
      {
        id: runId,
        project_id: projectId,
        project_name: 'AI-Built Commerce API',
        user_mode: 'guided',
        fidelity_level: 'L1_LOCAL_COMPOSE',
        commit_sha: '1ae5165d2b13',
        status: 'AWAITING_APPROVAL',
        release_verdict: 'BLOCKED',
        created_at: nowIso(),
        stages: [
          {
            stage_number: 1,
            stage_code: 'INTAKE_DISCOVERY',
            label_en: 'Intake & Stack Discovery',
            label_ar: 'الاستلام واكتشاف البنية التقنية',
            status: 'PASSED',
            runner_os: 'linux',
            runner_arch: 'amd64',
            duration_ms: 4200,
            cpu_peak_pct: 28.4,
            ram_peak_mb: 210,
          },
          {
            stage_number: 2,
            stage_code: 'SAST_AND_SECRETS',
            label_en: 'SAST, Lint & Secret Scan',
            label_ar: 'التحليل الثابت وفحص الأسرار',
            status: 'FAILED',
            runner_os: 'linux',
            runner_arch: 'amd64',
            duration_ms: 11800,
            cpu_peak_pct: 74.1,
            ram_peak_mb: 640,
          },
          {
            stage_number: 3,
            stage_code: 'SBOM_AND_CVE',
            label_en: 'CycloneDX SBOM & Trivy CVE',
            label_ar: 'قائمة المكونات SBOM وفحص الثغرات',
            status: 'WARNING',
            runner_os: 'linux',
            runner_arch: 'amd64',
            duration_ms: 9500,
            cpu_peak_pct: 61.2,
            ram_peak_mb: 512,
          },
          {
            stage_number: 6,
            stage_code: 'INDEPENDENT_QA_AND_DB',
            label_en: 'Independent QA & DB Migration Harness',
            label_ar: 'اختبارات الجودة المستقلة وترحيل قاعدة البيانات',
            status: 'FAILED',
            runner_os: 'linux',
            runner_arch: 'amd64',
            duration_ms: 26400,
            cpu_peak_pct: 83.5,
            ram_peak_mb: 1180,
          },
          {
            stage_number: 7,
            stage_code: 'IAC_AND_APPROVAL_GATE',
            label_en: 'Checkov IaC & Human Approval Gate',
            label_ar: 'فحص البنية ككود وبوابة الموافقة البشرية',
            status: 'AWAITING_APPROVAL',
            runner_os: 'linux',
            runner_arch: 'amd64',
            duration_ms: 6100,
            cpu_peak_pct: 42.0,
            ram_peak_mb: 390,
          },
        ],
      },
    ];

    this.findings = [
      {
        finding_id: 'fnd_001',
        run_id: runId,
        fingerprint_hash: 'sha256:9f2a001122aa',
        domain: 'SECRETS',
        source_tool: { name: 'gitleaks', version: '8.21.2' },
        rule_id: 'generic-api-key',
        severity: 'CRITICAL',
        confidence: 'CONFIRMED',
        evidence_kind: 'STATIC_ANALYSIS',
        retest_state: 'NOT_RETESTED',
        compliance_tags: [{ framework: 'CBL', control_id: 'CBL-SEC-04', title: 'No Hardcoded Secrets' }],
        fidelity_level: 'L1_LOCAL_COMPOSE',
        is_policy_violation: true,
        exception_applied: null,
        title_en: 'Hardcoded payment gateway secret committed in config file',
        title_ar: 'مفتاح سري لبوابة الدفع مضمّن بشكل مباشر داخل ملف الإعدادات',
        component: {
          type: 'source_file',
          path: 'apps/api/src/config/payments.ts',
          line_start: 18,
          line_end: 18,
        },
        evidence: {
          raw_artifact_uri: 's3://faultlab-evidence-dev/runs/run_0194f1a0/stages/2/raw-output.json.zst',
          excerpt_redacted: 'const GATEWAY_KEY = "sk_live_***REDACTED***";',
          reproduction_steps: ['gitleaks detect --source . --no-git'],
        },
        remediation_en: 'Revoke the exposed key immediately and load it via HashiCorp Vault or environment secrets.',
        remediation_ar: 'قم بإلغاء المفتاح المكشوف فوراً واستخدم HashiCorp Vault أو متغيرات البيئة الآمنة.',
      },
      {
        finding_id: 'fnd_002',
        run_id: runId,
        fingerprint_hash: 'sha256:44b199cc1100',
        domain: 'IAC_SECURITY',
        source_tool: { name: 'checkov', version: '3.2.340' },
        rule_id: 'CKV_AWS_19',
        severity: 'HIGH',
        confidence: 'CONFIRMED',
        evidence_kind: 'STATIC_ANALYSIS',
        retest_state: 'NOT_RETESTED',
        compliance_tags: [{ framework: 'NISSA', control_id: 'NISSA-CRY-02', title: 'Storage Encryption at Rest' }],
        fidelity_level: 'L3_IAC_VALIDATION',
        is_policy_violation: true,
        exception_applied: null,
        title_en: 'S3 evidence bucket lacks server-side KMS encryption',
        title_ar: 'حاوية التخزين S3 تفتقر إلى إعدادات التشفير من جانب الخادم باستخدام KMS',
        component: {
          type: 'terraform_resource',
          path: 'infra/terraform/modules/s3-evidence/main.tf',
          resource: 'aws_s3_bucket.evidence',
          line_start: 14,
          line_end: 28,
        },
        evidence: {
          raw_artifact_uri: 's3://faultlab-evidence-dev/runs/run_0194f1a0/stages/7/raw-output.json.zst',
          excerpt_redacted: 'resource "aws_s3_bucket" "evidence" { bucket = var.bucket_name }',
          reproduction_steps: ['checkov -d infra/terraform --check CKV_AWS_19'],
        },
        remediation_en: 'Attach an aws_s3_bucket_server_side_encryption_configuration block with aws:kms.',
        remediation_ar: 'أضف إعداد التشفير aws_s3_bucket_server_side_encryption_configuration باستخدام مفتاح aws:kms.',
      },
      {
        finding_id: 'fnd_003',
        run_id: runId,
        fingerprint_hash: 'sha256:81de77aa3321',
        domain: 'DB_MIGRATION',
        source_tool: { name: 'faultlab-db-harness', version: '0.1.0' },
        rule_id: 'FL-DB-DROP-NO-ROLLBACK',
        severity: 'HIGH',
        confidence: 'CONFIRMED',
        evidence_kind: 'MEASURED',
        retest_state: 'STILL_FAILING',
        compliance_tags: [{ framework: 'CBL', control_id: 'CBL-DR-03', title: 'Safe Schema Rollback' }],
        fidelity_level: 'L1_LOCAL_COMPOSE',
        is_policy_violation: true,
        exception_applied: null,
        title_en: 'Destructive DROP COLUMN migration has no safe rollback path',
        title_ar: 'عملية ترحيل قاعدة البيانات تحذف عموداً دون مسار تراجع آمن',
        component: {
          type: 'sql_migration',
          path: 'db/migrations/20261224_drop_legacy_phone.sql',
          line_start: 3,
          line_end: 5,
        },
        evidence: {
          raw_artifact_uri: 's3://faultlab-evidence-dev/runs/run_0194f1a0/stages/6/raw-output.json.zst',
          excerpt_redacted: 'ALTER TABLE customers DROP COLUMN legacy_phone;',
          reproduction_steps: ['faultlab db-harness --engine postgres16 --verify-rollback'],
        },
        remediation_en: 'Use expand-contract migrations: stop reading the column first, deploy, then drop in a subsequent release.',
        remediation_ar: 'استخدم نمط Expand-Contract: أوقف قراءة العمود أولاً ثم انشر، وبعدها احذف العمود في إصدار لاحق.',
      },
      {
        finding_id: 'fnd_004',
        run_id: runId,
        fingerprint_hash: 'sha256:55aa11bb9902',
        domain: 'SUPPLY_CHAIN',
        source_tool: { name: 'trivy', version: '0.58.1' },
        rule_id: 'CVE-2025-24893',
        severity: 'MEDIUM',
        confidence: 'CONFIRMED',
        evidence_kind: 'STATIC_ANALYSIS',
        retest_state: 'PASSED_RETEST',
        compliance_tags: [{ framework: 'NISSA', control_id: 'NISSA-SC-05', title: 'Dependency Vulnerability Patching' }],
        fidelity_level: 'L1_LOCAL_COMPOSE',
        is_policy_violation: false,
        exception_applied: null,
        title_en: 'Outdated transitive dependency with known prototype pollution advisory',
        title_ar: 'حزمة اعتمادية غير محدّثة تحتوي على ثغرة معروفة',
        component: {
          type: 'npm_package',
          path: 'package-lock.json',
          resource: 'example-parser@1.4.2',
        },
        evidence: {
          raw_artifact_uri: 's3://faultlab-evidence-dev/runs/run_0194f1a0/stages/3/sbom.cdx.json',
          excerpt_redacted: 'installed: 1.4.2 -> fixed_version: 1.4.5',
          reproduction_steps: ['trivy fs --scanners vuln .'],
        },
        remediation_en: 'Upgrade example-parser to >= 1.4.5 and regenerate the CycloneDX SBOM.',
        remediation_ar: 'قم بترقية الحزمة example-parser إلى الإصدار 1.4.5 أو أحدث وأعد توليد قائمة SBOM.',
      },
    ];

    this.approvals = [
      {
        id: 'apr_tf_01',
        run_id: runId,
        project_name: 'AI-Built Commerce API',
        action_type: 'TERRAFORM_APPLY',
        status: 'PENDING',
        plan_sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        summary_en: 'Apply ephemeral staging VPC + 1x t3.medium VPS sandbox (TTL: 120 min)',
        summary_ar: 'تطبيق خطة Terraform لإنشاء بيئة اختبار مؤقتة (مدة الصلاحية: 120 دقيقة)',
        estimated_cost_usd: 42.5,
        estimated_cost_lyd: Number((42.5 * this.fx.official_lyd).toFixed(2)),
        fx_rate_type: 'OFFICIAL',
        fx_rate_value: this.fx.official_lyd,
        decided_by: null,
        decision_reason: null,
        expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        decided_at: null,
      },
    ];
  }

  listProjects(): Project[] {
    return this.projects;
  }

  getProject(id: string): Project | undefined {
    return this.projects.find((p) => p.id === id);
  }

  createProject(input: CreateProjectInput): Project {
    const project: Project = {
      id: shortId('proj'),
      name: input.name,
      source_type: input.source_type,
      repo_url: input.repo_url,
      default_branch: input.default_branch,
      default_mode: input.default_mode,
      detected_stack: ['Node.js 22', 'TypeScript', 'Docker Compose'],
      created_at: nowIso(),
    };
    this.projects.unshift(project);
    return project;
  }

  listRuns(): AssuranceRun[] {
    return this.runs;
  }

  getRun(id: string): AssuranceRun | undefined {
    return this.runs.find((r) => r.id === id);
  }

  createRun(project: Project, input: CreateRunInput): AssuranceRun {
    const run: AssuranceRun = {
      id: shortId('run'),
      project_id: project.id,
      project_name: project.name,
      user_mode: input.user_mode,
      fidelity_level: input.fidelity_level,
      commit_sha: input.commit_sha ?? crypto.randomBytes(6).toString('hex'),
      status: 'RUNNING',
      release_verdict: 'PENDING',
      created_at: nowIso(),
      stages: [
        {
          stage_number: 1,
          stage_code: 'INTAKE_DISCOVERY',
          label_en: 'Intake & Stack Discovery',
          label_ar: 'الاستلام واكتشاف البنية التقنية',
          status: 'PASSED',
          runner_os: 'linux',
          runner_arch: 'amd64',
          duration_ms: 3100,
          cpu_peak_pct: 22.0,
          ram_peak_mb: 185,
        },
        {
          stage_number: 2,
          stage_code: 'SAST_AND_SECRETS',
          label_en: 'SAST, Lint & Secret Scan',
          label_ar: 'التحليل الثابت وفحص الأسرار',
          status: 'RUNNING',
          runner_os: 'linux',
          runner_arch: 'amd64',
          duration_ms: 1200,
          cpu_peak_pct: 48.5,
          ram_peak_mb: 420,
        },
        {
          stage_number: 3,
          stage_code: 'SBOM_AND_CVE',
          label_en: 'CycloneDX SBOM & Trivy CVE',
          label_ar: 'قائمة المكونات SBOM وفحص الثغرات',
          status: 'PENDING',
          runner_os: 'linux',
          runner_arch: 'amd64',
          duration_ms: 0,
          cpu_peak_pct: 0,
          ram_peak_mb: 0,
        },
      ],
    };
    this.runs.unshift(run);
    return run;
  }

  listFindings(runId: string, filters?: { severity?: string; domain?: string }): NormalizedFinding[] {
    return this.findings.filter((f) => {
      if (f.run_id !== runId) return false;
      if (filters?.severity && f.severity !== filters.severity) return false;
      if (filters?.domain && f.domain !== filters.domain) return false;
      return true;
    });
  }

  listApprovals(status?: string): ApprovalRequest[] {
    if (!status) return this.approvals;
    return this.approvals.filter((a) => a.status === status);
  }

  decideApproval(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    decidedBy: string,
    reason: string,
  ): ApprovalRequest | undefined {
    const approval = this.approvals.find((a) => a.id === id);
    if (!approval || approval.status !== 'PENDING') return undefined;

    approval.status = decision;
    approval.decided_by = decidedBy;
    approval.decision_reason = reason;
    approval.decided_at = nowIso();

    const run = this.getRun(approval.run_id);
    if (run) {
      run.status = decision === 'APPROVED' ? 'COMPLETED' : 'PARTIAL_COMPLETED';
      const gateStage = run.stages.find((s) => s.stage_code === 'IAC_AND_APPROVAL_GATE');
      if (gateStage) {
        gateStage.status = decision === 'APPROVED' ? 'PASSED' : 'SKIPPED';
      }
    }

    return approval;
  }
}
