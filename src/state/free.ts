// «Свободная смена» (docs/08-game-design.md, §8: «После недели — «Свободная смена»: район, час, длина и число бригад по
// выбору игрока»; С8в и В4): запись смены собирается из её номера. Сохранение, разбор и лучший итог работают с ней
// как с записью из content/shifts/. Открывается после «Первой недели», когда у каждой смены есть итог.
import { DB } from '../content/generated/db';
import type { Db, ShiftSetup, ShiftWeather } from '../content/types';
import type { Best } from './progress';
import { firstWeek, weekPlayed, weekShifts } from './week';

const DISTRICTS = ['nn-center', 'nn-avtozavod'] as const;
type FreeDistrict = (typeof DISTRICTS)[number];

export interface FreeChoice {
  /** Без выбора — район первой недели. */
  district?: FreeDistrict;
  /** Без выбора — обычная скорость дорог. */
  weather?: ShiftWeather;
  /** час начала, 0–23 */
  hour: number;
  /** длина, часов */
  hours: number;
  /** общепрофильных бригад */
  general: number;
  /** реанимационных бригад */
  resus: number;
}

/** Что можно выбрать: границы — как в сменах недели (§8 геймдизайна: от 3 до 5 общепрофильных и одна реанимационная). */
export const FREE = {
  districts: DISTRICTS,
  weather: [undefined, 'ice', 'snow'] as readonly (ShiftWeather | undefined)[],
  hours: [2, 4] as readonly number[],
  general: { min: 3, max: 6 },
  resus: { min: 0, max: 1 },
  /** выбор по умолчанию — вечер пятницы недели: 19:00, два часа, пять и одна */
  first: { hour: 19, hours: 2, general: 5, resus: 1 } as FreeChoice,
} as const;

const PREFIX = 'shift.free';

export function freeId(c: FreeChoice): string {
  const base = `${PREFIX}.h${c.hour}.l${c.hours}.g${c.general}.r${c.resus}`;
  const district = c.district ?? DISTRICTS[0];
  // Центр с обычной скоростью и прежним временем года продолжает использовать старые сохранения и рекорды.
  return district === DISTRICTS[0] && !c.weather ? base : `${base}.d${district}.w${c.weather ?? 'clear'}`;
}

/** Выбор из номера смены; не «свободная» или вне границ — null. */
export function freeOf(id: string): FreeChoice | null {
  const m = /^shift\.free\.h(\d{1,2})\.l(\d)\.g(\d)\.r(\d)(?:\.d(nn-center|nn-avtozavod)\.w(clear|ice|snow))?$/.exec(id);
  if (!m || (m[5] === DISTRICTS[0] && m[6] === 'clear')) return null;
  const [, hour, hours, general, resus, district, weather] = m;
  const c: FreeChoice = {
    hour: Number(hour), hours: Number(hours), general: Number(general), resus: Number(resus),
    ...(district === 'nn-avtozavod' ? { district } : {}),
    ...(weather === 'ice' || weather === 'snow' ? { weather } : {}),
  };
  const ok = c.hour >= 0 && c.hour <= 23 && FREE.hours.includes(c.hours)
    && c.general >= FREE.general.min && c.general <= FREE.general.max && c.resus >= FREE.resus.min && c.resus <= FREE.resus.max;
  return ok ? c : null;
}

/** Свободная смена пользуется картой и подстанциями выбранного района. Зимняя погода задаёт и сезон звонков. */
export function freeSetup(c: FreeChoice, db: Db = DB): ShiftSetup {
  const like = weekShifts(db, c.district === 'nn-avtozavod' ? 'week.second' : firstWeek(db))[0];
  const bases = db.cities[like.city].bases.map(b => b.id);
  const crews: ShiftSetup['crews'] = [];
  for (let i = 0; i < c.general; i++) crews.push({ id: `crew.${crews.length + 1}`, kind: 'crew.general', base: bases[i % bases.length] });
  for (let i = 0; i < c.resus; i++) crews.push({ id: `crew.${crews.length + 1}`, kind: 'crew.resus', base: bases[(bases.length - 1 - i) % bases.length] });
  return {
    id: freeId(c), city: like.city, start: c.hour * 3600, length: c.hours * 3600, season: c.weather ? 'winter' : like.season, crews, script: [],
    ...(c.weather ? { weather: c.weather } : {}),
    flowPct: 100, hospitals: null, clinic: true, week: null,
  };
}

/** Запись смены по номеру: из содержания или «свободная»; нет такой — null. */
export function setupOf(id: string, db: Db = DB): ShiftSetup | null {
  if (db.shifts[id]) return db.shifts[id];
  const c = freeOf(id);
  return c ? freeSetup(c, db) : null;
}

/** База для движка: со «свободной» сменой, если номер — её (движок ищет запись в `db.shifts`). */
export function dbFor(id: string, db: Db = DB): Db {
  if (db.shifts[id]) return db;
  const c = freeOf(id);
  return c ? { ...db, shifts: { ...db.shifts, [id]: freeSetup(c, db) } } : db;
}

/** Открыта ли «Свободная смена»: у каждой смены первой недели есть итог. */
export function freeOpen(best: Readonly<Record<string, Best>>, db: Db = DB): boolean {
  return weekPlayed(best, firstWeek(db), db);
}
