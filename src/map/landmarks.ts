// В игре остаются только вид ориентира и узел дорог, куда можно направить бригаду.
import { LANDMARKS_NN_AVTOZAVOD } from './generated/nn-avtozavod.landmarks';
import { LANDMARKS_NN_CENTER } from './generated/nn-center.landmarks';
export type LandmarkKind = 'stop' | 'school' | 'kindergarten' | 'shop' | 'market' | 'pharmacy' | 'park' | 'bridge' | 'metro';

export interface Landmark {
  kind: LandmarkKind;
  node: number;
}

const SOURCES: Record<string, readonly (Landmark | null)[]> = { 'nn-center': LANDMARKS_NN_CENTER, 'nn-avtozavod': LANDMARKS_NN_AVTOZAVOD };

export function landmarkAt(mapId: string, node: number): Landmark | null {
  return SOURCES[mapId]?.[node] ?? null;
}

/** Кандидаты для учебного звонка: в этих точках есть настоящий ориентир. */
export function landmarkNodes(mapId: string): number[] {
  return SOURCES[mapId]?.flatMap((landmark, node) => landmark ? [node] : []) ?? [];
}
