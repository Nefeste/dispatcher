// из shelter: src/ui/kit.tsx @ 396daee — текст, кнопка, карточка на токенах студии (src/ui/theme.ts).
// Изменено (премиум-отделка 22.11.2026; docs/13-art.md, §7): всё — тёмная программа диспетчерской на стекле поверх
// зала (цвета — src/scenes/palette.ts, «горница вечером» брендбука); у кнопки отклик на палец; экран программы с
// фоном зала, заголовком и нижней полосой действий; переключатель, плитка числа.
import React from 'react';
import { ScrollView, useWindowDimensions, type StyleProp, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import type { Feedback } from './Control';
import { GLASS, KEY, UI } from '../scenes/palette';
import { Appear, Press, useEased } from './anim';
import { ActionIcon, type ActionName } from './ActionIcon';
import { Backdrop } from './Backdrop';
import { C, G, R, S, TOUCH } from './theme';
import { FONTS } from './fonts';
import { useTextScale } from './textScale';

/**
 * Начертание — отдельный файл шрифта: жирность из стиля превращается в семейство Onest нужной
 * толщины (на Android `fontWeight` у своего шрифта не выбирает файл). Заголовок — Kurale, без жирности.
 */
function face(style: TextStyle | undefined, title: boolean): TextStyle {
  if (title) return { fontFamily: FONTS.title, fontWeight: 'normal' };
  const w = String(style?.fontWeight ?? '400');
  if (w === 'bold' || Number(w) >= 600) return { fontFamily: FONTS.bold, fontWeight: 'normal' };
  if (Number(w) === 500) return { fontFamily: FONTS.medium, fontWeight: 'normal' };
  return { fontFamily: FONTS.body };
}

/** Размер и высота строки — по ступени размера текста (src/ui/textScale.ts). */
function scaled(style: TextStyle, k: number): TextStyle {
  if (k === 1) return {};
  const out: TextStyle = {};
  if (typeof style.fontSize === 'number') out.fontSize = Math.round(style.fontSize * k);
  if (typeof style.lineHeight === 'number') out.lineHeight = Math.round(style.lineHeight * k);
  return out;
}

/** `fixed` — размер не растёт со ступенью текста: логотип. */
export function Txt({ children, style, dim, title, testID, numberOfLines, fixed, selectable }: { children: React.ReactNode; style?: StyleProp<TextStyle>; dim?: boolean; title?: boolean; testID?: string; numberOfLines?: number; fixed?: boolean; selectable?: boolean }) {
  const scale = useTextScale();
  const k = fixed ? 1 : scale;
  const own = StyleSheet.flatten(style) as TextStyle | undefined;
  const flat = StyleSheet.flatten([styles.text, dim && styles.dim, title && styles.title, own]) as TextStyle;
  return <Text selectable={selectable} accessibilityRole={title ? 'header' : undefined} testID={testID} numberOfLines={numberOfLines} style={[flat, scaled(flat, k), face(own, !!title)]}>{children}</Text>;
}

/** Мелкая подпись раздела с разрядкой: «Главная ошибка», «Вызовы смены». */
export function Overline({ children, color, testID }: { children: string; color?: string; testID?: string }) {
  return <Txt testID={testID} style={[styles.overline, color ? { color } : null]}>{children}</Txt>;
}

/** Кумачовая черта под заголовком, как на заглавном экране. */
export function TitleRule() {
  return <View style={styles.rule}><View style={styles.thread} /></View>;
}

export type ButtonKind = 'primary' | 'ghost' | 'onDark' | 'quiet';

/** Кнопка. Главная — кумач, на экране одна (брендбук); остальные — стекло с линией; «тихая» — только текст. */
export function Button({ label, icon, onPress, kind = 'primary', disabled, testID, small, stretch }: { stretch?: boolean; label: string; icon?: ActionName; onPress: () => void; kind?: ButtonKind; disabled?: boolean; testID?: string; small?: boolean }) {
  const k = useTextScale();
  const narrow = useWindowDimensions().width / k < 300;
  const ghost = kind === 'ghost' || kind === 'onDark';
  return (
    <Press
      testID={testID}
      stretch={stretch}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, stretch && styles.stretch, small && styles.small, icon && styles.withIcon, narrow && styles.narrowKey, ghost && styles.ghost, kind === 'quiet' && styles.quiet, disabled && styles.disabled]}
      pressedStyle={kind === 'primary' ? styles.primaryDown : styles.ghostDown}>
      {icon ? <ActionIcon name={icon} size={small ? 18 : 22} color={ghost ? UI.green : kind === 'quiet' ? UI.dim : C.kumachInk} /> : null}
      <Text style={[styles.buttonText, kind !== 'primary' && styles.ghostText, kind === 'quiet' && styles.quietText, small && styles.smallText, scaled(small ? styles.smallText : styles.buttonText, k)]}>{label}</Text>
    </Press>
  );
}

