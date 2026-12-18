// Итог недели (спецификация среза, §3, шаги 9–10; §5): семь смен этой станции и лучший итог каждой, что стало со
// станцией, снимок недели — карта района с путями бригад всех смен; «Неделя заново» — новая станция, лучшие итоги
// остаются. Только из итогов, которые знают станция и журнал недели (src/state/weekEnd.ts) — правды о больных нет.
import { Onest_400Regular } from '@expo-google-fonts/onest/400Regular';
import { Onest_500Medium } from '@expo-google-fonts/onest/500Medium';

import { useSkiaFont } from '../ui/skiaAssets';
import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { DB } from '../content/generated/db';
import { T } from '../i18n';
import { loadMap } from '../map/load';
import { weekSnapshot } from '../scenes/snapshot';
import { readBest } from '../state/progress';
import { softOutcome } from '../state/session';
import { readStation, readWeekLog, resetWeek } from '../state/station';
import { firstWeek } from '../state/week';
import { type WeekEndView, weekEnd } from '../state/weekEnd';
import { edgesOf, type WeekLog } from '../state/weekLog';
import { Dialog, type DialogSpec } from '../ui/dialog';
import { ActionIcon } from '../ui/ActionIcon';
import { DESK, GLASS, UI } from '../scenes/palette';
import { ArrivalScore } from '../ui/ArrivalScore';
import { Button, Card, Overline, Screen, Txt } from '../ui/kit';
import { saveImage } from '../ui/saveImage';
import { useTextScale } from '../ui/textScale';
import { G, R, S } from '../ui/theme';

