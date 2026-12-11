// В3: расписание, погода, доступные больницы и сохранение хода новой смены.
import { expect, test } from 'bun:test';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { advance, apply, replay, shiftCtx, timesAt } from '../../src/engine/shift';
import { loadMap } from '../../src/map/load';
import { weekShifts } from '../../src/state/week';
import { BOTS, play } from '../sim/bots';

const week = weekShifts(DB, 'week.second');
const map = loadMap('nn-avtozavod');
const context = (id: string) => shiftCtx(DB, MED, id, map);

test('семь смен на новой карте, отдельные условия и составы', () => {
  expect(week.map(s => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7].map(n => `shift.second-${n}`));
  expect(week.every(s => s.city === 'city.avtozavod')).toBe(true);
  expect(week.map(s => s.weather ?? null)).toEqual([null, 'ice', null, null, 'snow', null, null]);
  expect(week[2].hospitalClosed).toBe('hosp.73');
});

test('гололёд и снегопад удлиняют маршрут, эффект сохраняется после смены часа', () => {
  for (const id of ['shift.second-2', 'shift.second-5']) {
    const winter = context(id);
    const clear = { ...winter, times: new Map(), setup: { ...winter.setup, weather: undefined } };
    for (const t of [0, 60 * 60_000]) {
      const usual = timesAt(clear, t), slower = timesAt(winter, t);
      expect(slower.every((ms, i) => ms >= usual[i])).toBe(true);
      expect(slower.some((ms, i) => ms > usual[i])).toBe(true);
      expect(timesAt(winter, t)).toBe(slower);
    }
  }
});

test('закрытая больница недоступна, инфекционный профиль принимает другая', () => {
  const ctx = context('shift.second-3');
  expect(ctx.city.hospitals.map(h => h.id)).toEqual(['hosp.71', 'hosp.72']);
  expect(ctx.city.hospitals.filter(h => h.profiles.includes('infect')).map(h => h.id)).toEqual(['hosp.72']);
  const { log } = play(ctx, 7, BOTS.rules);
  const i = log.findIndex(entry => entry.cmd.c === 'hospital');
  const event = log[i];
  if (event?.cmd.c !== 'hospital') throw new Error('Не было доклада с выбором больницы');
  const s = replay(ctx, 7, log.slice(0, i));
  advance(ctx, s, event.t - s.t);
  const callId = event.cmd.call;
  expect(s.calls.find(call => call.id === callId)?.state).toBe('report');
  expect(apply(ctx, s, { ...event.cmd, hospital: 'hosp.73' })).toBe('unknown');
});

test('команды зимней смены воспроизводят те же маршруты и исход', () => {
  const ctx = context('shift.second-2');
  const { s, log } = play(ctx, 21, BOTS.rules);
  const restored = replay(ctx, s.seed, log);
  advance(ctx, restored, s.t - restored.t);
  expect(restored.over).toBe(true);
  expect(restored.calls).toEqual(s.calls);
  expect(restored.trail).toEqual(s.trail);
});
