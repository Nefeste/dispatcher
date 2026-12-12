import { useEffect, useRef } from 'react';
import type { Shift, ShiftCtx } from '../../engine/shift';
import { clinicLife, doctorPoint, type Visit } from '../../state/clinicLife';
import { useLessMotion } from '../../ui/motion';

// В кадре пульта и замера читаем последний подготовленный список. Поисков пути в кадре нет.
export function useVisits(ctx?: ShiftCtx, s?: Shift) {
  const less = useLessMotion();
  const visits = ctx && s ? clinicLife(ctx, s) : [];
  const frame = useRef({ visits, less });
  useEffect(() => { frame.current = { visits, less }; });
  return { visits, less, frame };
}

export function appendVisits(pos: number[], ctx: ShiftCtx, s: Shift, display: { visits: Visit[]; less: boolean }) {
  for (const visit of display.visits) {
    const point = doctorPoint(ctx.map, visit, s.t, display.less);
    // Скрытый знак за пределами карты сохраняет индекс остальных врачей.
    pos.push(point?.[0] ?? -100000, point?.[1] ?? -100000);
  }
  return pos;
}
