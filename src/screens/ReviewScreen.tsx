// Итог и разбор смены (часть П6; спецификация прототипа, §3, шаги 8–10; docs/08-game-design.md, §7; вид —
// docs/13-art.md, §7): главное число крупно, сводка,
// главная ошибка с переходом к её вызову, все вызовы смены; «Ещё раз» — та же смена с новым зерном. Правда о больных
// открывается здесь — смена закрыта (ADR 0005).
import { Onest_400Regular } from '@expo-google-fonts/onest/400Regular';
import { Onest_500Medium } from '@expo-google-fonts/onest/500Medium';

import { useSkiaFont } from '../ui/skiaAssets';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { cue } from '../audio/feedback';
import { T } from '../i18n';
import type { ReviewRow } from '../state/reviewView';
import { mistakeCost, mistakeText, mistakeWhy, tierWord } from './reviewWords';
import { eventView } from '../state/eventView';
import { cardHistory } from '../state/cardView';
import { reviewView } from '../state/reviewView';
import { shiftSnapshot } from '../scenes/snapshot';
import { DEFAULT_LEVEL } from '../content/types';
import type { Best } from '../state/progress';
import { softOutcome, useSession } from '../state/session';
import { saveImage } from '../ui/saveImage';
import { ActionIcon, type ActionName } from '../ui/ActionIcon';
import { useTextScale } from '../ui/textScale';
import { DESK, FORM, GLASS, UI } from '../scenes/palette';
import { ArrivalScore } from '../ui/ArrivalScore';
import { useCountUp } from '../ui/anim';
import { Button, Card, Overline, Row, Screen, Txt } from '../ui/kit';
import { G, S } from '../ui/theme';

/** Какой смене уже сыграли «смена окончена». */
let chimed: string | null = null;

/** Буква формы в кружке: цвет и буква — цвет не единственный знак. */
function FormMark({ form }: { form: ReviewRow['decided'] }) {
  const color = form === 'emergency' ? FORM.emergency : form === 'urgent' ? FORM.urgent : UI.dim;
  return (
    <View style={[styles.form, { borderColor: color }]}>
      <Txt style={[styles.formText, { color }]}>{form ? T.review.form[form] : '·'}</Txt>
    </View>
  );
}

function CallRow({ r, onPress }: { r: ReviewRow; onPress: () => void }) {
  const late = T.review.late(r.late);
  const bad = r.tier === 'died';
  return (
    <Row
      onPress={onPress}
      label={T.review.rowLabel(r.no, r.decided ? T.review.formWord[r.decided] : '—', T.review.formWord[r.real], late)}
      testID={`review-row-${r.no}`}
      style={[styles.row, r.mistakes ? styles.rowBad : null]}>
      <View style={styles.rowHead}>
        <Txt style={styles.rowNo}>{T.review.row(r.no, T.pult.clock(r.clock))}</Txt>
        <View style={styles.forms}>
          <FormMark form={r.decided} />
          <Txt dim style={styles.arrow}>→</Txt>
          <FormMark form={r.real} />
        </View>
        <Txt style={r.late !== null && r.late > 0 ? styles.lateBad : styles.late}>{r.transfer ? `${late} · ${T.review.transfer}` : late}</Txt>
      </View>
      <Txt dim style={styles.first} numberOfLines={2}>{r.first}</Txt>
      <View style={styles.marks}>
        <Txt style={bad ? styles.mark : styles.markDim} testID={`review-tier-${r.no}`}>{tierWord(r.tier, softOutcome())}</Txt>
        {r.mistakes ? <Txt style={styles.mark}>{`· ${T.review.hasMistake}`}</Txt> : r.unlucky ? <Txt style={styles.markDim}>{`· ${T.review.unluckyMark}`}</Txt> : null}
      </View>
    </Row>
  );
}

