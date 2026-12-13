// Домовые контуры и зелёные дворы для подложки пульта. Только локальная сборка.
// bun tools/map/blocks.ts nn-center [--fetch]   или   nn-avtozavod
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { MAP } from '../../src/ui/map/palette';
import { area, LANDMARK_OVERPASS, OVERPASS, type Area } from './areas';

const root = join(import.meta.dir, '../..');
const src = join(root, 'map-src');
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
type Way = { id: number; tags: Record<string, string>; nodes: number[]; geometry: { lat: number; lon: number }[] };
type Point = [number, number];
export function queryFor(a: Area, row: number, col: number) {
  const [s, w, n, e] = a.bbox, h = (n - s) / 3, d = (e - w) / 3;
  const b = [s + row * h, w + col * d, s + (row + 1) * h, w + (col + 1) * d].map(x => Number(x.toFixed(7))).join(',');
  return '[out:json][timeout:100];(way["building"](' + b + ');way["landuse"~"^(grass|village_green|recreation_ground|meadow|allotments)$"](' +
    b + ');way["natural"="wood"](' + b + ');way["leisure"~"^(garden|playground|pitch)$"](' + b + '););out geom;';
}

function parse(bytes: Buffer) {
  const osm = JSON.parse(bytes.toString()) as { elements: Way[]; remark?: string; osm3s: { timestamp_osm_base: string } };
  if (osm.remark || !osm.elements?.length || !osm.osm3s.timestamp_osm_base) throw Error(osm.remark ?? 'Нет данных OSM');
  return osm;
}

async function fetchTile(path: string, query: string) {
  for (const endpoint of [LANDMARK_OVERPASS, OVERPASS]) {
    try {
      const response = await fetch(endpoint + '?data=' + encodeURIComponent(query), { signal: AbortSignal.timeout(120000) });
      if (!response.ok) throw Error(String(response.status));
      const bytes = Buffer.from(await response.arrayBuffer());
      parse(bytes);
      writeFileSync(path + '.json', bytes);
      writeFileSync(path + '.source', JSON.stringify({ endpoint, query }));
      return;
    } catch (e) { console.warn(endpoint, e); }
  }
  throw Error('Не получен участок ' + path);
}

// Заливка по пересечениям со строкой. Координаты за границей листа отсекаются после пересечения.
function polygon(buf: Uint8Array, width: number, height: number, points: Point[], paint: number, shift: number) {
  let start = height, end = 0;
  for (const [, y] of points) {
    start = Math.min(start, Math.ceil(y + shift));
    end = Math.max(end, y + shift);
  }
  for (let y = Math.max(0, start); y < Math.min(end, height); y++) {
    const xs: number[] = [];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i - 1], [x2, y2] = points[i];
      if ((y1 > y - shift) !== (y2 > y - shift)) xs.push(x1 + (y - shift - y1) * (x2 - x1) / (y2 - y1) + shift * 0.5);
    }
    xs.sort((a, b) => a - b);
    for (let k = 1; k < xs.length; k += 2) {
      const l = Math.max(0, Math.ceil(xs[k - 1])), r = Math.min(width, Math.ceil(xs[k]));
      if (r > l) buf.fill(paint, y * width + l, y * width + r);
    }
  }
}

