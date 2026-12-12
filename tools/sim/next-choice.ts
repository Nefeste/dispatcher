// Сравнение перехода с обычным ходом часов, в том числе на копии «Эксперта».
import { strict as assert } from 'node:assert';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import type { Level } from '../../src/content/types';
import { fingerprint } from '../../src/engine/core/hash';
import { FAR } from '../../src/engine/road/route';
import { advance, apply, type Logged, newShift, nextEvent, shiftCtx } from '../../src/engine/shift';
import { review } from '../../src/engine/review';
import { loadMap } from '../../src/map/load';
import { weeksOf } from '../../src/state/week';
import { BOTS, botMove, play } from './bots';
import { hasChoice, untilChoice } from '../../src/engine/nextChoice';

export function compare(id: string, level: Level, seed: number) {
  const ctx = shiftCtx(DB, MED, id, loadMap(DB.cities[DB.shifts[id].city].map), level);
  const source = play(ctx, seed, BOTS.rules);
  const s = newShift(ctx, seed);
  const log: Logged[] = [];
  let steps = 0, reports = 0, ms = 0;
  for (let i = 0; i < 20000 && !s.over; i++) {
    const cmd = botMove(ctx, s, BOTS.rules);
    const t = s.t;
    if (cmd) {
      log.push({ t, cmd });
      assert.equal(apply(ctx, s, cmd), null);
    } else if (t >= ctx.setup.length * 1000 && !hasChoice(s)) {
      untilChoice(ctx, s);
      steps++;
      ms += s.t - t;
      if (s.calls.some(c => c.state === 'report')) reports++;
    } else {
      const next = nextEvent(ctx, s);
      advance(ctx, s, next === FAR ? 60_000 : Math.max(1, next - s.t));
    }
  }
  assert(s.over);
  assert.deepEqual(log, source.log);
  assert.equal(fingerprint({ ...s, rev: 0 }), fingerprint({ ...source.s, rev: 0 }));
  assert.equal(fingerprint(review(ctx, s)), fingerprint(review(ctx, source.s)));
  return { steps, reports, ms };
}

if (import.meta.main) {
  for (const level of ['normal', 'expert'] as const) {
    let steps = 0, reports = 0, ms = 0;
    for (const { shifts } of weeksOf()) for (const shift of shifts) {
      const r = compare(shift, level, 1);
      steps += r.steps;
      reports += r.reports;
      ms += r.ms;
    }
    console.log({ level, steps, reports, ms });
  }
}
