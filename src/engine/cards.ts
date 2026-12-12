// Сообщение и происшествие — разные записи. Только больной участвует в исходах.
// Перевозка и дополнительная поездка очевидца занимают бригаду без нового пациента.
import { hospitalsAt } from './events';
import { Rng } from './core/rng';
import { free, nodeNow, type Crew } from './crews';
import type { CallAddress, CallRec, Shift, ShiftCtx } from './shift';
import { callAddress } from '../map/address';
import { firstWords, render } from './talk';
import { callerKnowledge } from './callers';
import { formByKnown, formByTruth } from './form';

const MIN = 60000;
export type Source = 'service' | 'police' | 'road' | 'transfer' | 'witness';
export interface Card {
  id: string;
  source: Source;
  at: number;
  phase: 'later' | 'ring' | 'open' | 'wait' | 'drive' | 'transport' | 'hospital' | 'done';
  read?: number;
  decision?: number;
  outcome?: 'direct' | 'voice' | 'hold' | 'work' | 'release' | 'linked' | 'separate';
  call?: string;
  reporter?: string;
  from?: string;
  to?: string;
  due?: number;
  duration?: number;
  who?: string;
  node: number;
  reason?: string;
  words?: string;
  address?: CallAddress;
  checked?: boolean;
  crew?: string;
  sent?: number;
  arrived?: number;
  completed?: number;
  /** Ошибка и её основание фиксируются в момент решения. */
  error?: 'delay' | 'release' | 'extra' | 'order';
  linked?: string;
}
export type CardCommand = { c: 'card'; id: string } & (
  { action: 'send'; crew: string } | { action: 'link'; call: string } |
  { action: 'hold' | 'voice' | 'work' | 'release' | 'check' | 'resume' }
);
export const activeCard = (s: Shift) => s.cards?.find(k => k.phase === 'open');
export const waitingCards = (s: Shift) => s.cards?.filter(k => k.phase === 'wait') ?? [];
export const incoming = (s: Shift) => s.cards?.find(k => k.id === s.rings[0]?.call && k.phase === 'ring');

export function enqueue(s: Shift, k: Card) {
  k.phase = 'ring';
  s.rings.push({ id: k.id, call: k.id, at: k.at, repeat: false, again: false, refused: false, clinic: false, againAt: k.at + 5 * MIN });
  s.notices.push({ t: k.at, kind: 'ring', call: k.id });
}

export function available(ctx: ShiftCtx, s: Shift) {
  return ctx.incidents && (s.cards?.filter(k => k.source !== 'witness').length ?? 0) < Math.floor((s.n + 1) / 5);
}

export function transfer(ctx: ShiftCtx, s: Shift, rng: Rng): Card | undefined {
  const hour = (ctx.setup.start + s.t / 1000) / 3600 % 24;
  if (hour < 8 || hour >= 20 || !s.crews.some(c => c.kind === 'crew.general')) return;
  const n = s.cards?.filter(k => k.source === 'transfer').length ?? 0;
  if (n >= 2 || (n && s.n < 24)) return;
  const hospitals = hospitalsAt(ctx, s.t);
  if (hospitals.length < 2) return;
  const from = hospitals[rng.int(hospitals.length)];
  const rest = hospitals.filter(h => h !== from);
  const to = rest[rng.int(rest.length)];
  return { id: 'job.' + (s.n + 1), at: s.t, source: 'transfer', phase: 'ring', from: from.id, to: to.id,
    node: from.node, due: s.t + rng.range(60, 120) * MIN, duration: rng.range(45, 70) * MIN };
}

export function onRoad(s: Shift): Crew | undefined {
  return s.crews.find(c => c.state === 'back' && free(c) &&
    !s.cards?.some(k => k.reporter === c.id && s.t - k.at < 60 * MIN));
}

function bystander(ctx: ShiftCtx, c: CallRec, rng: Rng) {
  const caller = 'caller.bystander';
  const relation = ctx.db.phone.callers[caller].relations[0];
  return { ...c.truth, caller, relation, callerSex: relation.as, knows: callerKnowledge(ctx.db, rng, caller) };
}

