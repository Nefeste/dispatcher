// Окно программы диспетчерской поверх монитора сцены (ADR 0009): выбор бригады, доклад и выбор больницы. Списки —
// обычные представления React Native в цветах программы (src/scenes/palette.ts): их читает экранный диктор, и строки
// переносятся сами. Касание строки — одно действие (docs/08-game-design.md, §5: «Отправить — одно касание»).
import React, { useRef, useState } from 'react';
import { T } from '../i18n';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { Feedback } from '../ui/Control';
import { Appear, Press } from '../ui/anim';
import { ActionIcon, type ActionName } from '../ui/ActionIcon';
import { Txt } from '../ui/kit';
import { R, TOUCH } from '../ui/theme';
import { GLASS, KEY, UI } from './palette';

export interface PanelRow {
  feedback?: Feedback;
  checked?: boolean;
  /** Цена и статус не должны сжимать длинное название до одной-двух букв. */
  stacked?: boolean;
  key: string;
  text: string;
  icon?: ActionName;
  /** В очереди — цвет формы и отдельный счётчик ожидания. */
  wait?: { time: string; color: string };
  /** Доезд в докладе или при выборе второй бригады. */
  eta?: string;
  /** строка под главной: вид бригады, профили больницы */
  sub?: string;
  /** пометка справа: «предлагает бригада», «снять с неотложного» */
  mark?: string;
  label: string;
  onPress: () => void;
  /** нельзя сейчас: строка приглушена, касание ничего не делает */
  disabled?: boolean;
  testID?: string;
}

export interface PanelProps {
  compact?: boolean;
  tight?: boolean;
  radio?: { id: string; time: string; subject?: string };
  title: string;
  icon?: ActionName;
  conditions?: string;
  returnTo?: string | null;
  lead?: React.ReactNode;
  hint?: React.ReactNode;
  rows: PanelRow[];
  empty?: string;
  /** строка внизу мелко: «повезут в предложенную через 1:30» */
  note?: React.ReactNode;
  actions?: { label: string; onPress: () => void; testID?: string }[];
  testID?: string;
}

export function ProgramPanel(props: PanelProps) {
  return <PanelBody key={props.radio ? props.testID + '/' + props.radio.id : props.testID} {...props} />;
}

