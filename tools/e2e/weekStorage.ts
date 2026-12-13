import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { shiftCtx } from '../../src/engine/shift';
import { afterShift, decide, lineupOf, newStation, reportOf } from '../../src/engine/station';
import { keysOf } from '../../src/state/station';
import { KEYS } from '../../src/state/storage';
import { firstWeek, weekShifts } from '../../src/state/week';
import { addEntry, entryOf, newWeekLog } from '../../src/state/weekLog';
import { BOTS, play } from '../sim/bots';
import { policyMoves } from '../sim/week';
import { loadMap } from '../../src/map/load';

/** Неделя «виртуального диспетчера» «по правилам» с лучшими решениями станции — строками хранилища телефона после
 *  каждой смены: станция, журнал недели, лучшие итоги (срез, С8). Сценарий сам играет первую смену; остальные шесть — за
 *  него движок: те же функции, что у телефона, поэтому строки — те, что телефон записал бы сам. */
export function weekStorage(id = firstWeek(), prior: Record<string, string> = {}): Record<string, string>[] {
  const map = loadMap(DB.cities[DB.weeks[id].city].map);
  const keys = keysOf(id);
  let st = newStation();
  let log = newWeekLog(map.id, map.edges.a.length);
  const best: Record<string, { emergency: number; inNorm: number; urgentMedian: number | null; accepted: number }> = JSON.parse(prior[KEYS.progress] ?? '{}').best ?? {};
  const week = weekShifts(DB, id);
  return week.map((sh, i) => {
    const ctx = shiftCtx(DB, MED, sh.id, map);
    const { s } = play(ctx, 900 + i, BOTS.rules, lineupOf(st));
    const rep = reportOf(ctx, s);
    st = afterShift(st, rep);
    log = addEntry(log, map.id, map.edges.a.length, entryOf(ctx, s, rep));
    best[sh.id] = { emergency: rep.emergency, inNorm: rep.inNorm, urgentMedian: null, accepted: s.calls.length };
    for (const d of policyMoves(st, week[i + 1]?.id ?? null, 'best')) {
      const y = decide(st, d);
      if (typeof y !== 'string') st = y;
    }
    return { ...prior, [keys.station]: JSON.stringify(st), [keys.log]: JSON.stringify(log), [KEYS.progress]: JSON.stringify({ best: { ...best } }) };
  });
}