export function WeekEndScreen({ week, onWeek }: { week: string; onWeek: () => void }) {
  const [data, setData] = useState<{ view: WeekEndView; log: WeekLog } | null>(null);
  const [snap, setSnap] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const space = useWindowDimensions().width / useTextScale();
  const title = useSkiaFont(Onest_500Medium, 44);
  const body = useSkiaFont(Onest_400Regular, 38);
  const small = useSkiaFont(Onest_400Regular, 26);
  useEffect(() => {
    let alive = true;
    void Promise.all([readStation(week), readWeekLog(week), readBest()]).then(([st, log, best]) => {
      if (alive) setData({ view: weekEnd(st, log, best, DB, week), log });
    });
    return () => { alive = false; };
  }, [week]);
  if (!data) return <View style={styles.wait} testID="week-end-loading" />;
  const { view, log } = data;
  const W = T.weekEnd;
  const soft = softOutcome();

  const onSnapshot = () => {
    if (!title || !body || !small) return;
    let png: Uint8Array | null = null;
    try {
      const city = DB.cities[DB.weeks[week].city];
      const map = loadMap(city.map);
      // пути — только если журнал записан по этой карте (другая карта — другие номера рёбер)
      const same = log.map === map.id && log.edges === map.edges.a.length;
      const shifts = view.rows.filter(r => r.played).map(r => ({ n: r.n, edges: same ? edgesOf(log.shifts.find(e => e.shift === r.id)!.paths, log.edges) : [] }));
      const lines = [
        ...view.rows.map(r => W.snapshotRow(r.n, r.day, r.played?.inNorm ?? 0, r.played?.emergency ?? 0)),
        W.snapshotStation(view.fund, view.crews.length),
      ];
      png = weekSnapshot(map, city, shifts, { title: W.snapshotTitle(DB.weeks[week].title), shifts: W.snapshotShifts, lines, osm: T.map.osm }, { title, body, small });
    } catch {
      // снимок — не главное: не вышел — так и скажем
    }
    if (!png) return setSnap(T.end.snapshotFailed);
    // у первой недели — прежнее имя файла, у следующих — с именем недели
    const file = week === firstWeek() ? 'dispetcher-03-nedelya.png' : `dispetcher-03-nedelya-${week.replace(/^week\./, '')}.png`;
    void saveImage(file, png, W.snapshot).then(ok => setSnap(ok ? T.end.snapshotSaved : T.end.snapshotFailed));
  };
  const askAgain = () => setDialog({
    context: 'reset',
    title: W.againAsk,
    text: W.againText,
    actions: [{ label: W.againYes, onPress: () => void resetWeek(week).then(onWeek) }],
  });

  const station = [
    W.crews(view.crews.map(c => W.crew(c.no, c.base)).join(', ')),
    W.trained(view.trained),
    W.letters(view.thanks, view.complaints, view.inquiries),
  ].filter(Boolean);
  return (
    <Screen
      overline={`${DB.weeks[week].title} · ${T.level.name[view.level]}`}
      title={W.title}
      testID="week-end" scrollID="week-end-scroll"
      footer={
        <>
          <View style={styles.actions}>
            <View style={styles.half}><Button stretch small={space < 410} icon={space < 330 ? undefined : 'clipboard'} label={W.toWeek} onPress={onWeek} testID="week-end-back" /></View>
            <View style={styles.half}><Button stretch small={space < 410} icon={space < 330 ? undefined : 'camera'} label={W.snapshot} kind="ghost" onPress={onSnapshot} disabled={!title || !body || !small} testID="week-end-snapshot" /></View>
          </View>
          {snap ? <Txt dim style={styles.center} testID="week-end-snapshot-done">{snap}</Txt> : null}
        </>
      }>
      <ArrivalScore week inNorm={view.total.inNorm} all={view.total.emergency} label={W.total(view.total.inNorm, view.total.emergency)}>
        {view.total.emergency > 0 ? <WeekChart rows={view.rows} /> : null}
      </ArrivalScore>
      {view.total.deaths ? (
        <Card accent={UI.red}><Txt style={styles.dead}>{W.totalDeaths(view.total.deaths, soft)}</Txt></Card>
      ) : null}
      <View style={styles.section}>
        <ActionIcon name="calendar" size={20} color={UI.amber} />
        <View style={styles.half}><Overline color={UI.amber}>{W.groups}</Overline></View>
      </View>
      <Card style={styles.list}>
        {view.rows.map((r, i) => {
          const hour = Math.floor(r.from / 3600) % 24;
          const notes = [
            r.played ? (r.played.emergency ? '' : W.played(0, 0)) : T.week.locked(r.n - 1),
            r.played?.deaths ? W.deaths(r.played.deaths, soft) : '',
            r.best && (r.best.inNorm !== r.played?.inNorm || r.best.emergency !== r.played?.emergency) ? W.best(r.best.inNorm, r.best.emergency) : '',
          ].filter(Boolean);
          return (
            <View key={r.id} style={[styles.row, i > 0 && styles.rowLine]} testID={`week-end-${r.n}`}>
              <View style={styles.rowHead}>
                <View style={styles.half}>
                  <Txt style={styles.head}>{W.row(r.n, r.day)}</Txt>
                  <View style={styles.hours}>
                    <ActionIcon name={hour < 6 || hour >= 21 ? 'moon' : hour >= 16 ? 'dusk' : 'sun'} color={UI.dim} size={16} />
                    <Txt dim>{T.week.hours(T.pult.clock(r.from), T.pult.clock(r.to))}</Txt>
                  </View>
                </View>
                {r.played ? (
                  <View style={styles.badge}>
                    <Txt style={[styles.score, { color: !r.played.emergency ? UI.dim : r.played.inNorm === r.played.emergency ? UI.green : UI.amber }]}>
                      {W.rowScore(r.played.inNorm, r.played.emergency)}
                    </Txt>
                  </View>
                ) : null}
              </View>
              {notes.length ? <Txt dim>{notes.join(' · ')}</Txt> : null}
            </View>
          );
        })}
      </Card>
      <Txt dim>{W.bestHint}</Txt>
      <Card style={styles.fund} testID="week-end-station">
        <View style={styles.section}>
          <ActionIcon name="ledger" size={20} color={UI.amber} />
          <View style={styles.half}><Overline color={UI.amber}>{W.stationHead}</Overline></View>
        </View>
        <Txt style={styles.balance}>{W.fund(view.fund)}</Txt>
        <Amount label={W.earned} amount={view.earned} />
        <Amount label={W.spent} amount={view.spent} />
        <Amount label={W.fines} amount={view.fined} />
        <View style={styles.notes}>
          <Txt style={styles.head}>{W.decisions(view.decisions)}</Txt>
          {station.map(line => <Txt key={line} dim>{line}</Txt>)}
        </View>
      </Card>
      <Button icon="again" label={W.again} kind="quiet" onPress={askAgain} testID="week-end-again" />
      <Dialog spec={dialog} onClose={() => setDialog(null)} />
    </Screen>
  );
}

