import { expect } from 'chai';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('FaultLab Control Plane API (Phase 0)', () => {
  const app = createApp({ loggerLevel: 'silent' });

  it('responds to /health/live and /health/ready', async () => {
    const live = await request(app).get('/health/live').expect(200);
    expect(live.body.status).to.equal('ok');

    const ready = await request(app).get('/health/ready').expect(200);
    expect(ready.body.status).to.equal('ready');
  });

  it('exposes Prometheus metrics on /metrics', async () => {
    const res = await request(app).get('/metrics').expect(200);
    expect(res.text).to.include('faultlab_api_http_requests_total');
  });

  it('creates a project and triggers a new assurance run', async () => {
    const projRes = await request(app)
      .post('/api/v1/projects')
      .send({
        name: 'Checkout Service',
        source_type: 'git_repo',
        repo_url: 'https://github.com/example/checkout-service',
        default_branch: 'main',
        default_mode: 'expert',
      })
      .expect(201);

    expect(projRes.body.data.id).to.be.a('string');

    const runRes = await request(app)
      .post(`/api/v1/projects/${projRes.body.data.id}/runs`)
      .send({ user_mode: 'expert', fidelity_level: 'L1_LOCAL_COMPOSE' })
      .expect(201);

    expect(runRes.body.data.status).to.equal('RUNNING');
  });

  it('returns bilingual normalized findings for the seeded run', async () => {
    const res = await request(app).get('/api/v1/runs/run_0194f1a0/findings?severity=CRITICAL').expect(200);
    expect(res.body.data).to.have.lengthOf(1);
    expect(res.body.data[0].title_ar).to.be.a('string');
  });

  it('calculates USD & LYD hosting and R2/S3/B2 storage costs', async () => {
    const res = await request(app)
      .post('/api/v1/advisor/cost')
      .send({
        profile: 'single_vps',
        monthly_users: 5000,
        storage_gb: 100,
        egress_gb: 500,
        fx_rate_type: 'CUSTOM',
        custom_lyd_rate: 6.5,
      })
      .expect(200);

    expect(res.body.data.fx.usd_to_lyd).to.equal(6.5);
    expect(res.body.data.object_storage_comparison).to.have.lengthOf(3);
  });

  it('returns RFC 9457 Problem Details on invalid payload', async () => {
    const res = await request(app).post('/api/v1/projects').send({ name: 'x' }).expect(400);
    expect(res.headers['content-type']).to.include('application/problem+json');
    expect(res.body.status).to.equal(400);
  });

  describe('Module 19.16: Repurposed Device Server', () => {
    it('creates a pairing session, pairs an Android device with honest limits, and requires explicit approval', async () => {
      const pairSess = await request(app).post('/api/v1/repurposed-devices/pairing').expect(201);
      expect(pairSess.body.data.pairing_code).to.match(/^FL-\d{4}-[A-F0-9]{4}$/);

      const paired = await request(app)
        .post('/api/v1/repurposed-devices/pair')
        .send({
          pairing_code: pairSess.body.data.pairing_code,
          name: 'Pixel 5 Spare',
          paired_via: 'qr_code',
          remote_access_method: 'tailscale',
          assessment: {
            platform: 'android',
            os_version: 'Android 13',
            cpu_cores: 8,
            cpu_model: 'Snapdragon 765G',
            ram_gb: 8,
            storage_total_gb: 128,
            storage_free_gb: 82,
            disk_type: 'emmc_flash',
            disk_health: 'HEALTHY',
            smart_summary: 'Flash wear nominal',
            power_state: 'battery_charging',
            battery_pct: 85,
            thermal_celsius: 36,
            network_type: 'wifi',
            network_mbps: 120,
            supports_docker: false,
            supports_wsl2: false,
          },
        })
        .expect(201);

      const dev = paired.body.data;
      expect(dev.status).to.equal('AWAITING_APPROVAL');
      expect(dev.plan.execution_runtime).to.equal('android_lightweight_service');
      expect(dev.plan.open_public_ports).to.equal(0);
      expect(dev.plan.stops_before_paid_step).to.equal(true);
      expect(dev.backup_completeness).to.equal('INCOMPLETE_SINGLE_COPY');

      // Safety rule: single device storage/backup blocks approval without secondary copy or explicit ack
      await request(app)
        .post(`/api/v1/repurposed-devices/${dev.id}/approve`)
        .send({ approved_by: 'hamsha@faultlab.local' })
        .expect(422);

      // Configuring secondary off-device copy allows clean single-approval deployment
      const approved = await request(app)
        .post(`/api/v1/repurposed-devices/${dev.id}/approve`)
        .send({
          approved_by: 'hamsha@faultlab.local',
          secondary_copy_target: 'Backblaze B2 (offsite-bucket)',
        })
        .expect(200);

      expect(approved.body.data.status).to.equal('ONLINE');
      expect(approved.body.data.backup_completeness).to.equal('COMPLETE_MULTI_COPY');

      // Tested Restore button works on active device
      const restore = await request(app)
        .post(`/api/v1/repurposed-devices/${dev.id}/test-restore`)
        .expect(200);
      expect(restore.body.data.restore_test.status).to.equal('PASSED');
      expect(restore.body.data.restore_test.checksum_sha256).to.be.a('string');
    });

    it('blocks deployment on a failing disk for data roles but permits stateless monitoring_node', async () => {
      // Seeded failing-disk device must be blocked for file_storage / backup_target
      const blocked = await request(app)
        .post('/api/v1/repurposed-devices/dev_optiplex_failing/approve')
        .send({
          approved_by: 'hamsha@faultlab.local',
          selected_role: 'backup_target',
          secondary_copy_target: 'Cloudflare R2',
        })
        .expect(422);

      expect(blocked.body.title).to.include('Disk health gate');

      // Switching to stateless monitoring_node is allowed safely
      const allowed = await request(app)
        .post('/api/v1/repurposed-devices/dev_optiplex_failing/approve')
        .send({
          approved_by: 'hamsha@faultlab.local',
          selected_role: 'monitoring_node',
        })
        .expect(200);

      expect(allowed.body.data.plan.selected_role).to.equal('monitoring_node');
      expect(allowed.body.data.status).to.equal('ONLINE');
    });
  });

  describe('Full Testing, Estimation, Deployment, Interactive & Security Modules', () => {
    it('returns zero-rewrite Virtual System Design, How It Works, DB query checks & UI/UX Anti-AI audit for Demo Pilot App', async () => {
      const res = await request(app).get('/api/v1/projects/proj_demo_pilot/analysis').expect(200);
      expect(res.body.data.zero_code_rewrite_verified).to.equal(true);
      expect(res.body.data.db_query_checks.length).to.be.greaterThan(0);
      expect(res.body.data.ui_ux_audit.checks.length).to.be.greaterThan(0);
      expect(res.body.data.generated_docs_markdown).to.include('Demo Pilot App');
    });

    it('returns Free Hosting Advisor, Budget/Recommended/Growth capacity specs, Run vs Prod & Team Size', async () => {
      const res = await request(app)
        .post('/api/v1/advisor/cost')
        .send({
          project_type: 'spa_frontend',
          profile: 'single_vps',
          monthly_users: 12000,
          storage_gb: 80,
          egress_gb: 300,
          services_count: 4,
          fx_rate_type: 'MARKET',
        })
        .expect(200);

      expect(res.body.data.free_hosting_advisor.length).to.equal(4);
      expect(res.body.data.capacity_tiers.map((t: { tier: string }) => t.tier)).to.deep.equal([
        'Budget',
        'Recommended',
        'Growth-ready',
      ]);
      expect(res.body.data.money_breakdown.run_dev_test.monthly_usd).to.be.a('number');
      expect(res.body.data.team_estimation.headcount_recommended).to.be.greaterThan(0);
    });

    it('generates zero-rewrite Dokploy plan, requires explicit approval, and verifies live + tests Firebase Lab', async () => {
      const planRes = await request(app)
        .post('/api/v1/deployments/plan')
        .send({ project_id: 'proj_demo_pilot', target: 'dokploy', branch: 'dev' })
        .expect(201);

      expect(planRes.body.data.status).to.equal('AWAITING_APPROVAL');
      expect(planRes.body.data.stops_before_paid_step).to.equal(true);
      expect(planRes.body.data.generated_dockerfile).to.include('USER node');

      const approved = await request(app)
        .post(`/api/v1/deployments/${planRes.body.data.id}/approve`)
        .send({ approved_by: 'mohammed@faultlab.local' })
        .expect(200);
      expect(approved.body.data.status).to.equal('DEPLOYED_VERIFIED');
      expect(approved.body.data.live_verification.health_http_status).to.equal(200);

      const fcm = await request(app)
        .post('/api/v1/firebase-lab/test')
        .send({
          project_id: 'demo-pilot-app',
          target_type: 'topic',
          target_value: 'announcements',
          title: 'Test Push',
          body: 'Verified via FaultLab',
          dry_run: true,
        })
        .expect(201);
      expect(fcm.body.data.status).to.equal('DELIVERED_DRY_RUN');
    });

    it('evaluates Scale Lab bottleneck transitions, Request Waterfall, Run Replay & Unified Fault Catalog', async () => {
      const scaleDb = await request(app)
        .post('/api/v1/interactive/scale-lab')
        .send({ rps: 220, cache_enabled: false, load_balancer_replicas: 1, async_queue_enabled: false })
        .expect(200);
      expect(scaleDb.body.data.active_bottleneck).to.equal('DATABASE');

      const scaleLb = await request(app)
        .post('/api/v1/interactive/scale-lab')
        .send({ rps: 360, cache_enabled: true, load_balancer_replicas: 1, async_queue_enabled: false })
        .expect(200);
      expect(scaleLb.body.data.active_bottleneck).to.equal('LOAD_BALANCER');

      const wf = await request(app).get('/api/v1/interactive/waterfall/run_0194f1a0').expect(200);
      expect(wf.body.data.requests.length).to.be.greaterThan(0);

      const fault = await request(app)
        .post('/api/v1/interactive/faults/inject')
        .send({ fault_id: 'db_pool_exhaustion', mode: 'simulation' })
        .expect(200);
      expect(fault.body.data.evidence_kind).to.equal('PREDICTED');
    });

    it('parses real FortiGate CLI configs, audits MCP/AI provenance, and separates report evidence kinds', async () => {
      const fg = await request(app)
        .post('/api/v1/security/fortigate/analyze')
        .send({
          fortios_version: '7.4',
          config_text: `config firewall policy
  edit 1
    set srcaddr "all"
    set dstaddr "all"
    set action accept
    set logtraffic disable
  next
end
config system interface
  edit "wan1"
    set allowaccess ping https http telnet
  next
end`,
        })
        .expect(200);
      expect(fg.body.data.findings_count).to.be.greaterThanOrEqual(3);

      const mcp = await request(app)
        .post('/api/v1/security/mcp/audit')
        .send({
          server_name: 'local-dev-mcp',
          tools: ['run_shell', 'read_file'],
          allows_shell_exec: true,
          allows_unscoped_fs: true,
          ai_generated_code_pct: 80,
        })
        .expect(200);
      expect(mcp.body.data.risks.length).to.be.greaterThanOrEqual(3);

      const report = await request(app).get('/api/v1/runs/run_0194f1a0/report').expect(200);
      expect(report.body.data.epistemology_notice_en).to.include('never a guarantee');
      expect(report.body.data.measured_summary).to.be.an('object');
      expect(report.body.data.static_analysis_summary).to.be.an('object');
      expect(report.body.data.predicted_summary).to.be.an('object');
    });
  });
});
