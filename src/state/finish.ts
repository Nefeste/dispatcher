// Первой записью заменяем активную смену готовым итогом. В нём уже посчитаны все значения.
// После сбоя те же строки можно записать повторно, не начисляя деньги за смену второй раз.
import type { Shift, ShiftCtx } from '../engine/shift';
import { totals } from '../engine/totals';
import { LEVELS } from '../content/types';
import { better, prepareBest, readBest, type Best } from './progress';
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

function validBest(value: Best | undefined): value is Best {
  return !!value && [value.emergency, value.inNorm, value.accepted].every(n => Number.isSafeInteger(n) && n >= 0)
    && value.inNorm <= value.emergency && (value.urgentMedian === null || (Number.isFinite(value.urgentMedian) && value.urgentMedian >= 0));
}

/** Незавершённый итог содержит снимок всех рекордов. При восстановлении меняем только свою смену.
 * Например, в копии может оказаться старый итог зимней смены и более свежая бесплатная неделя. */
async function recoverBest(data: Finish): Promise<boolean> {
  if (data.progress === null) return true;
  const source = data.progress?.best;
  if (!source) return false;
  const best = await readBest();
  let found = false;
  for (const level of LEVELS) {
    const key = bestKey(data.setup, level);
    if (!Object.hasOwn(source, key)) continue;
    const result = source[key];
    if (!validBest(result)) return false;
    if (better(result, best[key] ?? null)) best[key] = result;
    found = true;
  }
  if (found) data.progress = { best };
  return found;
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
    if (slotForWeek(week) !== slot) continue;
    if (x.rows !== null) {
      const st = x.rows?.station;
      const log = x.rows?.log;
      if (!week || !Number.isFinite(st?.fund) || !Array.isArray(st?.done) || !st.done.includes(x.setup)
        || !Array.isArray(st.journal) || !Array.isArray(st.extra) || !st.kits || !Array.isArray(st.trained)
        || !Array.isArray(st.plus) || !Array.isArray(st.stock) || !Number.isInteger(st.decided)
        || typeof log?.map !== 'string' || !Number.isInteger(log.edges) || !Array.isArray(log.shifts)
        || !log.shifts.some(e => e?.shift === x.setup && typeof e.paths === 'string')) continue;
    }
    if (!await recoverBest(x)) continue;
    await commit(slot, x);
  }
}
