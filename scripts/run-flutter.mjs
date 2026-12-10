import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const command = process.argv[2] || 'analyze';
const apps = ['apps/customer-mobile', 'apps/delivery-mobile'];

for (const appDir of apps) {
  const fullPath = resolve(process.cwd(), appDir);
  if (!existsSync(fullPath)) {
    console.log(`[flutter] skipping missing ${appDir}`);
    continue;
  }
  console.log(`\n[flutter] running "flutter ${command}" in ${appDir}...`);
  const pubGet = spawnSync('flutter', ['pub', 'get'], {
    cwd: fullPath,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (pubGet.status !== 0) {
    process.exit(pubGet.status ?? 1);
  }
  const result = spawnSync('flutter', [command], {
    cwd: fullPath,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
