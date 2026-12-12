// Расписание задаёт смена. Времена в записях — секунды от начала, в движке — мс.
import type { City, Profile, ShiftSetup } from '../content/types';
import type { MapData } from '../map/format';
import { roadOf, type Road } from './road/graph';
import { passed, routeOf, type Route } from './road/pos';
import { FAR } from './road/route';

// Два пролёта и тупиковые подъезды на карте nn-center. Привязку проверяет сборка.
// При перекрытии в игре можно выехать обратно с отрезанного одностороннего съезда.
export const MOLITOVSKY = [150, 2232] as const;
const APPROACH = [148, 1025, 42, 1135, 1137, 1645];

export function shiftRoad(map: MapData, setup: ShiftSetup): Road {
  const road = roadOf(map);
  if (setup.event?.kind === 'bridge') {
    const oneway = map.edges.oneway.slice();
    for (const e of APPROACH) oneway[e] = 0;
    road.detour = { blocked: MOLITOVSKY[0], road: roadOf({ ...map, edges: { ...map.edges, oneway } }) };
  }
  return road;
}

export function activeEvent(setup: ShiftSetup, t: number) {
  const e = setup.event;
  return e && t >= e.from * 1000 && t < e.until * 1000 ? e : undefined;
}

export function nextChange(setup: ShiftSetup, t: number) {
  const e = setup.event;
  if (!e || t >= e.until * 1000) return FAR;
  return (t < e.from * 1000 ? e.from : e.until) * 1000;
}

export function hospitalsAt(ctx: { setup: ShiftSetup; city: City }, t: number, need?: Profile) {
  const event = activeEvent(ctx.setup, t);
  if (event?.kind !== 'hospital') return ctx.city.hospitals;
  return ctx.city.hospitals.flatMap(h => {
    if (h.id !== event.hospital) return [h];
    if (!event.profile || event.profile === need) return [];
    return [{ ...h, profiles: h.profiles.filter(p => p !== event.profile) }];
  });
}

/** Пройденный путь и начатый участок сохраняем. Если до моста ещё не доехали,
 * от ближайшего перекрёстка прокладываем объезд, сохраняя непрерывность движения. */
export function detour(road: Road, times: Uint32Array, r: Route, t: number): Route {
  const i = passed(r, t);
  const turn = i + Number(t > r.start + r.at[i]);
  if (!r.edges.subarray(turn).some(e => times[e] === FAR)) return r;
  const tail = routeOf(road, times, r.nodes[turn], r.nodes[r.nodes.length - 1], t);
  if (!tail) throw new Error('bridge: no detour');
  const nodes = new Uint32Array(turn + tail.nodes.length);
  const edges = new Uint32Array(nodes.length - 1);
  const at = new Uint32Array(nodes.length);
  nodes.set(r.nodes.subarray(0, turn));
  nodes.set(tail.nodes, turn);
  edges.set(r.edges.subarray(0, turn));
  edges.set(tail.edges, turn);
  at.set(r.at.subarray(0, turn));
  for (let k = 0; k < tail.at.length; k++) at[turn + k] = r.at[turn] + tail.at[k];
  return { nodes, edges, at, start: r.start };
}
