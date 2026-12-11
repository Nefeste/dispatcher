// Районы смен (ADR 0004; docs/08-game-design.md, §6): рамка в градусах — юг, запад, север, восток. Район около
// 6 × 9 км помещается на экране телефона в портрете (ADR 0006). Город — решение владельца 18.11.2026 (#1).
export interface Area {
  id: string;
  /** для паспорта и журнала */
  name: string;
  /** юг, запад, север, восток */
  bbox: [number, number, number, number];
  tram?: true;
  sources?: Partial<Record<MapLayer, string>>;
}

type MapLayer = 'roads' | 'addresses' | 'landmarks';

export const OVERPASS = 'https://maps.mail.ru/osm/tools/overpass/api/interpreter';
export const LANDMARK_OVERPASS = 'https://maps.vk.com/osm/tools/overpass/api/interpreter';

export const AREAS: Area[] = [
  {
    id: 'nn-center',
    name: 'Нижний Новгород: Нагорная часть у Стрелки и Канавино за Окой',
    bbox: [56.275, 43.93, 56.355, 44.03],
  },
  {
    id: 'nn-avtozavod',
    name: 'Нижний Новгород: Автозаводский и Ленинский районы',
    bbox: [56.225, 43.824, 56.299, 43.944],
    tram: true,
    sources: { roads: LANDMARK_OVERPASS, landmarks: OVERPASS },
  },
];

export function area(id: string): Area {
  const a = AREAS.find(x => x.id === id);
  if (!a) throw new Error(`нет района ${id}; есть: ${AREAS.map(x => x.id).join(', ')}`);
  return a;
}

/** Зеркало Overpass для слоя района. Паспорт записывает тот же адрес, откуда берётся выгрузка. */
export function overpassEndpoint(a: Area, layer: MapLayer): string {
  return a.sources?.[layer] ?? (layer === 'landmarks' ? LANDMARK_OVERPASS : OVERPASS);
}

export function overpassQuery(a: Area): string {
  const b = a.bbox.join(',');
  return [
    '[out:json][timeout:180];',
    '(',
    `way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link)$"](${b});`,
    `way["natural"="water"](${b});`,
    `way["waterway"="riverbank"](${b});`,
    `relation["natural"="water"](${b});`,
    a.tram ? `way["railway"~"^(rail|tram)$"](${b});` : `way["railway"="rail"](${b});`,
    `way["leisure"="park"](${b});`,
    `way["landuse"="forest"](${b});`,
    `nwr["amenity"="hospital"](${b});`,
    `nwr["emergency"="ambulance_station"](${b});`,
    ');',
    'out body geom;',
  ].join('');
}

/** Адреса района (игра владельца 22.11.2026: «улица и номер дома нигде не показываются»): дома и точки с улицей и
 *  номером — центр каждого. Отдельная выгрузка: карта дорог от неё не меняется (tools/map/addr.ts). */
export function addrQuery(a: Area): string {
  return `[out:json][timeout:180];(nwr["addr:housenumber"]["addr:street"](${a.bbox.join(',')}););out tags center;`;
}


/** Уличные ориентиры (часть А): виды мест, которым можно привязать известную точку вызова. */
export function landmarkQuery(a: Area): string {
  const b = a.bbox.join(',');
  return [
    '[out:json][timeout:90];(',
    `nwr["highway"="bus_stop"](${b});`,
    `nwr["amenity"~"^(school|kindergarten|marketplace|pharmacy)$"](${b});`,
    `nwr["shop"~"^(supermarket|convenience|grocery)$"](${b});`,
    `nwr["leisure"="park"](${b});`,
    `way["bridge"]["highway"](${b});`,
    `nwr["railway"="station"]["station"="subway"](${b});`,
    ');out body center;',
  ].join('');
}
