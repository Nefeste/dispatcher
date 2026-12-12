import { test, expect } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fingerprint } from '../../src/engine/core/hash';
import { advance, knownCallNode, newShift, replay } from '../../src/engine/shift';
import { arrival } from '../../src/engine/road/pos';
import { addressesAt } from '../../src/map/address';
import { clinicLife, doctorPoint, status, visitAt } from '../../src/state/clinicLife';
import { shiftContext } from '../../src/state/session';
import { BOTS, play } from '../sim/bots';

const ctx = shiftContext('shift.week-3');
const minute = 60000;

test('в обеих частях города визиты воспроизводимы, у домов и только в часы приёма', () => {
  for (const id of ['shift.week-3', 'shift.second-1']) {
    const base = shiftContext(id);
    const area = { ...base, setup: { ...base.setup, clinic: true, start: 7 * 3600 } };
    const s = newShift(area, 42);
    const node = area.city.clinics[0].node;
    expect(clinicLife(area, s)).toEqual([]);
    for (let h = 1; h <= 12; h++) {
      s.t = h * 60 * minute;
      const plan = clinicLife(area, s);
      expect(plan.length).toBeGreaterThanOrEqual(2);
      expect(plan.length).toBeLessThanOrEqual(4);
      expect(clinicLife(area, { ...s })).toEqual(plan);
      for (const v of plan) {
        const dest = v.there.nodes.at(-1)!;
        expect(v.there.nodes[0]).toBe(node);
        expect(addressesAt(area.city.map, dest)[0].far).toBe(false);
        expect(v.home.nodes.at(-1)).toBe(node);
        expect(v.start).toBeGreaterThanOrEqual(s.t);
        expect(v.end).toBeLessThanOrEqual(s.t + 60 * minute);
        expect(v.leave - v.arrive).toBeGreaterThanOrEqual(15 * minute);
        expect(v.leave - v.arrive).toBeLessThanOrEqual(30 * minute);
        expect(plan.filter(w => w.start <= v.start && w.end > v.start).length).toBeLessThanOrEqual(3);
        expect(doctorPoint(area.map, v, v.start, true)).toBeNull();
        expect(doctorPoint(area.map, v, v.leave, true)).toBeNull();
        expect(doctorPoint(area.map, v, v.arrive, true)).toEqual([area.map.nodes.x[dest], area.map.nodes.y[dest]]);
        expect(doctorPoint(area.map, v, v.end, false)).toBeNull();
        expect(arrival(v.home)).toBe(v.end);
      }
    }
    s.t = 13 * 60 * minute;
    expect(clinicLife(area, s)).toEqual([]);
  }
  const intro = shiftContext('shift.week-1');
  expect(clinicLife(intro, newShift(intro, 1))).toEqual([]);
}, 30000);

test('передача, пауза и повтор журнала. Врач приходит по известному адресу в заданный момент', () => {
  const { log } = play(ctx, 3, BOTS.rules);
  const history = log.slice(0, log.findIndex(l => l.cmd.c === 'pass') + 1);
  const s = replay(ctx, 3, history);
  const before = fingerprint(s);
  const c = s.calls.find(a => a.clinic)!;
  const node = knownCallNode(c)!;
  const v = clinicLife(ctx, s).find(a => a.call === c.id)!;
  expect(status(v, s.t)).toBe('waiting');
  expect(arrival(v.there)).toBe(c.clinic!.arrive);
  const t = Math.floor((v.start + v.arrive) / 2);
  expect(doctorPoint(ctx.map, v, v.start - 1, false)).toBeNull();
  const p = doctorPoint(ctx.map, v, t, true)!;
  expect(doctorPoint(ctx.map, v, t, false)).toEqual(p);
  expect(doctorPoint(ctx.map, v, v.arrive, true)).toEqual([ctx.map.nodes.x[node], ctx.map.nodes.y[node]]);
  expect(fingerprint(s)).toBe(before);
  const loaded = replay(ctx, 3, history);
  expect(clinicLife(ctx, loaded)).toEqual(clinicLife(ctx, s));
  advance(ctx, loaded, t - loaded.t);
  expect(visitAt(ctx, loaded, clinicLife(ctx, loaded), ...p, 0.5, true)).toBe(v.id);
  expect(doctorPoint(ctx.map, clinicLife(ctx, loaded).find(w => w.id === v.id)!, t, true)).toEqual(p);
  expect(clinicLife(ctx, { ...s, over: true })).toEqual([]);
}, 30000);

test('передача за минуту до закрытия. До звонка нет подсказки, после врач ждёт скорую максимум полчаса', () => {
  const { log } = play(ctx, 2, BOTS.rules);
  const s = replay(ctx, 2, log.slice(0, log.findIndex(l => l.cmd.c === 'pass') + 1));
  const call = s.calls.find(c => c.clinic)!;
  const at = (8 * 60 - 1) * minute;
  const arrive = at + 50 * minute;
  s.t = at;
  call.clinic = { at, arrive, back: null };
  const early = clinicLife(ctx, s).find(v => v.call)!;
  call.clinic = { at, arrive, back: 'urgent' };
  expect(clinicLife(ctx, s).find(v => v.call)).toEqual(early);
  s.t = arrive - 1;
  expect(clinicLife(ctx, s)).toEqual([early]);
  s.t = arrive;
  expect(clinicLife(ctx, s)[0].end).toBe(arrive + 30 * minute);
  call.arrivedAt = s.t += 3 * minute;
  expect(clinicLife(ctx, s)).toEqual([]);
  call.arrivedAt = null;
  s.t = arrive + 30 * minute;
  expect(clinicLife(ctx, s)).toEqual([]);
  call.clinic.back = null;
  s.t = early.leave;
  expect(status(clinicLife(ctx, s)[0], s.t)).toBe('returning');
  expect(clinicLife(ctx, { ...s, t: early.end })).toEqual([]);
}, 30000);

test('карта не читает скрытые признаки и не меняет результат смены', () => {
  const code = readFileSync(join(import.meta.dir, '../../src/state/clinicLife.ts'), 'utf8');
  expect(code).not.toMatch(/\.truth\b|clinicBack|formByTruth/);
  const plain = play(ctx, 1, BOTS.rules);
  const shown = play(ctx, 1, BOTS.rules, undefined, s => { clinicLife(ctx, s); });
  expect(fingerprint(shown.s)).toBe(fingerprint(plain.s));
  expect(shown.log).toEqual(plain.log);
}, 30000);
