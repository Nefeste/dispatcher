// bun tools/sim/campaign.ts — обе недели через сессию и хранилище игры. Отдельный процесс,
// как в soak.ts. Продолжение считаем купленным, магазин и интерфейс проверяются отдельно.
import assert from 'node:assert/strict';
import type { Shift } from '../../src/engine/shift';
import type { Level } from '../../src/content/types';
import { memoryPhone } from '../test/phone';

const rows = memoryPhone();
const { DB } = await import('../../src/content/generated/db');
const { lineupOf } = await import('../../src/engine/station');
const { stableJson } = await import('../../src/engine/core/hash');
const { readCrashlog } = await import('../../src/state/crashlog');
const { readBest } = await import('../../src/state/progress');
const game = await import('../../src/state/session');
const { chooseWeekLevel, decideAndSave, lockWeekLevel, readStation, readWeekLog, resetWeek } = await import('../../src/state/station');
const { introNote } = await import('../../src/state/stationView');
const { expertUnlocked, weekOpen, weekRows, weeksOf } = await import('../../src/state/week');
const { weekEnd } = await import('../../src/state/weekEnd');
const { BOTS, botMove } = await import('./bots');
const { policyMoves } = await import('./week');

let commands = 0, resumed = 0, decisions = 0;
// Без ускорения браузера. На ×4 шаг в 250 мс даёт 24 игровые секунды даже без автопаузы.

// Номер перерисовки не сохраняется. В старом формате нет пустых списков складов и укладок.
function state(s: Shift) {
  return stableJson({ ...s, rev: 0, lineup: { plus: [], stock: [], ...s.lineup } });
}

async function play(week: string, id: string, level: Level, seed: number) {
  const st = await lockWeekLevel(week);
  assert.equal(st.level, level);
  game.startShift(id, seed, true, lineupOf(st), introNote(st, id), level);
  game.dismissIntro();
  game.setSpeed(4);
  let restored = false;
  for (let i = 0; i < 100_000; i++) {
    const x = game.session()!;
    if (x.s.over) break;
    if (!restored && x.log.length >= 5) {
      await game.leaveShift();
      game.closeShift();
      const y = await game.resumeShift(true, { setup: id, level });
      assert(y, id);
      assert.equal(y.speed, 0);
      assert.equal(y.autopause, level !== 'expert');
      assert.deepEqual(y.log, x.log);
      assert(state(y.s) === state(x.s), id + ' изменился при продолжении');
      restored = true;
      resumed++;
      game.setSpeed(4);
      continue;
    }
    const move = botMove(x.ctx, x.s, BOTS.rules);
    if (move) {
      const refusal = game.command(move);
      assert(!refusal, id + ' ' + refusal);
      commands++;
    } else {
      if (!x.speed) game.setSpeed(4);
      game.tick(250);
    }
  }
  const end = game.session()!;
  assert(restored && end.s.over && end.result, id);
  await end.result;
  game.closeShift();
  await game.flushed();
  assert(!rows.has(game.runSlot(id)), id);
}

const weeks = weeksOf();
assert.equal(weeks.length, 2);
assert(!expertUnlocked(await readBest()));
assert(!weekOpen(await readBest(), weeks[1].id));
for (const level of ['normal', 'calm', 'hard', 'expert'] as const) {
  for (const { id: week, shifts } of weeks) {
    assert(weekOpen(await readBest(), week));
    await resetWeek(week);
    assert.equal((await chooseWeekLevel(week, level)).level, level);
    for (const [index, id] of shifts.entries()) {
      const st = await readStation(week);
      const list = weekRows(await readBest(), DB, week, level, st.done);
      assert(list[index].open && !list[index].best, id);
      await play(week, id, level, 7001 + index);
      const done = shifts.slice(0, index + 1);
      const next = await readStation(week);
      assert.deepEqual(next.done, done);
      assert.deepEqual((await readWeekLog(week)).shifts.map(x => x.shift), done);
      if (level === 'expert') assert(!weekRows(await readBest(), DB, week, level, done)[index].open);
      for (const move of policyMoves(next, shifts[index + 1] ?? null, 'best')) {
        const result = await decideAndSave(move, week);
        assert(typeof result !== 'string', String(result));
        decisions++;
      }
    }
    const report = weekEnd(await readStation(week), await readWeekLog(week), await readBest(), DB, week);
    assert(report.complete && report.level === level && report.rows.every(r => r.best && r.played));
    console.log(level, week, report.rows.length, report.total);
  }
  assert.deepEqual((await readStation(weeks[0].id)).done, weeks[0].shifts);
}
assert.equal((await readCrashlog())?.length, 0);
console.log({ commands, resumed, decisions });
