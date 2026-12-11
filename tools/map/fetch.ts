// Выгрузка района из OpenStreetMap (ADR 0004): запрос к зеркалу Overpass, ответ — в map-src/<id>.osm.json
// (не в git: это вход сборки, его отпечаток — в паспорте карты). Сеть нужна только здесь.
//
//   bun tools/map/fetch.ts nn-center           → map-src/nn-center.osm.json (дороги, вода, парки — карта)
//   bun tools/map/fetch.ts nn-center --addr    → map-src/nn-center.addr.osm.json (адреса домов — tools/map/addr.ts)
//   bun tools/map/fetch.ts nn-center --landmarks → map-src/nn-center.landmarks.osm.json (ориентиры)
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addrQuery, area, landmarkQuery, overpassEndpoint, overpassQuery } from './areas';

const id = process.argv[2] ?? 'nn-center';
const addr = process.argv.includes('--addr');
const landmarks = process.argv.includes('--landmarks');
if (addr && landmarks) throw new Error('Выберите --addr или --landmarks');
const a = area(id);
const query = landmarks ? landmarkQuery(a) : addr ? addrQuery(a) : overpassQuery(a);
const res = await fetch(overpassEndpoint(a, landmarks ? 'landmarks' : addr ? 'addresses' : 'roads'), { method: 'POST', body: new URLSearchParams({ data: query }) });
if (!res.ok) throw new Error(`Overpass ответил ${res.status}`);
const bytes = new Uint8Array(await res.arrayBuffer());
const parsed = JSON.parse(new TextDecoder().decode(bytes));
if (!Array.isArray(parsed.elements) || parsed.remark) throw new Error(`Overpass вернул неполную выгрузку: ${parsed.remark ?? 'нет объектов'}`);
const dir = join(import.meta.dir, '../../map-src');
mkdirSync(dir, { recursive: true });
const suffix = landmarks ? '.landmarks' : addr ? '.addr' : '';
const file = join(dir, `${id}${suffix}.osm.json`);
writeFileSync(file, bytes);
const base = parsed.osm3s?.timestamp_osm_base;
console.log(`${file}: ${bytes.length} байт, данные OSM на ${base}, sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
