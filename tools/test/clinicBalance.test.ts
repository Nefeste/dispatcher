import { expect, test } from 'bun:test';
import { formByTruth } from '../../src/engine/form';
import { apply, canHearThreat, replay } from '../../src/engine/shift';
import { callView } from '../../src/state/callView';
import { reviewView } from '../../src/state/reviewView';
import { shiftContext } from '../../src/state/session';
import { BOTS, play } from '../sim/bots';
import { clinicStats } from '../sim/clinic';

const ctx = shiftContext('shift.week-3');

test('совет перед передачей зависит от услышанного и уровня, смена штампа не штрафуется', () => {
  const { log } = play(ctx, 3, BOTS.rules);
  const index = log.findIndex(l => l.cmd.c === 'form' && l.cmd.form === 'emergency');
  expect(index).toBeGreaterThan(0);
  const s = replay(ctx, 3, log.slice(0, index));
  const id = s.open!;
  const call = s.calls.find(c => c.id === id)!;
  expect(apply(ctx, s, { c: 'form', form: 'urgent' })).toBeNull();
  for (const level of ['calm', 'normal', 'hard', 'expert'] as const) {
    const v = callView({ ...ctx, setup: { ...ctx.setup, level } }, s, id)!;
    expect(v.pass).toBeTrue();
    expect(v.passThreat).toBe(level === 'normal' || level === 'calm');
    expect(v.passQuestion).toBeUndefined();
  }
  expect(apply(ctx, s, { c: 'form', form: 'emergency' })).toBeNull();
  expect(call.decisions.map(d => d.form)).toEqual(['emergency']);
  expect(callView(ctx, s, id)!.pass).toBeFalse();
  const first = log.findIndex(l => l.cmd.c === 'ask' && l.cmd.q === 'q.conscious');
  const early = replay(ctx, 3, log.slice(0, first));
  expect(apply(ctx, early, { c: 'form', form: 'urgent' })).toBeNull();
  const v = callView(ctx, early, early.open!)!;
  expect(v.passQuestion).toBeDefined();
  expect(v.passThreat).toBeFalse();
  const hard = { ...ctx, setup: { ...ctx.setup, level: 'hard' as const } };
  expect(callView(hard, early, early.open!)!.passQuestion).toBeUndefined();
});

test('подбор не меняет болезнь, место и срочность, разбор разделяет ожидание и доезд', () => {
  const base = shiftContext('shift.second-2');
  const old = { ...base, legacyCalls: true };
  const before = play(old, 2, BOTS.rules).s;
  const after = play(base, 2, BOTS.rules).s;
  const c = before.calls.find(x => x.id === 'call.6')!;
  const next = after.calls.find(x => x.id === c.id)!;
  expect(canHearThreat(old, c.truth)).toBeFalse();
  expect(canHearThreat(base, next.truth)).toBeTrue();
  expect(next.truth.condition).toBe(c.truth.condition);
  expect(next.truth.where).toBe(c.truth.where);
  expect(formByTruth(base.db, next.truth)).toBe('emergency');
  const v = reviewView(old, before).detail(c.id)!;
  expect(v.unlucky).toBeTrue();
  expect(v.clinicTime?.wait).toBe(Math.round((c.clinic!.arrive - c.clinic!.at) / 60000));
  expect(v.clinicTime?.after).toBe(Math.ceil((c.arrivedAt! - c.clinic!.arrive) / 60000));
  expect(v.wait).toBe(Math.ceil((c.arrivedAt! - c.ringAt) / 60000));
  expect(clinicStats(base.setup.id, 2, 1, 'normal', true).late).toBeGreaterThan(0);
});
