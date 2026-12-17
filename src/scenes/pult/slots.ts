// Знаки бригад на карте пульта (часть П3) — чистая функция, без React: где поставить знак рядом с соседями.
import type { Crew } from '../../engine/crews';

import { SLOT_X } from '../../state/dispatchView';

const MOVING_Y = -18;

/** Сдвиг знаков бригад, что стоят в одном узле: рядом над ним, а не друг на друге. У едущих над точкой маршрута остаётся место под указатель. */
export function slots(crews: readonly Crew[]): [number, number][] {
  const groups = new Map<number, number[]>();
  crews.forEach((c, i) => {
    if (c.route) return;
    groups.set(c.at, [...(groups.get(c.at) ?? []), i]);
  });
  const out: [number, number][] = crews.map(() => [0, MOVING_Y]);
  for (const ids of groups.values()) {
    ids.forEach((i, k) => {
      out[i] = [(k - (ids.length - 1) / 2) * SLOT_X, crews[i].state === 'scene' ? -32 : -26];
    });
  }
  return out;
}
