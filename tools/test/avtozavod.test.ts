// Второй район (В2): дорожная сеть, адреса и ориентиры относятся к одному файлу карты.
// Проверяем тот район и время суток, которые игра использует в «Замере».
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { FAR, search } from '../../src/engine/road/route';
import { shiftCtx, timesAt } from '../../src/engine/shift';
import { addressesAt } from '../../src/map/address';
import { fromBase64 } from '../../src/map/format';
import { MAP_NN_AVTOZAVOD } from '../../src/map/generated/nn-avtozavod';
import { landmarkAt, landmarkNodes } from '../../src/map/landmarks';
import { loadMap } from '../../src/map/load';
import { area, overpassEndpoint, overpassQuery } from '../map/areas';

const id = 'nn-avtozavod';
const root = join(import.meta.dir, '../..');
const map = loadMap(id);
const ctx = shiftCtx(DB, MED, 'shift.avtozavod-bench', map);
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const passport = (suffix: string) => JSON.parse(readFileSync(join(root, 'assets/map', `${id}${suffix}.json`), 'utf8'));

test('паспорта второго района сходятся с данными, которые использует игра', () => {
  const district = area(id);
  const road = passport('');
  expect(road.bbox).toEqual(district.bbox);
  expect(road.source.query).toBe(overpassQuery(district));
  expect(road.source.endpoint).toBe(overpassEndpoint(district, 'roads'));
  expect(sha(fromBase64(MAP_NN_AVTOZAVOD))).toBe(road.output.sha256);
  expect(map.nodes.x.length).toBe(road.output.nodes);
  expect(map.edges.a.length).toBe(road.output.edges);
  expect(map.rail.pts.length).toBeGreaterThan(0);
  for (const suffix of ['.addr', '.landmarks']) {
    const p = passport(suffix);
    expect(p.bbox).toEqual(district.bbox);
    expect(p.licence).toBe('ODbL-1.0');
    expect(sha(readFileSync(join(root, p.output.file)))).toBe(p.output.sha256);
  }
  const nodes = map.nodes.x.length;
  for (let i = 0; i < nodes; i++) expect(addressesAt(id, i).length).toBeGreaterThan(0);
  const landmarks = landmarkNodes(id);
  expect(landmarks.length).toBe(passport('.landmarks').output.covered);
  expect(landmarks.length).toBeGreaterThan(0);
  for (const i of landmarks) expect(landmarkAt(id, i)!.node).toBeLessThan(nodes);
});

test('бригады доезжают от каждой подстанции до каждой больницы и обратно', () => {
  expect(ctx.city.map).toBe(id);
  expect(ctx.city.bases).toHaveLength(2);
  expect(ctx.city.hospitals).toHaveLength(3);
  const times = timesAt(ctx, 0);
  for (const b of ctx.city.bases) {
    const outbound = search(ctx.road, times, b.node);
    const inbound = search(ctx.road, times, b.node, true);
    for (const h of ctx.city.hospitals) {
      expect(outbound.dist[h.node]).toBeGreaterThan(0);
      expect(outbound.dist[h.node]).toBeLessThan(FAR);
      expect(inbound.dist[h.node]).toBeGreaterThan(0);
      expect(inbound.dist[h.node]).toBeLessThan(FAR);
    }
    expect(outbound.dist.every(time => time < FAR)).toBe(true);
    expect(inbound.dist.every(time => time < FAR)).toBe(true);
  }
});
