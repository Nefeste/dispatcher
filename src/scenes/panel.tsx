// Окно программы диспетчерской поверх монитора сцены (ADR 0009): выбор бригады, доклад и выбор больницы. Списки —
// обычные представления React Native в цветах программы (src/scenes/palette.ts): их читает экранный диктор, и строки
// переносятся сами. Касание строки — одно действие (docs/08-game-design.md, §5: «Отправить — одно касание»).
import React, { useRef, useState } from 'react';
import { T } from '../i18n';
import { ScrollView, StyleSheet, View } from 'react-native';
import { tick } from '../audio/feedback';
import { Appear, Press } from '../ui/anim';
import { FONTS } from '../ui/fonts';
import { Txt } from '../ui/kit';
import { R } from '../ui/theme';
import { GLASS, UI } from './palette';

export interface PanelRow {
  key: string;
  text: string;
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
  title: string;
  conditions?: string;
  returnTo?: string | null;
  lead?: string;
  hint?: React.ReactNode;
  rows: PanelRow[];
  empty?: string;
  /** строка внизу мелко: «повезут в предложенную через 1:30» */
  note?: string;
  actions?: { label: string; onPress: () => void; testID?: string }[];
  testID?: string;
}

export function ProgramPanel(props: PanelProps) {
  return <PanelBody key={props.testID} {...props} />;
}

function PanelBody({ compact, title, lead, hint, rows, empty, note, actions, testID, returnTo, conditions }: PanelProps) {
  const list = useRef<ScrollView>(null);
  const [details, setDetails] = useState(false);
  const anchor = useRef(returnTo);
  return (
    <Appear rise={12} duration={200} style={styles.root}>
     <View style={[styles.in, compact && styles.compact]} testID={testID}>
      <View style={styles.header}>
        <Txt style={styles.title}>{title}</Txt>
        {conditions ? (
          <Press testID="panel-conditions" accessibilityRole="button" accessibilityState={{ expanded: details }}
            accessibilityLabel={T.pult.conditions} style={styles.conditions} pressedStyle={styles.pressed}
            onPress={() => { setDetails(!details); list.current?.scrollTo({ y: 0, animated: false }); }}>
            <Txt style={styles.note}>{T.pult.conditions}</Txt>
          </Press>
        ) : null}
      </View>
      <ScrollView persistentScrollbar ref={list} style={styles.list} contentContainerStyle={styles.listIn}>
        {hint}
        {details && conditions ? <Txt style={styles.note} testID="panel-weather">{conditions}</Txt> : null}
        {lead ? <Txt style={styles.lead}>{lead}</Txt> : null}
        {!rows.length && empty ? <Txt style={styles.empty}>{empty}</Txt> : null}
        {rows.map(r => (
          <Press key={r.key} onLayout={e => {
            if (r.key !== anchor.current) return;
            anchor.current = null;
            const y = e.nativeEvent.layout.y;
            requestAnimationFrame(() => list.current?.scrollTo({ y, animated: false }));
          }} onPress={() => { tick(); r.onPress(); }} disabled={r.disabled} accessibilityRole="button" accessibilityState={{ disabled: Boolean(r.disabled) }} accessibilityLabel={r.label} testID={r.testID} style={[styles.row, compact && styles.shortRow, r.disabled && styles.disabled]} pressedStyle={styles.pressed}>
            <View style={styles.rowText}>
              <Txt style={[styles.text, r.disabled && styles.muted]}>{r.text}</Txt>
              {r.sub ? <Txt style={styles.sub}>{r.sub}</Txt> : null}
            </View>
            {r.mark ? <Txt style={[styles.mark, r.disabled && styles.muted]}>{r.mark}</Txt> : null}
          </Press>
        ))}
      </ScrollView>
      {note ? <Txt style={styles.note}>{note}</Txt> : null}
      {actions?.length ? (
        <View style={styles.actions}>
          {actions.map(a => (
            <View key={a.label} style={styles.actionBox}>
              <Press onPress={() => { tick(); a.onPress(); }} accessibilityRole="button" testID={a.testID} style={styles.action} pressedStyle={styles.pressed}>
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
  compact: { padding: 8, gap: 6 },
  shortRow: { minHeight: 44, paddingVertical: 4, paddingHorizontal: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  conditions: { borderRadius: R.button, minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', borderWidth: 1, borderColor: UI.line },
  title: { flex: 1, color: UI.text, fontSize: 16, lineHeight: 22, fontFamily: FONTS.bold },
  lead: { color: UI.text, fontSize: 14, lineHeight: 20 },
  list: { flexGrow: 0, flexShrink: 1 },
  listIn: { gap: 8 },
  empty: { color: UI.dim, fontSize: 13 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.card, backgroundColor: GLASS.panel, borderWidth: 1, borderColor: UI.line },
  pressed: { backgroundColor: GLASS.pressed },
  disabled: { backgroundColor: UI.bg, borderStyle: 'dashed' },
  muted: { color: UI.dim },
  rowText: { flex: 1, gap: 2 },
  text: { color: UI.text, fontSize: 14, lineHeight: 19, fontFamily: FONTS.medium },
  sub: { color: UI.dim, fontSize: 12, lineHeight: 17 },
  mark: { color: UI.amber, fontSize: 12 },
  note: { color: UI.amber, fontSize: 12, lineHeight: 17 },
  // кнопки переносятся в следующую строку и растягиваются; длинная подпись переносится внутри кнопки — текст не выходит
  // за край (игра владельца 22.11.2026: «Передать в поликлинику» не помещалась)
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
  actionBox: { flexGrow: 1, flexShrink: 1 },
  action: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: R.button, borderWidth: 1, borderColor: UI.line, backgroundColor: GLASS.panel },
  actionText: { color: UI.text, fontSize: 14, lineHeight: 19, fontFamily: FONTS.medium, textAlign: 'center' },
});
