import { expect, test } from 'bun:test';
import { activeCard, confirmed, onRoad, waitingCards } from '../../src/engine/cards';
import { free } from '../../src/engine/crews';
import { reviewCall } from '../../src/engine/review';
import { advance, apply, cardOptions, replay } from '../../src/engine/shift';
import { totals } from '../../src/engine/totals';
import { cardHistory, compareView } from '../../src/state/cardView';
import { shiftContext } from '../../src/state/session';
import { BOTS, play } from '../sim/bots';

const ctx = shiftContext('shift.week-3');
const minute = 60000;

function open(seed: number, id: string) {
  const { log } = play(ctx, seed, BOTS.rules);
  const i = log.findIndex(l => l.cmd.c === 'card' && l.cmd.id === id);
  expect(log[i - 1].cmd.c).toBe('answer');
  const s = replay(ctx, seed, log.slice(0, i));
  const k = activeCard(s)!;
  expect(k.id).toBe(id);
  return { s, k, t: s.t, id, call: s.calls.find(c => c.id === k.call)! };
}

test('112 — пауза, отправка сразу или минута на голос, прежнее сообщение сохраняется', () => {
  const { s, k, id, t, call } = open(1, 'card.10');
  expect(k.source).toBe('service');
  expect(call.form).toBe('emergency');
  advance(ctx, s, minute);
  expect(s.t).toBe(t);
  expect(apply(ctx, s, { c: 'answer' })).toBe('talking');
  const crew = cardOptions(ctx, s, k)[0].crew;
  expect(apply(ctx, s, { c: 'card', id, action: 'send', crew })).toBeNull();
  expect(call.sentAt).toBe(t);
  expect(s.t - t).toBe(10000);
  const rough = open(42, 'card.15');
  expect(rough.k.address?.approxNode).toBeDefined();
  expect(apply(ctx, rough.s, { c: 'card', id: rough.id, action: 'voice' })).toBeNull();
  expect(rough.s.t - rough.t).toBe(minute);
  expect(rough.s.open).toBe(rough.call.id);
  expect(rough.call.first?.words).toBe(rough.k.words);
});

test('полиция сообщает точное место на улице, разбор запоминает свободную машину при решении', () => {
  const { s, id, k, call } = open(1, 'card.17');
  expect(k.source).toBe('police');
  expect(k.address?.outside).toBe(true);
  expect(k.address?.house).toBeTruthy();
  expect(apply(ctx, s, { c: 'card', id, action: 'hold' })).toBeNull();
  expect(call.state).toBe('wait');
  expect(k.error).toBe('delay');
});

test('рация — машина уже остановилась, после отказа возвращается, час не вызывает снова', () => {
  const { s, id, k, t, call } = open(2, 'card.18');
  const crew = () => s.crews.find(c => c.id === k.reporter)!;
  expect(free(crew())).toBe(false);
  const other = structuredClone(s);
  expect(apply(ctx, s, { c: 'card', id, action: 'work' })).toBeNull();
  expect(call.arrivedAt).toBe(t);
  expect(k.reporter).toBeDefined();
  expect(call.crew).toBe(k.reporter!);
  expect(apply(ctx, other, { c: 'card', id, action: 'release' })).toBeNull();
  expect(other.calls.find(c => c.id === call.id)?.state).toBe('wait');
  expect(onRoad(other)?.id).not.toBe(k.reporter);
});

