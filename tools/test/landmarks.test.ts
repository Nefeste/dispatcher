// Ориентиры по OSM (часть А). Координаты и названия в этих примерах вымышлены.
import { expect, test } from 'bun:test';
import type { MapData } from '../../src/map/format';
import { type Area, landmarkQuery } from '../map/areas';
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
