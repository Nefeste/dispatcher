// Публичная выгрузка должна читаться вне репозитория, без Expo, node_modules и исходных ответов Overpass.
import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readMap } from '../../src/map/format';
import { AREAS } from '../map/areas';

test('открытые карты обеих недель воспроизводимы и читаются отдельно от игры', () => {
  const base = join(import.meta.dir, '../..');
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-maps-'));
  const run = (cwd: string, ...cmd: string[]) => {
    const result = Bun.spawnSync(cmd, { cwd });
    if (result.exitCode) throw new Error(String(result.stderr));
    return result.stdout.toString();
  };
  try {
    const zip = join(dir, 'maps.zip');
    run(base, 'python3', 'tools/map/publish.py', zip);
    const first = readFileSync(zip);
    run(base, 'python3', 'tools/map/publish.py', zip);
    expect(first.equals(readFileSync(zip))).toBe(true);
    run(dir, 'python3', '-m', 'zipfile', '-e', zip, dir);
    const sums = readFileSync(join(dir, 'SHA256SUMS'), 'utf8');
    for (const line of sums.trim().split('\n')) {
      const [hash, path] = line.split('  ');
      expect(path).toMatch(/^(README\.md|maps\/|src\/|tools\/|assets\/map\/|content\/geography\/)/);
      expect(createHash('sha256').update(readFileSync(join(dir, path))).digest('hex')).toBe(hash);
    }
    const data = JSON.parse(run(dir, 'bun', 'tools/city/nodes.ts')) as { id: string; nodes: number[][] }[];
    expect(data.map(x => x.id)).toEqual(AREAS.map(a => a.id));
    for (const { id, nodes } of data) {
      const graph = readMap(new Uint8Array(readFileSync(join(dir, 'maps', id + '.bin'))));
      expect(graph.id).toBe(id);
      expect(graph.nodes.x.length).toBe(nodes.length);
    }
    run(dir, 'bun', '-e', 'import "./tools/map/build"; import "./tools/map/addr"; import "./tools/map/landmarks"; import "./tools/map/blocks";');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
