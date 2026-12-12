import { expect, test } from 'bun:test';
import { activeEvent, detour, hospitalsAt, MOLITOVSKY } from '../../src/engine/events';
import { arrival, pointAt, routeOf } from '../../src/engine/road/pos';
import { FAR, search } from '../../src/engine/road/route';
import { advance, apply, newShift, nextEvent, replay, timesAt } from '../../src/engine/shift';
import { eventView } from '../../src/state/eventView';
import { pultView } from '../../src/state/pultView';
import { shiftContext } from '../../src/state/session';
import { BOTS, play } from '../sim/bots';

const bridge = shiftContext('shift.week-6');
const winter = shiftContext('shift.second-7');
const start = bridge.setup.event!.from * 1000, end = bridge.setup.event!.until * 1000;
const open = timesAt(bridge, start - 1), closed = timesAt(bridge, start);

test('мост закрыт в обоих направлениях точно по расписанию, из каждого тупика есть выезд', () => {
  expect(activeEvent(bridge.setup, start - 1)).toBeUndefined();
  expect(activeEvent(bridge.setup, end - 1)?.kind).toBe('bridge');
  expect(activeEvent(bridge.setup, end)).toBeUndefined();
  for (const edge of MOLITOVSKY) {
    expect(open[edge]).toBeLessThan(FAR);
    expect(closed[edge]).toBe(FAR);
    expect(timesAt(bridge, end)[edge]).toBeLessThan(FAR);
  }
  const old = { ...bridge, setup: { ...bridge.setup, event: undefined } };
  expect(timesAt(old, start)).toBe(timesAt(bridge, end));
  expect(timesAt(bridge, start + 100)).toBe(closed);
  for (const reverse of [false, true]) {
    const tree = search(bridge.road, closed, 0, reverse);
    expect(tree.dist.includes(FAR)).toBe(false);
    expect(MOLITOVSKY.some(edge => tree.via.includes(edge))).toBe(false);
  }
  expect(eventView(bridge, start)?.active).toBe(true);
  expect(eventView(bridge, end)?.ended).toBe(true);
  expect(eventView(bridge, end + 300000)?.current).toBe('');
});

test('перекрытие посреди пути сохраняет положение, меняет след, время и дорогу за перекрёстком', () => {
  const s = newShift(bridge, 9);
  const crew = s.crews[0];
  const route = routeOf(bridge.road, open, 210, 214, start - 1000)!;
  expect(route.edges.includes(2232)).toBe(true);
  s.t = start - 1;
  s.nextRing = FAR;
  s.crews[0] = { ...crew, state: 'back', at: 214, route };
  s.trail.push({ crew: crew.id, state: 'back', edges: [...route.edges], nodes: [...route.nodes] });
  expect(nextEvent(bridge, s)).toBe(start);
  advance(bridge, s, 1);
  const changed = s.crews[0].route!;
  expect(pointAt(bridge.map, changed, start)).toEqual(pointAt(bridge.map, route, start));
  expect(changed.nodes.at(-1)).toBe(214);
  expect(changed.edges.includes(2232)).toBe(false);
  expect(arrival(changed)).toBeGreaterThan(arrival(route));
  expect(s.trail[0].edges).toEqual([...changed.edges]);
  expect(arrival(changed) - start + 1000).toBe(route.at[1] + search(bridge.road, closed, 214, true).dist[route.nodes[1]]);
});

test('начатый проезд по мосту заканчивается, въехать в момент закрытия уже нельзя', () => {
  const r = routeOf(bridge.road, open, 126, 7, start)!;
  expect(detour(bridge.road, closed, r, start).edges.includes(2232)).toBe(false);
  expect(detour(bridge.road, closed, r, start + 1)).toBe(r);
});

test('закрытие профиля сохраняет остальные отделения, а полное закрытие исключает больницу', () => {
  const ctx = shiftContext('shift.second-4'), time = ctx.setup.event!.from * 1000;
  expect(hospitalsAt(ctx, time, 'infect').map(h => h.id)).not.toContain('hosp.72');
  const trauma = hospitalsAt(ctx, time, 'trauma').find(h => h.id === 'hosp.72')!;
  expect(trauma.profiles).toContain('trauma');
  expect(trauma.profiles).not.toContain('infect');
  expect(hospitalsAt(ctx, ctx.setup.event!.until * 1000, 'infect')).toBe(ctx.city.hospitals);
  expect(hospitalsAt(winter, winter.setup.event!.from * 1000).map(h => h.id)).toEqual(['hosp.71', 'hosp.72']);
  expect(hospitalsAt(winter, winter.setup.event!.until * 1000)).toHaveLength(3);
});

test('условия меняются при открытом докладе до автоответа, старое назначение в пути сохраняется', () => {
  const { log } = play(winter, 1, BOTS.rules);
  const at = log.findIndex(x => x.cmd.c === 'hospital');
  const cmd = log[at].cmd;
  if (cmd.c !== 'hospital') throw Error('report');
  const s = replay(winter, 1, log.slice(0, at));
  advance(winter, s, log[at].t - s.t);
  const call = s.calls.find(c => c.id === cmd.call)!;
  const from = Math.floor(s.t / 1000) + 1;
  const ctx = { ...winter, setup: { ...winter.setup, event: { kind: 'hospital' as const, from, until: from + 240, hospital: cmd.hospital } } };
  const committed = structuredClone(s);
  expect(apply(ctx, committed, cmd)).toBeNull();
  advance(ctx, committed, 1000);
  expect(committed.calls.find(c => c.id === cmd.call)?.hospital).toBe(cmd.hospital);
  expect(call.suggested).toBe(cmd.hospital);
  advance(ctx, s, 1000);
  expect(call.suggested).not.toBe(cmd.hospital);
  expect(pultView(ctx, s).report?.hospitals.map(h => h.id)).not.toContain(cmd.hospital);
  expect(apply(ctx, s, cmd)).toBe('unknown');
  const next = call.suggested;
  advance(ctx, s, 120000);
  expect(call.hospital).toBe(next);
});

test('после перезапуска обе границы и следы бригад воспроизводятся без лишних команд', () => {
  for (const ctx of [bridge, winter, shiftContext('shift.second-4')]) {
    const { s, log } = play(ctx, 3, BOTS.rules);
    const restored = replay(ctx, 3, log);
    advance(ctx, restored, s.t - restored.t);
    expect(restored.over).toBe(true);
    expect(restored.trail).toEqual(s.trail);
    expect(restored.calls).toEqual(s.calls);
    for (const k of s.cards ?? []) if (k.source === 'transfer' && activeEvent(ctx.setup, k.at)?.kind === 'hospital') {
      expect(hospitalsAt(ctx, k.at).some(h => h.id === k.to)).toBe(true);
    }
  }
}, 30000);
