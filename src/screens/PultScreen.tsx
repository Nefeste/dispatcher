// Сцена «Пульт» как экран (ADR 0009; части П3, П5): живая карта района, бригады едут по улицам, часы смены идут
// (src/state/session.ts) — касание часов — пауза, касание скорости — ×1, ×2, ×4. Телефон принимает звонок, который
// ждёт дольше всех; касание вызова, ждущего бригаду, — выбор бригады; доклад бригады — выбор больницы.
import { Control } from '../ui/Control';
import React, { useEffect, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { activeCard, incoming } from '../engine/cards';
import { eventView } from '../state/eventView';
import { description } from '../state/cardView';
import { previewForDesk, type Preview } from '../state/dispatchView';
import { Assignment } from '../scenes/pult/Assignment';
import { DispatchPanel } from '../scenes/pult/DispatchPanel';
import { CLINIC_HOURS } from '../engine/rules';
import { status, visitAt } from '../state/clinicLife';
import { clinicOpen, crewOptions, type Shift, type ShiftCtx } from '../engine/shift';
import { districtHit, town } from '../map/districts';
import { FORM, GLASS, UI } from '../scenes/palette';
import { T } from '../i18n';
import { textScale } from '../ui/textScale';
import { appendVisits, useVisits } from '../scenes/pult/useVisits';
import { CrewLayer } from '../scenes/pult/CrewLayer';
import { PultScene } from '../scenes/pult/PultScene';
import { ProgramPanel } from '../scenes/panel';
import { callNo, addressOf, crewNo } from '../state/callView';
import { slots } from '../scenes/pult/slots';
import { crewAt, crewCard, crewPoint, knownRelease } from '../state/crewView';
import { mark } from '../state/marks';
import { pultView } from '../state/pultView';
import { canSkip } from '../engine/nextChoice';
import { skipWaiting, command, dismissIntro, nextSpeed, session, softOutcome, tick, togglePause, useSession } from '../state/session';
import { pultHint } from '../state/tutorial';
import { HintBar } from '../scenes/hint';
import { pultLayout } from '../scenes/pult/layout';
import { FONTS } from '../ui/fonts';
import { duskOf, nightOf } from '../ui/map/palette';
import { Txt } from '../ui/kit';
import { InsertView } from '../scenes/insert/InsertView';
import { cue } from '../audio/feedback';
import { INSERTS } from './InsertScreen';
import type { OnScene } from '../state/crewView';

/** Где бригады сейчас — точки карты по очереди x, y: едущая — на пути, стоящая — в узле. */
export function positions(ctx: ShiftCtx, s: Shift): number[] {
  return s.crews.flatMap((_, i) => crewPoint(ctx, s, i));
}

/** Палец попадает в знак бригады, если ближе этого к его середине, точек экрана. */
const TAP_DP = 26;

export function PultScreen({ onBack, onCall, onEnd }: { onBack: () => void; onCall: () => void; onEnd: () => void }) {
  const x = useSession();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [findPreview] = useState(previewForDesk);
  const [choice, choose] = useState<string>();
  const [pick, setPick] = useState<string | null>(null);
  const [visitId, showVisit] = useState<string>();
  const [districtIndex, showDistrict] = useState<number>();
  const [crewPick, setCrewPick] = useState<string | null>(null);
  // вставка на месте вызова (срез, С4): касание бригады на месте — короткий ролик, потом её карточка
  // сколько звонков было на линии, когда вставку открыли: новый звонок её закрывает, прежние ждут 3 секунды
  const [scene, setScene] = useState<{ place: OnScene; line: number } | null>(null);
  const { visits, frame: visitFrame, less } = useVisits(x?.ctx, x?.s);
  const pos = useSharedValue<number[]>(x ? positions(x.ctx, x.s) : []);
  // «Замер»: первый кадр пульта — конец загрузки смены (после вставки «начало смены»)
  useEffect(() => {
    const id = requestAnimationFrame(() => mark('pult'));
    return () => cancelAnimationFrame(id);
  }, []);
  // часы смены: каждый кадр — настоящее время со скоростью смены; место бригад — в общее значение для карты
  useEffect(() => {
    let raf = 0;
    let last = Date.now();
    const frame = () => {
      const now = Date.now();
      tick(Math.min(250, now - last));
      last = now;
      const y = session();
      if (y) pos.set(appendVisits(positions(y.ctx, y.s), y.ctx, y.s, visitFrame.current));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [pos, visitFrame]);
  // разговор открыт (продолжили смену посреди звонка) — на экран разговора; смена кончилась — к итогу
  useEffect(() => {
    if (x?.s.open) onCall();
    else if (x?.s.over) onEnd();
  }, [x, x?.v, onCall, onEnd]);
  if (!x) return null;
  const { ctx, s } = x;
  const view = pultView(ctx, s);
  const card = activeCard(s);
  const next = incoming(s);
  const answer = () => {
    if (card || command({ c: 'answer' })) return;
    cue(next?.reporter ? 'radio' : 'pickup');
    setQueueOpen(false);
    setPick(null);
    setCrewPick(null);
    showVisit(undefined);
    showDistrict(undefined);
    if (!next) onCall();
  };
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || size.w !== width || size.h !== height) setSize({ w: width, h: height });
  };
  // новый звонок, просьба бригады или доклад — вставка уступает им сразу и не возвращается
  if (scene && (view.ask || view.report || view.line > scene.line)) setScene(null);
  const picked = pick ? view.waiting.find(w => w.id === pick) : undefined;
  const own = visits.filter(v => v.call);
  const selected = visits.find(v => v.id === visitId);
  const area = districtIndex === undefined ? undefined : town.districts[districtIndex];
  const openWaiting = (id: string) => {
    if (card) return;
    if (s.cards?.some(k => k.id === id && k.phase === 'wait')) {
      command({ c: 'card', id, action: 'resume' });
      setQueueOpen(false);
      setPick(null);
      showVisit(undefined);
      showDistrict(undefined);
      setCrewPick(null);
      return;
    }
    showDistrict(undefined);
    showVisit(undefined);
    // Если состав изменится во время выбора, не подменять машину под пальцем.
    choose(crewOptions(ctx, s, id).find(o => !o.redirect)?.crew);
    setPick(id);
    setCrewPick(null);
  };
  // касание бригады на карте или рации, где она говорила последней, — её карточка; на месте вызова — сперва вставка
  // (срез, С4), но не во время выбора: просьба бригады, доклад, ввод смены
  const openCrew = (id: string | null) => {
    showDistrict(undefined);
    showVisit(undefined);
    setCrewPick(id);
    setPick(null);
    setQueueOpen(false);
    setReturnTo(null);
    const place = id && !view.ask && !view.report && !x.intro ? crewCard(ctx, s, id)?.place : null;
    if (place) setScene({ place, line: view.line });
  };
  if (visitId && (view.line || view.ask || view.report || (visitId !== 'clinic' && !selected))) showVisit(undefined);
  if (area && (view.line || view.ask || view.report)) showDistrict(undefined);
  const hint = pultHint(ctx, s);
  const district = T.map.districts[ctx.city.map];
  const closed = ctx.setup.hospitalClosed && ctx.db.cities[ctx.setup.city].hospitals.find(h => h.id === ctx.setup.hospitalClosed);
  const event = eventView(ctx, s.t);
  const conditions = [
    ...(event?.current ? [event.current] : []),
    ...(ctx.setup.weather ? [T.intro.weather[ctx.setup.weather]] : []),
    ...(closed ? [T.intro.hospitalClosed(closed.name)] : []),
  ];
  const weather = conditions.join(' ');
  const banner = conditions.length ? weather : hint ? T.tutorial[hint] : '';
  let panel: React.ReactNode = null;
  let assignment: React.ReactNode = null;
  let preview: Preview | undefined;
  if (x.intro) {
    // ввод новой смены (§3, шаг 3): три строки поверх карты; часы стоят, пока его не закрыли
    panel = (
      <ProgramPanel
        testID="intro"
        title={T.intro.lines[0]}
        lead={[...(district ? [T.intro.district(district)] : []), ...conditions, ...(event ? [ctx.setup.event?.kind === 'bridge' ? T.events.detour : T.events.agreed] : []), T.intro.lines[1], T.intro.lines[2], ...(ctx.setup.id === 'shift.week-3' ? [T.visits.intro] : []), ...(x.note ? [T.intro.consequence(x.note.n, x.note.inquiries, x.note.refusals)] : [])].join('\n\n')}
        rows={[]}
        actions={[{ label: T.intro.go, onPress: dismissIntro, testID: 'intro-go' }]}
      />
    );
  } else if (card) {
    panel = <DispatchPanel conditions={weather} ctx={ctx} s={s} card={card} act={cmd => {
      if (!command(cmd) && cmd.action === 'voice') onCall();
    }} />;
  } else if (view.ask && view.ask.kind === 'resus') {
    // бригада на месте просит реанимационную (срез, С4): послать — одно касание; не ответили — везут сами
    const a = view.ask;
    panel = (
      <ProgramPanel
        testID="ask"
        conditions={weather}
        radio={{ id: a.call, time: T.report.time(a.left), subject: T.ask.head }}
        title={T.report.head(a.crew, a.no)}
        lead={T.ask.says}
        note={T.ask.auto}
        empty={T.ask.none}
        rows={a.crews.map((c, i) => ({
          key: c.id,
          icon: 'van',
          text: T.ask.row(c.no),
          eta: T.report.eta(c.minutes),
          label: T.ask.label(c.no, c.minutes),
          onPress: () => { command({ c: 'second', call: a.call, crew: c.id }); },
          feedback: false, testID: `ask-crew-${i}`,
        }))}
        actions={[{ label: T.ask.own, onPress: () => { command({ c: 'second', call: a.call }); }, testID: 'ask-own' }]}
      />
    );
  } else if (view.ask) {
    // просьба не про медицину (срез, С4, вторая половина): перезвонить звонящему, послать ещё бригаду или «сами»
    const a = view.ask;
    const kind = a.kind as Exclude<typeof a.kind, 'resus'>;
    panel = (
      <ProgramPanel
        testID={`snag-${kind}`}
        conditions={weather}
        radio={{ id: a.call, time: T.report.time(a.left), subject: a.streetSearch ? T.snag.streetHead : T.snag.head[kind] }}
        title={T.report.head(a.crew, a.no)}
        lead={a.streetSearch ? T.snag.streetLead : T.snag.says[kind]}
        note={T.snag.auto[kind]}
        empty={kind === 'victim' ? T.snag.none : undefined}
        rows={a.crews.map((c, i) => ({
          key: c.id,
          icon: 'van',
          text: T.snag.row(c.no, c.kind),
          eta: T.report.eta(c.minutes),
          label: T.snag.label(c.no, c.kind, c.minutes),
          onPress: () => { command({ c: 'snag', call: a.call, act: 'send', crew: c.id }); },
          feedback: false, testID: `snag-crew-${i}`,
        }))}
        actions={[
          ...(kind === 'victim' ? [] : [{ label: T.snag.phone[kind], onPress: () => { command({ c: 'snag', call: a.call, act: 'phone' }); }, testID: 'snag-phone' }]),
          { label: T.snag.wait[kind], onPress: () => { command({ c: 'snag', call: a.call, act: 'wait' }); }, testID: 'snag-wait' },
        ]}
      />
    );
  } else if (view.report) {
    const r = view.report;
    panel = (
      <ProgramPanel
        testID="report"
        conditions={weather}
        radio={{ id: r.call, time: T.report.time(r.left) }}
        title={T.report.head(r.crew, r.no)}
        lead={[T.report.says(r.diagnosis), event?.active && event.current].filter(Boolean).join('\n')}
        note={T.report.auto}
        rows={r.hospitals.map((h, i) => {
          const profiles = h.profiles.map(p => T.profiles[p]).join(' · ');
          const mark = h.suggested ? T.report.offered : undefined;
          return {
            key: h.id,
            text: h.name,
            eta: T.report.eta(h.minutes),
            sub: profiles,
            mark,
            label: [T.report.label(h.name, h.minutes), mark, profiles].filter(Boolean).join('. '),
            onPress: () => { command({ c: 'hospital', call: r.call, hospital: h.id }); },
            testID: `report-h-${i}`,
          };
        })}
      />
    );
  } else if (visitId && !view.line && (selected || visitId === 'clinic')) {
    const v = T.visits;
    const shown = selected ? [selected] : own;
    const hours = v.hours(CLINIC_HOURS[0] / 3600, CLINIC_HOURS[1] / 3600);
    const lines = shown.map(d => d.call ? v.action(callNo(d.call), v.phase[status(d, s.t)]) : v.background);
    panel = <ProgramPanel testID="clinic-panel" title={selected ? v.heading : ctx.city.clinics[0].name}
      lead={selected ? undefined : (clinicOpen(ctx, s) ? hours : [v.closed, hours].join(' '))}
      rows={[]} empty={lines.join('\n')}
      actions={[{ label: T.crews.close, onPress: () => showVisit(undefined), testID: 'clinic-close' }]} />;
  } else if (area && !view.line) {
    panel = <ProgramPanel testID="district-panel" title={area.name} conditions={weather}
      lead={[T.town.type(area.kind), T.town.area(area.area), T.town.population(area)].join(' · ')}
      rows={[]} empty={T.town.shares(area.shares)}
      actions={[{ label: T.crews.close, onPress: () => showDistrict(undefined), testID: 'district-close' }]} />;
  } else if (picked) {
    const opts = crewOptions(ctx, s, picked.id);
    const release = !opts.length && knownRelease(s);
    const lineBusy = s.rings.length > 0 || s.open !== null;
    const pickedCall = s.calls.find(c => c.id === picked.id);
    const pickedAddress = pickedCall ? addressOf(ctx, s, pickedCall) : null;
    const option = opts.find(o => o.crew === choice && !o.redirect);
    const canDial = !lineBusy && !s.cards?.some(k => k.call === picked.id && k.source === 'road');
    const dial = () => { if (!command({ c: 'dial', call: picked.id })) { setPick(null); onCall(); } };
    const send = (crew: string) => { if (!command({ c: 'send', call: picked.id, crew })) setPick(null); };
    preview = option && findPreview(ctx, s, picked.id, option.crew);
    if (preview && option && pickedCall) {
      const car = s.crews.find(c => c.id === option.crew)!;
      assignment = <Assignment no={picked.no} form={picked.form} seconds={Math.floor((s.t - pickedCall.ringAt) / 1000)}
        address={pickedAddress ? T.call.address(pickedAddress) : T.call.addressUnknown} count={opts.length}
        crew={crewNo(option.crew)} minutes={Math.ceil(option.eta / 60_000)} kind={ctx.db.crews[car.kind].name}
        dial={canDial ? dial : undefined} busy={lineBusy} close={() => setPick(null)} list={() => choose(undefined)}
        send={() => send(option.crew)} />;
    } else panel = (
      <ProgramPanel
        testID="crews"
        conditions={weather}
        title={T.crews.head(picked.no, opts.length)}
        lead={[pickedAddress ? T.call.address(pickedAddress) : T.call.addressUnknown, T.pult.waited(picked.minutes)].join(' · ')}
        empty={pickedCall?.addressPending ? T.refusal.noAddress : release ? T.crews.available(release.no, release.minutes) : T.crews.none}
        // линия одна: пока звонит телефон или идёт разговор, перезвонить нельзя — так и сказано
        note={lineBusy ? T.refusal.ringing : undefined}
        rows={opts.map((o, i) => {
          const kind = ctx.db.crews[s.crews.find(c => c.id === o.crew)!.kind].name;
          const min = Math.ceil(o.eta / 60_000);
          return {
            key: o.crew,
            icon: 'van',
            text: T.crews.row(crewNo(o.crew), kind, min),
            mark: o.redirect ? T.crews.redirect : undefined,
            label: T.crews.label(crewNo(o.crew), kind, min, o.redirect),
            onPress: () => send(o.crew),
            feedback: false, testID: `crews-${i}`,
          };
        })}
        actions={[
          // перезвонить ждущему — уточнить, пока линия свободна (игра владельца 22.11.2026)
          ...(canDial ? [{ label: T.crews.dial, onPress: dial, testID: 'crews-dial' }] : []),
          { label: T.crews.close, onPress: () => setPick(null), testID: 'crews-close' },
        ]}
      />
    );
  } else if (queueOpen) {
    panel = (
      <ProgramPanel
        testID="waiting-queue"
        icon="clipboard"
        conditions={weather}
        returnTo={returnTo}
        title={T.pult.queue(view.waiting.length)}
        empty={T.pult.waitingNone}
        rows={view.waiting.map(w => {
          const form = w.source ? T.cards.source[w.source] : T.pult.forms[w.form][1];
          const message = s.cards?.find(k => k.id === w.id);
          const address = message ? description(ctx, message) : w.address ? T.call.address(w.address) : T.call.addressUnknown;
          return {
            key: w.id,
            text: message ? form : T.pult.queueRow(w.no, form) + T.pult.repeats(w.repeats),
            wait: { time: T.pult.waited(w.minutes), color: message ? UI.green : FORM[w.form] },
            sub: address,
            label: message ? [form, T.pult.waited(w.minutes), address].join('. ') : T.pult.queueLabel(w.no, form + T.pult.repeats(w.repeats), w.minutes, address),
            onPress: () => { setReturnTo(w.id); openWaiting(w.id); },
            testID: `waiting-queue-${w.id}`,
          };
        })}
        actions={[{ label: T.crews.close, onPress: () => { setQueueOpen(false); setReturnTo(null); }, testID: 'waiting-queue-close' }]}
      />
    );
  } else if (crewPick) {
    const c = crewCard(ctx, s, crewPick);
    if (c) {
      const left = c.minutes !== null && c.state !== 'base' ? T.crewCard.left[c.state](c.minutes) : null;
      // возвращается с пустой укладкой — не свободна: едет пополнять (срез, С2)
      const state = c.state === 'back' && !c.kit ? 'toRestock' : c.state;
      panel = (
        <ProgramPanel
          testID="crew-card"
          conditions={weather}
          title={T.crewCard.head(c.no, c.kind)}
          lead={[
            T.crewCard.state[state],
            T.crewCard.kit(c.kit),
            ...(c.call ? [T.crewCard.call(c.call.no, c.call.form && c.call.form !== 'none' ? T.review.formWord[c.call.form] : null)] : []),
            ...(c.call?.address ? [T.call.address(c.call.address)] : []),
            ...(c.hospital ? [T.crewCard.hospital(c.hospital)] : []),
          ].join('\n')}
          note={left ?? undefined}
          rows={[]}
          actions={[{ label: T.crewCard.close, onPress: () => setCrewPick(null), testID: 'crew-card-close' }]}
        />
      );
    }
  }
  return (
    <View style={styles.root} onLayout={onLayout}>
      {size ? (
        <PultScene
          width={size.w}
          height={size.h}
          map={ctx.map}
          assignment={assignment}
          focus={preview?.frame}
          shiftNo={ctx.setup.week?.n}
          clock={view.clock}
          speed={x.speed}
          line={view.line}
          source={next && T.cards.short[next.source]}
          radioMessage={next?.reporter ? T.cards.radio(crewNo(next.reporter)) : undefined}
          waiting={view.waiting.map(w => ({ id: w.id, kind: w.form, source: w.source && T.cards.short[w.source], minutes: w.minutes, repeats: w.repeats, addressPending: !!w.addressPending }))}
          radio={view.radio && view.radio.what === 'died' && softOutcome() ? { ...view.radio, what: 'grave' } : view.radio}
          clinic={!assignment && !panel && !scene && !view.line && own.length ? { count: own.length, open: () => showVisit('clinic') } : undefined}
          onSkip={!assignment && !panel && !scene && canSkip(ctx, s) ? skipWaiting : undefined}
          closing={view.closing}
          remaining={view.remaining}
          dusk={duskOf(view.clock)}
          night={nightOf(view.clock)}
          overlay={zoom => <CrewLayer preview={preview} visits={visits} ctx={ctx} shift={s} pos={pos} zoom={zoom} />}
          panel={panel}
          radioOpen={!!panel && !card && !x.intro && !!(view.report || view.ask)}
          onPhone={answer}
          onWaiting={id => { if (card) return; setQueueOpen(false); setReturnTo(null); openWaiting(id); }}
          onQueue={() => { if (card) return; showVisit(undefined); showDistrict(undefined); setPick(null); setCrewPick(null); setReturnTo(null); setQueueOpen(open => !open); }}
          onMapTap={(mx, my, zoom) => {
            if (card) return;
            const crew = crewAt(ctx, s, mx, my, TAP_DP / zoom, { zoom, offsets: slots(s.crews) })
              ?? (preview ? null : crewAt(ctx, s, mx, my, TAP_DP / zoom));
            if (preview) {
              if (crew && crewOptions(ctx, s, preview.call).some(o => o.crew === crew && !o.redirect)) choose(crew);
              return;
            }
            openCrew(crew);
            if (!crew && !view.line && !view.ask && !view.report && !x.intro) {
              const hit = ctx.setup.clinic && visitAt(ctx, s, visits, mx, my, zoom, less);
              if (hit) showVisit(hit);
              else showDistrict(districtHit(ctx.map, mx, my, zoom));
            }
          }}
          onRadio={() => { if (next?.reporter) answer(); else if (!card) openCrew(view.radio?.id ?? null); }}
          onClock={togglePause}
          onSpeed={nextSpeed}
        />
      ) : null}
      {size && !panel && (!assignment || event?.active) && banner ? <HintBar text={banner} testID={conditions.length ? 'shift-conditions' : 'hint'} top={pultLayout(size.w, size.h, textScale()).map.y + 8} /> : null}
      <Control style={styles.back} onPress={onBack} accessibilityRole="button" testID="map-back">
        <Txt style={styles.backText}>{`‹ ${T.common.back}`}</Txt>
      </Control>
      {/* вставка на месте — поверх всего пульта, «Назад» тоже под ней: касание пропускает ролик */}
      {scene ? (
        <View style={StyleSheet.absoluteFill}>
          <InsertView key={scene.place} video={INSERTS[scene.place].video} still={INSERTS[scene.place].still} seconds={INSERTS[scene.place].seconds} sound={INSERTS[scene.place].sound} onDone={() => setScene(null)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#101315' },
  back: { position: 'absolute', right: 8, bottom: 6, minHeight: 30, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 15, backgroundColor: GLASS.window, borderWidth: 1, borderColor: UI.line },
  backText: { color: UI.text, fontSize: 13, fontFamily: FONTS.medium },
});