function PanelBody({ compact, tight, radio, title, icon, lead, hint, rows, empty, note, actions, testID, returnTo, conditions }: PanelProps) {
  const list = useRef<ScrollView>(null);
  const [details, setDetails] = useState(false);
  const anchor = useRef(returnTo);
  return (
    <Appear rise={radio ? 6 : 12} duration={radio ? 145 : 200} style={[styles.root, tight && styles.flush]}>
     <View style={[styles.in, compact && styles.compact, tight && styles.tight, radio && styles.radio]} testID={testID}>
      <View style={[styles.header, radio && styles.radioHead]}>
        {radio ? <View style={styles.device}><ActionIcon name="radio" size={21} color={UI.green} /></View> : null}
        {icon ? <ActionIcon name={icon} size={20} color={UI.green} /> : null}
        <Txt style={[styles.title, radio && styles.channel, tight && styles.shortTitle]}>{title}</Txt>
        {conditions ? (
          <Press feedback={details ? 'disable' : 'enable'} testID="panel-conditions" accessibilityRole="button" accessibilityState={{ expanded: details }}
            accessibilityLabel={T.pult.conditions} style={[styles.conditions, radio && styles.weather]} pressedStyle={styles.pressed}
            onPress={() => { setDetails(!details); list.current?.scrollTo({ y: 0, animated: false }); }}>
            <Txt style={styles.note}>{T.pult.conditions}</Txt>
          </Press>
        ) : null}
      </View>
      <ScrollView testID={radio ? 'radio-list' : undefined} persistentScrollbar ref={list} style={styles.list} contentContainerStyle={[styles.listIn, radio && styles.radioList, tight && styles.closeRows]}>
        {hint}
        {radio?.subject ? <Txt style={styles.subject}>{radio.subject}</Txt> : null}
        {details && conditions ? <Txt style={styles.note} testID="panel-weather">{conditions}</Txt> : null}
        {typeof lead === 'string' ? <Txt style={styles.lead}>{lead}</Txt> : lead}
        {!rows.length && empty ? <Txt style={styles.empty}>{empty}</Txt> : null}
        {rows.map(r => (
          <Press key={r.key} onLayout={e => {
            if (r.key !== anchor.current) return;
            anchor.current = null;
            const y = e.nativeEvent.layout.y;
            requestAnimationFrame(() => list.current?.scrollTo({ y, animated: false }));
          }} feedback={r.feedback} onPress={r.onPress} disabled={r.disabled} accessibilityRole={r.checked === undefined ? "button" : "checkbox"} aria-checked={r.checked} accessibilityState={{ disabled: Boolean(r.disabled), checked: r.checked }} accessibilityLabel={r.label} testID={r.testID} style={[styles.row, r.eta && styles.destination, r.eta && r.mark && styles.offered, (r.wait || r.icon) && styles.key, compact && styles.shortRow, tight && styles.denseRow, r.checked && styles.checked, r.disabled && styles.disabled]} pressedStyle={styles.pressed}>
            {r.checked !== undefined ? <View style={[styles.check, r.checked && styles.checkOn]}>
              {r.checked ? <ActionIcon name="check" color={UI.bg} size={16} /> : null}
            </View> : null}
            {r.icon ? <ActionIcon name={r.icon} size={20} color={UI.green} /> : null}
            <View style={styles.rowText}>
              {r.eta ? (
                <>
                  <View style={styles.metric}>
                    {!r.icon ? <ActionIcon name="hospital" size={18} color={UI.green} /> : null}
                    <Txt style={styles.place}>{r.text}</Txt>
                    <ActionIcon name="next" size={15} color={UI.dim} />
                  </View>
                  <View style={styles.route}>
                    <View style={styles.metric}>
                      <ActionIcon name="route" size={16} color={UI.green} />
                      <Txt style={styles.eta}>{r.eta}</Txt>
                    </View>
                    {r.mark ? <Txt style={styles.offer}>{r.mark}</Txt> : null}
                  </View>
                </>
              ) : r.wait ? (
                <View style={styles.summary}>
                  <Txt style={[styles.form, { color: r.wait.color }]}>{r.text}</Txt>
                  <View style={styles.metric}>
                    <ActionIcon name="clock" size={14} color={UI.dim} />
                    <Txt style={styles.time}>{r.wait.time}</Txt>
                  </View>
                </View>
              ) : <Txt style={[styles.text, tight && styles.compactText, r.disabled && styles.muted]}>{r.text}</Txt>}
              {r.stacked ? (
                <View style={styles.details}>
                  {r.mark ? <Txt style={[styles.price, r.disabled && styles.muted]}>{r.mark}</Txt> : null}
                  {r.sub ? <Txt style={styles.sub}>{r.sub}</Txt> : null}
                </View>
              ) : r.sub ? <Txt style={styles.sub}>{r.sub}</Txt> : null}
            </View>
            {!r.stacked && !r.eta && r.mark ? <Txt style={[styles.mark, r.disabled && styles.muted]}>{r.mark}</Txt> : null}
          </Press>
        ))}
      </ScrollView>
      {typeof note === 'string' && radio ? (
        <View accessible accessibilityLabel={T.report.remaining(radio.time, note)} style={styles.deadline} testID="radio-deadline">
          <View style={styles.metric}>
            <ActionIcon name="clock" size={16} color={UI.amber} />
            <Txt style={styles.duration}>{radio.time}</Txt>
          </View>
          <Txt style={styles.result}>{note}</Txt>
        </View>
      ) : typeof note === 'string' ? <Txt style={styles.note}>{note}</Txt> : note}
      {actions?.length ? (
        <View style={styles.actions}>
          {actions.map(a => (
            <View key={a.label} style={[styles.actionBox, actions.length === 2 && styles.pair]}>
              <Press stretch onPress={a.onPress} accessibilityRole="button" testID={a.testID} style={[styles.action, radio && styles.answer]} pressedStyle={styles.pressed}>
                <Txt style={styles.actionText}>{a.label}</Txt>
              </Press>
            </View>
          ))}
        </View>
      ) : null}
     </View>
    </Appear>
  );
}

