// Визиты существуют только на карте. Маршруты по графу дорог, часы и зерно те же, что при повторе смены.
// Генератор и кэш независимы от состояния движка.
import { Rng } from '../engine/core/rng';
import { arrival, pointAt, type Route } from '../engine/road/pos';
import { pathFrom, pathTo, search, type Tree } from '../engine/road/route';
import { clinicOpen, knownCallNode, timesAt, type Shift, type ShiftCtx } from '../engine/shift';
import { addressesAt } from '../map/address';
import type { MapData } from '../map/format';

const MIN = 60000;
const HOUR = 60 * MIN;

export interface Visit {
  id: string;
  call?: string;
  start: number;
  arrive: number;
  leave: number;
  end: number;
  there: Route;
  home: Route;
}

interface Roads { out: Tree; back: Tree }
const routes = new WeakMap<Uint32Array, Roads>();
function roads(ctx: ShiftCtx, t: number) {
  const times = timesAt(ctx, t);
  let pair = routes.get(times);
  if (!pair) {
    const from = ctx.city.clinics[0].node;
    pair = { out: search(ctx.road, times, from), back: search(ctx.road, times, from, true) };
    routes.set(times, pair);
  }
  return pair;
}

// У всех визитов один исходный узел. Два дерева на набор скоростей покрывают оба направления,
// включая односторонние улицы. Обратный путь не обязательно совпадает с прямым.
function visit(r: Roads, id: string, node: number, arrive: number, duration: number, call?: string, at = 0): Visit {
  const out = pathTo(r.out, node), back = pathFrom(r.back, node);
  const depart = arrive - r.out.dist[node], leave = arrive + duration;
  const there = {
    start: depart, nodes: Uint32Array.from(out), edges: Uint32Array.from(out.slice(1), n => r.out.via[n]),
    at: Uint32Array.from(out, n => r.out.dist[n]),
  };
  const home = {
    start: leave, nodes: Uint32Array.from(back), edges: Uint32Array.from(back.slice(0, -1), n => r.back.via[n]),
    at: Uint32Array.from(back, n => r.back.dist[node] - r.back.dist[n]),
  };
  return { id, call, start: Math.max(depart, at), arrive, leave, end: arrival(home), there, home };
}

function background(ctx: ShiftCtx, seed: number, hour: number): Visit[] {
  const rng = Rng.seeded(seed).fork('visits:' + ctx.city.id + ':' + hour);
  const start = hour * HOUR - ctx.setup.start * 1000;
  const r = roads(ctx, start);
  const count = rng.range(2, 4);
  const visits: Visit[] = [];
  const used = new Set<number>();
  for (let i = 0; i < count; i++) {
    // При четырёх визитах один врач успевает к двум близким домам за две половины часа.
    const half = count === 4 && i >= 2;
    const slot = half ? HOUR / 2 : HOUR;
    const from = start + (i === 3 ? HOUR / 2 : 0);
    const duration = rng.range(15, half ? 20 : 30) * MIN;
    const candidates: number[] = [];
    for (let n = 0; n < r.out.dist.length; n++) {
      const trip = r.out.dist[n] + r.back.dist[n];
      if (trip < 2 * MIN || trip + duration > slot || used.has(n)) continue;
      const house = addressesAt(ctx.city.map, n)[0];
      if (house && !house.far) candidates.push(n);
    }
    if (!candidates.length) continue;
    const node = candidates[rng.int(candidates.length)];
    used.add(node);
    const spare = slot - duration - r.out.dist[node] - r.back.dist[node];
    const depart = from + rng.range(0, spare);
    visits.push(visit(r, 'bg.' + hour + '.' + i, node, depart + r.out.dist[node], duration));
  }
  return visits;
}

const hours = new WeakMap<Shift, { hour: number; visits: Visit[] }>();
const transfers = new WeakMap<object, Visit>();

/** Подготовка при обновлении экрана. На кадре остаётся только интерполяция готовых путей. */
export function clinicLife(ctx: ShiftCtx, s: Shift): Visit[] {
  if (!ctx.setup.clinic || s.over) return [];
  const result: Visit[] = [];
  if (clinicOpen(ctx, s)) {
    const hour = Math.floor((ctx.setup.start * 1000 + s.t) / HOUR);
    let plan = hours.get(s);
    if (plan?.hour !== hour) {
      plan = { hour, visits: background(ctx, s.seed, hour) };
      hours.set(s, plan);
    }
    result.push(...plan.visits);
  }
  for (const c of s.calls) {
    const k = c.clinic;
    if (!k || s.t < k.at) continue;
    let v = transfers.get(k);
    if (!v) {
      const node = knownCallNode(c);
      if (node === null) continue;
      const stay = Rng.seeded(s.seed).fork('stay:' + c.id).range(15, 30) * MIN;
      v = visit(roads(ctx, k.at), c.id, node, k.arrive, stay, c.id, k.at);
      // У врача фиксирован час визита. Заранее строим каждое плечо в обход,
      // если проезд может попасть в интервал перекрытия.
      const e = ctx.setup.event;
      if (e?.kind === 'bridge') {
        const from = e.from * 1000, until = e.until * 1000;
        const outward = v.arrive > from && v.start < until;
        const back = v.end > from && v.leave < until;
        if (outward || back) {
          const bypass = visit(roads(ctx, from), c.id, node, k.arrive, stay, c.id, k.at);
          if (outward) v = { ...v, there: bypass.there, start: bypass.start };
          if (back) v = { ...v, home: bypass.home, end: bypass.end };
        }
      }
      transfers.set(k, v);
    }
    // Только после звонка врача знаем, что он ждёт скорую. До этого исход не читаем.
    if (s.t >= k.arrive && k.back) {
      const until = Math.min(k.arrive + 30 * MIN, c.arrivedAt ?? Infinity);
      if (s.t < until) result.push({ ...v, leave: until, end: until });
    } else if (s.t < v.end) result.push(v);
  }
  return result;
}

export function status(v: Visit, t: number) {
  if (t < v.start) return 'waiting';
  if (t < v.arrive) return 'going';
  if (t < v.leave) return 'there';
  return 'returning';
}

export function doctorPoint(m: MapData, v: Visit, t: number, less: boolean) {
  if (t < v.start || t >= v.end || (less && !v.call && (t < v.arrive || t >= v.leave))) return null;
  return pointAt(m, t < v.leave ? v.there : v.home, t);
}

export function visitAt(ctx: ShiftCtx, s: Shift, visits: Visit[], x: number, y: number, zoom: number, less: boolean) {
  const node = ctx.city.clinics[0].node;
  let nearest = 17;
  let hit: string | undefined;
  for (const v of visits) {
    const p = doctorPoint(ctx.map, v, s.t, less);
    if (!p) continue;
    const distance = Math.hypot(p[0] - x, p[1] - y) * zoom;
    if (distance <= nearest) { nearest = distance; hit = v.id; }
  }
  if (hit) return hit;
  if (Math.hypot(ctx.map.nodes.x[node] - x, ctx.map.nodes.y[node] - y) * zoom <= 18) return 'clinic';
  return undefined;
}
