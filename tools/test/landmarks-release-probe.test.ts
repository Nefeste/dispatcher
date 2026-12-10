// Разовая сквозная проверка в черновике PR. Не входит в итоговую ветку.
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { test } from 'bun:test';

test('разовая проверка веб-сборки и сценария', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'dispatcher-web-'));
  const modules = join(scratch, 'node_modules');
  const env = { ...process.env, NODE_PATH: modules, E2E_OUT: join(scratch, 'shots') };
  const run = (cmd: string[], timeout: number) => {
    const result = Bun.spawnSync(cmd, { stdout: 'inherit', stderr: 'inherit', env, timeout });
    if (result.exitCode !== 0) throw new Error(`${cmd.join(' ')} failed with ${result.exitCode}`);
  };
  run(['bun', 'tools/test/make-save-fixture.ts', '0.33.0', '--out', scratch], 60_000);
  const fixture = gzipSync(readFileSync(join(scratch, '0.33.0.json'))).toString('base64');
  for (const line of fixture.match(/.{1,900}/g) ?? []) console.log('SAVE-PAYLOAD', line);
  run(['npm', 'install', '--prefix', scratch, '--no-audit', '--no-fund', 'playwright@1.60.0'], 90_000);
  run(['node', join(modules, 'playwright/cli.js'), 'install', 'chromium'], 150_000);
  run(['npm', 'run', 'export:web'], 180_000);
  run(['bun', 'tools/e2e/browser.ts'], 250_000);
}, 750_000);