const styles = StyleSheet.create({
  // стекло программы (docs/13-art.md, §7): то же, что у окна меню и итога
  root: { flexShrink: 1, margin: 8 },
  in: { flexShrink: 1, padding: 14, borderRadius: R.card + 4, backgroundColor: GLASS.window, borderWidth: 1, borderColor: UI.line, borderTopColor: GLASS.edge, gap: 10 },
  flush: { margin: 0 },
  tight: { padding: 4, gap: 2 },
  compactText: { fontSize: 13, lineHeight: 17 },
  shortTitle: { fontSize: 14, lineHeight: 18, paddingHorizontal: 6 },
  closeRows: { gap: 1 },
  checked: { borderColor: UI.green, backgroundColor: UI.panel },
  check: { width: 21, height: 21, borderRadius: 6, borderWidth: 1, borderColor: UI.dim, alignItems: 'center', justifyContent: 'center' },
  checkOn: { borderColor: UI.green, backgroundColor: UI.green },
  details: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', rowGap: 3, columnGap: 10 },
  price: { color: UI.amber, fontSize: 14, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  radio: { padding: 10, gap: 6, backgroundColor: UI.bg },
  radioList: { gap: 6 },
  radioHead: { paddingBottom: 6, borderBottomWidth: 1, borderColor: UI.line },
  channel: { fontSize: 15, lineHeight: 20 },
  device: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center', borderRadius: 8, backgroundColor: UI.panel },
  weather: { minHeight: 48, paddingHorizontal: 7 },
  subject: { color: UI.green, fontSize: 16, lineHeight: 20, fontWeight: '600' },
  destination: { paddingHorizontal: 10, paddingVertical: 6 },
  offered: { borderColor: UI.amber, borderLeftWidth: 3, paddingLeft: 8 },
  place: { flex: 1, color: UI.text, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  route: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 2 },
  eta: { fontSize: 14, lineHeight: 18, color: UI.green, fontWeight: '600', fontVariant: ['tabular-nums'] },
  offer: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: UI.amber },
  deadline: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingTop: 7, borderTopWidth: 1, borderColor: UI.line },
  duration: { color: UI.amber, fontWeight: '600', fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  result: { flex: 1, fontSize: 13, lineHeight: 17, color: UI.dim },
  answer: { minHeight: 48 },
  compact: { padding: 8, gap: 6 },
  denseRow: { gap: 4, paddingHorizontal: 5 },
  shortRow: { minHeight: TOUCH, paddingVertical: 4, paddingHorizontal: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  conditions: { borderRadius: R.button, minHeight: TOUCH, paddingHorizontal: 10, justifyContent: 'center', borderWidth: 1, borderColor: UI.line },
  title: { flex: 1, color: UI.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  lead: { color: UI.text, fontSize: 14, lineHeight: 20 },
  list: { flexGrow: 0, flexShrink: 1 },
  listIn: { gap: 8 },
  empty: { color: UI.dim, fontSize: 13 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.card, backgroundColor: GLASS.panel, borderWidth: 1, borderColor: UI.line },
  key: { borderTopColor: GLASS.edge },
  pressed: { backgroundColor: GLASS.pressed, borderTopColor: UI.bg },
  disabled: { backgroundColor: UI.bg, borderStyle: 'dashed' },
  muted: { color: UI.dim },
  rowText: { flex: 1, gap: 3 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  form: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  time: { color: UI.dim, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  text: { color: UI.text, fontSize: 15, lineHeight: 20, fontWeight: '500' },
  sub: { color: UI.dim, fontSize: 13, lineHeight: 18 },
  mark: { color: UI.amber, fontSize: 13, lineHeight: 18, fontWeight: '600', maxWidth: '42%', textAlign: 'right' },
  note: { color: UI.amber, fontSize: 13, lineHeight: 18 },
  // Пара кнопок делит строку поровну. Длинная подпись переносится внутри кнопки
  // (игра владельца 22.11.2026: «Передать в поликлинику» не помещалась).
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
  actionBox: { flexGrow: 1, flexShrink: 1 },
  pair: { flexBasis: 0 },
  action: { flexGrow: 1, minHeight: TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, paddingVertical: 6, borderRadius: R.button, borderWidth: 1, borderBottomWidth: 3, ...KEY.secondary },
  actionText: { color: UI.text, fontSize: 14, lineHeight: 19, fontWeight: '500', textAlign: 'center' },
});
