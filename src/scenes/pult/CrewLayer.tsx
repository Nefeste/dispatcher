// Слой смены на карте пульта (части П3, П5): подстанции, больницы, вызовы, пути едущих бригад и сами бригады.
// Место бригад — общее значение `pos` (x, y по очереди), его каждый кадр пишет экран пульта.
import { activeEvent, MOLITOVSKY } from '../../engine/events';
import { labelsFor } from '../../map/districts';
import { Onest_600SemiBold } from '@expo-google-fonts/onest/600SemiBold';
import { type SkPath, Skia } from '@shopify/react-native-skia';
import { useSkiaFont } from '../../ui/skiaAssets';
import React, { useMemo } from 'react';
import { type SharedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { type Crew, free } from '../../engine/crews';
import type { Route } from '../../engine/road/pos';
import type { Shift, ShiftCtx } from '../../engine/shift';
import type { MapData } from '../../map/format';
import type { Preview } from '../../state/dispatchView';
import { callNo, crewNo } from '../../state/callView';
import { T } from '../../i18n';
import { clinicOpen, knownCallNode } from '../../engine/shift';
import { useLessMotion } from '../../ui/motion';
import type { Visit } from '../../state/clinicLife';
import { RestrictionMark, ClinicMark, DoctorMark, DistrictMark, CallMark, CrewMark, PlaceMark, RouteLine } from '../../ui/map/Marks';
import { CREW, FORM_MARK, MARK, UNDECIDED } from '../../ui/map/palette';
import { slots } from './slots';

/** Путь по улицам — одна линия по формам рёбер в порядке проезда. */
export function routePath(m: MapData, r: Route): SkPath {
  const b = Skia.PathBuilder.Make();
  const { starts, pts } = m.edges.shape;
  b.moveTo(m.nodes.x[r.nodes[0]], m.nodes.y[r.nodes[0]]);
  for (let i = 0; i < r.edges.length; i++) {
    const e = r.edges[i];
    const forward = m.edges.a[e] === r.nodes[i];
    const s0 = starts[e], s1 = starts[e + 1];
    for (let k = 1; k < s1 - s0; k++) {
      const j = forward ? s0 + k : s1 - 1 - k;
      b.lineTo(pts[j * 2], pts[j * 2 + 1]);
    }
  }
  return b.detach();
}

function RouteOf({ map, route, zoom, color }: { map: MapData; route: Route; zoom: SharedValue<number>; color: string }) {
  const path = useMemo(() => routePath(map, route), [map, route]);
  return <RouteLine path={path} zoom={zoom} color={color} />;
}

const colorOf = (c: Crew) => CREW[c.state];
const busy = (c: Crew) => !free(c);
/** маячки горят у бригады, что едет на вызов или везёт больного */
const siren = (c: Crew) => c.state === 'drive' || c.state === 'transport';
/** такт маячков, мс: синий и красный по очереди, около полутора раз в секунду — мягко, без вспышек */
export const BLINK_MS = 350;

export function CrewLayer({ ctx, shift, pos, zoom, visits, preview }: { preview?: Preview; visits: Visit[]; ctx: ShiftCtx; shift: Shift; pos: SharedValue<number[]>; zoom: SharedValue<number> }) {
  const font = useSkiaFont(Onest_600SemiBold, 12);
  const less = useLessMotion();
  // такт маячков — один на все машины; «Меньше движения» — горят ровно (−1)
  const blink = useSharedValue(-1);
  useFrameCallback(info => {
    'worklet';
    const b = less ? -1 : Math.floor(info.timestamp / BLINK_MS) % 2;
    if (blink.get() !== b) blink.set(b);
  }, true);
  const { map, city } = ctx;
  const event = activeEvent(ctx.setup, shift.t);
  const span = MOLITOVSKY[0];
  const off = slots(shift.crews);
  // Перекрытия возможны на соседних улицах. Выбранный номер всегда поверх остальных.
  const order = shift.crews.map((_, i) => i);
  const selected = preview ? shift.crews.findIndex(c => c.id === preview.crew) : -1;
  if (selected >= 0) order.push(...order.splice(selected, 1));
  // вызов на карте — пока его ждут, бригада едет к нему или работает на нём
  const active = shift.calls.filter(c => c.state !== 'ring' && c.state !== 'done' && c.state !== 'transport' && c.state !== 'hospital');
  const at = (node: number) => [map.nodes.x[node], map.nodes.y[node]] as const;
  return (
    <>
      {ctx.setup.clinic ? city.clinics.map(c => <ClinicMark key={c.id} x={at(c.node)[0]} y={at(c.node)[1]} zoom={zoom} open={clinicOpen(ctx, shift)} font={font} label={T.visits.letter} />) : null}
      {visits.map((v, i) => <DoctorMark key={v.id} i={shift.crews.length + i} pos={pos} zoom={zoom} />)}
      {!preview && labelsFor(map).map(d => <DistrictMark pos={pos} offsets={off} key={d.index} {...d} zoom={zoom} font={font} />)}
      {!preview && shift.crews.map(c => (c.route ? <RouteOf key={`r${c.id}`} map={map} route={c.route} zoom={zoom} color={colorOf(c)} /> : null))}
      {preview ? <RouteOf map={map} route={preview.route} zoom={zoom} color={MARK.preview} /> : null}
      {event?.kind === 'bridge' ? <RestrictionMark zoom={zoom}
        x={(map.nodes.x[map.edges.a[span]] + map.nodes.x[map.edges.b[span]]) / 2}
        y={(map.nodes.y[map.edges.a[span]] + map.nodes.y[map.edges.b[span]]) / 2} /> : null}
      {city.hospitals.map(h => event?.kind === 'hospital' && h.id === event.hospital
        ? <RestrictionMark key={h.id} x={at(h.node)[0]} y={at(h.node)[1]} zoom={zoom} partial={!!event.profile} />
        : <PlaceMark key={h.id} x={at(h.node)[0]} y={at(h.node)[1]} zoom={zoom} kind="hospital" font={font} />)}
      {city.bases.map(b => <PlaceMark key={b.id} x={at(b.node)[0]} y={at(b.node)[1]} zoom={zoom} kind="base" font={font} />)}
      {active.map(c => {
        const node = knownCallNode(c);
        if (node === null) return null;
        const form = c.form === 'emergency' || c.form === 'urgent' ? c.form : null;
        return <CallMark key={c.id} number={c.state === 'wait' && (!preview || preview.call === c.id) ? String(callNo(c.id)) : undefined} x={at(node)[0]} y={at(node)[1]} zoom={zoom} color={form ? FORM_MARK[form] : UNDECIDED} emergency={form === 'emergency'} street={c.addr?.approxNode === undefined ? undefined : c.addr.landmark ? T.call.landmark[c.addr.landmark] : c.addr.street} font={font} />;
      })}
      {order.map(i => {
        const c = shift.crews[i];
        return <CrewMark key={c.id} i={i} pos={pos} zoom={zoom} moving={!!c.route}
          selected={i === selected} label={String(crewNo(c.id)).padStart(2, '0')}
          color={i === selected ? MARK.preview : colorOf(c)} busy={busy(c)} siren={siren(c)}
          blink={blink} font={font} dx={off[i][0]} dy={off[i][1]} />;
      })}
    </>
  );
}
