// Опорные точки на готовых дорогах. Формат координат как в tools/map/build.ts.
import { loadMap } from '../../src/map/load';
import { AREAS } from '../map/areas';

console.log(JSON.stringify(AREAS.map(({ id, bbox }) => {
  const m = loadMap(id);
  const [s, w, n, e] = bbox;
  return { id, bounds: [w, s, e, n], nodes: Array.from(m.nodes.x, (x, i) =>
    [w + x / m.width * (e - w), n - m.nodes.y[i] / m.height * (n - s)]) };
})));
