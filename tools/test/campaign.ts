// Запись перед изменением потока. Переснимать только при намеренной смене правил:
// bun tools/test/campaign.ts --write
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { type FlowVersion, recordedSetup } from '../../src/engine/schedule';
import { fingerprint } from '../../src/engine/core/hash';
import { review } from '../../src/engine/review';
import { advance, CURRENT_ADDRESS_RULES, type Logged, replay, shiftCtx, type AddressRules } from '../../src/engine/shift';
import { afterShift, decide, type Decision, lineupOf, newStation, reportOf } from '../../src/engine/station';
import { totals } from '../../src/engine/totals';
import { loadMap } from '../../src/map/load';
import type { Best } from '../../src/state/progress';
import { weeksOf, weekShifts } from '../../src/state/week';
import { weekEnd } from '../../src/state/weekEnd';
import { addEntry, entryOf, newWeekLog } from '../../src/state/weekLog';
import { BOTS, play } from '../sim/bots';
import { policyMoves } from '../sim/week';

export const fixture = join(import.meta.dir, 'fixtures/campaign-041.json');
export interface Recording {
  id: string; seed: number; log: Logged[]; t: number; moves: Decision[];
  state: string; review: string; fund: number; kits: string; station: string; journal: string;
}
export interface Campaign {
  flow: FlowVersion; addressRules: AddressRules;
  weeks: { id: string; runs: Recording[]; final: string }[];
}

export function campaign(source?: Campaign): Campaign {
  const addressRules = source?.addressRules ?? CURRENT_ADDRESS_RULES;
  const weeks = weeksOf().map((week, w) => {
    const shifts = weekShifts(DB, week.id);
    const map = loadMap(DB.cities[shifts[0].city].map);
    let station = newStation();
    let journal = newWeekLog(map.id, map.edges.a.length);
    const best: Record<string, Best> = {};
    const runs = shifts.map(({ id }, i) => {
      const base = shiftCtx(DB, MED, id, map);
      const setup = recordedSetup(base.setup, source?.flow ?? 6);
      const ctx = { ...base, setup, addressRules, legacyCalls: !!source && source.flow < 6, incidents: (!source || source.flow >= 3) && base.incidents };
      const lineup = lineupOf(station);
      const old = source?.weeks[w].runs[i];
      const seed = old?.seed ?? 101 + i;
      const { s, log } = old ? { s: replay(ctx, seed, old.log, lineup), log: old.log } : play(ctx, seed, BOTS.rules, lineup);
      if (old && old.t > s.t) advance(ctx, s, old.t - s.t);
      if (!s.over) throw new Error(id);
      const report = reportOf(ctx, s);
      const { emergency, inNorm, urgentMedian, accepted } = totals(ctx, s);
      best[id] = { emergency, inNorm, urgentMedian, accepted };
      station = afterShift(station, report);
      journal = addEntry(journal, map.id, map.edges.a.length, entryOf(ctx, s, report));
      const moves = old?.moves ?? policyMoves(station, shifts[i + 1]?.id ?? null, 'best');
      for (const move of moves) {
        const next = decide(station, move);
        if (typeof next === 'string') throw new Error(next);
        station = next;
      }
      return { id, seed, t: s.t, log, moves, state: fingerprint({ ...s, rev: 0 }), review: fingerprint(review(ctx, s)),
        fund: station.fund, kits: fingerprint(station.kits), station: fingerprint(station), journal: fingerprint(journal) };
    });
    return { id: week.id, runs, final: fingerprint(weekEnd(station, journal, best, DB, week.id)) };
  });
  return { flow: source?.flow ?? 6, addressRules, weeks };
}

export const currentFixture = join(import.meta.dir, 'fixtures/campaign-042.json');
export const cardsFixture = join(import.meta.dir, 'fixtures/campaign-044.json');
export const eventsFixture = join(import.meta.dir, 'fixtures/campaign-045.json');
export const paceFixture = join(import.meta.dir, 'fixtures/campaign-046.json');
export const clinicFixture = join(import.meta.dir, 'fixtures/campaign-047.json');
if (import.meta.main && process.argv.includes('--write')) writeFileSync(clinicFixture, JSON.stringify(campaign()) + '\n');
