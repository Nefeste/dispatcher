// Настройки (docs/08-game-design.md, §10): автопауза на звонке, звук, отклик телефона, «Меньше движения» (ADR устава
// 0023, правило 6: не выбрано — как в системе телефона), «Мягкий исход» (срез, С3), размер текста в трёх ступенях
// (§12; срез, С8б). Пишутся сразу.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { setFeedback, cue } from '../audio/feedback';
import { T } from '../i18n';
import { setAutopause, setSoftOutcome } from '../state/session';
import { lessMotionOf, type Settings } from '../state/settings';
import { saveSettings } from '../state/storage';
import { ActionIcon } from '../ui/ActionIcon';
import { GLASS, UI } from '../scenes/palette';
import { Button, Card, Overline, Row, Screen, Toggle, Txt } from '../ui/kit';
import { setLessMotion } from '../ui/motion';
import { Appear, Press } from '../ui/anim';
import { TEXT_SCALES, setTextSize } from '../ui/textScale';
import { G, S } from '../ui/theme';

type Key = 'autopause' | 'sound' | 'haptics' | 'lessMotion' | 'softOutcome';

export function SettingsScreen({ settings, system, onChange, onBack, onReport }: { settings: Settings; system: boolean; onChange: (s: Settings) => void; onBack: () => void; onReport: () => void }) {
  const [s, setS] = useState(settings);
  const value = (k: Key) => (k === 'lessMotion' ? lessMotionOf(s, system) : s[k]);
  const toggle = (k: Key) => {
    const next: Settings = { ...s, [k]: !value(k) };
    setS(next);
    onChange(next);
    void saveSettings(next);
    setFeedback(next);
    cue(next[k] ? 'enable' : 'disable');
    setLessMotion(lessMotionOf(next, system));
    setAutopause(next.autopause);
    setSoftOutcome(next.softOutcome);
  };
  const choose = (textSize: Settings['textSize']) => {
    if (s.textSize === textSize) return;
    cue('step');
    const next = { ...s, textSize };
    setS(next);
    onChange(next);
    void saveSettings(next);
    setTextSize(textSize);
  };
  const group = (title: string, keys: Key[]) => (
    <View style={styles.group}>
      <Overline color={UI.amber}>{title}</Overline>
      <Card style={styles.bank}>
        {keys.map((k, i) => (
          <Row key={k} feedback={false} onPress={() => toggle(k)} role="switch" checked={value(k)}
            label={[T.settings[k].name, T.settings[k].hint].join('. ')} testID={`settings-${k}`}
            style={[styles.row, i > 0 && styles.divider]}>
            <View style={styles.text}>
              <View style={styles.caption}>
                <View style={styles.icon}><ActionIcon name={k} size={19} color={value(k) ? UI.green : UI.dim} /></View>
                <Txt style={styles.name}>{T.settings[k].name}</Txt>
              </View>
              <Txt dim style={styles.hint}>{T.settings[k].hint}</Txt>
            </View>
            <Toggle on={value(k)} word={value(k) ? T.settings.on : T.settings.off} />
          </Row>
        ))}
      </Card>
    </View>
  );
  const size = T.settings.textSize;
  return (
    <Screen title={T.settings.title} scrollID="settings"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="settings-back" />}>
      <Card style={styles.fonts} testID="settings-textSize">
        <View style={styles.caption}>
          <Txt style={styles.name}>{size.name}</Txt>
          <Txt style={styles.current}>{size.steps[s.textSize]}</Txt>
        </View>
        <View style={styles.samples}>
          {([0, 1, 2] as const).map(i => {
            const active = s.textSize === i;
            return (
              <View key={i} style={styles.cell}>
                <Press feedback={false} testID={`settings-size-${i}`} accessibilityRole="radio" aria-checked={active}
                  accessibilityLabel={size.steps[i]} onPress={() => choose(i)}
                  style={[styles.key, active && styles.selected]} pressedStyle={styles.pressed}>
                  <Txt fixed style={[styles.sample, { fontSize: Math.round(20 * TEXT_SCALES[i]) }, active && styles.ink]}>{T.settings.sample}</Txt>
                  {active ? <Appear duration={140} rise={3} style={styles.check}><ActionIcon name="check" color={UI.bg} size={14} /></Appear> : null}
                </Press>
              </View>
            );
          })}
        </View>
        <Txt dim style={styles.hint}>{size.hint}</Txt>
      </Card>
      {group(T.settings.shift, ['autopause', 'lessMotion', 'softOutcome'])}
      {group(T.settings.alerts, ['sound', 'haptics'])}
      <Button icon="message" label={T.about.report} kind="ghost" small onPress={onReport} testID="settings-report" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: G.s, marginTop: 4 },
  bank: { padding: 0, gap: 0, overflow: 'hidden', borderTopColor: GLASS.edge },
  row: { flexDirection: 'row', alignItems: 'center', gap: G.m, padding: G.m, borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent' },
  divider: { borderTopWidth: 1, borderTopColor: UI.line },
  text: { flex: 1, gap: 4 },
  caption: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  icon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: UI.bg },
  name: { flex: 1, fontSize: S.body, fontWeight: '600', lineHeight: 22 },
  hint: { fontSize: S.small, lineHeight: 19 },
  fonts: { gap: 9, padding: G.m, borderTopColor: GLASS.edge },
  current: { fontSize: 14, fontWeight: '500', color: UI.green },
  samples: { flexDirection: 'row', gap: G.s },
  cell: { flex: 1 },
  key: { minHeight: 52, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderBottomWidth: 3, borderColor: UI.line, backgroundColor: UI.bg },
  selected: { backgroundColor: UI.green, borderColor: '#b7f3e0', borderBottomColor: '#548e83' },
  sample: { fontWeight: '500', lineHeight: 34 },
  ink: { color: UI.bg },
  check: { position: 'absolute', right: 3, top: 3 },
  pressed: { opacity: 0.8 },
});
