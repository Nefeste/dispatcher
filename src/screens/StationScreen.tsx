// Экран «Станция» между сменами (срез, часть С2; docs/08-game-design.md, §15): сцена рабочего места, касание предмета —
// окно с письмом, табелем или журналом фонда. Всё, что покупается, — в окне «Закупки» (кнопка внизу; укладка на столе
// открывает его же; игра владельца 22.11.2026): укладки — заказ на выбранные бригады, расширенная укладка, склад,
// бригада, реанимобиль; с подтверждением (src/ui/dialog.tsx). Решений за перерыв — не больше трёх; станция знает
// только итоги смен (src/engine/station.ts).
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { T } from '../i18n';
import { ProgramPanel, type PanelRow } from '../scenes/panel';
import type { StationItem } from '../scenes/station/layout';
import { StationScene } from '../scenes/station/StationScene';
import { softOutcome } from '../state/session';
import { firstWeek } from '../state/week';
import { DB } from '../content/generated/db';
import { decideAndSave, readStation } from '../state/station';
import { type Choice, type StationView, stationView } from '../state/stationView';
import { Dialog, type DialogSpec } from '../ui/dialog';
import { useTextScale } from '../ui/textScale';
import { Button, Txt } from '../ui/kit';
import { ActionIcon } from '../ui/ActionIcon';
import { DESK, GLASS, UI } from '../scenes/palette';

