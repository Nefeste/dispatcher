import { describe, expect, test } from 'bun:test';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { DEFAULT_LEVEL, LEVELS, showsHints } from '../../src/content/types';
import { newShift, shiftCtx } from '../../src/engine/shift';
import { afterShift, newStation, reportOf } from '../../src/engine/station';
import { loadMap } from '../../src/map/load';
import { bestKey, expertUnlocked, firstWeek, weekRows, weekShifts } from '../../src/state/week';
import { BOTS, play } from '../sim/bots';

const week = weekShifts();
const map = loadMap(DB.cities[week[0].city].map);
const best = { emergency: 3, inNorm: 2, urgentMedian: null, accepted: 5 };

describe('сложность', () => {
  test('четыре записи, прежние числа «Обычно», подсказки на первых двух уровнях', () => {
    expect(Object.keys(DB.levels)).toEqual([...LEVELS]);
    expect(DB.levels.normal).toEqual({ flow: 100, severe: 100, snags: 100, fatal: 100, complaint: 15000, inquiry: 50000, lateMinute: 0 });
    expect(LEVELS.map(showsHints)).toEqual([true, true, false, false]);
    expect(showsHints()).toBe(true);
    const old = shiftCtx(DB, MED, week[0].id, map);
    const normal = shiftCtx(DB, MED, week[0].id, map, DEFAULT_LEVEL);
    expect(newShift(old, 11)).toEqual(newShift(normal, 11));
    expect(play(old, 11, BOTS.rules).log).toEqual(play(normal, 11, BOTS.rules).log);
  });

  test('«Эксперт» открывается после целой недели на одном уровне и принимает каждую смену один раз', () => {
    const first = firstWeek();
    const split = Object.fromEntries(week.map((s, i) => [bestKey(s.id, i ? 'calm' : DEFAULT_LEVEL), best]));
    expect(expertUnlocked(split)).toBe(false);
    const calm = Object.fromEntries(week.map(s => [bestKey(s.id, 'calm'), best]));
    expect(expertUnlocked(calm)).toBe(true);
    expect(weekRows(calm)[0].best).toBeNull();
    expect(weekRows(calm, DB, first, 'calm')[0].best).toEqual(best);
    const done = [week[0].id];
    const bestExpert = { ...calm, [bestKey(week[0].id, 'expert')]: best };
    const rows = (played: string[]) => weekRows(bestExpert, DB, first, 'expert', played);
    expect(rows(done).slice(0, 3).map(r => r.open)).toEqual([false, true, false]);
    expect(rows([]).slice(0, 3).map(r => r.open)).toEqual([true, false, false]);
  });

  test('станция учитывает штраф уровня и принимает только итоги на своей сложности', () => {
    const ctx = shiftCtx(DB, MED, week[0].id, map, 'expert');
    const { s } = play(ctx, 11, BOTS.noQuestions);
    const report = reportOf(ctx, s);
    expect(report.level).toBe('expert');
    expect(report.penalties?.complaint).toBe(DB.levels.expert.complaint);
    expect(report.penalties?.inquiry).toBe(DB.levels.expert.inquiry);
    const expert = afterShift({ ...newStation(), level: 'expert', started: true }, {
      ...report, inquiries: [1], penalties: { ...DB.levels.expert, late: 2000 },
    });
    expect(expert.journal.some(e => e.kind === 'late' && e.amount === -2000)).toBe(true);
    expect(expert.journal.some(e => e.kind === 'inquiry' && e.amount === -100000)).toBe(true);
    expect(afterShift(expert, report)).toBe(expert);
    expect(afterShift(expert, { ...report, shift: week[1].id, level: 'calm' })).toBe(expert);
  });
});
