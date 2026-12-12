// Поток меняется только для новых смен. Старые команды привязаны к исходным часам и интервалам.
import type { ShiftSetup } from '../content/types';

export type FlowVersion = 1 | 2 | 3 | 4 | 5 | 6;

export function recordedSetup(base: ShiftSetup, flow?: FlowVersion): ShiftSetup {
  if (flow === 6 || flow === 5) return base;
  const setup = flow === 4 ? base : { ...base, event: undefined };
  if (base.id === 'shift.week-2') return { ...setup, flowPct: 95 };
  if (base.id === 'shift.second-2') return { ...setup, start: 25200 };
  return setup;
}

/** При следующем сохранении продолженной старой смены её расписание остаётся прежним. */
export function revisedSchedule(setup: ShiftSetup): boolean {
  return (setup.id === 'shift.week-2' && setup.flowPct !== 95) ||
    (setup.id === 'shift.second-2' && setup.start !== 25200);
}
