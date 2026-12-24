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
});
