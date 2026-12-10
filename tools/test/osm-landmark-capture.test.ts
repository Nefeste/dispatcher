// Разовая проверка доступности выгрузки, только в проверочной ветке.
import { gzipSync } from 'node:zlib';
import { test } from 'bun:test';
import { loadMap } from '../../src/map/load';
import { area, landmarkQuery, OVERPASS } from '../map/areas';
import { landmarkFiles } from '../map/landmarks';

test('разовая выгрузка ориентиров для карты района', async () => {
  const district = area('nn-center');
  const endpoints = [OVERPASS, 'https://maps.vk.com/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
  const results = await Promise.allSettled(endpoints.map(async endpoint => {
    const r = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams({ data: landmarkQuery(district) }),
      signal: AbortSignal.timeout(35000),
    });
    if (!r.ok) throw new Error(`${endpoint}: HTTP ${r.status}`);
    return landmarkFiles(district, await r.text(), loadMap(district.id), endpoint);
  }));
  for (const result of results) if (result.status === 'rejected') console.log('OSM-ERROR', String(result.reason));
  const first = results.find(r => r.status === 'fulfilled');
  if (!first) return;
  const compressed = gzipSync(JSON.stringify(first.value)).toString('base64');
  for (const line of compressed.match(/.{1,900}/g) ?? []) console.log('OSM-PAYLOAD', line);
}, 45000);
