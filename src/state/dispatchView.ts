// Один путь для предварительного просмотра. Время и точка отправки те же, что у команды send.
import { free, nodeNow } from '../engine/crews';
import { routeOf, type Route } from '../engine/road/pos';
import { callOf, crewOf, knownCallNode, timesAt, type Shift, type ShiftCtx } from '../engine/shift';
import type { MapData } from '../map/format';

/** Табличка бригады на карте занимает 40 точек, ещё четыре — зазор. */
export const SLOT_X = 44;

export interface Frame { key: string; parked: number; originX: number; approximate: boolean; x: number; y: number; width: number; height: number }
export interface Preview { call: string; crew: string; route: Route; frame: Frame }

/** В повороте путь может выходить далеко за пределы прямоугольника между концами. */
function frameOf(m: MapData, r: Route, key: string, approximate: boolean, parked: number): Frame {
  const { starts, pts } = m.edges.shape;
  let left = m.nodes.x[r.nodes[0]], right = left, top = m.nodes.y[r.nodes[0]], bottom = top;
  for (const e of r.edges) for (let i = starts[e]; i < starts[e + 1]; i++) {
    const x = pts[2 * i], y = pts[2 * i + 1];
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { key, parked, originX: m.nodes.x[r.nodes[0]], approximate, x: (left + right) / 2, y: (top + bottom) / 2, width: right - left, height: bottom - top };
}

// Один кэш на открытый пульт. Повторное построение при смене узла, дорожного режима или назначения.
export function previewForDesk() {
  let last: { times: Uint32Array; from: number; to: number; view: Preview } | undefined;
  return (ctx: ShiftCtx, s: Shift, call: string, crew: string): Preview | undefined => {
    const c = callOf(s, call), car = crewOf(s, crew);
    if (!c || c.state !== 'wait' || !car || !free(car)) return;
    const to = knownCallNode(c);
    const approximate = c.addr?.approxNode !== undefined;
    if (to === null) return;
    const times = timesAt(ctx, s.t);
    const from = nodeNow(car, s.t);
    const parked = car.route ? 0 : s.crews.filter(v => !v.route && v.at === from).length;
    if (last && last.view.frame.parked === parked && last.times === times && last.from === from && last.to === to &&
      last.view.frame.approximate === approximate && last.view.crew === crew && last.view.call === call) return last.view;
    const route = routeOf(ctx.road, times, from, to, s.t);
    if (!route) return;
    const view = { call, crew, route, frame: frameOf(ctx.map, route, call + '/' + crew, approximate, parked) };
    last = { times, from, to, view };
    return view;
  };
}

/** Поля под номер вызова сверху и подпись OpenStreetMap снизу. */
export function frameCamera(frame: Frame, width: number, height: number, fit: number, map: Pick<MapData, 'width' | 'height'>) {
  // В небольшом окне сохраняем 48 точек над номером и 38 под концом пути.
  // Под ориентиром нужна ещё строка для улицы над подписью OSM.
  const top = height < 250 ? 48 : 59;
  const bottom = frame.approximate ? 66 : height < 250 ? 38 : 47;
  // В гараже могут появиться дополнительные бригады. Резервируем полряда со стороны выезда.
  const garage = Math.min(width / 2, Math.max(62, frame.parked * SLOT_X / 2 + 2));
  const z = Math.min(fit * 5, Math.max(1, width - garage - 62) / Math.max(1, frame.width),
    Math.max(1, height - top - bottom) / Math.max(1, frame.height));
  // Прижать к краю района, только если путь и обе метки остаются видны.
  function axis(view: number, size: number, middle: number, span: number, pad: number, bias: number) {
    const room = view - size * z;
    const ideal = view / 2 + bias - middle * z;
    const bounded = room < 0 ? Math.min(0, Math.max(room, ideal)) : room / 2;
    const slack = Math.max(0, (view - span * z) / 2 - pad);
    return Math.max(ideal - slack, Math.min(ideal + slack, bounded));
  }
  // У подстанции может стоять ряд машин. Поле для него нужно только со стороны выезда.
  const pad = frame.approximate ? 62 : 26;
  const x = axis(width, map.width, frame.x, frame.width, pad, 0);
  const origin = frame.originX * z;
  return {
    x: Math.max(garage - origin, Math.min(width - garage - origin, x)),
    y: axis(height, map.height, frame.y, frame.height, (top + bottom) / 2, (top - bottom) / 2),
    z,
  };
}