export function Card({ children, style, onPress, testID, accent }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; testID?: string; accent?: string }) {
  const edge = accent ? { borderLeftWidth: 3, borderLeftColor: accent } : null;
  if (!onPress) return <View testID={testID} style={[styles.card, edge, style]}>{children}</View>;
  return (
    <Press testID={testID} onPress={onPress} style={[styles.card, edge, style]} pressedStyle={styles.ghostDown}>
      {children}
    </Press>
  );
}

/** Нажимаемая строка списка на стекле: смена недели, вызов разбора, настройка. */
export function Row({ children, onPress, disabled, style, testID, label, role = 'button', checked, expanded, feedback }: { feedback?: Feedback; children: React.ReactNode; onPress: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string; label?: string; role?: 'button' | 'switch'; checked?: boolean; expanded?: boolean }) {
  return (
    <Press
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      feedback={feedback}
      accessibilityRole={role}
      accessibilityLabel={label}
      aria-expanded={expanded}
      aria-checked={role === 'switch' ? !!checked : undefined}
      aria-disabled={!!disabled}
      style={[styles.card, styles.row, disabled && styles.locked, style]}
      pressedStyle={styles.ghostDown}>
      {children}
    </Press>
  );
}

/** Переключатель: бегунок и слово — цвет не единственный знак (§12 геймдизайна). */
export function Toggle({ on, word }: { on: boolean; word: string }) {
  const target = on ? 1 : 0;
  const t = useEased(target, 155, target);
  const rail = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(t.value, [0, 1], [UI.bg, UI.green]),
  }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: t.value * 22 }, { scaleX: 1 + 0.4 * t.value * (1 - t.value) }],
  }));
  return (
    <View style={styles.toggle}>
      <Animated.View style={[styles.track, on && styles.trackOn, rail]}>
        <Animated.View testID="switch-knob" style={[styles.knob, on && styles.knobOn, knob]}>
          {on ? <ActionIcon name="check" color={UI.bg} size={17} /> : <View style={styles.minus} />}
        </Animated.View>
      </Animated.View>
      <Txt style={[styles.toggleWord, on && styles.toggleOn]}>{word}</Txt>
    </View>
  );
}

/** Плитка числа на итоге: число крупно, подпись под ним. */
export function Stat({ value, label, tone, testID }: { value: string; label: string; tone?: string; testID?: string }) {
  const scale = useTextScale();
  return (
    <View style={[styles.stat, { minWidth: 96 * scale }]} testID={testID}>
      <Txt style={[styles.statValue, tone ? { color: tone } : null]}>{value}</Txt>
      <Txt dim style={styles.statLabel}>{label}</Txt>
    </View>
  );
}

/** Полоса доли: сколько из скольких. Заполняется плавно; с «Меньше движения» — сразу. */
export function Meter({ share, color = UI.green, height = 6 }: { share: number; color?: string; height?: number }) {
  const t = useEased(Math.min(1, Math.max(0, share)), 700);
  const fill = useAnimatedStyle(() => ({ width: `${t.value * 100}%` }));
  return (
    <View style={[styles.meter, { height, borderRadius: height / 2 }]}>
      <Animated.View style={[{ height, borderRadius: height / 2, backgroundColor: color }, fill]} />
    </View>
  );
}

/**
 * Экран программы (заглавный — свой): зал за стеклом, заголовок Kurale, прокрутка, внизу — полоса действий, всегда на
 * виду и под большим пальцем. Части появляются по очереди; с «Меньше движения» — сразу.
 */
