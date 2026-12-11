// Ориентиры (2026-11-variety, часть А): объекты OSM → вид места и узел дорог для выезда.
// bun tools/map/landmarks.ts nn-center [map-src/nn-center.landmarks.osm.json]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Landmark, LandmarkKind } from '../../src/map/landmarks';
import { UNIT_CM, type MapData } from '../../src/map/format';
import { loadMap } from '../../src/map/load';
import { area, overpassEndpoint, landmarkQuery, type Area } from './areas';

export const LANDMARK_RADIUS_M = 150;
const EARTH_RADIUS_M = 6371008.8;
const UNIT_M = UNIT_CM / 100;
const LIMIT_SQ = (LANDMARK_RADIUS_M / UNIT_M) ** 2;
const AMENITIES: ReadonlyMap<string, LandmarkKind> = new Map([
  ['school', 'school'], ['kindergarten', 'kindergarten'], ['marketplace', 'market'], ['pharmacy', 'pharmacy'],
]);
const SHOPS = new Set(['supermarket', 'convenience', 'grocery']);
const MEDICAL = new Set(['hospital', 'clinic', 'doctors', 'dentist', 'nursing_home', 'ambulance_station']);

interface Position { lat: number; lon: number }
interface Element {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: Position;
  tags?: Record<string, string>;
}
interface Dump {
  osm3s?: { timestamp_osm_base?: string };
  elements?: Element[];
  remark?: string;
}

export function landmarkKind(tags: Record<string, string>): LandmarkKind | null {
  if (MEDICAL.has(tags.amenity) || tags.emergency === 'ambulance_station'
    || (tags.healthcare && tags.healthcare !== 'pharmacy')) return null;
  if (tags.highway === 'bus_stop') return 'stop';
  if (tags.railway === 'station' && tags.station === 'subway') return 'metro';
  if (tags.highway && tags.bridge && tags.bridge !== 'no') return 'bridge';
  return AMENITIES.get(tags.amenity) ?? (SHOPS.has(tags.shop) ? 'shop' : tags.leisure === 'park' ? 'park' : null);
}

export function buildLandmarks(a: Area, raw: string, map: MapData) {
  const dump = JSON.parse(raw) as Dump;
  const osmBase = dump.osm3s?.timestamp_osm_base;
  if (dump.remark || !osmBase || !Array.isArray(dump.elements)) throw new Error('Incomplete Overpass landmark extract');
  const [south, west, north, east] = a.bbox;
  const step = EARTH_RADIUS_M * Math.PI / (180 * UNIT_M);
  const kx = step * Math.cos((south + north) * Math.PI / 360);
  const { x, y } = map.nodes;
  const squared = (px: number, py: number, node: number) => (px - x[node]) ** 2 + (py - y[node]) ** 2;
  const sorted = [...dump.elements].sort((a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : a.id - b.id));
  const distance = new Float64Array(x.length).fill(Infinity);
  const byNode: (Landmark | null)[] = Array.from({ length: x.length }, () => null);
  let used = 0;

  for (const el of sorted) {
    const kind = landmarkKind(el.tags ?? {});
    const lat = el.center?.lat ?? el.lat;
    const lon = el.center?.lon ?? el.lon;
    if (!kind || lat === undefined || lon === undefined
      || !(lat >= south && lat <= north && lon >= west && lon <= east)) continue;
    const px = (lon - west) * kx;
    const py = (north - lat) * step;
    let closest = -1;
    let best = LIMIT_SQ;
    for (let node = 0; node < x.length; node++) {
      const d = squared(px, py, node);
      if (d <= LIMIT_SQ && (closest === -1 || d < best)) {
        closest = node;
        best = d;
      }
    }
    if (closest === -1) continue;
    used++;
    for (let node = 0; node < x.length; node++) {
      const d = squared(px, py, node);
      if (d <= LIMIT_SQ && d < distance[node]) {
        distance[node] = d;
        byNode[node] = { kind, node: closest };
      }
    }
  }

  if (!used) throw new Error('No landmarks near the district road network');
  return { byNode, osmBase, elements: dump.elements.length, used, covered: byNode.filter(Boolean).length };
}

export function moduleText(id: string, byNode: readonly (Landmark | null)[]): string {
  const name = id.toUpperCase().replace(/[^A-Z0-9]/g, '_');
  return [
    `// Сгенерировано tools/map/landmarks.ts. Паспорт: assets/map/${id}.landmarks.json.`,
    '// © участники OpenStreetMap, ODbL 1.0 (https://www.openstreetmap.org/copyright).',
    "import type { Landmark } from '../landmarks';",
    `export const LANDMARKS_${name}: readonly (Landmark | null)[] = [`,
    ...Array.from({ length: Math.ceil(byNode.length / 12) }, (_, i) =>
      `  ${byNode.slice(i * 12, (i + 1) * 12).map(item => JSON.stringify(item)).join(',')},`,
    ),
    '];',
    '',
  ].join('\n');
}

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export function landmarkFiles(district: Area, raw: string, map: MapData, endpoint = overpassEndpoint(district, 'landmarks')) {
  const { byNode, osmBase, elements, used, covered } = buildLandmarks(district, raw, map);
  const text = moduleText(district.id, byNode);
  const file = `src/map/generated/${district.id}.landmarks.ts`;
  const passport = {
    id: district.id,
    bbox: district.bbox,
    licence: 'ODbL-1.0',
    attribution: '© участники OpenStreetMap — https://www.openstreetmap.org/copyright',
    source: { endpoint, query: landmarkQuery(district), osmBase, sha256: sha(raw), bytes: Buffer.byteLength(raw) },
    rule: { radiusM: LANDMARK_RADIUS_M },
    output: { file, sha256: sha(text), elements, used, covered },
    builder: 'tools/map/landmarks.ts',
  };
  return { file, text, passport };
}

if (import.meta.main) {
  const id = process.argv[2] ?? 'nn-center';
  const district = area(id);
  const root = join(import.meta.dir, '../..');
  const input = process.argv[3] ?? join(root, 'map-src', `${id}.landmarks.osm.json`);
  const raw = readFileSync(input, 'utf8');
  const { file, text, passport } = landmarkFiles(district, raw, loadMap(id));
  writeFileSync(join(root, file), text);
  writeFileSync(join(root, 'assets/map', `${id}.landmarks.json`), `${JSON.stringify(passport, null, 2)}\n`);
  console.log(JSON.stringify(passport.output));
}