test('перевод — очередь, приоритет экстренных, обе больницы и передача', () => {
  const { s, id, k } = open(1, 'job.5');
  expect(k.from).not.toBe(k.to);
  expect(apply(ctx, s, { c: 'card', id, action: 'hold' })).toBeNull();
  expect(waitingCards(s)).toContain(k);
  expect(apply(ctx, s, { c: 'card', id, action: 'resume' })).toBeNull();
  const opts = cardOptions(ctx, s, k);
  expect(opts.every(o => s.crews.find(c => c.id === o.crew)?.kind === 'crew.general')).toBe(true);
  const crew = opts[0].crew;
  const busy = structuredClone(s);
  busy.calls[0].state = 'wait';
  busy.calls[0].form = 'emergency';
  expect(apply(ctx, busy, { c: 'card', id, action: 'send', crew })).toBeNull();
  expect(busy.cards!.find(x => x.id === id)?.error).toBe('order');
  expect(apply(ctx, s, { c: 'card', id, action: 'send', crew })).toBeNull();
  const car = () => s.crews.find(c => c.id === crew)!;
  advance(ctx, s, k.sent! + k.duration! - s.t - 1);
  expect(k.phase).toBe('hospital');
  expect(free(car())).toBe(false);
  advance(ctx, s, 1);
  expect(k.phase).toBe('done');
  expect(k.completed).toBe(k.sent! + k.duration!);
  expect(free(car())).toBe(true);
});

test('один исход, оба сообщения, связь по известному за десять секунд', () => {
  const { s, id, k, call, t } = open(20, 'witness.10.0');
  const match = confirmed(s, k);
  expect(match).toBe(call.id);
  const count = s.calls.length;
  expect(apply(ctx, s, { c: 'card', id, action: 'link', call: 'call.1' })).toBe('unknown');
  expect(apply(ctx, s, { c: 'card', id, action: 'link', call: call.id })).toBeNull();
  expect(s.t - t).toBe(10000);
  // За десять секунд другая машина может успеть на адрес. Сравниваем один момент.
  expect(s.calls.length).toBe(count);
  const without = totals(ctx, { ...s, cards: s.cards!.filter(x => x !== k) });
  expect(totals(ctx, s)).toEqual({ ...without, accepted: without.accepted + 1 });
  expect(cardHistory(ctx, s).find(x => x.id === id)?.body).toContain(k.words!);
});

test('одинаковые остановки, разные дома или два подходящих случая не подтверждают связь', () => {
  const { s, k, call, id } = open(20, 'witness.10.0');
  const address = k.address!;
  const view = compareView(ctx, s, k);
  expect(compareView(ctx, s, { ...k, call: 'call.999' })).toEqual(view);
  expect(confirmed(s, { ...k, address: { ...address, house: '' } })).toBeUndefined();
  expect(confirmed(s, { ...k, address: { ...address, house: '77' } })).toBeUndefined();
  expect(confirmed(s, { ...k, address: { ...address, approxNode: k.node } })).toBeUndefined();
  s.calls.push({ ...structuredClone(call), id: 'call.99' });
  expect(confirmed(s, k)).toBeUndefined();
  expect(apply(ctx, s, { c: 'card', id, action: 'link', call: call.id })).toBe('unknown');
});

test('при неопределённости можно спросить дом и отправить отдельно без штрафа', () => {
  const { s, id, k } = open(1, 'witness.7.0');
  expect(apply(ctx, s, { c: 'card', id, action: 'check' })).toBeNull();
  expect(k.address?.house).toBeTruthy();
  expect(confirmed(s, k)).toBeUndefined();
  const crew = cardOptions(ctx, s, k)[0].crew;
  expect(apply(ctx, s, { c: 'card', id, action: 'send', crew })).toBeNull();
  expect(k.error).toBeUndefined();
});

test('подтверждённый повтор — цена лишней поездки зафиксирована в минутах', () => {
  const { s } = play(ctx, 20, { ...BOTS.rules, separate: true });
  const k = s.cards!.find(x => x.id === 'witness.10.0')!;
  expect(k.error).toBe('extra');
  const call = s.calls.find(c => c.id === k.call)!;
  expect(reviewCall(ctx, s, call).mistakes).toContainEqual({
    m: { kind: 'dispatch', issue: 'extra' }, cost: Math.ceil((k.completed! - k.sent!) / minute),
  });
});
