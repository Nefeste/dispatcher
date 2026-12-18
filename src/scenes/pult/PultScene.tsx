// Сцена «Пульт» (ADR 0009; docs/08-game-design.md, §10): монитор с живой картой района почти на весь экран, над картой —
// строка программы (часы смены, скорость, линия), под картой — вызовы, ждущие бригаду; внизу — край стола из Blender
// (assets/scenes/pult-desk.png, blender/pult.py) с телефоном и рацией. Skia рисует поверх кадра то, что меняется:
// огонёк линии, экранчики телефона и рации, строку рации. Касание телефона, рации и часов — прозрачные области над
// кадром с подписями для чтения с экрана.
import { ChangeEdge } from '../../ui/anim';
import { Control } from '../../ui/Control';
import { Onest_400Regular } from '@expo-google-fonts/onest/400Regular';
import { Onest_500Medium } from '@expo-google-fonts/onest/500Medium';
import { Onest_600SemiBold } from '@expo-google-fonts/onest/600SemiBold';
import {
  Canvas,
  Circle,
  Group,
  Image,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  RoundedRect,
  Skia,
  Text as SkText,
  type SkFont,
  vec,
} from '@shopify/react-native-skia';
import { Txt } from '../../ui/kit';
import { useSkiaFont, useSkiaImage } from '../../ui/skiaAssets';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { T, type RadioWhat } from '../../i18n';
import { useTextScale } from '../../ui/textScale';
import type { MapData } from '../../map/format';
import { type MapOverlay, type MapTap, MapView } from '../../ui/map/MapView';
import type { Frame } from '../../state/dispatchView';
import { DESK as MONITOR, FORM, SCENE, UI } from '../palette';
import { fit } from '../call/layout';
import { type Quad, type Rect as Box, pultLayout, quadMatrix } from './layout';

const DESK = require('../../../assets/scenes/pult-desk.png');

/** Местные размеры экранчиков: текст пишется в них, матрица кладёт его в перспективу кадра. */
const LCD = { w: 200, h: 56 } as const;

/** Вызов, ждущий бригаду, — плашка под картой. */
export interface WaitingTile {
  source?: string;
  id: string;
  kind: 'emergency' | 'urgent';
  /** сколько ждёт, игровых минут */
  minutes: number;
  /** сколько раз перезванивали */
  repeats: number;
  addressPending?: boolean;
}

export interface PultProps {
  width: number;
  height: number;
  map: MapData;
  /** секунды от полуночи — часы смены */
  clock: number;
  /** скорость смены: 0 — пауза */
  speed: number;
  /** звонков на линии */
  line: number;
  source?: string;
  radioMessage?: string;
  waiting: readonly WaitingTile[];
  /** последняя строка рации или пусто */
  radio: { crew: number; what: RadioWhat; transport: boolean } | null;
  /** приём новых вызовов окончен, возможен повторный звонок */
  clinic?: { count: number; open: () => void };
  onSkip?: () => void;
  closing?: boolean;
  remaining?: keyof typeof T.pult.remaining;
  overlay?: MapOverlay;
  /** свет часа на карте, 0…1 */
  dusk?: number;
  /** глубокая ночь, 0…1 (срез, С6): темнее и фонари */
  night?: number;
  /** окно программы поверх карты: выбор бригады, доклад */
  panel?: React.ReactNode;
  radioOpen?: boolean;
  shiftNo?: number;
  assignment?: React.ReactNode;
  focus?: Frame;
  onPhone: () => void;
  onWaiting?: (id: string) => void;
  onQueue?: () => void;
  /** касание карты — точка в единицах карты (карточка бригады) */
  onMapTap?: MapTap;
  onRadio: () => void;
  onClock: () => void;
  onSpeed: () => void;
}

