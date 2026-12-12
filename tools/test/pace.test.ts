import { expect, test } from 'bun:test';
import { shiftContext } from '../../src/state/session';
import { recordedSetup, revisedSchedule } from '../../src/engine/schedule';
import { newShift } from '../../src/engine/shift';
import { visibleHint } from '../../src/state/tutorial';
import { knownRelease } from '../../src/state/crewView';
import { mistakeCost } from '../../src/screens/reviewWords';

test('перезвон и повторный вопрос показывают действие на открытой части монитора', () => {
  for (const n of [0, 1, 3]) {
    expect(visibleHint('sendNearest', false, n, false)).toBe('chooseAgain');
    expect(visibleHint(null, false, n, false)).toBeNull();
    expect(visibleHint('askAddress', true, n, false)).toBe('returnToAsk');
  }
  expect(visibleHint('sendNearest', true, 0, false)).toBe('holdBusy');
  expect(visibleHint('sendUrgent', true, 0, true)).toBe('passOrWait');
  expect(visibleHint('sendNearest', true, 1, false)).toBe('sendNearest');
});

test('время освобождения известно после сдачи или пополнения, работа на месте может продолжиться', () => {
  const s = newShift(shiftContext('shift.week-1'), 1);
  const [one, four, five] = s.crews;
  Object.assign(one, { state: 'scene', until: 10000 });
  Object.assign(four, { state: 'hospital', kit: 0, until: 62000 });
  expect(knownRelease(s)).toBeUndefined();
  Object.assign(five, { state: 'restock', until: 180000 });
  expect(knownRelease(s)).toEqual({ no: 5, minutes: 3 });
  four.kit = 1;
  expect(knownRelease(s)).toEqual({ no: 4, minutes: 2 });
});

test('после перезаписи сохранения 0.45.0 сохраняются прежние часы и поток', () => {
  const autumn = shiftContext('shift.week-2').setup;
  const winter = shiftContext('shift.second-2').setup;
  expect(autumn.flowPct).toBe(100);
  expect(winter.start).toBe(26100);
  for (const v of [undefined, 1, 2, 3, 4] as const) {
    expect(recordedSetup(autumn, v).flowPct).toBe(95);
    expect(recordedSetup(winter, v).start).toBe(25200);
    for (const setup of [autumn, winter]) {
      expect(revisedSchedule(recordedSetup(setup, v))).toBeFalse();
      expect(revisedSchedule(recordedSetup(setup, 5))).toBeTrue();
    }
  }
});

test('цена ошибки очереди прямо называет задержанный вызов', () => {
  const t = mistakeCost({ m: { kind: 'order', bypassed: ['call.3', 'call.5'] }, delayed: 3, cost: 44 });
  expect(t).toContain('№ 3');
  expect(t).toContain('44 мин');
  expect(t).not.toContain('№ 5');
});
