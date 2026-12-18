// Движение интерфейса (docs/13-art.md, §7): короткие переходы без пружин и тряски (брендбук студии, «Интерфейс»).
// Появление экрана и его частей, отклик кнопки на палец, счёт числа на итоге. С «Меньше движения» всё стоит сразу
// на месте (ADR устава 0023, правило 6). Reanimated 4: значения и стили — на потоке интерфейса, кадры JS не занимают.
import React, { useEffect, useState } from 'react';
import { Control, type Feedback } from './Control';
import { type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { easeOut, type Entry } from './screenMotion';
import { useLessMotion } from './motion';

/** Длительности, мс: отклик, появление части, смена экрана. */
export const MOTION = { press: 72, release: 145, part: 320, screen: 190, count: 900 } as const;

/** Экран уже читается на первом кадре. У карты нет сдвига относительно области жестов. */
export function ScreenEntry({ entry, style, children }: { entry: Entry; style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const less = useLessMotion();
  const still = less || entry === 'still';
  const dx = entry === 'forward' ? 16 : entry === 'back' ? -12 : 0;
  const dy = entry === 'rise' ? 12 : 0;
  const duration = entry === 'fade' ? 120 : MOTION.screen;
  const t = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    t.value = still ? 1 : withTiming(1, { duration, easing: easeOut, reduceMotion: ReduceMotion.Never });
  }, [t, still, duration]);
  const anim = useAnimatedStyle(() => ({
    opacity: 0.72 + 0.28 * t.value,
    transform: [{ translateX: (1 - t.value) * dx }, { translateY: (1 - t.value) * dy }],
  }));
  return <Animated.View testID="screen-entry" style={[style, anim]}>{children}</Animated.View>;
}

/** Часть экрана появляется: проявляется и поднимается на `rise` точек. `delay` — очередь частей. */
export function Appear({ children, delay = 0, rise = 10, duration = MOTION.part, style }: { children: React.ReactNode; delay?: number; rise?: number; duration?: number; style?: StyleProp<ViewStyle> }) {
  const less = useLessMotion();
  const t = useSharedValue(less ? 1 : 0);
  useEffect(() => {
    t.value = less ? 1 : withDelay(delay, withTiming(1, { duration, easing: easeOut, reduceMotion: ReduceMotion.Never }));
  }, [less, delay, duration, t]);
  const anim = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * rise }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** Нажимаемое с откликом: под пальцем чуть сжимается и темнеет; с «Меньше движения» — только темнеет. */
export function Press({ children, style, pressedStyle, stretch, disabled, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style' | 'children'> & { feedback?: Feedback; children: React.ReactNode; style?: StyleProp<ViewStyle>; pressedStyle?: StyleProp<ViewStyle>; stretch?: boolean }) {
  const less = useLessMotion();
  const p = useSharedValue(0);
  const [down, setDown] = useState(false);
  const anim = useAnimatedStyle(() => {
    const depth = less || disabled ? 0 : p.value;
    return { transform: [{ translateY: depth * 1.5 }, { scale: 1 - 0.016 * depth }] };
  });
  return (
    <Control
      {...rest}
      style={stretch ? { flexGrow: 1 } : undefined}
      disabled={disabled}
      onPressIn={e => {
        setDown(true);
        if (!less) p.value = withTiming(1, { duration: MOTION.press, easing: easeOut, reduceMotion: ReduceMotion.Never });
        onPressIn?.(e);
      }}
      onPressOut={e => {
        setDown(false);
        p.value = less ? 0 : withTiming(0, { duration: MOTION.release, easing: easeOut, reduceMotion: ReduceMotion.Never });
        onPressOut?.(e);
      }}>
      <Animated.View style={[style, down && pressedStyle, anim]}>{children}</Animated.View>
    </Control>
  );
}

/** Кромка отмечает смену значения, а не первое появление элемента на экране. */
export function ChangeEdge({ value, color, style }: { value: string | number | boolean; color: string; style: StyleProp<ViewStyle> }) {
  const less = useLessMotion();
  const prior = React.useRef(value);
  const alpha = useSharedValue(0);
  useEffect(() => {
    if (less) alpha.value = 0;
    else if (value !== prior.current) {
      alpha.value = 1;
      alpha.value = withTiming(0, { duration: 340, reduceMotion: ReduceMotion.Never });
    }
    prior.current = value;
  }, [alpha, value, less]);
  const opacity = useAnimatedStyle(() => ({ opacity: less ? 0 : alpha.value }));
  return <Animated.View testID="change-edge" pointerEvents="none" style={[{ position: 'absolute', borderWidth: 2, borderColor: color }, style, opacity]} />;
}

/** Число на итоге считает от нуля до значения; с «Меньше движения» стоит сразу. Кадров — не больше 30 в секунду. */
export function useCountUp(value: number, delay = 0): number {
  const less = useLessMotion();
  const [shown, setShown] = useState(0);
  const still = less || value === 0;
  useEffect(() => {
    if (still) return;
    let raf = 0;
    let t0 = 0;
    let last = -1;
    const tick = (now: number) => {
      if (!t0) t0 = now + delay;
      const k = Math.min(1, Math.max(0, (now - t0) / MOTION.count));
      const v = Math.round(value * (1 - (1 - k) ** 3));
      if (v !== last) { last = v; setShown(v); }
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, still, delay]);
  return still ? value : shown;
}

/** Доля 0…1 плавно идёт к новому значению — полоса загрузки и полосы итога. */
export function useEased(value: number, duration: number = MOTION.part, initial = 0) {
  const less = useLessMotion();
  const t = useSharedValue(less ? value : initial);
  useEffect(() => {
    t.value = less ? value : withTiming(value, { duration, easing: easeOut, reduceMotion: ReduceMotion.Never });
  }, [value, less, duration, t]);
  return t;
}
