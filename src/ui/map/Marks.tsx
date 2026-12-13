// Знаки на карте (часть П3; docs/13-art.md, §1): подстанции, больницы, вызовы и бригады. Рисуются внутри группы
// камеры карты в её единицах, но держат свой размер на экране: группа знака делит масштаб на приближение. Положение
// бригад — общее значение, его каждый кадр пишет экран пульта (по пути и часам смены).
import { Circle, DashPathEffect, Group, Path, Rect, RoundedRect, type SkFont, type SkPath, Skia, Text } from '@shopify/react-native-skia';
import React from 'react';
import { type SharedValue, useDerivedValue } from 'react-native-reanimated';
import { CLINIC, MARK, VAN, FORM_MARK } from './palette';

export interface CrewMarkProps {
  i: number;
  pos: SharedValue<number[]>;
  zoom: SharedValue<number>;
  label: string;
  color: string;
  /** занятая бригада — машина с маячками на крыше, свободная — без: цвет никогда не единственный знак */
  busy: boolean;
  /** едет на вызов или везёт в больницу — маячки горят */
  siren: boolean;
  /** такт маячков: 0 — горит синий, 1 — красный, −1 — оба ровно («Меньше движения») */
  blink: SharedValue<number>;
  font: SkFont | null;
  selected?: boolean;
  /** сдвиг на экране, точки: бригады в одном месте встают рядом, а не друг на друга */
  dx?: number;
  dy?: number;
}

/** Бригада — машина скорой сбоку, цвета своего состояния, с номером на кузове. У занятой на крыше — маячки; едет на
 *  вызов или в больницу — маячки мигают синим и красным по очереди. Мигание — отклик на то, что игрок послал бригаду
 *  (устав, ADR 0023, правило 6); «Меньше движения» — горят ровно. */
export function CrewMark({ i, pos, zoom, label, color, busy, siren, blink, font, selected, dx = 0, dy = 0 }: CrewMarkProps) {
  const transform = useDerivedValue(() => {
    const p = pos.get();
    return [{ translateX: p[i * 2] }, { translateY: p[i * 2 + 1] }, { scale: 1 / zoom.get() }, { translateX: dx }, { translateY: dy }];
  });
  const blue = useDerivedValue(() => (siren && blink.get() !== 1 ? VAN.blue : VAN.blueOff));
  const red = useDerivedValue(() => (siren && blink.get() !== 0 ? VAN.red : VAN.redOff));
  const glowBlue = useDerivedValue(() => (siren && blink.get() === 0 ? 0.45 : 0));
  const glowRed = useDerivedValue(() => (siren && blink.get() === 1 ? 0.45 : 0));
  const [body, glass] = vanPaths();
  const w = font ? font.getTextWidth(label) : 0;
  return (
    <Group transform={transform}>
      {selected ? (
        <Group>
          <RoundedRect x={-21} y={-15} width={42} height={30} r={7} color={MARK.halo} />
          <RoundedRect x={-21} y={-15} width={42} height={30} r={7} color={MARK.preview} style="stroke" strokeWidth={2} />
        </Group>
      ) : null}
      {busy ? (
        <Group>
          <Circle cx={-5.5} cy={-14} r={7} color={VAN.blue} opacity={glowBlue} />
          <Circle cx={-0.5} cy={-14} r={7} color={VAN.red} opacity={glowRed} />
          <RoundedRect x={-9.5} y={-17} width={13} height={6} r={2} color={MARK.halo} />
          <RoundedRect x={-8.5} y={-16} width={5.5} height={4} r={1.2} color={blue} />
          <RoundedRect x={-2.5} y={-16} width={5.5} height={4} r={1.2} color={red} />
        </Group>
      ) : null}
      <Path path={body} color={MARK.halo} style="stroke" strokeWidth={3.5} strokeJoin="round" />
      <Path path={body} color={color} />
      <Path path={glass} color={VAN.glass} opacity={0.9} />
      {[-8.5, 8.5].map(x => (
        <Group key={x}>
          <Circle cx={x} cy={5.5} r={4} color={MARK.halo} />
          <Circle cx={x} cy={5.5} r={2.8} color={VAN.wheel} />
        </Group>
      ))}
      {font ? <Text x={-4.5 - w / 2} y={1.8} text={label} font={font} color={MARK.label} /> : null}
    </Group>
  );
}

