// На пульт передаём только текст сообщения, известный адрес и предыдущие слова.
// Номер происшествия из сообщения очевидца здесь не используется для поиска совпадений.
import { comparisons, confirmed, type Card } from '../engine/cards';
import type { Shift, ShiftCtx } from '../engine/shift';
import { T } from '../i18n';
import { callNo, crewNo } from './callView';

const words = T.cards;
const clock = (ctx: ShiftCtx, t: number) => T.pult.clock(ctx.setup.start + Math.floor(t / 1000));
const place = (ctx: ShiftCtx, id?: string) => ctx.city.hospitals.find(h => h.id === id)?.name ?? '';

export function headline(ctx: ShiftCtx, k: Card) {
  return [words.source[k.source], clock(ctx, k.at)].join(' · ');
}

export function messageFields(ctx: ShiftCtx, k: Card) {
  if (k.source === 'transfer') return { words: words.transfer(place(ctx, k.from), place(ctx, k.to), clock(ctx, k.due!)) };
  const source = k.reporter ? words.stopped(crewNo(k.reporter)) : k.source === 'police' ? words.patrol :
    k.source === 'service' && k.who ? words.caller(k.who) : '';
  return { source, words: k.words, address: k.address ? T.call.address(k.address) : T.call.addressUnknown,
    rough: k.address?.approxNode !== undefined ? words.rough : '' };
}

export function description(ctx: ShiftCtx, k: Card) {
  const m = messageFields(ctx, k);
  return [m.source, m.words, m.address, m.rough].filter(Boolean).join('\n');
}

export function compareView(ctx: ShiftCtx, s: Shift, k: Card) {
  const match = confirmed(s, k);
  const entries = comparisons(s, k).map(c => {
    const state = c.state === 'done' ? 'closed' : c.state === 'sent' || c.state === 'wait' || c.state === 'clinic' ? c.state :
      c.arrivedAt !== null ? 'scene' : 'other';
    const source = s.cards?.find(x => x.call === c.id && x.source !== 'witness')?.source;
    return [[source ? words.short[source] : words.original, words.earlier(clock(ctx, c.ringAt), callNo(c.id), words.status[state])].join(' · '),
      c.first?.words, c.addr ? T.call.address(c.addr) : T.call.addressUnknown].join('\n');
  });
  return { match, entries };
}

export function cardHistory(ctx: ShiftCtx, s: Shift) {
  return (s.cards ?? []).filter(k => k.read !== undefined).sort((a, b) => a.at - b.at).map(k => {
    const id = k.linked ?? k.call;
    const trip = k.source === 'transfer' && k.completed !== undefined ? words.timing(clock(ctx, k.completed), k.completed <= k.due!) : '';
    return { id: k.id, title: headline(ctx, k), error: k.error && words.errors[k.error],
      body: [id && words.noted(callNo(id)), description(ctx, k), k.outcome && words.processed[k.outcome],
        k.crew && words.sent(crewNo(k.crew)), trip,
        k.completed !== undefined && k.sent !== undefined ? words.occupied(Math.ceil((k.completed - k.sent) / 60000)) : ''].filter(Boolean).join('\n') };
  });
}