function Lcd({ quad, font, back, ink, text }: { quad: Quad; font: SkFont | null; back: string; ink: string; text: string }) {
  const m = useMemo(() => Skia.Matrix(quadMatrix(LCD.w, LCD.h, quad)), [quad]);
  return (
    <Group matrix={m}>
      <Rect x={0} y={0} width={LCD.w} height={LCD.h} color={back} />
      <Rect x={0} y={0} width={LCD.w} height={LCD.h}>
        <LinearGradient start={vec(0, 0)} end={vec(0, LCD.h)} colors={['rgba(255,255,255,0.18)', 'rgba(0,0,0,0.12)']} />
      </Rect>
      {font ? <SkText x={10} y={LCD.h * 0.68} text={text} font={font} color={ink} /> : null}
    </Group>
  );
}

function width(font: SkFont | null, s: string) {
  return font ? font.getTextWidth(s) : 0;
}

/** Высота строки OpenStreetMap внизу карты (src/ui/map/MapView.tsx) с запасом. */
const OSM_LINE = 22;

export function PultScene({ width: W, height: H, map, clock, speed, line, source, radioMessage, waiting, radio, clinic, onSkip, closing, remaining, dusk, night, overlay, panel, radioOpen, assignment, focus, shiftNo, onPhone, onWaiting, onQueue, onMapTap, onRadio, onClock, onSpeed }: PultProps) {
  // размер текста (§12 геймдизайна; срез, С8б): шрифты строки программы, вызовов и рации — по ступени, полосы — выше
  const s = useTextScale();
  // При длинной очереди отдаём место двух миниатюр докладу или списку на мониторе.
  const compact = Boolean(assignment) || (waiting.length > 2 && Boolean(panel)) || (!!radioOpen && H < 700);
  const queue = !compact && waiting.length > 2 && Boolean(onQueue);
  const tiles = compact ? [] : waiting.slice(0, 2);
  const L = useMemo(() => pultLayout(W, H, s, queue, compact, !!focus, radioOpen), [W, H, s, queue, compact, focus, radioOpen]);
  const queueTop = L.waiting.y + L.waiting.h - 44;
  const queueText = T.pult.queue(waiting.length);
  const openQueue = T.pult.openQueue;
  const waitingTitle = closing ? T.pult.closing : waiting.length ? queueText : T.pult.waitingHead;
  const status = closing && waiting.length ? [waitingTitle, queueText].join(' · ') : waitingTitle;
  const emptyText = closing && remaining ? T.pult.remaining[remaining] : T.pult.waitingNone;
  const desk = useSkiaImage(DESK);
  const bar = useSkiaFont(Onest_500Medium, 15 * s);
  const small = useSkiaFont(Onest_400Regular, 12 * s);
  const head = useSkiaFont(Onest_500Medium, 12 * s);
  const tile = useSkiaFont(Onest_500Medium, 13 * s);
  const lcd = useSkiaFont(Onest_600SemiBold, 28);
  const fullLine = source ? [source, line].join(' · ') : line ? T.pult.line(line) : T.pult.freeLine;
  const paused = speed === 0;
  const clockText = T.pult.clock(clock);
  const speedText = paused ? T.pult.paused : T.pult.speed(speed);
  const midY = L.bar.y + L.bar.h / 2;
  const keyLeft = 34 + width(bar, clockText) + 9;
  const keyWidth = Math.max(48, width(bar, speedText) + 22);
  const speedX = keyLeft + (keyWidth - width(bar, speedText)) / 2;
  const gapStart = keyLeft + keyWidth + 14;
  const lineText = width(bar, fullLine) <= W - gapStart - 32 ? fullLine : line ? T.pult.line(line) : T.pult.freeShort;
  // предмет под пальцем — телефон, рация, вызов — подсвечен, пока палец на нём (премиум-отделка)
  const [down, setDown] = useState<string | null>(null);
  const hold = (id: string) => ({ onPressIn: () => setDown(id), onPressOut: () => setDown(x => (x === id ? null : x)) });
  const lineW = width(bar, lineText);
  const lineX = W - 16 - lineW;
  const shiftLabel = shiftNo ? T.pult.shift(shiftNo) : '';
  const showShift = shiftLabel && gapStart + width(bar, shiftLabel) + 32 < lineX;
  const radioSays = radioMessage ?? (radio ? T.pult.radioSays(radio.crew, radio.what, radio.transport) : null);
  const mon = L.monitor;
  const deskBack = L.desk.y + L.desk.h * 0.24;
  const deskFront = L.desk.y + L.desk.h * 0.9;
  const [lx, ly, lr] = L.phone.lamp;
  const radioTop = L.radio.tap.y;
  const bubbleW = width(tile, radioSays ?? '') + 20 * s;
  const bubbleX = Math.min(W - bubbleW - 8, L.radio.tap.x + L.radio.tap.w / 2 - bubbleW / 2);

  return (
    <View style={{ width: W, height: H }} testID="pult">
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Canvas style={StyleSheet.absoluteFill}>
          {/* зал над монитором, перегородка за столом, темнота под столом */}
          <Rect x={0} y={0} width={W} height={H}>
            <LinearGradient start={vec(0, 0)} end={vec(0, H)} colors={[SCENE.hallTop, SCENE.hallBottom]} />
          </Rect>
          <Rect x={0} y={mon.y + mon.h} width={W} height={deskBack - mon.y - mon.h + 4}>
            <LinearGradient start={vec(0, mon.y + mon.h)} end={vec(0, deskBack)} colors={[SCENE.partitionShade, SCENE.partition]} />
          </Rect>
          {/* свет монитора ложится на перегородку за столом */}
          <Rect x={0} y={mon.y + mon.h} width={W} height={deskBack - mon.y - mon.h + 4}>
            <LinearGradient start={vec(0, mon.y + mon.h)} end={vec(0, deskBack)} colors={['rgba(200,225,255,0.16)', 'rgba(200,225,255,0)']} />
          </Rect>
          <Rect x={0} y={deskFront} width={W} height={Math.max(0, H - deskFront)} color={SCENE.underDesk} />
          {/* монитор: рамка уходит за края экрана — сидим близко */}
          <RoundedRect x={mon.x} y={mon.y} width={mon.w} height={mon.h} r={10} color={SCENE.bezel} />
          <RoundedRect x={mon.x} y={mon.y} width={mon.w} height={mon.h} r={10} color={SCENE.bezelEdge} style="stroke" strokeWidth={1} />
          <Rect x={L.screen.x} y={L.screen.y} width={L.screen.w} height={L.screen.h} color={UI.bg} />
          <Circle cx={W * 0.86} cy={mon.y + mon.h - 9} r={2} color={SCENE.led} />
        </Canvas>
      </View>

      <View style={[styles.abs, { left: L.map.x, top: L.map.y }]}>
        <MapView focus={focus} map={map} width={L.map.w} height={L.map.h} testID="map-view" overlay={overlay} dusk={dusk} night={night} onTap={onMapTap} />
      </View>

      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Canvas style={StyleSheet.absoluteFill}>
          {/* строка программы: часы смены и скорость, линия */}
          <Rect x={L.bar.x} y={L.bar.y} width={L.bar.w} height={L.bar.h}>
            <LinearGradient start={vec(0, L.bar.y)} end={vec(0, L.bar.y + L.bar.h)} colors={[MONITOR.light, MONITOR.bg]} />
          </Rect>
          <Rect x={L.bar.x} y={L.bar.y + L.bar.h - 1} width={L.bar.w} height={1} color={UI.line} />
          {/* часы идут — зелёный треугольник, пауза — две янтарные полосы: знак и цвет вместе */}
          {paused ? (
            <Group>
              <RoundedRect x={14} y={midY - 7 * s} width={4} height={14 * s} r={1} color={UI.amber} />
              <RoundedRect x={21} y={midY - 7 * s} width={4} height={14 * s} r={1} color={UI.amber} />
            </Group>
          ) : (
            <Path path={`M 14 ${midY - 7 * s} L 26 ${midY} L 14 ${midY + 7 * s} Z`} color={UI.green} />
          )}
          {bar ? <SkText x={34} y={midY + 5 * s} text={clockText} font={bar} color={UI.text} /> : null}
          <RoundedRect x={keyLeft + 2} y={L.bar.y + 8} width={keyWidth - 4} height={L.bar.h - 16} r={8} color={paused ? UI.amber : UI.panel} />
          {paused ? null : <RoundedRect x={keyLeft + 2} y={L.bar.y + 8} width={keyWidth - 4} height={L.bar.h - 16} r={8} color={UI.line} style="stroke" strokeWidth={1} />}
          {bar ? <SkText x={speedX} y={midY + 5 * s} text={speedText} font={bar} color={paused ? UI.bg : UI.text} /> : null}
          {/* линия: звонок ждёт — плашка кумачом тёмной темы с точкой; свободна — тихая строка */}
          {line > 0 ? <RoundedRect x={lineX - 24} y={L.bar.y + 9} width={lineW + 34} height={L.bar.h - 18} r={8} color={MONITOR.busy} /> : null}
          {showShift && bar ? (
            <Group>
              <Rect x={gapStart - 7} y={midY - 10} width={1} height={20} color={MONITOR.rule} />
              <SkText x={gapStart} y={midY + 5 * s} text={shiftLabel} font={bar} color={MONITOR.dim} />
            </Group>
          ) : null}
          {line === 0 ? <Circle cx={lineX - 10} cy={L.bar.y + L.bar.h / 2} r={4.5} color={MONITOR.ready} /> : null}
          {line > 0 ? <Circle cx={lineX - 11} cy={L.bar.y + L.bar.h / 2} r={4} color={UI.red} /> : null}
          {bar ? <SkText x={lineX} y={midY + 5 * s} text={lineText} font={bar} color={line > 0 ? UI.red : MONITOR.ink} /> : null}

          {/* вызовы, ждущие бригаду */}
          <Rect x={L.waiting.x} y={L.waiting.y} width={L.waiting.w} height={L.waiting.h} color={UI.bg} />
          <Rect x={L.waiting.x} y={L.waiting.y} width={L.waiting.w} height={1} color={UI.line} />
          {head ? <SkText x={12} y={L.waiting.y + (compact ? 22 + 4 * s : 16 * s)} text={onSkip || (compact && !waiting.length) ? fit([status, emptyText].join(' · '), W - 24, x => width(head, x)) : status} font={head} color={closing ? UI.amber : UI.dim} /> : null}
          {!onSkip && !compact && !waiting.length && small ? <SkText x={12} y={L.waiting.y + 44 * s} text={emptyText} font={small} color={UI.dim} /> : null}
          {tiles.map((c, i) => {
            const [letter, form] = T.pult.forms[c.kind];
            const n = T.pult.callNo(c.id);
            const waited = fit(c.addressPending ? T.call.addressUnknown : T.pult.waited(c.minutes) + T.pult.repeats(c.repeats), (W - 36) / 2 - 40 * s, x => width(small, x));
            const kind = c.kind;
            const room = (W - 36) / 2 - 38 * s;
            const full = [n, form].join(' · ');
            const label = c.source ?? (width(tile, full) <= room ? full : [n, T.pult.shortForm[kind]].join(' · '));
            const tw = (W - 12 * 3) / 2;
            const x = 12 + i * (tw + 12);
            const y = L.waiting.y + 22 * s;
            return (
              <Group key={c.id}>
                <RoundedRect x={x} y={y} width={tw} height={38 * s} r={8} color={down === c.id ? UI.line : UI.panel} />
                <RoundedRect x={x} y={y} width={tw} height={38 * s} r={8} color={UI.line} style="stroke" strokeWidth={1} />
                <Circle cx={x + 15 * s} cy={y + 19 * s} r={10 * s} color={FORM[kind]} />
                {tile ? <SkText x={x + 15 * s - width(tile, letter) / 2} y={y + 23.5 * s} text={letter} font={tile} color={UI.bg} /> : null}
                {tile ? <SkText x={x + 32 * s} y={y + 16 * s} text={label} font={tile} color={UI.text} /> : null}
                {small ? <SkText x={x + 32 * s} y={y + 31 * s} text={waited} font={small} color={UI.dim} /> : null}
              </Group>
            );
          })}

          {queue && head ? (
            <>
              <Rect x={12} y={queueTop} width={W - 24} height={1} color={UI.line} />
              <SkText x={(W - width(head, openQueue)) / 2} y={queueTop + 22 + 4 * s} text={openQueue} font={head} color={UI.text} />
            </>
          ) : null}

          {/* блик на стекле монитора */}
          <Rect x={L.screen.x} y={L.screen.y} width={L.screen.w} height={L.screen.h}>
            <LinearGradient start={vec(0, L.screen.y)} end={vec(W, L.screen.y + L.screen.h)} colors={['rgba(255,255,255,0.05)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0.03)']} positions={[0, 0.5, 1]} />
          </Rect>

          {/* край стола из Blender */}
          {desk ? <Image image={desk} x={L.desk.x} y={L.desk.y} width={L.desk.w} height={L.desk.h} fit="fill" /> : null}
          {/* ближний край стола уходит в тень зала */}
          <Rect x={0} y={deskFront - L.desk.h * 0.1} width={W} height={H - deskFront + L.desk.h * 0.1}>
            <LinearGradient start={vec(0, deskFront - L.desk.h * 0.1)} end={vec(0, deskFront + L.desk.h * 0.1)} colors={['rgba(14,18,21,0)', 'rgba(14,18,21,0.48)']} />
          </Rect>

          {/* телефон: огонёк линии и экранчик */}
          <Lcd quad={L.phone.lcd} font={lcd} back={SCENE.lcdPhone} ink={SCENE.lcdPhoneInk} text={source ?? T.pult.phoneLcd(line)} />
          {line > 0 ? (
            <Group>
              <Circle cx={lx} cy={ly} r={lr * 5}>
                <RadialGradient c={vec(lx, ly)} r={lr * 5} colors={['rgba(229,86,106,0.55)', 'rgba(229,86,106,0)']} />
              </Circle>
              <Circle cx={lx} cy={ly} r={lr * 1.1} color="#ff8a9a" />
            </Group>
          ) : null}

          {/* телефон или рация под пальцем: мягкий свет на предмете */}
          {down === 'phone' || down === 'radio' ? (() => {
            const r = down === 'phone' ? L.phone.tap : L.radio.tap;
            const c = vec(r.x + r.w / 2, r.y + r.h / 2);
            return (
              <Circle cx={c.x} cy={c.y} r={Math.max(r.w, r.h) * 0.7}>
                <RadialGradient c={c} r={Math.max(r.w, r.h) * 0.7} colors={['rgba(230,233,228,0.22)', 'rgba(230,233,228,0)']} />
              </Circle>
            );
          })() : null}

          {/* рация: экранчик и последняя строка бригады */}
          <Lcd quad={L.radio.lcd} font={lcd} back={SCENE.lcdRadio} ink={SCENE.lcdRadioInk} text={radio ? T.pult.radioLcd(radio.crew, radio.what, radio.transport) : T.pult.radioIdle} />
          {radioSays ? <RoundedRect x={bubbleX} y={radioTop - 8 - 26 * s} width={bubbleW} height={26 * s} r={13 * s} color={UI.bg} opacity={0.92} /> : null}
          {radioSays ? <RoundedRect x={bubbleX} y={radioTop - 8 - 26 * s} width={bubbleW} height={26 * s} r={13 * s} color={UI.amber} style="stroke" strokeWidth={1} opacity={0.7} /> : null}
          {radioSays && tile ? <SkText x={bubbleX + 10 * s} y={radioTop - 8 - 8.5 * s} text={radioSays} font={tile} color={UI.text} /> : null}
        </Canvas>
      </View>

      {tiles.map((c, i) => {
        const tw = (W - 12 * 3) / 2;
        return (
          <Control
            key={c.id}
            style={[styles.abs, { left: 12 + i * (tw + 12), top: L.waiting.y + 22 * s, width: tw, height: 38 * s }]}
            onPress={() => { onWaiting?.(c.id); }}
            {...hold(c.id)}
            accessibilityRole="button"
            accessibilityLabel={c.source ? [c.source, T.pult.waited(c.minutes)].join('. ') : T.pult.tileLabel(Number(c.id.split('.')[1]), T.pult.forms[c.kind][1], c.minutes) + (c.addressPending ? `. ${T.call.addressUnknown}` : '')}
            testID={`pult-waiting-${i}`}
          />
        );
      })}
      {!assignment ? <View accessible pointerEvents="none" accessibilityLabel={waiting.length ? status : [status, emptyText].join('. ')}
        style={[styles.abs, { left: 0, top: L.waiting.y, width: W, height: 20 * s }]} testID="pult-status" /> : null}
      {clinic ? (
        <Control testID="clinic-list" accessibilityRole="button" accessibilityLabel={T.visits.label(clinic.count)}
          style={[styles.abs, styles.clinic, { top: L.map.y + L.map.h - 48 }]} onPress={clinic.open}>
          <Txt style={styles.visitText}>{T.visits.own(clinic.count)}</Txt>
        </Control>
      ) : null}
      {onSkip ? (
        <Control testID="next-choice" accessibilityRole="button" accessibilityLabel={T.pult.nextChoice}
          style={[styles.abs, styles.skip, { top: L.waiting.y + 20 * s, height: L.waiting.h - 20 * s }]} onPress={onSkip}>
          <Txt style={styles.skipText}>{T.pult.nextChoice}</Txt>
        </Control>
      ) : null}
      {queue ? (
        <Control
          style={[styles.abs, { left: 12, top: queueTop, width: W - 24, height: 44 }]}
          onPress={() => { onQueue?.(); }}
          accessibilityRole="button"
          accessibilityLabel={[openQueue, queueText].join('. ')}
          testID="pult-queue"
        />
      ) : null}
      {/* окно программы — над картой, но выше строки «© участники OpenStreetMap»: она видна всегда (ADR 0004) */}
      {/* под окном карта приглушена: окно читается, карта остаётся видна */}
      {panel ? <View style={[styles.abs, styles.scrim, { left: L.map.x, top: L.map.y, width: L.map.w, height: L.map.h }]} pointerEvents="none" /> : null}
      {panel ? <View style={[styles.abs, styles.panel, { left: L.map.x, top: L.map.y, width: L.map.w, height: L.map.h - OSM_LINE }]} pointerEvents="box-none">{panel}</View> : null}
      {assignment ? <View style={[styles.abs, box(L.waiting)]}>{assignment}</View> : null}
      <Control style={[styles.abs, box(L.phone.tap)]} feedback={false} onPress={onPhone} {...hold('phone')} accessibilityRole="button" accessibilityLabel={[source, T.pult.phoneLabel(line)].filter(Boolean).join('. ')} testID="pult-phone" />
      <Control style={[styles.abs, box(L.radio.tap)]} onPress={() => { onRadio(); }} {...hold('radio')} accessibilityRole="button" accessibilityLabel={T.pult.radioLabel(radioSays)} testID="pult-radio" />
      <Control style={[styles.abs, { left: 0, top: L.bar.y, width: keyLeft, height: L.bar.h }]} feedback={paused ? 'enable' : 'disable'} onPress={onClock} accessibilityRole="button" accessibilityLabel={T.pult.clockLabel(clockText)} testID="pult-clock" />
      <Control style={[styles.abs, { left: keyLeft, top: L.bar.y, width: keyWidth, height: L.bar.h }]} feedback={paused ? 'enable' : 'step'} onPress={onSpeed} accessibilityRole="button" accessibilityLabel={T.pult.speedLabel(speedText)} testID="pult-speed" />
      <ChangeEdge value={speed} color={paused ? UI.amber : UI.green} style={{
        left: keyLeft, top: L.bar.y + 6, width: keyWidth,
        height: L.bar.h - 12, borderRadius: 10,
      }} />
    </View>
  );
}

function box(r: Box) {
  return { left: r.x, top: r.y, width: r.w, height: r.h };
}

const styles = StyleSheet.create({
  clinic: { left: 8, height: 44, justifyContent: 'center' },
  visitText: { color: UI.text, fontSize: 13, backgroundColor: UI.panel, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8 },
  skip: { left: 12, right: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: UI.panel },
  skipText: { color: UI.green, fontSize: 14 },
  abs: { position: 'absolute' },
  panel: { justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(8,11,13,0.34)' },
});
