// Две недели в одном хранилище (путь к 1.0, В2а; tools/test/weeks.test.ts): у каждой недели своя станция и свой журнал.
// Свой процесс: хранилище в памяти (phone.ts), модули игры держат станцию в себе.
import { memoryPhone, settle } from './phone';

const rows = memoryPhone();
const { DB } = await import('../../src/content/generated/db');
const { MED } = await import('../../src/content/generated/med');
const { shiftCtx } = await import('../../src/engine/shift');
const { lineupOf } = await import('../../src/engine/station');
const { loadMap } = await import('../../src/map/load');
const { keysOf, readStation, readWeekLog, recordShiftOnce, resetWeek } = await import('../../src/state/station');
const { weekShifts } = await import('../../src/state/week');
const { BOTS, play } = await import('../sim/bots');

const first = weekShifts();
const map = loadMap(DB.cities[first[0].city].map);
const second = weekShifts(DB, 'week.second');
const newMap = loadMap(DB.cities[second[0].city].map);

// первая неделя — смена 1; вторая — смены 1 и 2
const a = shiftCtx(DB, MED, first[0].id, map);
await recordShiftOnce(a, play(a, 11, BOTS.rules).s);
const b1 = shiftCtx(DB, MED, second[0].id, newMap);
await recordShiftOnce(b1, play(b1, 21, BOTS.rules, lineupOf(await readStation('week.second'))).s);
const b2 = shiftCtx(DB, MED, second[1].id, newMap);
await recordShiftOnce(b2, play(b2, 22, BOTS.rules, lineupOf(await readStation('week.second'))).s);
await settle();

const view = async (week: string) => {
  const st = await readStation(week);
  const log = await readWeekLog(week);
  return { done: st.done, fund: st.fund, log: log.shifts.map(e => e.shift) };
};
const before = { first: await view('week.first'), second: await view('week.second') };
await resetWeek('week.second');
await settle();
const after = { first: await view('week.first'), second: await view('week.second') };

console.log(JSON.stringify({
  keys: { first: keysOf('week.first'), second: keysOf('week.second') },
  rows: [...rows.keys()].sort(),
  before, after,
}));
process.exit(0);