export function ReviewScreen({ onCall, onAgain, onHome }: { onCall: (id: string) => void; onAgain: () => void; onHome: () => void }) {
  // смена недели: итог — на станцию (срез, С2), дальше — «К станции»
  const x = useSession();
  const { width, fontScale } = useWindowDimensions();
  const stacked = (width - 40) / (useTextScale() * Math.max(1, fontScale)) < 318;
  const view = useMemo(() => (x ? reviewView(x.ctx, x.s) : null), [x]);
  // Сессия уже записывает итог. Экран только показывает его.
  const [best, setBest] = useState<{ before: Best | null; isBest: boolean } | null>(null);
  const [snap, setSnap] = useState<string | null>(null);
  const title = useSkiaFont(Onest_500Medium, 44);
  const body = useSkiaFont(Onest_400Regular, 38);
  const small = useSkiaFont(Onest_400Regular, 26);
  const shift = x?.ctx.setup.id;
  const seed = x?.s.seed;
  const level = x?.ctx.setup.level ?? DEFAULT_LEVEL;
  useEffect(() => {
    if (!x?.result) return;
    let alive = true;
    void x.result.then(r => { if (alive) setBest(r); });
    return () => { alive = false; };
  }, [x]);
  // конец смены — три тихие ноты, один раз на смену (возврат из разбора вызова их не повторяет)
  useEffect(() => {
    if (!shift || seed === undefined) return;
    const key = `${shift}:${seed}`;
    if (chimed === key) return;
    chimed = key;
    cue('done');
  }, [shift, seed]);
  if (!view || !x) return null;
  const t = view.totals;
  const minutes = Math.max(1, Math.round(x.played / 60_000));
  const lines = [
    T.end.emergency(t.inNorm, t.emergency),
    T.end.urgent(t.urgentMedian === null ? null : Math.round(t.urgentMedian / 60_000)),
    T.end.accepted(t.accepted),
  ];
  const onSnapshot = () => {
    if (!title || !body || !small) return;
    let png: Uint8Array | null = null;
    try {
      const w = x.ctx.setup;
      png = shiftSnapshot(x.ctx, x.s, { title: T.end.snapshotTitle(w.week?.day ?? T.free.day, T.pult.clock(w.start), T.pult.clock(w.start + w.length)), crews: T.end.snapshotCrews, lines, osm: T.map.osm }, { title, body, small });
    } catch {
      // снимок — не главное: не вышел — так и скажем
    }
    if (!png) return setSnap(T.end.snapshotFailed);
    void saveImage(`dispetcher-03-smena-${x.s.seed}.png`, png, T.end.snapshot).then(ok => setSnap(ok ? T.end.snapshotSaved : T.end.snapshotFailed));
  };
  const w = x.ctx.setup;
  return (
    <Screen
      overline={T.end.shift(w.week?.day ?? T.free.day, T.pult.clock(w.start), T.pult.clock(w.start + w.length))}
      title={T.end.title}
      lead={T.level.label(T.level.name[level])}
      testID="end"
      scrollID="review-scroll"
      footer={
        <>
          <Button icon="clipboard" label={w.week ? T.week.toStation : T.week.toWeek} disabled={!best} onPress={onHome} testID="end-home" />
          <View style={styles.actions}>
            {level !== 'expert' ? <View style={styles.half}><Button stretch icon="again" label={T.review.again} kind="ghost" small disabled={!best} onPress={onAgain} testID="review-again" /></View> : null}
            <View style={styles.half}><Button stretch icon="camera" label={T.end.snapshot} kind="ghost" small onPress={onSnapshot} disabled={!title || !body || !small} testID="end-snapshot" /></View>
          </View>
          {snap ? <Txt dim style={styles.center} testID="end-snapshot-done">{snap}</Txt> : null}
        </>
      }>
      <ArrivalScore inNorm={t.inNorm} all={t.emergency} label={lines[0]}>
        <View style={[styles.tiles, stacked && styles.stacked]} testID="review-metrics">
          <Tile icon="clock" stacked={stacked} value={t.urgentMedian === null ? null : Math.round(t.urgentMedian / 60_000)}
            label={t.urgentMedian === null ? T.end.tile.noUrgent : T.end.tile.urgent} read={lines[1]} delay={150} />
          <Tile icon="headset" stacked={stacked} value={t.accepted} label={T.end.tile.accepted(t.accepted)} read={lines[2]} delay={300} />
          <Tile icon="desk" stacked={stacked} value={minutes} label={T.end.tile.played(minutes)} read={T.end.played(minutes)} delay={450} />
        </View>
      </ArrivalScore>
      {view.deaths ? (
        <View style={styles.outcome} testID="end-deaths">
          <ActionIcon name="pulse" size={20} color={UI.red} />
          <Txt style={styles.dead}>{T.review.deaths(view.deaths, softOutcome())}</Txt>
        </View>
      ) : null}
      {best && best.before ? (
        <Txt dim style={best.isBest ? styles.newBest : undefined} testID="end-best">{best.isBest ? T.end.newBest : T.end.best(best.before.inNorm, best.before.emergency)}</Txt>
      ) : null}
      <Card accent={view.main ? UI.red : UI.green} style={styles.main} testID="review-main">
        <View style={styles.section}>
          <ActionIcon name="clipboard" size={18} color={view.main ? UI.red : UI.green} />
          <Overline color={view.main ? UI.red : UI.green}>{T.review.mainHead}</Overline>
        </View>
        {view.main ? (
          <>
            <Txt style={styles.mainText}>{T.review.mainLine(view.main.row.no, mistakeText(view.main.mistake))}</Txt>
            <Txt dim testID="review-main-why">{mistakeWhy(view.main.mistake)}</Txt>
            {view.main.mistake.cost ? <Txt dim>{mistakeCost(view.main.mistake)}</Txt> : null}
            <Button icon="message" label={T.review.toCall} kind="ghost" small onPress={() => onCall(view.main!.row.id)} testID="review-main-call" />
          </>
        ) : (
          <Txt>{x.s.cards?.some(k => k.error === 'order') ? T.cards.errors.order : T.review.noMistakes}</Txt>
        )}
      </Card>
      {x.ctx.setup.event ? <Card testID="event-history">
        <Overline>{T.events.history}</Overline>
        <Txt>{eventView(x.ctx, x.s.t)?.plan}</Txt>
      </Card> : null}
      {x.s.cards?.length ? <Card testID="dispatch-history">
        <Overline>{T.cards.log}</Overline>
        {cardHistory(x.ctx, x.s).map(k => <View key={k.id} style={styles.history}>
          <Txt style={styles.rowNo}>{k.title}</Txt>
          <Txt dim>{k.body}</Txt>
          {k.error ? <Txt style={{ color: UI.amber }}>{k.error}</Txt> : null}
        </View>)}
      </Card> : null}
      <View style={styles.listHead}>
        <Overline>{T.review.callsHead}</Overline>
        <Txt dim style={styles.first}>{T.review.legend}</Txt>
      </View>
      {view.rows.map(r => <CallRow key={r.id} r={r} onPress={() => onCall(r.id)} />)}
    </Screen>
  );
}

