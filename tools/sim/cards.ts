// Сравнение на одних и тех же сменах без улучшений станции. Исходы — один раз на больного.
import { shiftContext } from '../../src/state/session';
import { totals } from '../../src/engine/totals';
import { weeksOf } from '../../src/state/week';
import { BOTS, play } from './bots';

const count = Number(process.argv[2] ?? 10);
if (!Number.isSafeInteger(count) || count < 1) throw Error('count');
for (const week of weeksOf()) for (const id of week.shifts) {
  const ctx = shiftContext(id);
  if (process.argv[3] && process.argv[3] !== id) continue;
  for (const [mode, bot] of Object.entries({ rules: BOTS.rules, silent: BOTS.noQuestions, separate: { ...BOTS.rules, separate: true } })) {
    const r = { id, mode, count, emergency: 0, ok: 0, accepted: 0, service: 0, police: 0, road: 0, transfer: 0, witness: 0,
      linked: 0, extra: 0, extraMs: 0, onTime: 0, after: 0, longest: 0 };
    for (let seed = 1; seed <= count; seed++) {
      const { s } = play(ctx, seed, bot);
      const t = totals(ctx, s);
      r.emergency += t.emergency;
      r.ok += t.inNorm;
      r.accepted += t.accepted;
      r.after += Math.max(0, s.t - ctx.setup.length * 1000);
      if (5 * (s.cards ?? []).filter(k => k.source !== 'witness').length > s.n) throw Error('share');
      for (const k of s.cards ?? []) {
        if (k.phase !== 'done') throw Error(k.id);
        r[k.source]++;
        if (k.linked) r.linked++;
        if (k.error === 'extra') {
          r.extra++;
          r.extraMs += k.completed! - k.sent!;
        }
        if (k.source === 'transfer') {
          if (k.completed! <= k.due!) r.onTime++;
          r.longest = Math.max(r.longest, k.completed! - k.sent!);
        }
      }
    }
    console.log(JSON.stringify(r));
  }
}