// PNG с индексированной палитрой. Смешиваем четыре субпикселя до записи, в приложении нужен один слой.
function png(w: number, h: number, pixels: Uint8Array) {
  const rgb = [MAP.land, MAP.lawn, MAP.grove, MAP.eaves, MAP.roof, MAP.slate].map(hex =>
    [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));
  const table = new Map<number, number>(), palette: number[] = [];
  const rows = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * 4 * w + x * 2;
    const a = pixels[i], b = pixels[i + 1], c = pixels[i + 2 * w], d = pixels[i + 2 * w + 1];
    // Восемь в степени номера цвета. До четырёх одинаковых слагаемых без переноса.
    const key = (1 << (a * 3)) + (1 << (b * 3)) + (1 << (c * 3)) + (1 << (d * 3));
    let n = table.get(key);
    if (n === undefined) {
      n = table.size;
      table.set(key, n);
      for (let k = 0; k < 3; k++) palette.push(Math.round((rgb[a][k] + rgb[b][k] + rgb[c][k] + rgb[d][k]) / 4));
    }
    rows[y * (w + 1) + x + 1] = n;
  }
  function word(n: number) { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }
  function chunk(id: string, data: Buffer) {
    const bytes = Buffer.concat([Buffer.from(id), data]);
    return Buffer.concat([word(data.length), bytes, word(crc32(bytes))]);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(w), word(h), Buffer.from([8, 3, 0, 0, 0])])),
    chunk('PLTE', Buffer.from(palette)), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

export async function buildBlocks(a: Area, download = false) {
  const ways = new Map<number, Way>(), inputs = [];
  if (download) mkdirSync(src, { recursive: true });
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const file = a.id + '.blocks' + row + col, path = join(src, file);
    const query = queryFor(a, row, col);
    if (download) await fetchTile(path, query);
    const meta = JSON.parse(readFileSync(path + '.source', 'utf8'));
    if (meta.query !== query || ![LANDMARK_OVERPASS, OVERPASS].includes(meta.endpoint)) throw Error(file);
    const bytes = readFileSync(path + '.json'), osm = parse(bytes);
    inputs.push({ file: file + '.json', query, endpoint: meta.endpoint, date: osm.osm3s.timestamp_osm_base, sha256: sha(bytes) });
    for (const way of osm.elements) if (!ways.has(way.id)) ways.set(way.id, way);
  }
  const [s, w, n, e] = a.bbox;
  const ratio = Math.cos((s + n) * Math.PI / 360) * (e - w) / (n - s);
  const height = 2048, width = Math.round(ratio * height);
  const pixels = new Uint8Array(4 * width * height);
  const roofs: { points: Point[]; paint: number }[] = [];
  let lawns = 0;
  for (const way of [...ways.values()].sort((a, b) => a.id - b.id)) {
    if (way.nodes.length < 4 || way.nodes[0] !== way.nodes.at(-1) || !way.geometry) continue;
    const points = way.geometry.map(({ lon, lat }): Point => [(lon - w) / (e - w) * width * 2 - 0.5, (n - lat) / (n - s) * height * 2 - 0.5]);
    const t = way.tags;
    if (t.building) {
      if (['no', 'roof', 'construction', 'ruins'].includes(t.building) || t.location === 'underground') continue;
      roofs.push({ points, paint: ['industrial', 'warehouse', 'garages'].includes(t.building) ? 5 : 4 });
    } else {
      polygon(pixels, width * 2, height * 2, points, t.natural === 'wood' ? 2 : 1, 0);
      lawns++;
    }
  }
  for (const { points } of roofs) polygon(pixels, width * 2, height * 2, points, 3, 1.4);
  for (const { points, paint } of roofs) polygon(pixels, width * 2, height * 2, points, paint, 0);
  const data = png(width, height, pixels);
  return { data, passport: { id: a.id, licence: 'ODbL-1.0', attribution: '© участники OpenStreetMap — https://www.openstreetmap.org/copyright',
    script: 'tools/map/blocks.ts', bbox: a.bbox, width, height, buildings: roofs.length, lawns, bytes: data.length, sha256: sha(data), inputs } };
}

if (import.meta.main) {
  const a = area(process.argv[2] ?? 'nn-center');
  const { data, passport } = await buildBlocks(a, process.argv.includes('--fetch'));
  const out = join(root, 'assets/map', a.id + '.blocks');
  writeFileSync(out + '.png', data);
  writeFileSync(out + '.json', JSON.stringify(passport, null, 2) + '\n');
  console.log(a.id, passport.buildings, passport.lawns, data.length);
}
