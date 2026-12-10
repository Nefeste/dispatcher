// Ориентиры по OSM (часть А). Координаты и названия в этих примерах вымышлены.
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANDMARKS_NN_CENTER } from '../../src/map/generated/nn-center.landmarks';
import { loadMap } from '../../src/map/load';
import type { MapData } from '../../src/map/format';
import { area, type Area, landmarkQuery } from '../map/areas';
import { buildLandmarks, moduleText } from '../map/landmarks';

const district: Area = { id: 'test', name: 'Испытательный район', bbox: [0, 0, 0.01, 0.01] };
const map = {
  id: district.id, nodes: { x: Uint16Array.of(0, 100, 820), y: Uint16Array.of(0, 0, 0) },
} as MapData;
const base = { osm3s: { timestamp_osm_base: '2026-11-22T00:00:00Z' } };
const objects = [
  { type: 'node', id: 42, lat: 0.01, lon: 0.00045, tags: { amenity: 'school', name: 'Школа № 123', 'addr:housenumber': '55' } },
  { type: 'way', id: 2, center: { lat: 0.01, lon: 0.00369 }, tags: { amenity: 'clinic', shop: 'grocery', name: 'Поликлиника' } },
  { type: 'node', id: 11, lat: 0.0105, lon: 0.00369, tags: { highway: 'bus_stop' } },
  { type: 'node', id: 13, lat: 0.002, lon: 0.00369, tags: { shop: 'grocery' } },
];

test('ориентир в пределах 150 м привязан к дороге; название и медицинские места не попадают в результат', () => {
  const dump = JSON.stringify({ ...base, elements: objects });
  const built = buildLandmarks(district, dump, map);
  expect(built.byNode).toEqual([{ kind: 'school', node: 1 }, { kind: 'school', node: 1 }, null]);
  expect(built.covered).toBe(2);
  expect(built.osmBase).toBe(base.osm3s.timestamp_osm_base);
  const text = moduleText(district.id, built.byNode);
  expect(text).not.toContain('Школа № 123');
  expect(text).not.toContain('Поликлиника');
  const reordered = buildLandmarks(district, JSON.stringify({ ...base, elements: [...objects].reverse() }), map);
  expect(moduleText(district.id, reordered.byNode)).toBe(text);
});

test('неполный ответ Overpass отклоняется; запрос содержит только категории ориентиров района', () => {
  expect(() => buildLandmarks(district, JSON.stringify({ ...base, elements: objects, remark: 'timeout' }), map)).toThrow('Incomplete');
  expect(landmarkQuery(district)).toContain('bus_stop');
  expect(landmarkQuery(district)).not.toContain('ambulance_station');
  expect(landmarkQuery(district)).not.toContain('hospital');
});

const root = join(import.meta.dir, '../..');
const file = 'src/map/generated/nn-center.landmarks.ts';
const input = join(root, 'map-src/nn-center.landmarks.osm.json');
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const passport = JSON.parse(readFileSync(join(root, 'assets/map/nn-center.landmarks.json'), 'utf8')) as {
  licence: string;
  source: { query: string; osmBase: string; sha256: string };
  output: { file: string; sha256: string; covered: number };
};
const liveMap = loadMap('nn-center');

test('ориентиры Нижнего Новгорода совпадают с паспортом и относятся к узлам той же карты', () => {
  expect(passport.licence).toBe('ODbL-1.0');
  expect(passport.source.osmBase).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  expect(passport.source.query).toBe(landmarkQuery(area('nn-center')));
  expect(passport.output.file).toBe(file);
  expect(passport.output.sha256).toBe(sha(readFileSync(join(root, file), 'utf8')));
  expect(LANDMARKS_NN_CENTER.length).toBe(liveMap.nodes.x.length);
  const populated = LANDMARKS_NN_CENTER.filter(p => p !== null);
  expect(populated.length).toBe(passport.output.covered);
  expect(populated.length).toBeGreaterThan(0);
  for (const point of populated) {
    expect(point.node).toBeGreaterThanOrEqual(0);
    expect(point.node).toBeLessThan(liveMap.nodes.x.length);
    expect(Object.keys(point).sort()).toEqual(['kind', 'node']);
  }
});

test.skipIf(!existsSync(input))('та же выгрузка даёт тот же модуль ориентиров байт в байт', () => {
  const raw = readFileSync(input, 'utf8');
  const region = area('nn-center');
  expect(sha(raw)).toBe(passport.source.sha256);
  const { byNode } = buildLandmarks(region, raw, liveMap);
  expect(sha(moduleText(region.id, byNode))).toBe(passport.output.sha256);
});