/** Неподвижный знак: подстанция (дом) или больница (буква H на квадрате). */
export function RestrictionMark({ x, y, zoom, partial }: {
  x: number; y: number; zoom: SharedValue<number>; partial?: boolean;
}) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / zoom.get() }]);
  return <Group transform={transform}>
    <Circle cx={0} cy={0} r={11} color={MARK.halo} />
    <Circle cx={0} cy={0} r={9} color={partial ? FORM_MARK.urgent : FORM_MARK.emergency} />
    {partial ? <>
      <Rect x={-1.5} y={-6} width={3} height={7} color={MARK.label} />
      <Circle cx={0} cy={4} r={1.6} color={MARK.label} />
    </> : <Rect x={-6} y={-2} width={12} height={4} color={MARK.label} />}
  </Group>;
}

export function PlaceMark({ x, y, zoom, kind, font }: { x: number; y: number; zoom: SharedValue<number>; kind: 'base' | 'hospital'; font: SkFont | null }) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / zoom.get() }]);
  if (kind === 'base') {
    const [h, halo] = housePaths();
    return (
      <Group transform={transform}>
        <Path path={halo} color={MARK.halo} />
        <Path path={h} color={MARK.base} />
      </Group>
    );
  }
  const w = font ? font.getTextWidth('H') : 0;
  return (
    <Group transform={transform}>
      <RoundedRect x={-10} y={-10} width={20} height={20} r={4} color={MARK.halo} />
      <Rect x={-8} y={-8} width={16} height={16} color={MARK.hospital} />
      {font ? <Text x={-w / 2} y={4.5} text="H" font={font} color={MARK.label} /> : null}
    </Group>
  );
}

/** Вызов: кольцо цвета формы и точка; у экстренного — двойное кольцо (форма, а не только цвет). */
export function CallMark({ x, y, zoom, color, emergency, street, font, number }: { number?: string; x: number; y: number; zoom: SharedValue<number>; color: string; emergency: boolean; street?: string; font?: SkFont | null }) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / zoom.get() }]);
  const tag = number && font ? (
    <Group>
      <Path path="M -7 -19 L 0 -8 L 7 -19 Z" color={color} />
      <RoundedRect x={-16} y={-45} width={32} height={29} r={emergency ? 14 : 6} color={MARK.halo} />
      <RoundedRect x={-14} y={-43} width={28} height={25} r={emergency ? 12 : 5} color={color} />
      <Text x={-font.getTextWidth(number) / 2} y={-26} text={number} font={font} color={MARK.label} />
    </Group>
  ) : null;
  if (street) return (
    <Group transform={transform}>
      <Circle cx={0} cy={0} r={21} color={color} style="stroke" strokeWidth={2}>
        <DashPathEffect intervals={[4, 4]} />
      </Circle>
      <Circle cx={0} cy={0} r={26} color={color} style="stroke" strokeWidth={2}>
        <DashPathEffect intervals={[4, 4]} />
      </Circle>
      {tag}
      {font ? <Text x={-font.getTextWidth(street) / 2} y={40} text={street} font={font} color={color} /> : null}
    </Group>
  );
  return (
    <Group transform={transform}>
      {tag}
      <Circle cx={0} cy={0} r={number ? 8 : 14} color={MARK.halo} style="stroke" strokeWidth={5} />
      <Circle cx={0} cy={0} r={number ? 8 : 14} color={color} style="stroke" strokeWidth={3} />
      {emergency ? <Circle cx={0} cy={0} r={number ? 12 : 19} color={color} style="stroke" strokeWidth={2} /> : null}
      <Circle cx={0} cy={0} r={4} color={color} />
    </Group>
  );
}

/** Путь бригады — линия по улицам; толщина на экране постоянна. */
export function RouteLine({ path, zoom, color }: { path: SkPath; zoom: SharedValue<number>; color: string }) {
  const width = useDerivedValue(() => 4 / zoom.get());
  const casing = useDerivedValue(() => 7 / zoom.get());
  return (
    <Group>
      {color === MARK.preview ? <Path path={path} color={MARK.halo} style="stroke" strokeWidth={casing} strokeCap="round" strokeJoin="round" /> : null}
      <Path path={path} color={color} style="stroke" strokeWidth={width} strokeCap="round" strokeJoin="round" />
    </Group>
  );
}

function house(s: number): SkPath {
  const b = Skia.PathBuilder.Make();
  b.moveTo(0, -11 * s);
  b.lineTo(10 * s, -2 * s);
  b.lineTo(10 * s, 9 * s);
  b.lineTo(-10 * s, 9 * s);
  b.lineTo(-10 * s, -2 * s);
  b.close();
  return b.detach();
}

