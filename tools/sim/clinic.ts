// bun tools/sim/clinic.ts shift.second-2 1 100 normal
// Сравнение 0.46.0 с текущей версией на одинаковых зёрнах, без закупок.
import { type Level, isLevel } from '../../src/content/types';
import { reviewCall } from '../../src/engine/review';
import { NORM_EMERGENCY } from '../../src/engine/rules';
import { totals } from '../../src/engine/totals';
import { shiftContext } from '../../src/state/session';
import { BOTS, play } from './bots';
import { percentile } from './pace';

export function clinicStats(id: string, start: number, count: number, level: Level, legacyCalls: boolean) {
  const base = shiftContext(id);
  const ctx = { ...base, setup: { ...base.setup, level }, legacyCalls };
  const before: number[] = [], visit: number[] = [], after: number[] = [], wait: number[] = [];
  let emergency = 0, inNorm = 0, served = 0, urgent = 0, missed = 0, unlucky = 0, died = 0;
  for (let seed = start; seed < start + count; seed++) {
    const { s } = play(ctx, seed, BOTS.rules);
    const t = totals(ctx, s);
    emergency += t.emergency;
    inNorm += t.inNorm;
    for (const c of s.calls) {
      const k = c.clinic;
      if (!k) continue;
      if (!k.back) { served++; continue; }
      if (k.back === 'urgent') { urgent++; continue; }
      if (c.arrivedAt === null) throw new Error(`${id} #${seed} ${c.id}`);
      const r = reviewCall(ctx, s, c);
      if (r.unlucky) unlucky++;
      if (r.mistakes.some(m => m.m.kind === 'missedQuestion')) missed++;
      if (r.outcome.died) died++;
      before.push(k.at - c.ringAt);
      visit.push(k.arrive - k.at);
      after.push(c.arrivedAt - k.arrive);
      wait.push(c.arrivedAt - c.ringAt);
    }
  }
  const minutes = (a: number[], p = 0.5) => {
    const ms = percentile(a, p);
    return ms === null ? null : Number((ms / 60000).toFixed(1));
  };
  return { id, level, start, count, legacyCalls, emergency, inNorm, served, urgent, returned: wait.length,
    late: wait.filter(t => t > NORM_EMERGENCY).length, missed, unlucky, died,
    before: minutes(before), visit: minutes(visit), after: minutes(after), wait: minutes(wait), p95: minutes(wait, 0.95) };
}

if (import.meta.main) {
  const [id = 'shift.second-2', start = '1', count = '100', level = 'normal'] = process.argv.slice(2);
  if (!isLevel(level) || ![start, count].every(n => Number.isSafeInteger(+n) && +n > 0)) throw new Error('Проверьте уровень, первое зерно и число смен');
  for (const old of [true, false]) console.log(JSON.stringify(clinicStats(id, +start, +count, level, old)));
}
