import { describe, expect, it } from 'vitest';
import { GITLEAKS_IMAGE, gitleaksArgs, secretScanPlan } from '../../tooling/secrets.ts';

describe('secret scan', () => {
  it('runs the pinned image with no network, a read-only root and a read-only mount', () => {
    const args = gitleaksArgs('git', '/tmp/scan/repo.git');
    expect(args.slice(0, 2)).toEqual(['run', '--rm']);
    expect(args).toContain('--read-only');
    expect(args.join(' ')).toContain('--network none');
    expect(args.join(' ')).toContain('--mount type=bind,source=/tmp/scan/repo.git,target=/scan,readonly');
    expect(args).toContain(GITLEAKS_IMAGE);
    expect(args.slice(args.indexOf(GITLEAKS_IMAGE) + 1)).toEqual([
      'git',
      '/scan',
      '--redact',
      '--no-banner',
      '--exit-code',
      '1',
    ]);
  });

  it('pins the image by digest', () => {
    expect(GITLEAKS_IMAGE).toMatch(/^ghcr\.io\/gitleaks\/gitleaks:v8\.30\.1@sha256:[0-9a-f]{64}$/);
  });

  it('scans a mirror clone of every ref and the built site, never the working tree', () => {
    const plan = secretScanPlan('/work/site', '/tmp/scan');
    expect(plan.clone).toEqual([
      'clone',
      '--mirror',
      '--no-local',
      '--quiet',
      '/work/site',
      '/tmp/scan/repo.git',
    ]);
    expect(plan.scans.map((scan) => scan.join(' '))).toEqual([
      gitleaksArgs('git', '/tmp/scan/repo.git').join(' '),
      gitleaksArgs('dir', '/work/site/dist').join(' '),
    ]);
    expect(plan.scans.flat().some((arg) => arg.includes('source=/work/site,'))).toBe(false);
  });
});
