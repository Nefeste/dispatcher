import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { addrQuery, area, LANDMARK_OVERPASS, landmarkQuery, OVERPASS, overpassQuery } from './areas';
import { build, moduleText } from './build';
import { buildAddr, FAR_M, NEAR_M, PER_NODE } from './addr';
import { landmarkFiles } from './landmarks';

const a = area('nn-avtozavod');
const endpoints = [LANDMARK_OVERPASS, OVERPASS, 'https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const modes = [overpassQuery, addrQuery, landmarkQuery];
const suffixes = ['', '.addr', '.landmarks'];
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
const src = (endpoint: string, query: string, raw: string, osmBase: string) => ({
  endpoint, query, osmBase, sha256: sha(raw), bytes: Buffer.byteLength(raw),
});
async function fetchPart(i: number) {
  const query = modes[i](a);
  const file = `map-src/${a.id}${suffixes[i]}.osm.json`;
  let last = '';
  for (const endpoint of [...new Set([lastGood, ...endpoints])]) {
    for (const method of ['POST', 'GET']) {
      if (method === 'GET' && !/Failed|405|403|50[234]/.test(last)) continue;
      try {
        const form = new URLSearchParams({ data: query });
        const res = await fetch(method === 'GET' ? `${endpoint}?${form}` : endpoint, {
          method,
          ...(method === 'POST' ? { body: form } : {}),
          signal: AbortSignal.timeout(135_000),
        });
        if (!res.ok) throw Error(`HTTP ${res.status}`);
        const raw = await res.text();
        const j = JSON.parse(raw);
        if (!Array.isArray(j.elements) || j.elements.length < 100 || j.remark || !j.osm3s?.timestamp_osm_base) throw Error(j.remark ?? 'incomplete export');
        writeFileSync(file, raw);
        lastGood = endpoint;
        console.log(`SOURCE ${file} ${endpoint} ${j.elements.length} ${j.osm3s.timestamp_osm_base}`);
        return { raw, endpoint, query };
      } catch (e) {
        last = String(e);
        console.log(`RETRY ${file} ${method} ${endpoint} ${last}`);
      }
    }
  }
  throw Error(`Cannot fetch ${file}: ${last}`);
}

let lastGood = endpoints[0];
mkdirSync('map-src', { recursive: true });
const passport = { id: a.id, name: a.name, bbox: a.bbox, licence: 'ODbL-1.0', attribution: '© участники OpenStreetMap — https://www.openstreetmap.org/copyright' };
const m = await fetchPart(0);
const built = build(a, m.raw);
if (built.stats.nodes < 1000 || built.stats.edges < 1500) throw Error('Road graph unexpectedly small');
const mapFile = `src/map/generated/${a.id}.ts`;
writeFileSync(mapFile, moduleText(a.id, built.bytes));
const savePassport = (suffix: string, body: object) => writeFileSync(`assets/map/${a.id}${suffix}.json`, `${JSON.stringify(body, null, 2)}\n`);
savePassport('', { ...passport, source: src(m.endpoint,m.query,m.raw,built.osmBase), output: { file: mapFile, sha256: sha(built.bytes), ...built.stats, width: built.map.width, height: built.map.height }, institutionsInArea: built.institutions, builder: 'tools/map/build.ts' });

const addr = await fetchPart(1);
const addresses = buildAddr(a, addr.raw, built.map);
const addrFile = `src/map/generated/${a.id}.addr.ts`;
writeFileSync(addrFile, addresses.text);
savePassport('.addr', { ...passport, source: src(addr.endpoint,addr.query,addr.raw,addresses.osmBase), rule: { nearM: NEAR_M, farM: FAR_M, perNode: PER_NODE }, output: { file: addrFile, sha256: sha(addresses.text), ...addresses.stats }, builder: 'tools/map/addr.ts' });

const landmarks = await fetchPart(2);
const places = landmarkFiles(a, landmarks.raw, built.map, landmarks.endpoint);
writeFileSync(places.file, places.text);
savePassport('.landmarks', places.passport);

for (const file of [mapFile, addrFile, places.file, ...suffixes.map(s => `assets/map/${a.id}${s}.json`)]) {
  const raw = readFileSync(file);
  const zip = gzipSync(raw).toString('base64');
  console.log(`SIZE ${file} ${raw.length} ${sha(raw)}`);
  for (let i = 0; i < zip.length; i += 7000) console.log(`DATA ${file} ${i} ${zip.slice(i, i + 7000)}`);
}
