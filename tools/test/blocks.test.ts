import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadMap } from '../../src/map/load';
import { AREAS } from '../map/areas';
import { buildBlocks, queryFor } from '../map/blocks';

const root = join(import.meta.dir, '../..');
for (const area of AREAS) {
  const prefix = join(root, 'assets/map', area.id + '.blocks');
  const data = readFileSync(prefix + '.png');
  const passport = JSON.parse(readFileSync(prefix + '.json', 'utf8')) as Awaited<ReturnType<typeof buildBlocks>>['passport'];

  test(area.id + ' · фон совпадает с рамкой дорог, паспортом и девятью запросами OSM', () => {
    const map = loadMap(area.id);
    expect(passport.id).toBe(area.id);
    expect(passport.bbox).toEqual(area.bbox);
    expect(passport.licence).toBe('ODbL-1.0');
    expect(passport.sha256).toBe(createHash('sha256').update(data).digest('hex'));
    expect(data.length).toBe(passport.bytes);
    expect(data.subarray(1, 4).toString()).toBe('PNG');
    expect(data.readUInt32BE(16)).toBe(passport.width);
    expect(data.readUInt32BE(20)).toBe(passport.height);
    expect(Math.abs(map.width * passport.height / map.height - passport.width)).toBeLessThan(1);
    expect(passport.height).toBeLessThanOrEqual(2048);
    expect(passport.buildings).toBeGreaterThan(0);
    expect(passport.lawns).toBeGreaterThan(0);
    expect(passport.inputs).toHaveLength(9);
    passport.inputs.forEach((tile, i) => {
      expect(tile.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(tile.query).toBe(queryFor(area, Math.floor(i / 3), i % 3));
    });
  });

  if (passport.inputs.every(x => existsSync(join(root, 'map-src', x.file)))) {
    test(area.id + ' · застройка повторяется из местных выгрузок без сети', async () => {
      const built = await buildBlocks(area);
      expect(built.passport).toEqual(passport);
      expect(built.data.equals(data)).toBe(true);
    }, 30000);
  }
}
