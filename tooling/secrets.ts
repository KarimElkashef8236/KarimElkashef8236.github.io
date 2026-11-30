// Secret scan with gitleaks from its official image, pinned by digest. It scans a mirror clone of
// the history (so the working tree and everything else under .git stay out of the container) and
// the built dist, with no network, a read-only root file system and redacted output.
// Docker is optional on a laptop: without it the scan prints a notice and CI runs it instead.
// In CI a missing Docker is a failure, never a silent skip.
// Usage: node tooling/secrets.ts
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const GITLEAKS_IMAGE =
  'ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f';

export function gitleaksArgs(mode: 'git' | 'dir', hostPath: string): string[] {
  return [
    'run',
    '--rm',
    '--network',
    'none',
    '--read-only',
    '--tmpfs',
    '/tmp',
    '--mount',
    `type=bind,source=${hostPath},target=/scan,readonly`,
    GITLEAKS_IMAGE,
    mode,
    '/scan',
    '--redact',
    '--no-banner',
    '--exit-code',
    '1',
  ];
}

export function secretScanPlan(root: string, scratch: string): { clone: string[]; scans: string[][] } {
  const bare = `${scratch}/repo.git`;
  return {
    // --mirror copies every ref, including the remote-tracking ones a CI checkout has
    clone: ['clone', '--mirror', '--no-local', '--quiet', root, bare],
    scans: [gitleaksArgs('git', bare), gitleaksArgs('dir', `${root}/dist`)],
  };
}

const dockerRunning = (): boolean => spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;

if (import.meta.main) {
  const root = process.cwd();
  if (!dockerRunning()) {
    if (process.env['CI']) {
      console.error('Docker is not running, so the secret scan cannot run.');
      process.exit(1);
    }
    console.warn('Docker is not running here; skipping the secret scan (CI always runs it).');
    process.exit(0);
  }
  if (!existsSync(join(root, 'dist'))) {
    console.error('No dist folder; run pnpm build first.');
    process.exit(1);
  }
  const scratch = mkdtempSync(join(tmpdir(), 'secrets-'));
  try {
    const plan = secretScanPlan(root, scratch);
    execFileSync('git', plan.clone, { stdio: 'inherit' });
    for (const args of plan.scans) {
      const result = spawnSync('docker', args, { stdio: 'inherit' });
      if (result.status !== 0) {
        console.error('The secret scan found something (output above is redacted).');
        process.exitCode = 1;
      }
    }
    if (process.exitCode !== 1) console.log('0 leaks found in history and dist');
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
