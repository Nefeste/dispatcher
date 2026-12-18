// Загрузка смены (спецификация прототипа, §3, шаг 2; docs/13-art.md, §7): зал за стеклом, логотип, какая смена
// начинается, и полоса с настоящим ходом — картинки сцен, карта района, дороги, пути Skia и картинка района для карты в
// движении (по размеру окна карты пульта), медицина; потом — пульт. Шаги — те, что идут на самом деле: сделанный
// отмечен, идущий подсвечен; полоса плавно догоняет шаг (с «Меньше движения» — встаёт сразу). Уже загружено (вторая
// смена) — пролетает за пару кадров.
import { Asset } from 'expo-asset';
import React, { useEffect, useRef, useState } from 'react';
import { Image, type LayoutChangeEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { DB } from '../content/generated/db';
import { T } from '../i18n';
import { textScale, useTextScale } from '../ui/textScale';
import { GLASS, UI } from '../scenes/palette';
import { pultLayout } from '../scenes/pult/layout';
import { freeOf, setupOf } from '../state/free';
import { LOAD_STEPS, type LoadStep, prepare } from '../state/session';
import { useLessMotion } from '../ui/motion';
import { ActionIcon, type ActionName } from '../ui/ActionIcon';
import { useEased } from '../ui/anim';
import { Backdrop } from '../ui/Backdrop';
import { Txt } from '../ui/kit';
import { G, R } from '../ui/theme';
import { cachedLampPaths, cachedMapImage, cachedMapPaths } from '../ui/map/paths';
import { fitOf } from '../ui/map/scale';
import { Logo } from './TitleScreen';

/** Картинки сцен смены: стол пульта и звонящие — чтобы первый звонок не ждал файла. */
const PICTURES: number[] = [
  require('../../assets/scenes/pult-desk.png'),
  require('../../assets/scenes/caller-daughter.jpg'), require('../../assets/scenes/caller-daughter-street.jpg'),
  require('../../assets/scenes/caller-man.jpg'), require('../../assets/scenes/caller-man-street.jpg'),
  require('../../assets/scenes/caller-grandma.jpg'), require('../../assets/scenes/caller-grandma-street.jpg'),
  require('../../assets/scenes/caller-grandpa.jpg'), require('../../assets/scenes/caller-grandpa-street.jpg'),
  require('../../assets/scenes/caller-young.jpg'), require('../../assets/scenes/caller-young-street.jpg'),
  require('../../assets/scenes/caller-teen.jpg'), require('../../assets/scenes/caller-teen-street.jpg'),
];
// картинки не загрузились — игра идёт: сцена сама возьмёт файл, когда он понадобится
const loadPictures = () => Asset.loadAsync(PICTURES).then(() => {}, () => {});

const stepIcons: Record<LoadStep, ActionName> = {
  pictures: 'desk', map: 'map', roads: 'route', paths: 'pin', medicine: 'headset',
};

function shiftLine(shiftId: string) {
  const setup = setupOf(shiftId);
  if (!setup) return null;
  const map = DB.cities[setup.city].map;
  const a = T.pult.clock(setup.start), b = T.pult.clock(setup.start + setup.length);
  const weather = freeOf(shiftId)?.weather;
  const time = setup.week ? T.loading.shift(setup.week.n, a, b)
    : [T.week.hours(a, b), weather && T.free.weather[weather]].filter(Boolean).join(' · ');
  return { day: setup.week?.day ?? T.free.title, time, district: T.map.districts[map], winter: map === 'nn-avtozavod' };
}

/** `hold` — для сценария в браузере: загружено — экран ждёт касания, а не уходит сам. */
export function LoadingScreen({ shiftId, onReady, hold }: { shiftId: string; onReady: () => void; hold?: boolean }) {
  const [step, setStep] = useState<{ s: LoadStep; i: number }>({ s: LOAD_STEPS[0], i: 0 });
  const [done, setDone] = useState(false);
  // экран загрузки — во весь экран, как пульт: по его размеру — окно карты пульта
  const size = useRef<{ w: number; h: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  };
  useEffect(() => {
    let alive = true;
    const build = (map: Parameters<typeof cachedMapPaths>[0]) => {
      cachedMapPaths(map);
      // фонари — заранее, чтобы первый ночной кадр пульта их не строил (срез, С6)
      cachedLampPaths(map);
      const z = size.current;
      if (!z) return;
      const box = pultLayout(z.w, z.h, textScale()).map;
      cachedMapImage(map, fitOf(map, box.w, box.h));
    };
    void prepare(shiftId, (s, i) => { if (alive) setStep({ s, i }); }, build, loadPictures).then(() => {
      if (!alive) return;
      setDone(true);
      if (!hold) onReady();
    });
    return () => { alive = false; };
  }, [shiftId, onReady, hold]);
  // На старте каждого шага известны только уже выполненные. Не задерживаем готовую смену ради анимации.
  const share = done ? 1 : step.i / LOAD_STEPS.length;
  const percent = Math.round(share * 100);
  const less = useLessMotion();
  const scale = useTextScale();
  const [roadWidth, setRoadWidth] = useState(0);
  const t = useEased(share, 155);
  const fill = useAnimatedStyle(() => ({ width: `${t.value * 100}%` }));
  const drive = useAnimatedStyle(() => ({
    transform: [{ translateX: (less ? 0.48 : t.value) * Math.max(0, roadWidth - 96) }],
  }));
  const line = shiftLine(shiftId);
  const current = done ? T.loading.ready : T.loading.steps[step.s];
  const compact = scale > 1.15;
  return (
    <View style={styles.root} onLayout={onLayout}>
      <Backdrop blur={8} dim={0.62} />
      <ScrollView contentContainerStyle={styles.stack} bounces={false}>
        <Pressable android_disableSound testID="loading" style={styles.content} disabled={!hold || !done} onPress={onReady} accessible={false}>
          <View style={styles.top}><Logo size={32} /></View>
          <View style={styles.box}>
            {line ? (
              <View testID="loading-shift" style={styles.heading}>
                <Txt title style={styles.shift}>{line.day}</Txt>
                <View style={styles.meta}>
                  <ActionIcon name="clock" size={16} color={UI.amber} />
                  <Txt style={styles.time}>{line.time}</Txt>
                </View>
                <View style={styles.meta}>
                  <ActionIcon name="pin" size={16} color={UI.green} />
                  <Txt dim style={styles.district}>{line.district}</Txt>
                </View>
              </View>
            ) : null}
            <View style={[styles.road, compact && styles.shortRoad]} onLayout={e => setRoadWidth(e.nativeEvent.layout.width)}>
              <Image source={line?.winter ? require('../../assets/controls/road-winter.png') : require('../../assets/controls/road-center.png')}
                fadeDuration={0} accessible={false} resizeMode="stretch" style={styles.city} />
              <Animated.View testID="loading-car" style={[styles.car, { bottom: '11%' }, drive]}>
                <Image accessible={false} fadeDuration={0} source={require('../../assets/controls/road-van.png')} style={styles.van} />
              </Animated.View>
            </View>
            <View style={styles.status} accessible accessibilityRole="progressbar" accessibilityLabel={T.loading.label(percent, current)}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} testID="loading-progress">
              <View style={styles.bar}><Animated.View style={[styles.fill, fill]} /></View>
              <View style={styles.barRow}>
                <Txt style={styles.over}>{done ? T.loading.ready : T.loading.title}</Txt>
                <Txt style={styles.percent} testID="loading-percent">{T.loading.percent(percent)}</Txt>
              </View>
              <View style={styles.steps}>
                {LOAD_STEPS.map((s, i) => {
                  const past = done || i < step.i;
                  const now = !done && i === step.i;
                  const color = now ? UI.amber : past ? UI.green : UI.dim;
                  return (
                    <View key={s} style={[styles.stepRow, now && styles.current]}>
                      <ActionIcon name={stepIcons[s]} size={17} color={color} />
                      <Txt style={[styles.step, now && styles.stepNow]} testID={now ? 'loading-step' : undefined}>{T.loading.steps[s]}</Txt>
                      {past ? <ActionIcon name="check" color={UI.green} size={18} />
                        : <View style={[styles.dot, now && styles.dotNow]} />}
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stack: { flexGrow: 1, paddingHorizontal: G.l, paddingVertical: G.l, justifyContent: 'center' },
  content: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: G.l },
  top: { alignItems: 'center' },
  box: { borderRadius: 18, overflow: 'hidden', backgroundColor: GLASS.window, borderWidth: 1, borderColor: UI.line, borderTopColor: GLASS.edge },
  heading: { paddingHorizontal: G.l, paddingTop: G.l, paddingBottom: G.m, gap: G.xs, backgroundColor: '#0f343d' },
  shift: { fontSize: 26, lineHeight: 33 },
  meta: { flexDirection: 'row', gap: G.s, alignItems: 'center' },
  time: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '600', color: UI.amber },
  district: { flex: 1 },
  road: { height: 142, backgroundColor: '#0f343d', overflow: 'hidden' },
  shortRoad: { height: 102 },
  city: { width: '100%', height: '100%' },
  car: { position: 'absolute', left: 0 },
  van: { width: 96, height: 52 },
  status: { gap: G.m, paddingBottom: G.m },
  bar: { height: 4, backgroundColor: UI.line },
  fill: { height: 4, backgroundColor: UI.green },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: G.s, paddingHorizontal: G.l },
  over: { flex: 1, color: UI.text, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  percent: { color: UI.green, fontSize: 20, lineHeight: 26, fontWeight: '600', fontVariant: ['tabular-nums'] },
  steps: { gap: 2, paddingHorizontal: G.s },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: G.m, borderRadius: R.button, paddingHorizontal: G.s, paddingVertical: 5 },
  current: { backgroundColor: UI.panel },
  dot: { width: 8, height: 8, marginHorizontal: 5, borderRadius: 4, borderWidth: 1, borderColor: UI.dim },
  dotNow: { backgroundColor: UI.amber, borderColor: UI.amber },
  step: { flex: 1, color: UI.dim, fontSize: 14, lineHeight: 20 },
  stepNow: { color: UI.amber, fontWeight: '600' },
});
