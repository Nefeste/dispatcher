import data from '../../content/geography/nn.json';
import type { MapData } from './format';

export const town = data;
type Layer = typeof data.maps['nn-center'];
const layers: Record<string, Layer> = data.maps;
export function districtAt(id: string, node: number | undefined) {
  if (node === undefined) return undefined;
  return data.districts[Number(layers[id]?.at[node])];
}

export function labelsFor(map: MapData) {
  return (layers[map.id]?.labels ?? []).filter(d => d.share >= 1).map(d => ({
    ...d, x: map.width * d.x, y: map.height * d.y,
    name: data.districts[d.index].name.split(' ')[0],
    minZoom: d.share >= 15 ? 0.023 : 0.046,
  }));
}

export function districtHit(map: MapData, x: number, y: number, zoom: number) {
  return labelsFor(map).find(d => zoom >= d.minZoom && Math.abs(x - d.x) * zoom <= 52 && Math.abs(y - d.y) * zoom <= 19)?.index;
}