function Tile({ value, label, read, delay, icon, stacked }: {
  value: number | null; label: string; read: string; delay: number; icon: ActionName; stacked: boolean;
}) {
  const n = useCountUp(value ?? 0, delay);
  return (
    <View accessible accessibilityLabel={read} style={[styles.metric, stacked ? styles.horizontal : styles.column]}>
      <View style={styles.figure}>
        <ActionIcon name={icon} size={18} color={UI.green} />
        <Txt style={styles.value}>{value === null ? '—' : String(n)}</Txt>
      </View>
      <Txt dim style={[styles.metricLabel, stacked && styles.wideLabel]}>{label}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', backgroundColor: DESK.light, paddingVertical: 12, paddingHorizontal: 4, borderTopWidth: 1, borderColor: DESK.rule },
  stacked: { flexDirection: 'column', gap: 8 },
  metric: { paddingHorizontal: 10, gap: 4 },
  column: { flex: 1 },
  horizontal: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  figure: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  value: { fontSize: 24, lineHeight: 30, fontWeight: '600', fontVariant: ['tabular-nums'] },
  metricLabel: { fontSize: 13, lineHeight: 17 },
  wideLabel: { flex: 1, textAlign: 'right' },
  section: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  outcome: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 6 },
  main: { gap: G.s, borderTopColor: GLASS.edge },
  history: { gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: DESK.rule },
  mainText: { fontSize: S.body, lineHeight: 24, fontWeight: '500' },
  listHead: { gap: 2, marginTop: G.s },
  row: { gap: 8, borderTopColor: GLASS.edge },
  rowBad: { borderLeftWidth: 3, borderLeftColor: UI.red },
  rowHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: G.s },
  rowNo: { fontSize: S.small, fontWeight: '600', flexGrow: 1 },
  forms: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 4, backgroundColor: UI.bg, borderRadius: 16 },
  form: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  formText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  arrow: { fontSize: 13, lineHeight: 16 },
  late: { fontSize: S.small, color: UI.green, minWidth: 64, textAlign: 'right' },
  lateBad: { fontSize: S.small, color: UI.red, fontWeight: '600', minWidth: 64, textAlign: 'right' },
  dead: { flex: 1, fontSize: 15, lineHeight: 21, color: UI.red, fontWeight: '600' },
  first: { fontSize: S.small },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  mark: { fontSize: 13, lineHeight: 18, color: UI.red },
  markDim: { fontSize: 13, lineHeight: 18, color: UI.dim },
  newBest: { color: UI.green, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: G.s },
  half: { flex: 1 },
  center: { textAlign: 'center' },
});
