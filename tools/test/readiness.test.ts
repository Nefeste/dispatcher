import { expect, test } from 'bun:test';
import { lineupOf, newStation } from '../../src/engine/station';
import { readFileSync } from 'node:fs';
import { fingerprint } from '../../src/engine/core/hash';
import { advance, apply, newShift, nextEvent, replay } from '../../src/engine/shift';
import { callView } from '../../src/state/callView';
import { pultView } from '../../src/state/pultView';
import { shiftContext } from '../../src/state/session';
import { type Campaign, campaign, clinicFixture, paceFixture, eventsFixture, cardsFixture, currentFixture, fixture } from './campaign';
import { compare } from '../sim/next-choice';
import { hasChoice, pauses, percentile } from '../sim/pace';

const recorded: Campaign = JSON.parse(readFileSync(fixture, 'utf8'));

test('записанные семь смен каждой недели, журнал, станция, разбор и итог', () => {
  expect(campaign(recorded)).toEqual(recorded);
}, 60000);

test('поток 2 — обе недели с уточнением адреса, без перезаписи старого эталона', () => {
  const current: Campaign = JSON.parse(readFileSync(currentFixture, 'utf8'));
  expect(current.flow).toBe(2);
  expect(campaign(current)).toEqual(current);
}, 60000);

test('поток 3 — обе недели с карточками и сообщениями очевидцев', () => {
  const data: Campaign = JSON.parse(readFileSync(cardsFixture, 'utf8'));
  expect(data.flow).toBe(3);
  expect(campaign(data)).toEqual(data);
}, 60000);

test('поток 4 — обе недели с ограничениями по времени', () => {
  const data: Campaign = JSON.parse(readFileSync(eventsFixture, 'utf8'));
  expect(data.flow).toBe(4);
  expect(campaign(data)).toEqual(data);
}, 60000);

test('поток 5 — обе недели с новым темпом вторых смен', () => {
  const data: Campaign = JSON.parse(readFileSync(paceFixture, 'utf8'));
  expect(data.flow).toBe(5);
  expect(campaign(data)).toEqual(data);
}, 60000);

test('поток 6 — обе недели с подбором различимых вызовов', () => {
  const data: Campaign = JSON.parse(readFileSync(clinicFixture, 'utf8'));
  expect(data.flow).toBe(6);
  expect(campaign(data)).toEqual(data);
}, 60000);

for (const week of recorded.weeks) {
  test(week.id + ' — воспроизведение разговора и последнего доклада после перезапуска', () => {
    const run = week.runs[0];
    const ctx = { ...shiftContext(run.id), addressRules: recorded.addressRules, incidents: false, legacyCalls: true };
    const ask = run.log.findIndex(x => x.cmd.c === 'ask');
    const hospital = run.log.map(x => x.cmd.c).lastIndexOf('hospital');
    expect(ask).toBeGreaterThan(0);
    expect(hospital).toBeGreaterThan(ask);
    for (const stop of [ask + 1, hospital]) {
      const saved = JSON.parse(JSON.stringify(run.log.slice(0, stop)));
      const s = replay(ctx, run.seed, saved, lineupOf(newStation()));
      advance(ctx, s, run.log[stop].t - s.t);
      if (stop === hospital) expect(pultView(ctx, s).report).not.toBeNull();
      else expect(callView(ctx, s, s.open!)?.answers.length).toBeGreaterThan(0);
      for (const { t, cmd } of run.log.slice(stop)) {
        advance(ctx, s, t - s.t);
        expect(apply(ctx, s, cmd)).toBeNull();
      }
      advance(ctx, s, run.t - s.t);
      expect(fingerprint({ ...s, rev: 0 })).toBe(run.state);
    }
  }, 20000);
}

test('карточка хранит первый ответ и уточнение, чтение не меняет смену', () => {
  const ctx = shiftContext('shift.week-2');
  const s = newShift(ctx, 1);
  advance(ctx, s, nextEvent(ctx, s));
  apply(ctx, s, { c: 'answer' });
  for (const q of ['q.address', 'q.conscious', 'q.breathing', 'q.skin', 'q.age', 'q.access', 'q.address']) apply(ctx, s, { c: 'ask', q });
  const before = fingerprint(s);
  const v = callView(ctx, s, s.open!)!;
  expect(v.answers.map(a => a.words)).toEqual(s.calls[0].asked.map(a => a.words));
  expect(v.answers[0].clarification).toBe(false);
  expect(v.answers.at(-1)?.clarification).toBe(true);
  expect(v.answers.some(a => a.unsure)).toBe(true);
  expect(fingerprint(s)).toBe(before);
});

test('интервалы без выбора пересекают конец приёма, доступный перезвон прерывает ожидание', () => {
  const ctx = shiftContext('shift.week-2');
  const s = newShift(ctx, 1);
  const { observe, stats } = pauses(15);
  observe(s, 10);
  s.t = 10;
  observe(s, 25);
  expect(stats).toEqual({ from: 0, longest: 25, total: 25, after: 10 });
  advance(ctx, s, nextEvent(ctx, s) - s.t);
  expect(hasChoice(s)).toBe(true);
  apply(ctx, s, { c: 'answer' });
  apply(ctx, s, { c: 'form', form: 'urgent' });
  apply(ctx, s, { c: 'hold', call: s.open! });
  expect(s.calls[0].state).toBe('wait');
  expect(hasChoice(s)).toBe(true);
  observe(s, s.t + 50);
  expect(stats.total).toBe(25);
  expect(percentile([], 0.95)).toBeNull();
  expect(percentile([6, 2, 4, 9], 0.5)).toBe(4);
  expect(percentile([6, 2, 4, 9], 0.95)).toBe(9);
});

test('опыт на копии — остановка на решениях до потери докладов, включая «Эксперта»', () => {
  for (const level of ['normal', 'expert'] as const) {
    const r = compare('shift.second-2', level, 1);
    expect(r.steps).toBeGreaterThan(0);
    expect(r.reports).toBeGreaterThan(0);
  }
}, 20000);
