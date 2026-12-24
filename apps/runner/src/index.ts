import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { RunnerRequirements } from '@faultlab/contracts';

export function getRunnerCapabilities(): RunnerRequirements {
  const platform = os.platform() === 'win32' ? 'windows' : 'linux';
  const arch = os.arch() === 'arm64' ? 'arm64' : 'amd64';
  return {
    os: platform,
    arch,
    hardware_class: 'virtualized',
    isolation_tier: 'rootless_container',
    allow_emulation: false,
    required_tools: ['node', 'docker', 'trivy', 'semgrep', 'gitleaks', 'checkov', 'k6'],
  };
}

export function inspectLocalRepository(targetDir: string) {
  const detectedStack: string[] = [];
  const findings: Array<{ rule_id: string; severity: string; file: string; message: string }> = [];

  const exists = (rel: string) => fs.existsSync(path.join(targetDir, rel));

  if (exists('package.json')) detectedStack.push('Node.js / npm');
  if (exists('tsconfig.json') || exists('tsconfig.base.json')) detectedStack.push('TypeScript');
  if (exists('requirements.txt') || exists('pyproject.toml')) detectedStack.push('Python');
  if (exists('Dockerfile')) detectedStack.push('Docker');
  if (exists('docker-compose.yml') || exists('compose.yml')) detectedStack.push('Docker Compose');
  if (exists('infra/terraform') || exists('main.tf')) detectedStack.push('Terraform IaC');

  if (exists('Dockerfile')) {
    const content = fs.readFileSync(path.join(targetDir, 'Dockerfile'), 'utf8');
    if (!/\bUSER\s+(?!root\b)\S+/i.test(content)) {
      findings.push({
        rule_id: 'FL-DOCKER-NONROOT',
        severity: 'HIGH',
        file: 'Dockerfile',
        message: 'Dockerfile does not switch to a non-root USER in runtime stage.',
      });
    }
  }

  return {
    target_dir: targetDir,
    zero_code_rewrite: true,
    runner_capabilities: getRunnerCapabilities(),
    detected_stack: detectedStack,
    static_findings: findings,
    scanned_at: new Date().toISOString(),
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('index.js')) {
  const target = process.argv[2] || process.cwd();
  const report = inspectLocalRepository(target);
  console.log(JSON.stringify(report, null, 2));
}
