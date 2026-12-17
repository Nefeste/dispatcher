// Раскладка сцены «Станция» (срез, часть С2; ADR 0009) — чистая функция: кадр рабочего места из Blender
// (src/art/station.gen.ts) во всю ширину экрана, прижат к низу; на длинном экране сверху — полоса зала, на коротком
// кадр обрезается по окну и нижнему краю стола, сохраняя предметы и подписи. Касания предметов и четыре угла листов — в точках экрана.
import { STATION_ART } from '../../art/station.gen';
import type { Quad, Rect } from '../pult/layout';

export type StationItem = 'letter' | 'roster' | 'ledger' | 'bag';
export const ITEMS: readonly StationItem[] = ['letter', 'roster', 'ledger', 'bag'];

/** Местные размеры листов: текст пишется в них, матрица кладёт его в перспективу кадра. */
export const SHEET: Record<StationItem, { w: number; h: number }> = {
  letter: { w: 200, h: 280 },
  roster: { w: 200, h: 260 },
  ledger: { w: 150, h: 85 },
  bag: { w: 100, h: 55 },
};

export interface StationLayout {
  frame: Rect;
  tap: Record<StationItem, Rect>;
  quad: Record<StationItem, Quad>;
}

export function stationLayout(width: number, height: number): StationLayout {
  // Два ряда предметов. Над верхним и под нижним остаётся место под подпись и её указатель.
  const pad = 42;
  const top = Math.min(...ITEMS.map(it => STATION_ART[it].tap[1]));
  const bottom = Math.max(...ITEMS.map(it => STATION_ART[it].tap[3]));
  const k = Math.min(width / STATION_ART.w, Math.max(1, height - 2 * pad) / (bottom - top));
  const w = STATION_ART.w * k;
  const fh = STATION_ART.h * k;
  const frame = { x: (width - w) / 2, y: Math.max(height - fh, pad - top * k), w, h: fh };
  const tap = {} as Record<StationItem, Rect>;
  const quad = {} as Record<StationItem, Quad>;
  for (const it of ITEMS) {
    const t = STATION_ART[it].tap;
    const upper = it === 'letter' || it === 'roster';
    const left = it === 'letter' || it === 'ledger';
    const tw = Math.min(width / 2 - 4, Math.max(124, (t[2] - t[0]) * k));
    const center = frame.x + (t[0] + t[2]) * k / 2;
    const start = left ? 0 : width / 2;
    const x = Math.min(start + width / 2 - tw, Math.max(start, center - tw / 2));
    const y = frame.y + t[1] * k - (upper ? pad : 0);
    tap[it] = { x, y, w: tw, h: (t[3] - t[1]) * k + pad };
    quad[it] = STATION_ART[it].quad.map(p => [frame.x + p[0] * k, frame.y + p[1] * k] as const);
  }
  return { frame, tap, quad };
}
