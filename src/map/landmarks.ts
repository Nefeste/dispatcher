// В игре остаются только вид ориентира и узел дорог, куда можно направить бригаду.
export type LandmarkKind = 'stop' | 'school' | 'kindergarten' | 'shop' | 'market' | 'pharmacy' | 'park' | 'bridge' | 'metro';

export interface Landmark {
  kind: LandmarkKind;
  node: number;
}