export function dispatchInfo(ctx: ShiftCtx, s: Shift, c: CallRec, rng: Rng, slot: boolean): Card | undefined {
  if (slot) {
    const crew = onRoad(s);
    const road = crew && rng.fork('road').chance(4500) ? crew : undefined;
    const police = !road && c.truth.where === 'street' && rng.fork('police').chance(6500);
    const emergency = formByTruth(ctx.db, c.truth) === 'emergency';
    // Ночью и до открытия поликлиники оставляем неясные угрозы для расспроса.
    const hour = (ctx.setup.start + s.t / 1000) / 3600 % 24;
    if (emergency && (hour < 8 || hour >= 20)) {
      const first = firstWords(ctx.db, c.truth);
      if (formByKnown(ctx.db, new Map(first.learned.map(l => [l.f, l.heard]))) !== 'emergency') return;
    }
    if (road || police || (emergency && rng.fork('112').chance(6800))) {
      if (road) {
        c.node = nodeNow(road, s.t);
        c.truth = { ...c.truth, where: 'street' };
      }
      if (police || road) {
        c.truth = bystander(ctx, c, rng.fork('speaker'));
        if (c.plan === 'door') c.plan = null;
      }
      delete c.reply;
      delete c.addressPending;
      delete c.streetOnly;
      delete c.landmarkFirst;
      const source = road ? 'road' : police ? 'police' : 'service';
      return { id: 'card.' + s.n, source, at: s.t, call: c.id, node: c.node, phase: 'ring', reporter: road?.id };
    }
  }
  return;
}

export function witnesses(ctx: ShiftCtx, s: Shift, c: CallRec, rng: Rng) {
  if (c.truth.where !== 'street' || !rng.fork('witness').chance(1500)) return;
  const count = rng.fork('another').chance(1500) ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const msg = witness(ctx, s, c, rng.fork('report:' + i), i, count);
    if (msg) (s.cards ??= []).push(msg);
  }
}

function witness(ctx: ShiftCtx, s: Shift, c: CallRec, rng: Rng, index: number, count: number): Card | undefined {
  const a = callAddress(ctx.city.map, c.node, s.seed + ':' + c.id);
  if (!a) return;
  const fw = firstWords(ctx.db, c.truth);
  const lines = ctx.db.phone.reasons[fw.reason].words;
  const witness = bystander(ctx, c, rng.fork('witnessVoice'));
  const words = lines.other.length ? render(witness, lines.other[rng.int(lines.other.length)]) : fw.words;
  const at = s.t + rng.range(index ? 4 : 1, count === 1 || index ? 5 : 3) * MIN;
  const rough = rng.fork('house').chance(3500);
  return { id: 'witness.' + s.n + '.' + index, source: 'witness', phase: 'later', call: c.id, at,
    reason: fw.reason, words, node: c.node, address: { ...a, outside: true, ...(rough ? { house: '' } : {}) } };
}

// Только услышанные сведения. Само совпадение улицы, остановки или расплывчатого повода не доказывает повтор.
export function comparisons(s: Shift, k: Card) {
  if (k.source !== 'witness') return [];
  return s.calls.filter(c => c.first && c.ringAt <= k.at && k.at - c.ringAt <= 5 * MIN &&
    c.first.reason === k.reason && (!c.addr?.street || c.addr.street === k.address?.street));
}

export function confirmed(s: Shift, k: Card) {
  const a = k.address;
  if (k.reason === 'reason.unwell') return;
  if (!a?.house || a.far || a.uncertain || a.approxNode !== undefined) return;
  const same = comparisons(s, k).filter(c => c.addr?.outside && !c.addressPending && !c.addr.uncertain && !c.addr.far &&
    c.addr.approxNode === undefined && c.addr.house === a.house && c.addr.street === a.street);
  return same.length === 1 ? same[0].id : undefined;
}
