// Первой записью заменяем активную смену готовым итогом. В нём уже посчитаны все значения.
// После сбоя те же строки можно записать повторно, не начисляя деньги за смену второй раз.
import type { Shift, ShiftCtx } from '../engine/shift';
import { totals } from '../engine/totals';
import { prepareBest } from './progress';
import { keysOf, slotForWeek, stationResult } from './station';
import { KEYS, readGame, writeGame } from './storage';
import { bestKey, weekOfShift } from './week';
import { setupOf } from './free';

type Slot = typeof KEYS.current | typeof KEYS.continuation;
interface Finish {
  finish: 1;
  setup: string;
  seed: number;
  progress: Awaited<ReturnType<typeof prepareBest>>['progress'];
  rows: Awaited<ReturnType<typeof stationResult>>;
}

async function commit(slot: Slot, data: Finish) {
  const week = weekOfShift(data.setup);
  if (data.progress) await writeGame(KEYS.progress, JSON.stringify(data.progress));
  if (data.rows && week) {
    const keys = keysOf(week);
    await writeGame(keys.station, JSON.stringify(data.rows.station));
    await writeGame(keys.log, JSON.stringify(data.rows.log));
  }
  await writeGame(slot, null);
}

export async function finishShift(ctx: ShiftCtx, s: Shift) {
  const { id: setup, level, week } = ctx.setup;
  const slot = slotForWeek(week?.of ?? null);
  const { before, isBest, progress } = await prepareBest(bestKey(setup, level), totals(ctx, s));
  const data: Finish = { finish: 1, setup, seed: s.seed, progress, rows: await stationResult(ctx, s) };
  await writeGame(slot, JSON.stringify(data));
  await commit(slot, data);
  return { before, isBest };
}

/** До показа меню. Обычный журнал команд и неизвестный формат не трогаем. */
export async function recoverResults() {
  for (const slot of [KEYS.current, KEYS.continuation] as const) {
    const raw = await readGame(slot);
    if (!raw) continue;
    let x: Finish;
    try { x = JSON.parse(raw); } catch { continue; }
    if (x?.finish !== 1 || !Number.isInteger(x.seed) || typeof x.setup !== 'string' || !setupOf(x.setup)) continue;
    const week = weekOfShift(x.setup);
    if (slotForWeek(week) !== slot || (x.progress !== null && !x.progress?.best)) continue;
    if (x.rows !== null && (!week || !Array.isArray(x.rows?.station?.done) || !x.rows.station.done.includes(x.setup) ||
      !Array.isArray(x.rows?.log?.shifts) || !x.rows.log.shifts.some(e => e?.shift === x.setup))) continue;
    await commit(slot, x);
  }
}
