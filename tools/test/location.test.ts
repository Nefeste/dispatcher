import { expect, test } from 'bun:test';
import { addressReply } from '../../src/engine/location';
import { advance, apply, knownCallNode, newShift, nextEvent, replay, type Logged } from '../../src/engine/shift';
import { arrival } from '../../src/engine/road/pos';
import { callView } from '../../src/state/callView';
import { reviewView } from '../../src/state/reviewView';
import { shiftContext } from '../../src/state/session';
import { T } from '../../src/i18n';
import { checkCity, landKind } from '../city/validate';
import { districtAt, districtHit, labelsFor, town } from '../../src/map/districts';
import { loadMap } from '../../src/map/load';
import { hasChoice, canSkip, untilChoice } from '../../src/engine/nextChoice';
import { BOTS, play } from '../sim/bots';

const ctx = shiftContext('shift.week-2');
function answered(seed: number) {
  const s = newShift(ctx, seed);
  advance(ctx, s, nextEvent(ctx, s));
  expect(apply(ctx, s, { c: 'answer' })).toBeNull();
  expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
  return { s, call: s.calls[0] };
}

test('по 10 000 исходов вопроса дома и на улице', () => {
  for (const place of ['home', 'street'] as const) {
    const counts: Record<string, number> = {};
    for (let i = 0; i < 10000; i++) {
      const result = addressReply(place, i);
      counts[result] = (counts[result] ?? 0) + 1;
    }
    expect(counts).toEqual(place === 'home'
      ? { opening: 2500, house: 5000, unknown: 800, hesitates: 1000, mistaken: 400, confident: 300 }
      : { opening: 500, house: 1500, unknown: 1500, hesitates: 500, mistaken: 300, confident: 200, street: 2500, landmark: 3000 });
  }
});

test('неточный номер можно проверить, прежние слова остаются в разговоре', () => {
  for (const seed of [18, 56]) {
    const { s, call } = answered(seed);
    expect(T.call.address(call.addr!)).toEndWith('?');
    expect(knownCallNode(call) === call.node).toBe(seed === 18);
    const t = s.t;
    apply(ctx, s, { c: 'ask', q: 'q.address' });
    expect(s.t - t).toBe(10000);
    expect(knownCallNode(call)).toBe(call.node);
    expect(call.addr?.uncertain).toBeUndefined();
    expect(callView(ctx, s, call.id)!.answers.map(a => a.unsure)).toEqual([true, false]);
  }
});

test('в гостях или впервые на улице — уточнить сейчас или дождаться звонка', () => {
  for (const seed of [8, 43]) {
    const { s, call } = answered(seed);
    expect(knownCallNode(call)).toBeNull();
    expect(callView(ctx, s, call.id)?.district).toBeUndefined();
    const t = s.t;
    apply(ctx, s, { c: 'ask', q: 'q.address' });
    expect(s.t - t).toBe(40000);
    expect(knownCallNode(call)).toBe(call.node);
    const { s: w, call: c } = answered(seed);
    apply(ctx, w, { c: 'form', form: 'emergency' });
    expect(apply(ctx, w, { c: 'send', call: c.id, crew: w.crews[0].id })).toBe('noAddress');
    apply(ctx, w, { c: 'hold', call: c.id });
    expect(c.repeatAt! - w.t).toBeGreaterThanOrEqual(180000);
    expect(c.repeatAt! - w.t).toBeLessThanOrEqual(480000);
    advance(ctx, w, c.repeatAt! - w.t);
    expect(knownCallNode(c)).toBeNull();
    apply(ctx, w, { c: 'answer', ring: w.rings.find(r => r.call === c.id)!.id });
    expect(callView(ctx, w, c.id)!.said).toContain(c.addr!.house);
    expect(knownCallNode(c)).toBe(c.node);
  }
});

test('маршрут ведёт по услышанному адресу, уверенная ошибка звонящего не вменяется игроку', () => {
  for (const [seed, form] of [[56, 'emergency'], [63, 'emergency'], [56, 'urgent'], [17, 'emergency'], [80, 'emergency']] as const) {
    const { s, call } = answered(seed);
    const point = knownCallNode(call)!;
    expect(point).not.toBe(call.node);
    apply(ctx, s, { c: 'form', form });
    const crew = callView(ctx, s, call.id)!.options[0].crew;
    expect(apply(ctx, s, { c: 'send', call: call.id, crew })).toBeNull();
    const route = s.crews.find(c => c.id === crew)!.route!;
    expect(route.nodes.at(-1)).toBe(point);
    advance(ctx, s, arrival(route) - s.t);
    expect(apply(ctx, s, { c: 'snag', call: call.id, act: 'phone' })).toBeNull();
    advance(ctx, s, 600000);
    const d = reviewView(ctx, s).detail(call.id)!;
    expect(d.mistakenHouse).toBe(seed === 63);
    const m = d.mistakes.find(e => e.m.kind === 'address');
    if (form === 'urgent' || seed === 63 || seed === 17) expect(m).toBeUndefined();
    else {
      expect(m?.m).toMatchObject({ missed: seed === 56 ? 'uncertain' : 'landmark' });
      expect(m?.cost).toBeGreaterThan(0);
    }
  }
});

test('оба района смены, каждая подпись и каждый узел имеют проверяемое происхождение', () => {
  checkCity(town);
  expect(landKind([40, 30, 20, 10])).toBe(4);
  expect(landKind([10, 30, 41, 19])).toBe(2);
  const changed = structuredClone(town);
  changed.districts[0].year = 2000;
  expect(() => checkCity(changed)).toThrow('population');
  for (const id of Object.keys(town.maps)) {
    const map = loadMap(id);
    expect(Array.from(map.nodes.x).every((_, i) => districtAt(id, i))).toBe(true);
    for (const d of labelsFor(map)) expect(districtHit(map, d.x, d.y, 0.1)).toBe(d.index);
  }
});

test('переход только после приёма и до первого выбора, на Эксперте недоступен', () => {
  let snapshot: { t: number; log: Logged[] } | undefined;
  const source = play(ctx, 1, BOTS.rules, undefined, s => {
    if (!snapshot && canSkip(ctx, s)) snapshot = { t: s.t, log: [] };
  });
  if (!snapshot) throw Error('no idle interval');
  snapshot.log = source.log.filter(x => x.t <= snapshot!.t);
  const s = replay(ctx, 1, snapshot.log);
  advance(ctx, s, snapshot.t - s.t);
  expect(canSkip(ctx, s)).toBe(true);
  expect(canSkip({ ...ctx, setup: { ...ctx.setup, level: 'expert' } }, s)).toBe(false);
  expect(canSkip(ctx, { ...s, t: 1000 })).toBe(false);
  untilChoice(ctx, s);
  expect(s.t).toBe(source.log[snapshot.log.length]?.t ?? source.s.t);
  expect(s.over || hasChoice(s)).toBe(true);
  expect(canSkip(ctx, s)).toBe(false);
}, 30000);