export function Screen({ title, action, lead, overline, children, footer, testID, scrollID }: { title: string; action?: React.ReactNode; lead?: string; overline?: string; children: React.ReactNode; footer?: React.ReactNode; testID?: string; scrollID?: string }) {
  const { width, height } = useWindowDimensions();
  const narrow = width / useTextScale() < 310 || height < 620;
  return (
    <View style={styles.screen} testID={testID}>
      <Backdrop />
      <ScrollView style={styles.flex} contentContainerStyle={[styles.screenIn, narrow && styles.tightScreen]} testID={scrollID}>
        <View style={[styles.head, narrow && styles.tightHead]}>
          {overline ? <Overline color={UI.amber}>{overline}</Overline> : null}
          {action ? <View style={styles.heading}>
            <Txt title style={[styles.screenTitle, styles.headingText, narrow && styles.tightTitle]}>{title}</Txt>
            {action}
          </View> : <Txt title style={[styles.screenTitle, narrow && styles.tightTitle]}>{title}</Txt>}
          <TitleRule />
          {lead ? <Txt dim>{lead}</Txt> : null}
        </View>
        <Appear duration={200} rise={4} style={styles.body}>{children}</Appear>
      </ScrollView>
      {footer ? <View style={[styles.footer, narrow && styles.tightFoot]}>{footer}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  text: { color: UI.text, fontSize: S.body, lineHeight: 24 },
  dim: { color: UI.dim, fontSize: S.small, lineHeight: 20 },
  title: { fontSize: S.title, lineHeight: 34 },
  overline: { color: UI.dim, fontSize: 13, lineHeight: 18, letterSpacing: 0.8, fontWeight: '600' },
  button: {
    ...KEY.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: G.s,
    minHeight: 52, borderRadius: R.button, borderWidth: 1, borderBottomWidth: 3,
    paddingTop: 14, paddingBottom: 12, paddingHorizontal: 18,
  },
  stretch: { flexGrow: 1 },
  narrowKey: { paddingHorizontal: 7, gap: 5 },
  small: { minHeight: TOUCH, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 10 },
  withIcon: { paddingHorizontal: G.s },
  ghost: KEY.secondary,
  quiet: { backgroundColor: 'transparent', borderColor: 'transparent', borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  disabled: { opacity: 0.45 },
  primaryDown: { backgroundColor: '#8f1126', borderTopColor: KEY.primary.borderBottomColor, borderBottomColor: '#8f1126' },
  ghostDown: { backgroundColor: GLASS.pressed },
  buttonText: { flexShrink: 1, color: C.kumachInk, fontSize: S.body, lineHeight: 22, fontFamily: FONTS.bold, textAlign: 'center' },
  ghostText: { color: UI.text, fontFamily: FONTS.bold },
  quietText: { color: UI.dim, fontFamily: FONTS.medium },
  smallText: { fontSize: S.small, lineHeight: 20 },
  card: { backgroundColor: GLASS.panel, borderRadius: R.card, borderWidth: 1, borderColor: UI.line, padding: 14, gap: 6 },
  row: { minHeight: 56 },
  locked: { opacity: 0.79 },
  toggle: { alignItems: 'center', gap: 4, minWidth: 54 },
  toggleWord: { fontSize: 13, lineHeight: 17, fontWeight: '500', color: UI.dim },
  toggleOn: { color: UI.green },
  track: { width: 52, height: 30, borderRadius: 15, borderWidth: 1, borderColor: UI.line, backgroundColor: UI.bg, padding: 3 },
  trackOn: { borderColor: '#c6f6e6', borderBottomColor: '#53998c' },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: UI.dim, alignItems: 'center', justifyContent: 'center' },
  knobOn: { backgroundColor: UI.text },
  minus: { width: 10, height: 2, borderRadius: 1, backgroundColor: UI.bg },
  stat: { flex: 1, backgroundColor: GLASS.panel, borderRadius: R.card, borderWidth: 1, borderColor: UI.line, paddingVertical: 12, paddingHorizontal: 12, gap: 2 },
  statValue: { fontSize: S.title, lineHeight: 34, fontWeight: '600' },
  statLabel: { fontSize: 13, lineHeight: 17 },
  meter: { backgroundColor: UI.bg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: UI.line },
  screen: { flex: 1 },
  screenIn: { padding: G.xl - 4, paddingTop: 24, paddingBottom: G.xl, gap: G.l, width: '100%', maxWidth: 560, alignSelf: 'center' },
  head: { gap: G.s },
  body: { gap: G.m },
  rule: { height: 2, justifyContent: 'center', backgroundColor: UI.line },
  thread: { width: 52, height: 2, backgroundColor: C.kumach },
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: G.s },
  headingText: { flexGrow: 1 },
  tightScreen: { paddingTop: 12, paddingHorizontal: 14, gap: 10 },
  tightHead: { gap: 5 },
  tightTitle: { fontSize: 24, lineHeight: 30 },
  tightFoot: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12, gap: 6 },
  screenTitle: { fontSize: S.hero - 2, lineHeight: 42 },
  footer: { paddingHorizontal: G.xl - 4, paddingTop: G.m, paddingBottom: G.l, gap: G.s, borderTopWidth: 1, borderTopColor: UI.line, backgroundColor: GLASS.window, width: '100%', maxWidth: 560, alignSelf: 'center' },
});