/** Машина скорой сбоку, мордой вправо: кузов-фургон, скос лобового стекла, капот; центр — середина кузова. */
function van(): [SkPath, SkPath] {
  const b = Skia.PathBuilder.Make();
  b.moveTo(-16, -8.5);
  b.lineTo(-14, -10.5);
  b.lineTo(4, -10.5);
  b.lineTo(8.5, -2.5);
  b.lineTo(14.5, -1.5);
  b.lineTo(16, 0.5);
  b.lineTo(16, 5);
  b.lineTo(-16, 5);
  b.close();
  const g = Skia.PathBuilder.Make();
  g.moveTo(4.5, -9);
  g.lineTo(7.8, -2.6);
  g.lineTo(4.5, -2.6);
  g.close();
  return [b.detach(), g.detach()];
}

// пути знаков — один раз, но не при загрузке модуля: в вебе Skia (CanvasKit) готова только к первому кадру
let vans: [SkPath, SkPath] | null = null;
function vanPaths(): [SkPath, SkPath] {
  if (!vans) vans = van();
  return vans;
}

let houses: [SkPath, SkPath] | null = null;
function housePaths(): [SkPath, SkPath] {
  if (!houses) houses = [house(1), house(1.25)];
  return houses;
}

/** Географические подписи под оперативными знаками. Размер в точках экрана при любом масштабе. */
export function DistrictMark({ x, y, name, minZoom, zoom, font, pos, offsets }: {
  pos: SharedValue<number[]>; offsets: readonly (readonly number[])[];
  x: number; y: number; name: string; minZoom: number; zoom: SharedValue<number>; font: SkFont | null;
}) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / zoom.get() }]);
  const w = font?.getTextWidth(name) ?? 0;
  const opacity = useDerivedValue(() => {
    const k = zoom.get();
    if (k < minZoom) return 0;
    const points = pos.get();
    for (let i = 0; i < offsets.length; i++) {
      if (Math.abs((points[2 * i] - x) * k + offsets[i][0]) < w / 2 + 23 &&
          Math.abs((points[2 * i + 1] - y) * k + offsets[i][1]) < 24) return 0;
    }
    return 1;
  });
  if (!font) return null;
  return (
    <Group transform={transform} opacity={opacity}>
      <RoundedRect x={-w / 2 - 6} y={-10} width={w + 12} height={20} r={6} color="rgba(22,36,44,0.78)" />
      <Text x={-w / 2} y={4} text={name} font={font} color="#f0efe7" />
    </Group>
  );
}

export function ClinicMark({ x, y, zoom, font, label, open }: {
  x: number; y: number; zoom: SharedValue<number>; font: SkFont | null; label: string; open: boolean;
}) {
  const transform = useDerivedValue(() => [{ translateX: x }, { translateY: y }, { scale: 1 / zoom.get() }]);
  return (
    <Group transform={transform} opacity={open ? 1 : 0.55}>
      <Circle cx={0} cy={0} r={12} color={MARK.halo} />
      <Circle cx={0} cy={0} r={10} color={CLINIC} />
      {font ? <Text x={-font.getTextWidth(label) / 2} y={4} text={label} font={font} color={MARK.label} /> : null}
    </Group>
  );
}

const BAG = 'M-7 -4 H-3 V-6 Q-3 -8 -1 -8 H1 Q3 -8 3 -6 V-4 H7 Q9 -4 9 -2 V4 Q9 6 7 6 H-7 Q-9 6 -9 4 V-2 Q-9 -4 -7 -4 Z M-1 -4 H1 V-6 H-1 Z';

export function DoctorMark({ i, pos, zoom }: Pick<CrewMarkProps, 'i' | 'pos' | 'zoom'>) {
  const transform = useDerivedValue(() => {
    const p = pos.get();
    return [{ translateX: p[2 * i] ?? -100000 }, { translateY: p[2 * i + 1] ?? -100000 }, { scale: 1 / zoom.get() }];
  });
  return (
    <Group transform={transform}>
      <Path path={BAG} style="stroke" strokeWidth={3} color={MARK.halo} />
      <Path path={BAG} color={CLINIC} />
      <Path path="M-7 0 H-1 V2 H1 V0 H7" style="stroke" strokeWidth={1.4} color={MARK.label} />
    </Group>
  );
}
