import { advance, apply, crewOptions, newShift, nextEvent, type Command, type Logged } from '../../src/engine/shift';
import { strict as assert } from 'node:assert';
import { SAVE_V, shiftContext } from '../../src/state/session';
import { frameCamera, previewForDesk } from '../../src/state/dispatchView';
import { crewNo } from '../../src/state/callView';
import { crewPoint } from '../../src/state/crewView';
import { slots } from '../../src/scenes/pult/slots';
import { fitOf } from '../../src/ui/map/scale';

// Тот же разговор до назначения. Снимок предыдущей версии воспроизводится с flow 5.
export function waiting(setup: string, seed: number, before = false) {
  const ctx = { ...shiftContext(setup), legacyCalls: before };
  const s = newShift(ctx, seed);
  const log: Logged[] = [];
  const run = (cmd: Command) => {
    log.push({ t: s.t, cmd });
    assert.equal(apply(ctx, s, cmd), null);
  };
  advance(ctx, s, nextEvent(ctx, s));
  run({ c: 'answer' });
  const call = s.open!;
  const c = s.calls.find(v => v.id === call)!;
  if (c.addressPending) run({ c: 'ask', q: 'q.address' });
  run({ c: 'form', form: 'emergency' });
  run({ c: 'hold', call });
  return { data: JSON.stringify({ v: SAVE_V, seed, setup, flow: before ? 5 : 6, t: s.t, log }),
    count: crewOptions(ctx, s, call).length,
    position: (car: number, width: number, height: number) => {
      const first = crewOptions(ctx, s, call)[0].crew;
      const view = previewForDesk()(ctx, s, call, first)!;
      const cam = frameCamera(view.frame, width, height, fitOf(ctx.map, width, height), ctx.map);
      const i = s.crews.findIndex(c => crewNo(c.id) === car);
      const [x, y] = crewPoint(ctx, s, i), [dx, dy] = slots(s.crews)[i];
      return { x: x * cam.z + cam.x + dx, y: y * cam.z + cam.y + dy };
    } };
}
