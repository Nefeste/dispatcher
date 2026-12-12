import type { town } from '../../src/map/districts';
import { loadMap } from '../../src/map/load';

export function landKind(shares: number[]): number {
  const high = Math.max(...shares);
  return high > 40 ? shares.indexOf(high) : 4;
}

export function checkCity(city: typeof town): void {
  const districts = city.districts;
  if (districts.length !== 8 || new Set(districts.map(d => d.id)).size !== 8) throw Error('districts');
  for (const d of [city, ...districts]) {
    if (!Number.isInteger(d.population) || d.population <= 0 || !Number.isInteger(d.year) ||
        !d.source.startsWith('https://rosstat.gov.ru/') || !d.source.includes(String(d.year))) throw Error('population');
    if (!(d.area > 0)) throw Error('area');
  }
  if (Math.abs(districts.reduce((s, d) => s + d.area, 0) - city.area) > 0.1) throw Error('coverage');
  for (const d of districts) {
    if (d.shares.length !== 4 || d.shares.some(x => x < 0 || x > 100) ||
        Math.abs(d.shares.reduce((a, b) => a + b) - 100) > 0.03 || d.kind !== landKind(d.shares)) throw Error('land');
  }
  for (const [id, layer] of Object.entries(city.maps)) {
    if (layer.at.length !== loadMap(id).nodes.x.length || /[^0-7]/.test(layer.at)) throw Error('node ids');
    if (layer.labels.some(d => !districts[d.index] || !(d.share > 0 && d.share <= 100) ||
      d.x < 0 || d.y < 0 || d.x > 1 || d.y > 1)) throw Error('labels');
  }
}