export function StationScreen({ week, onWeek, onNext, onWeekEnd }: { week: string; onWeek: () => void; onNext: (shiftId: string) => void; onWeekEnd: () => void }) {
  const { width, height } = useWindowDimensions();
  const tight = width / useTextScale() < 300 || height < 620;
  const isLaterWeek = week !== firstWeek();
  const [scene, setScene] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<StationView | null>(null);
  const [open, setOpen] = useState<StationItem | 'shop' | null>(null);
  // какие бригады в заказе укладок; null — по умолчанию: те, что выходят на следующую смену
  const [picked, setPicked] = useState<string[] | null>(null);
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const refresh = useCallback(() => {
    void readStation(week).then(st => { setView(stationView(st, DB, week)); setPicked(null); });
  }, [week]);
  useEffect(refresh, [refresh]);
  if (!view) return <View style={styles.root} testID="station-loading" />;

  const S = T.station;
  const no = (id: string) => Number(id.split('.')[1]);
  const ask = (c: Choice) => {
    const d = c.d;
    const title = d.d === 'resus' ? S.confirm.resus(no(d.crew)) : d.d === 'crew' ? S.confirm.crew(c.base ?? '') : d.d === 'kits' ? S.confirm.kits(d.crews.map(no))
      : d.d === 'plus' ? S.confirm.plus(no(d.crew)) : S.confirm.stock(c.base ?? '');
    setDialog({
      context: 'station',
      title,
      text: S.confirm.text(c.price, view.left - 1),
      actions: [{ label: S.confirm.yes, onPress: () => void decideAndSave(c.d, week).then(refresh) }],
    });
  };
  const choiceRow = (c: Choice, text: string, sub: string, testID: string): PanelRow => ({
    key: testID,
    text,
    stacked: true,
    sub: c.no ? `${S.no[c.no]}. ${sub}` : sub,
    mark: c.d.d === 'kits' ? undefined : S.price(c.price),
    label: `${text}${c.d.d === 'kits' ? '' : `. ${S.price(c.price)}`}${c.no ? `, ${S.no[c.no]}` : ''}`,
    disabled: Boolean(c.no),
    onPress: () => { if (!c.no) ask(c); },
    testID,
  });

  let panel: React.ReactNode = null;
  if (open === 'letter') {
    const l = view.letter;
    const lines = l
      ? [
          S.letter.score(l.n, l.day, l.inNorm, l.emergency),
          S.letter.income(l.income, view.num.perShift, view.num.perInNorm),
          l.thanks ? S.letter.thanks(view.num.thanks) : S.letter.mistakes,
          ...(l.deaths ? [S.letter.deaths(l.deaths, softOutcome())] : []),
          ...(l.inquiries.length ? [S.letter.inquiry(l.inquiries)] : []),
          ...(l.longWaits ? [S.letter.longWaits(l.longWaits)] : []),
          ...(l.refusals ? [S.letter.refusals(l.refusals)] : []),
          ...(l.fine ? [S.letter.fine(l.fine)] : []),
          S.letter.end,
        ]
      : [S.letter.none];
    panel = <ProgramPanel testID="station-panel-letter" icon="mail" title={l ? S.letter.title(l.n) : S.items.letter} lead={<View style={styles.paper}>
      {lines.map((line, i) => <Txt key={i} style={[styles.entry, i === 0 && styles.subject, i === 1 && styles.credit]}>{line}</Txt>)}
    </View>} rows={[]} actions={[{ label: S.close, onPress: () => setOpen(null), testID: 'station-close' }]} />;
  } else if (open === 'roster') {
    const n = view.next;
    panel = (
      <ProgramPanel
        testID="station-panel-roster" icon="clipboard"
        title={n ? S.roster.title(n.n, n.day) : S.items.roster}
        lead={n ? <View>
          {n.roster.map(r => {
            const title = S.roster.row(r.no, r.kind, r.base);
            const supply = S.roster.kit(r.kit, r.cap);
            const tone = !r.kit ? UI.red : r.kit < r.cap ? UI.amber : UI.green;
            return (
              <View key={r.no} style={styles.record} testID={`roster-${r.no}`}>
                <View style={styles.caption}>
                  <ActionIcon name="van" size={18} color={UI.dim} />
                  <Txt style={styles.name}>{title}</Txt>
                </View>
                {r.own ? <Txt dim>{S.roster.own}</Txt> : null}
                <View style={styles.caption}>
                  <View style={styles.capacity} accessible={false}>
                    {Array.from({ length: r.cap }, (_, i) => (
                      <View key={i} style={[styles.unit, i < r.kit && { backgroundColor: tone }]} />
                    ))}
                  </View>
                  <Txt style={[styles.stock, { color: tone }]}>{supply}</Txt>
                </View>
              </View>
            );
          })}
        </View> : S.roster.none}
        rows={[]}
        actions={[
          ...(n ? [{ label: S.shopButton, onPress: () => setOpen('shop'), testID: 'station-roster-shop' }] : []),
          { label: S.close, onPress: () => setOpen(null), testID: 'station-close' },
        ]}
      />
    );
  } else if (open === 'ledger') {
    const rows = view.journal.map((e, i) => {
      const what =
        e.kind === 'shift' ? S.ledger.shift(e.n) : e.kind === 'thanks' ? S.ledger.thanks(e.n) : e.kind === 'complaint' ? S.ledger.complaint(e.n) : e.kind === 'inquiry' ? S.ledger.inquiry(e.n) : e.kind === 'late' ? S.ledger.late(e.n)
          : e.kind === 'crew' ? S.ledger.crew(e.no ?? 0, e.baseName ?? '') : e.kind === 'resus' ? S.ledger.resus(e.no ?? 0)
          : e.kind === 'plus' ? S.ledger.plus(e.no ?? 0) : e.kind === 'stock' ? S.ledger.stock(e.baseName ?? '') : S.ledger.kits((e.crews ?? []).map(no));
      return (
        <View key={i} style={styles.record}>
          <Txt style={styles.entry}>{what}</Txt>
          <Txt style={[styles.amount, e.amount < 0 && styles.expense]}>{S.ledger.amount(e.amount)}</Txt>
        </View>
      );
    });
    panel = (
      <ProgramPanel
        testID="station-panel-ledger" icon="ledger"
        title={S.ledger.title}
        lead={<View style={styles.paper}>
          <Txt dim>{S.ledger.lead}</Txt>
          {rows.length ? rows : <Txt dim>{S.ledger.empty}</Txt>}
        </View>}
        note={<Txt style={[styles.amount, view.fund < 0 && styles.negative]}>{S.ledger.total(view.fund)}</Txt>}
        rows={[]}
        actions={[{ label: S.close, onPress: () => setOpen(null), testID: 'station-close' }]}
      />
    );
  } else if (open === 'bag' || open === 'shop') {
    // «Закупки»: укладки — отметить бригады и заказать одним решением; дальше — бригады, машины, склады
    const chosen = picked ?? view.kitRows.filter(r => r.next).map(r => r.crew);
    const order = view.order(chosen);
    const toggle = (crew: string) => setPicked(chosen.includes(crew) ? chosen.filter(c => c !== crew) : [...chosen, crew]);
    const kitRows: PanelRow[] = view.kitRows.map(r => ({
      key: `kit-${r.crew}`,
      text: S.shop.kitRow(r.no, r.base, r.kit, r.cap),
      sub: `${r.next ? S.shop.kitNext : S.shop.kitLater} · ${S.price(r.price)}`,
      stacked: true,
      checked: chosen.includes(r.crew),
      feedback: chosen.includes(r.crew) ? 'disable' : 'enable',
      label: `${S.shop.kitRow(r.no, r.base, r.kit, r.cap)}. ${S.price(r.price)}${chosen.includes(r.crew) ? `, ${S.shop.chosen}` : ''}`,
      onPress: () => toggle(r.crew),
      testID: `station-kit-${r.no}`,
    }));
    const orderRow: PanelRow[] = view.kitRows.length && view.next
      ? [{ ...choiceRow(order, S.shop.order(chosen.length, order.price), S.shop.kitPrice(view.num.kitCall), 'station-kits'), disabled: Boolean(order.no) || !chosen.length }]
      : [];
    panel = (
      <ProgramPanel
        testID="station-panel-shop" icon="bag"
        title={S.shop.title}
        lead={<View style={styles.paper}>
          <Txt style={styles.entry}>{S.shop.lead(view.left)}</Txt>
          <Txt dim>{S.kits.lead(view.num.kit, view.num.restockMin)}</Txt>
          <Txt style={styles.subject}>{view.kitRows.length ? S.shop.kitsHead : S.shop.kitsFull}</Txt>
        </View>}
        rows={view.next ? [
          ...kitRows,
          ...orderRow,
          ...view.crew.map(c => choiceRow(c, S.roster.crew(c.base ?? ''), S.roster.crewSub(view.num.carB, 2 * view.num.feldsher), `station-crew-${c.d.d === 'crew' ? c.d.base : ''}`)),
          ...view.resus.map(c => choiceRow(c, S.roster.resus(c.crewNo, c.base ?? ''), S.roster.resusSub(view.num.carC, view.num.train), `station-resus-${c.crewNo}`)),
          ...view.stock.map(c => choiceRow(c, S.shop.stock(c.base ?? ''), S.shop.stockSub(view.num.fastMin, view.num.restockMin), `station-stock-${c.d.d === 'stock' ? c.d.base : ''}`)),
          ...view.plus.map(c => choiceRow(c, S.shop.plus(c.crewNo), S.shop.plusSub(view.num.plusCalls), `station-plus-${c.crewNo}`)),
        ] : []}
        empty={S.roster.none}
        actions={[{ label: S.close, onPress: () => setOpen(null), testID: 'station-close' }]}
      />
    );
  }

  const next = view.next && DB.shifts[view.next.id];
  return (
    <View style={styles.root} testID="station">
      <View style={[styles.head, tight && styles.tightHead]}>
        {isLaterWeek ? <Txt dim testID="station-week-title">{DB.weeks[week].title}</Txt> : null}
        <View style={styles.top}>
          <Txt title style={styles.title}>{S.title}</Txt>
          <Txt style={styles.pause}>{view.letter ? S.pause(view.letter.n) : S.titleWeek}</Txt>
        </View>
        <View style={styles.fund} testID="station-fund">
          <View style={styles.metric}>
            <ActionIcon name="ledger" size={17} color={UI.green} />
            <Txt style={[styles.balance, view.fund < 0 && styles.negative]}>{S.balance(view.fund)}</Txt>
          </View>
          <View style={styles.metric}>
            <View style={styles.lights}>
              {Array.from({ length: view.num.decisions }, (_, i) => <View key={i} style={[styles.light, i < view.left && styles.on]} />)}
            </View>
            <Txt style={styles.count}>{S.remaining(view.left, view.num.decisions)}</Txt>
          </View>
        </View>
      </View>
      <View style={styles.work}>
        <View style={styles.scene} onLayout={e => setScene({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          accessibilityElementsHidden={!!panel} importantForAccessibility={panel ? 'no-hide-descendants' : 'auto'}>
          {scene.h > 0 ? <StationScene width={scene.w} height={scene.h} view={view} onItem={setOpen} /> : null}
        </View>
        <View style={[styles.foot, tight && styles.tightFoot]} accessibilityElementsHidden={!!panel} importantForAccessibility={panel ? 'no-hide-descendants' : 'auto'}>
          {view.next && next ? (
            <View style={styles.preview}>
              <View style={styles.details}>
                <Txt style={styles.day}>{view.next.day}</Txt>
                <View style={styles.metric}>
                  <ActionIcon name="clock" size={16} color={UI.green} />
                  <Txt style={styles.hours}>{T.week.hours(T.pult.clock(next.start), T.pult.clock(next.start + next.length))}</Txt>
                </View>
              </View>
              <Button label={S.shopButton} icon="bag" small kind="onDark" onPress={() => setOpen('shop')} testID="station-shop" />
            </View>
          ) : null}
          <View style={styles.buttons}>
            <View style={styles.button}><Button stretch small={tight} icon={tight ? undefined : 'calendar'} label={S.toWeek} kind="onDark" onPress={onWeek} testID="station-week" /></View>
            {view.next ? (
              <View style={styles.button}><Button stretch small={tight} icon={tight ? undefined : 'headset'} label={S.next(view.next.n)} onPress={() => onNext(view.next!.id)} testID="station-next" /></View>
            ) : view.complete ? (
              <View style={styles.button}><Button stretch small={tight} icon={tight ? undefined : 'clipboard'} label={T.week.end} onPress={onWeekEnd} testID="station-weekend" /></View>
            ) : null}
          </View>
        </View>
        {panel ? <View style={styles.panel} accessibilityViewIsModal>{panel}</View> : null}
      </View>
      <Dialog spec={dialog} onClose={() => setDialog(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.bg },
  work: { flex: 1 },
  scene: { flex: 1, overflow: 'hidden' },
  head: { paddingVertical: 10, paddingHorizontal: 16, gap: 5, backgroundColor: DESK.bg, borderBottomWidth: 1, borderBottomColor: DESK.rule },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8 },
  title: { fontSize: 28, lineHeight: 34 },
  pause: { color: UI.amber, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  fund: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, borderTopWidth: 1, borderColor: DESK.rule, paddingTop: 8 },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  balance: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  tightHead: { paddingHorizontal: 12, paddingVertical: 6, gap: 3 },
  tightFoot: { paddingHorizontal: 12, paddingVertical: 8, gap: 7 },
  paper: { gap: 10 },
  entry: { fontSize: 15, lineHeight: 21 },
  subject: { color: UI.amber, fontWeight: '600', fontSize: 15, lineHeight: 21 },
  credit: { color: UI.green, fontWeight: '500' },
  record: { paddingVertical: 9, gap: 5, borderTopWidth: 1, borderColor: DESK.rule },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  name: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  capacity: { flexDirection: 'row', gap: 3 },
  unit: { width: 8, height: 12, borderRadius: 2, backgroundColor: DESK.rule },
  stock: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '500' },
  amount: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: UI.green, textAlign: 'right', fontVariant: ['tabular-nums'] },
  expense: { color: UI.amber },
  negative: { color: UI.red },
  count: { fontSize: 13, lineHeight: 18, color: UI.dim },
  lights: { flexDirection: 'row', gap: 2 },
  light: { height: 12, width: 4, borderRadius: 1, backgroundColor: UI.line },
  on: { backgroundColor: UI.amber },
  foot: { borderTopWidth: 1, borderTopColor: DESK.rule, paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  details: { flex: 1, gap: 3 },
  day: { fontWeight: '600', fontSize: 15, lineHeight: 20 },
  hours: { color: UI.green, fontSize: 14, lineHeight: 19, flexShrink: 1 },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
  panel: { ...StyleSheet.absoluteFill, backgroundColor: GLASS.scrim, justifyContent: 'flex-end' },
});
