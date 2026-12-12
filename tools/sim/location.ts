// Парный опыт. Один и тот же опрос о больном и состав бригад, меняется только уточнение места.
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { shiftCtx } from '../../src/engine/shift';
import { totals } from '../../src/engine/totals';
import { loadMap } from '../../src/map/load';
import { weeksOf } from '../../src/state/week';
import { BOTS, play } from './bots';
import { percentile } from './pace';

const count = Number(process.argv[2] ?? 20);
if (!Number.isSafeInteger(count) || count <= 0) throw Error('count');
for (const week of weeksOf()) {
  for (const firstAddress of [false, true]) {
    const bot = { ...BOTS.rules, firstAddress, preciseAddress: !firstAddress };
    let accepted = 0, searched = 0, asked = 0, onTime = 0, emergency = 0;
    const conversations: number[] = [];
    let localMs = 0, radioMs = 0, local = 0, radio = 0;
    for (const id of week.shifts) {
      const ctx = shiftCtx(DB, MED, id, loadMap(DB.cities[DB.shifts[id].city].map));
      for (let seed = 1; seed <= count; seed++) {
        const { s } = play(ctx, seed, bot);
        const result = totals(ctx, s);
        accepted += result.accepted;
        emergency += result.emergency;
        onTime += result.inNorm;
        for (const call of s.calls) {
          if (call.addressSearchAt !== undefined) {
            searched++;
            // До встречи с больным, включая доезд от первоначально указанной точки.
            if (call.arrivedAt !== null) {
              const loss = call.arrivedAt - call.addressSearchAt;
              if (call.snag?.kind === 'address') { radioMs += loss; radio++; }
              else { localMs += loss; local++; }
            }
          }
          if (call.snag?.kind === 'address') asked++;
          const choice = call.decisions[0];
          if (choice && call.answeredAt !== null) conversations.push(choice.t - call.answeredAt);
        }
      }
    }
    console.log(JSON.stringify({ week: week.id, firstAddress, count, accepted, searched, asked, onTime, emergency,
      local, localMs, radio, radioMs, medianToFormMs: percentile(conversations, 0.5) }));
  }
}