function Amount({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.amount}>
      <Txt dim>{label}</Txt>
      <Txt style={styles.head}>{T.weekEnd.amount(amount)}</Txt>
    </View>
  );
}

/** Одна шкала количества вызовов для всей недели. Под графиком те же данные по сменам для диктора. */
function WeekChart({ rows }: { rows: WeekEndView['rows'] }) {
  const peak = Math.max(1, ...rows.map(r => r.played?.emergency ?? 0));
  const W = T.weekEnd;
  return (
    <View style={styles.chart} testID="week-chart">
      <Overline>{W.chart}</Overline>
      <View style={styles.graph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        {rows.map(({ id, n, played }) => {
          const all = played?.emergency ?? 0;
          const ok = played?.inNorm ?? 0;
          return (
            <View key={id} style={styles.column}>
              <View style={styles.rail} testID={`week-chart-${n}`}>
                {all ? (
                  <View testID={`week-bar-${n}`} style={[styles.bar, { height: 60 * all / peak }]}>
                    <View style={{ flex: all - ok, backgroundColor: UI.amber }} />
                    <View testID={`week-ok-${n}`} style={{ flex: ok, backgroundColor: UI.green }} />
                  </View>
                ) : <Txt dim>{W.rowScore(0, 0)}</Txt>}
              </View>
              <Txt dim>{String(n)}</Txt>
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        <View style={styles.section}><View style={styles.dot} /><Txt dim>{W.within}</Txt></View>
        <View style={styles.section}><View style={[styles.dot, styles.over]} /><Txt dim>{W.over}</Txt></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { flex: 1 },
  actions: { flexDirection: 'row', gap: G.s },
  half: { flex: 1 },
  center: { textAlign: 'center' },
  section: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  chart: { backgroundColor: UI.bg, padding: G.m, gap: 8, borderTopWidth: 1, borderColor: DESK.rule },
  graph: { flexDirection: 'row', gap: 4 },
  column: { flex: 1, gap: 4, alignItems: 'center' },
  rail: { width: '78%', maxWidth: 34, height: 60, backgroundColor: DESK.bg, borderRadius: 5, justifyContent: 'flex-end', alignItems: 'center', overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 5, overflow: 'hidden' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18, rowGap: 4 },
  dot: { width: 10, height: 10, borderRadius: 3, backgroundColor: UI.green },
  over: { backgroundColor: UI.amber },
  list: { gap: 0, paddingVertical: 0, borderTopColor: GLASS.edge },
  row: { paddingVertical: G.m, gap: 6 },
  rowLine: { borderTopWidth: 1, borderTopColor: UI.line },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  head: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  hours: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginTop: 3 },
  badge: { paddingVertical: 4, paddingHorizontal: 8, backgroundColor: UI.bg, borderRadius: 8 },
  score: { fontSize: 15, lineHeight: 21, fontWeight: '600', fontVariant: ['tabular-nums'] },
  dead: { fontSize: S.body, lineHeight: 24, color: UI.red, fontWeight: '600' },
  fund: { gap: 10, backgroundColor: DESK.bg, borderTopColor: GLASS.edge, borderRadius: R.card + 4 },
  balance: { fontWeight: '600', color: UI.green },
  amount: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'space-between' },
  notes: { borderTopWidth: 1, borderColor: UI.line, paddingTop: 10, gap: 6 },
});
