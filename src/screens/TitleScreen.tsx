// Первый экран (спецификация прототипа, §3, шаг 1; docs/13-art.md, §7): зал диспетчерской ночью, логотип игры и меню —
// окно программы на стекле внизу, под большим пальцем. «Первая неделя» — к выбору смены, а если смена не закончена —
// «Продолжить смену»; настройки и «Об игре». Две пробы прототипа — рабочее место и «Замер» — мелко под меню. Строка
// «Это игра…» (ADR 0007) всегда на виду. Части появляются по очереди; с «Меньше движения» — сразу.
import React, { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { T } from '../i18n';
import { mark } from '../state/marks';
import { hasSaved } from '../state/session';
import { DB } from '../content/generated/db';
import { readStation } from '../state/station';
import { weeksOf } from '../state/week';
import { stationView } from '../state/stationView';
import { Appear } from '../ui/anim';
import { Button, Row, Txt } from '../ui/kit';
import { C, G, R } from '../ui/theme';
import { ActionIcon } from '../ui/ActionIcon';
import { GLASS, KEY, UI } from '../scenes/palette';
import { TitleScene } from '../scenes/title/TitleScene';

/** Логотип: «Диспетчер» шрифтом Kurale и «03» в метке кумачом — как метка вызова на значке игры. */
export function Logo({ size = 46 }: { size?: number }) {
  const badge = Math.round(size * 1.02);
  return (
    <View style={styles.logo} accessible accessibilityRole="header" accessibilityLabel={T.title.name} testID="title-name">
      <Txt title fixed style={{ fontSize: size, lineHeight: Math.round(size * 1.2), color: UI.text }}>{T.title.logo.word}</Txt>
      <View style={[styles.badge, { height: badge, minWidth: badge * 1.28, borderRadius: badge / 2, paddingHorizontal: badge * 0.24 }]}>
        <Txt title fixed style={{ fontSize: Math.round(size * 0.74), lineHeight: badge, color: C.kumachInk }}>{T.title.logo.no}</Txt>
      </View>
    </View>
  );
}

function MainKey({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Row label={label} onPress={onPress} testID={testID} style={styles.main}>
      <Image accessible={false} fadeDuration={0} source={require('../../assets/controls/phones.png')} style={styles.phones} />
      <Txt style={styles.action}>{label}</Txt>
      <ActionIcon name="next" size={21} color={C.kumachInk} />
    </Row>
  );
}

export function TitleScreen({ allowWeek, onStart, onResume, onStation, onDesk, onBench, onSettings, onAbout }: { allowWeek: (week: string) => boolean; onStart: () => void; onResume: () => void; onStation: (week: string) => void; onDesk: () => void; onBench: () => void; onSettings: () => void; onAbout: () => void }) {
  const [saved, setSaved] = useState(false);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // неделя начата и не пройдена — «Продолжить неделю» ведёт на станцию, к следующей смене (спецификация среза, §3, шаг 1);
  // недель несколько (путь к 1.0, В2а) — последняя такая
  const [going, setGoing] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void hasSaved().then(x => { if (alive) setSaved(x); });
    void Promise.all(weeksOf().filter(w => allowWeek(w.id)).map(async w => {
      const st = await readStation(w.id);
      return st.done.length > 0 && !stationView(st, DB, w.id).complete ? w.id : null;
    })).then(xs => { if (alive) setGoing(xs.filter(Boolean).pop() ?? null); });
    return () => { alive = false; };
  }, [allowWeek]);
  // «Замер»: первый кадр заглавного экрана после запуска — конец холодного старта
  useEffect(() => {
    const id = requestAnimationFrame(() => mark('title', true));
    return () => cancelAnimationFrame(id);
  }, []);
  const stacked = size && size.w < 360;
  const primary = saved ? { label: T.title.resume, onPress: onResume, testID: 'title-resume' }
    : going ? { label: T.title.continueWeek, onPress: () => onStation(going), testID: 'title-week' }
    : { label: T.title.start, onPress: onStart, testID: 'title-start' };
  const row = [styles.row, stacked && styles.stack];
  const cell = [styles.half, !stacked && styles.equal];
  return (
    <View style={styles.root} onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* за стеклом — живая сцена: зал, видеостена с вызовом, огонёк телефона (§10 геймдизайна; срез, С8б) */}
      {size ? <TitleScene width={size.w} height={size.h} /> : null}
      <Appear delay={120} rise={8} duration={520} style={[styles.head, size && size.h < 680 && styles.short]}>
        <View style={styles.signal}>
          <View style={styles.lamp}><View style={styles.light} /></View>
          <Txt style={styles.over}>{T.title.over}</Txt>
        </View>
        <Logo size={size ? Math.min(52, Math.floor((size.w - 52) / 6.8)) : 42} />
        <View style={styles.signal}>
          <Image fadeDuration={0} accessible={false} style={styles.trace} source={require('../../assets/controls/trace.png')} />
          <View style={styles.line} />
        </View>
        <Txt style={styles.lead}>{T.title.lead}</Txt>
      </Appear>
      <View style={styles.gap} />
      {/* окно программы: стекло в цветах пульта (src/scenes/palette.ts), чтобы меню было частью сцены */}
      <Appear delay={320} rise={16} duration={420} style={styles.window}>
        <ScrollView contentContainerStyle={styles.scroll} testID="title-window">
          <MainKey {...primary} />
          {saved && going ? <Button icon="clipboard" label={T.title.continueWeek} kind="ghost" onPress={() => onStation(going)} testID="title-week" /> : null}
          {saved || going ? <Button icon="calendar" label={T.title.start} kind="ghost" onPress={onStart} testID="title-start" /> : null}
          <View style={row}>
            <View style={cell}><Button stretch icon="settings" label={T.title.settings} kind="ghost" small onPress={onSettings} testID="title-settings" /></View>
            <View style={cell}><Button stretch icon="info" label={T.title.about} kind="ghost" small onPress={onAbout} testID="title-about" /></View>
          </View>
          <View style={styles.probes}>
            <View style={styles.caption}>
              <Txt dim style={styles.probesHead}>{T.title.probes}</Txt>
              <View style={styles.line} />
            </View>
            <View style={row}>
              <View style={cell}><Button stretch icon="desk" label={T.title.desk} kind="quiet" small onPress={onDesk} testID="title-desk" /></View>
              <View style={cell}><Button stretch icon="pulse" label={T.title.bench} kind="quiet" small onPress={onBench} testID="title-bench" /></View>
            </View>
          </View>
        </ScrollView>
      </Appear>
      {/* ADR 0007: строка всегда на виду — под окном меню, не в прокрутке */}
      <Txt style={styles.foot} testID="title-not-training">{T.title.notTraining}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { paddingHorizontal: G.xl, paddingTop: 30, gap: G.xs, flexShrink: 0 },
  short: { paddingTop: G.l },
  signal: { flexDirection: 'row', alignItems: 'center' },
  lamp: { width: 14, height: 14, marginRight: G.s, alignItems: 'center', justifyContent: 'center', borderRadius: 7, backgroundColor: 'rgba(145,226,201,0.15)' },
  light: { width: 7, height: 7, borderRadius: 4, backgroundColor: UI.green },
  trace: { width: 108, height: 24 },
  main: { ...KEY.primary, borderBottomWidth: 4, paddingVertical: 6, paddingHorizontal: 10, flexDirection: 'row', gap: G.s, alignItems: 'center' },
  action: { flex: 1, fontWeight: '600', fontSize: 18, lineHeight: 24, color: C.kumachInk },
  phones: { width: 54, height: 48 },
  over: { color: UI.amber, fontSize: 13, lineHeight: 18, letterSpacing: 0.8, fontWeight: '600' },
  logo: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  badge: { backgroundColor: C.kumach, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderTopColor: '#fc9494', borderColor: '#d5465e', borderBottomWidth: 3, borderBottomColor: KEY.primary.borderBottomColor },
  lead: { fontSize: 16, lineHeight: 23, color: UI.text, maxWidth: 300 },
  gap: { flexGrow: 1, flexShrink: 1, minHeight: G.m },
  row: { flexDirection: 'row', gap: G.m },
  equal: { flexBasis: 0 },
  stack: { flexDirection: 'column', gap: G.xs },
  half: { flexGrow: 1, flexShrink: 1, minHeight: 48 },
  window: { flexShrink: 1, width: '93%', maxWidth: 480, alignSelf: 'center', borderRadius: R.card + 4, backgroundColor: GLASS.window, borderWidth: 1, borderColor: UI.line, borderTopColor: GLASS.edge, overflow: 'hidden' },
  scroll: { padding: G.m, paddingBottom: G.xs, gap: 10 },
  probes: { gap: 2, paddingTop: G.xs },
  caption: { flexDirection: 'row', alignItems: 'center', gap: G.m },
  line: { height: 1, flex: 1, backgroundColor: UI.line },
  probesHead: { letterSpacing: 0.7, fontSize: 12, lineHeight: 16 },
  foot: { textAlign: 'center', color: UI.dim, fontSize: 13, lineHeight: 18, paddingHorizontal: G.l, paddingTop: G.m, paddingBottom: G.m },
});
