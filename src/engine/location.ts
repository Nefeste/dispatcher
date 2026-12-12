import type { Db } from '../content/types';
import { callerKnowledge } from './callers';
import { UNIT_CM } from '../map/format';
import { location } from '../i18n/location';
import { addressesAt, callAddress } from '../map/address';
import { ADDRESS_NEAR, ADDRESS_SEARCH_RADIUS_M, ADDRESS_LANDMARK, ADDRESS_OPENING, ADDRESS_STREET } from './rules';
import { search } from './road/route';
import type { CallRec, Shift, ShiftCtx } from './shift';
import { Rng } from './core/rng';

export type Reply = 'unknown' | 'hesitates' | 'mistaken' | 'confident';
export function addressReply(place: 'home' | 'street', roll: number): Reply | 'opening' | 'house' | 'street' | 'landmark' {
  if (roll < ADDRESS_OPENING[place]) return 'opening';
  if (place === 'street') {
    if (roll < ADDRESS_OPENING.street + ADDRESS_STREET) return 'street';
    if (roll < ADDRESS_OPENING.street + ADDRESS_STREET + ADDRESS_LANDMARK) return 'landmark';
    if (roll < 7500) return 'house';
    if (roll < 9000) return 'unknown';
    if (roll < 9500) return 'hesitates';
    if (roll < 9800) return 'mistaken';
  } else {
    if (roll < 7500) return 'house';
    if (roll < 8300) return 'unknown';
    if (roll < 9300) return 'hesitates';
    if (roll < 9700) return 'mistaken';
  }
  return 'confident';
}

export function prepareReply(db: Db, call: CallRec, roll: number): void {
  const reply = addressReply(call.truth.where, roll);
  if (reply === 'house' || reply === 'opening' || reply === 'street' || reply === 'landmark') return;
  call.reply = reply;
  if (reply === 'unknown' && call.truth.where === 'home') {
    const who = call.truth.patient.age >= 60 ? location.grandson : location.visitor;
    const caller = 'caller.relative';
    const knows = callerKnowledge(db, Rng.seeded(call.truth.seed), caller);
    call.truth = { ...call.truth, caller, relation: who, callerSex: who.as, knows };
  }
}

// Указывают другой настоящий дом. Считаем путь от него до пациента, включая односторонние улицы.
export function otherHouse(ctx: ShiftCtx, s: Shift, call: CallRec, times: Uint32Array, rng: Rng) {
  const own = callAddress(ctx.city.map, call.node, s.seed + ':' + call.id);
  const dist = search(ctx.road, times, call.node, true).dist;
  const candidates: number[] = [];
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] < ADDRESS_NEAR[0] || dist[i] > ADDRESS_NEAR[1]) continue;
    const { x, y } = ctx.map.nodes;
    if ((x[i] - x[call.node]) ** 2 + (y[i] - y[call.node]) ** 2 <= (ADDRESS_SEARCH_RADIUS_M * 100 / UNIT_CM) ** 2) continue;
    const a = addressesAt(ctx.city.map, i)[0];
    if (a && !a.far && (own?.street !== a.street || own.house !== a.house)) candidates.push(i);
  }
  if (!candidates.length) return null;
  const node = candidates[rng.int(candidates.length)];
  return { ...addressesAt(ctx.city.map, node)[0], outside: call.truth.where === 'street', reportedNode: node };
}
