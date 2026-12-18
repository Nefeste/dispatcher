// Сборка содержания (docs/04-data-model.md, §1; docs/09-content.md, «Проверки»): content/*.yaml → проверки →
// src/content/generated/db.ts (не в git). Идентификатор записи — из пути (crews/general.yaml → crew.general).
// Сообщения об ошибках — по-английски: их видит разработчик, а не игрок.
//
//   bun tools/content/build.ts           # собрать и записать
//   bun tools/content/build.ts --check   # только проверить
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'yaml';
import type { ContentDb } from '../../src/content/med';
import { type Base, type City, type CrewKind, type Db, type Flow, type Hospital, LEVELS, type LevelRule, type Place, PROFILES, type Profile, type Roads, type ShiftSetup, type WeekDef } from '../../src/content/types';
import { MOLITOVSKY, shiftRoad } from '../../src/engine/events';
import { roadOf } from '../../src/engine/road/graph';
import { FAR, search } from '../../src/engine/road/route';
import type { MapData } from '../../src/map/format';
import { loadMap } from '../../src/map/load';
import { buildPhone } from './phone';
import { checkCity } from '../city/validate';

const ROOT = join(import.meta.dir, '../..');
const CONTENT = join(ROOT, 'content');
const OUT = join(ROOT, 'src/content/generated/db.ts');
const MED_OUT = join(ROOT, 'src/content/generated/med.ts');
/** дальше — точку записи не привязать к дорогам: значит, она не там */
const SNAP_M = 300;

type Raw = Record<string, unknown>;
const read = (path: string): Raw => parse(readFileSync(path, 'utf8')) as Raw;
const records = (root: string, dir: string, prefix: string) =>
  existsSync(join(root, dir))
    ? readdirSync(join(root, dir)).filter(f => f.endsWith('.yaml')).sort().map(f => [`${prefix}.${basename(f, '.yaml')}`, read(join(root, dir, f))] as const)
    : [];

/** Имя учреждения без регистра, пробелов и знака номера — чтобы «Больница № 2» совпала с «Больница №2». */
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[\s№«»"]/g, '');

function nearest(m: MapData, x: number, y: number): { node: number; m: number } {
  let best = -1, bd = Infinity;
  for (let i = 0; i < m.nodes.x.length; i++) {
    const d = (m.nodes.x[i] - x) ** 2 + (m.nodes.y[i] - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { node: best, m: Math.sqrt(bd) / 2 };
}

export function buildDb(dir = CONTENT): { db: Db; med: ContentDb; errors: string[] } {
  const errors: string[] = [];
  const err = (s: string) => errors.push(s);
  checkCity(JSON.parse(readFileSync(join(dir, 'geography/nn.json'), 'utf8')));

  const rawLevels = read(join(dir, 'levels.yaml'));
  const levels = Object.fromEntries(LEVELS.map(id => {
    const raw = (rawLevels[id] ?? {}) as Partial<LevelRule>;
    const ranges = { flow: [10, 300], severe: [10, 300], snags: [0, 200], fatal: [0, 300],
      complaint: [0, 1000000], inquiry: [0, 1000000], lateMinute: [0, 1000000] } as const;
    for (const key of Object.keys(ranges) as (keyof LevelRule)[]) {
      const value = raw[key];
      const [min, max] = ranges[key];
      if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) err(`level.${id}.${key}: expected integer ${min}…${max}`);
    }
    return [id, raw];
  })) as Db['levels'];
  const r = read(join(dir, 'roads.yaml'));
  const roads: Roads = { estimate: Boolean(r.estimate), kmh: (r.kmh as number[]) ?? [], hours: (r.hours as Roads['hours']) ?? [] };
  if (roads.kmh.length !== 4 || roads.kmh.some(v => !Number.isInteger(v) || v <= 0)) err('roads: kmh must be 4 positive integers');
  if (!roads.hours.length || roads.hours[0].from !== 0) err('roads: hours must start at 0');
  roads.hours.forEach((h, i) => {
    if (!Number.isInteger(h.pct) || h.pct <= 0) err(`roads: hour ${h.from} pct must be a positive integer`);
    if (i > 0 && h.from <= roads.hours[i - 1].from) err('roads: hours must go up');
    if (h.from < 0 || h.from > 23) err(`roads: hour ${h.from} out of 0..23`);
  });

  const f = read(join(dir, 'flow.yaml'));
  const flow: Flow = { estimate: Boolean(f.estimate), hours: (f.hours as Flow['hours']) ?? [] };
  if (!flow.estimate) err('flow: the numbers are an estimate — set estimate: true');
  if (!flow.hours.length || flow.hours[0].from !== 0) err('flow: hours must start at 0');
  flow.hours.forEach((h, i) => {
    if (!(h.perHour > 0)) err(`flow: hour ${h.from} perHour must be positive`);
    if (i > 0 && h.from <= flow.hours[i - 1].from) err('flow: hours must go up');
  });

  const crews: Record<string, CrewKind> = {};
  for (const [id, c] of records(dir, 'crews', 'crew')) {
    const k: CrewKind = { id, name: String(c.name ?? ''), class: c.class as CrewKind['class'], sources: (c.sources as string[]) ?? [], review: c.review as CrewKind['review'] };
    if (!k.name) err(`${id}: no name`);
    if (!['A', 'B', 'C'].includes(k.class)) err(`${id}: class must be A, B or C`);
    if (!k.sources.length) err(`${id}: no sources`);
    if (k.review !== 'draft' && k.review !== 'checked') err(`${id}: review must be draft or checked`);
    crews[id] = k;
  }

  const cities: Record<string, City> = {};
  for (const [id, c] of records(dir, 'cities', 'city')) {
    const mapId = String(c.map ?? '');
    let map: MapData;
    try { map = loadMap(mapId); } catch { err(`${id}: no map ${mapId}`); continue; }
    const passport = JSON.parse(readFileSync(join(ROOT, 'assets/map', `${mapId}.json`), 'utf8'));
    const real = new Set<string>((passport.institutionsInArea as string[]).map(norm));
    const clinicsInArea = JSON.parse(readFileSync(join(ROOT, 'assets/map', `${mapId}.clinics.json`), 'utf8'));
    if (!clinicsInArea.names?.length) err(`${id}: no OSM clinic names`);
    for (const name of clinicsInArea.names) real.add(norm(name));
    const place = (p: Raw): Place => {
      const at = p.at as [number, number];
      const s = nearest(map, at[0], at[1]);
      if (s.m > SNAP_M) err(`${id}: ${String(p.id)} is ${Math.round(s.m)} m from the nearest road`);
      if (real.has(norm(String(p.name)))) err(`${id}: ${String(p.id)} carries the name of a real institution: ${String(p.name)}`);
      return { id: String(p.id), name: String(p.name), at, node: s.node };
    };
    const bases: Base[] = ((c.bases as Raw[]) ?? []).map(b => {
      if (typeof b.short !== 'string' || !b.short) err(`${id}: ${String(b.id)} has no short name`);
      return { ...place(b), short: String(b.short ?? b.name) };
    });
    const hospitals: Hospital[] = ((c.hospitals as Raw[]) ?? []).map(h => {
      const profiles = (h.profiles as Profile[]) ?? [];
      for (const p of profiles) if (!PROFILES.includes(p)) err(`${id}: ${String(h.id)} has unknown profile ${p}`);
      return { ...place(h), profiles };
    });
    const clinics = ((c.clinics as Raw[]) ?? []).map(place);
    if (clinics.length !== 1 || !clinics[0].name || !clinics[0].id) err(`${id}: one named clinic required`);
    if (!bases.length) err(`${id}: no bases`);
    if (!hospitals.length) err(`${id}: no hospitals`);
    const ids = [...bases, ...hospitals, ...clinics].map(p => p.id);
    if (new Set(ids).size !== ids.length) err(`${id}: duplicate place ids`);
    // от каждой подстанции — до каждой больницы и обратно
    const road = roadOf(map);
    const unit = new Uint32Array(road.len.length).fill(1);
    for (const b of bases) {
      const there = search(road, unit, b.node);
      const back = search(road, unit, b.node, true);
      for (const h of [...hospitals, ...clinics]) {
        if (there.dist[h.node] === FAR) err(`${id}: ${h.id} not reachable from ${b.id}`);
        if (back.dist[h.node] === FAR) err(`${id}: ${b.id} not reachable from ${h.id}`);
      }
    }
    cities[id] = { id, map: mapId, bases, hospitals, clinics };
  }

  const shifts: Record<string, ShiftSetup> = {};
  for (const [id, s] of records(dir, 'shifts', 'shift')) {
    const setup: ShiftSetup = {
      id, city: String(s.city ?? ''), start: Number(s.start), length: Number(s.length), season: s.season as ShiftSetup['season'],
      crews: (s.crews as ShiftSetup['crews']) ?? [], script: (s.script as ShiftSetup['script']) ?? [],
      ...(s.event !== undefined ? { event: s.event as ShiftSetup['event'] } : {}),
      ...(s.weather !== undefined ? { weather: s.weather as ShiftSetup['weather'] } : {}),
      ...(s.hospitalClosed !== undefined ? { hospitalClosed: String(s.hospitalClosed) } : {}),
      flowPct: s.flow === undefined ? 100 : Number(s.flow), hospitals: (s.hospitals as string[] | undefined) ?? null,
      // неделю (`of`) смене даёт запись недели ниже
      week: s.week ? { of: '', ...(s.week as Omit<NonNullable<ShiftSetup['week']>, 'of'>) } : null, clinic: s.clinic === true,
    };
    if (!Number.isInteger(setup.flowPct) || setup.flowPct < 10 || setup.flowPct > 300) err(`${id}: flow must be a whole percent, 10…300`);
    if (setup.week) {
      const w = setup.week;
      if (!w.day || !w.what) err(`${id}: week needs day and what`);
    }
    if (!['winter', 'spring', 'summer', 'autumn'].includes(setup.season)) err(`${id}: season must be winter, spring, summer or autumn`);
    if (setup.weather !== undefined && setup.weather !== 'ice' && setup.weather !== 'snow') err(`${id}: weather must be ice or snow`);
    if (setup.weather && setup.season !== 'winter') err(`${id}: ice and snow require a winter shift`);
    const city = cities[setup.city];
    if (!city) err(`${id}: no city ${setup.city}`);
    if (!Number.isInteger(setup.start) || setup.start < 0 || setup.start >= 86400) err(`${id}: start must be seconds in a day`);
    if (!Number.isInteger(setup.length) || setup.length <= 0) err(`${id}: length must be positive seconds`);
    const seen = new Set<string>();
    for (const c of setup.crews) {
      if (seen.has(c.id)) err(`${id}: duplicate crew ${c.id}`);
      seen.add(c.id);
      if (!crews[c.kind]) err(`${id}: ${c.id} has unknown kind ${c.kind}`);
      if (city && !city.bases.some(b => b.id === c.base)) err(`${id}: ${c.id} has unknown base ${c.base}`);
    }
    if (setup.hospitals) {
      if (!setup.hospitals.length) err(`${id}: hospitals, if given, must not be empty`);
      for (const h of setup.hospitals) if (city && !city.hospitals.some(x => x.id === h)) err(`${id}: unknown hospital ${h}`);
    }
    if (setup.hospitalClosed !== undefined && (!city?.hospitals.some(h => h.id === setup.hospitalClosed)
        || (setup.hospitals && !setup.hospitals.includes(setup.hospitalClosed)))) err(`${id}: cannot close hospital ${setup.hospitalClosed}`);
    shifts[id] = setup;
  }

  // недели (путь к 1.0, В2а): смены по номерам, номер смены — её место в списке; смена недели — ровно в одной неделе;
  // у смен недели один район; порядок недель — без повторов
  const weeks: Record<string, WeekDef> = {};
  for (const [id, w] of records(dir, 'weeks', 'week')) {
    const def: WeekDef = { id, order: Number(w.order), title: String(w.title ?? ''), city: '', shifts: ((w.shifts as string[]) ?? []).map(String) };
    if (!Number.isInteger(def.order) || def.order < 1) err(`${id}: order must be a whole number from 1`);
    if (!def.title) err(`${id}: no title`);
    if (!def.shifts.length) err(`${id}: no shifts`);
    def.shifts.forEach((sid, i) => {
      const s = shifts[sid];
      if (!s) { err(`${id}: unknown shift ${sid}`); return; }
      if (!s.week) { err(`${id}: ${sid} has no week line (n, day, what)`); return; }
      if (s.week.of) err(`${sid}: in two weeks, ${s.week.of} and ${id}`);
      if (s.week.n !== i + 1) err(`${id}: ${sid} is number ${i + 1} in the week, but its week.n is ${s.week.n}`);
      s.week.of = id;
    });
    const cityOf = new Set(def.shifts.map(sid => shifts[sid]?.city).filter(Boolean));
    if (cityOf.size > 1) err(`${id}: shifts of one week must share a city, got ${[...cityOf].join(', ')}`);
    def.city = [...cityOf][0] ?? '';
    weeks[id] = def;
  }
  for (const s of Object.values(shifts)) if (s.week && !s.week.of) err(`${s.id}: has a week line but no week lists it`);
  const orders = Object.values(weeks).map(w => w.order);
  if (new Set(orders).size !== orders.length) err(`weeks: order must not repeat, got ${orders.join(', ')}`);

  // медицина: копия базы «Анамнеза» (tools/content/anamnez.ts) и своё — записи «по телефону» (tools/content/phone.ts)
  const med = JSON.parse(readFileSync(join(dir, 'med/anamnez.json'), 'utf8')) as ContentDb;
  const phone = buildPhone(dir, med, Object.values(cities), err);
  // учебные звонки — по записям «по телефону»: болезнь, звонящий, место, время внутри смены
  for (const s of Object.values(shifts)) {
    if (s.event !== undefined && cities[s.city]) {
      const e = s.event;
      if (!e || !Number.isInteger(e.from) || !Number.isInteger(e.until) || e.from < 0 || e.until > s.length || e.until <= e.from) {
        err(`${s.id}: invalid event interval`);
      } else if (e.kind === 'hospital') {
        const open = cities[s.city].hospitals.filter(h => h.id !== s.hospitalClosed && (!s.hospitals || s.hospitals.includes(h.id)));
        const closed = open.find(h => h.id === e.hospital);
        if (!closed || (e.profile !== undefined && !closed.profiles.includes(e.profile))) err(`${s.id}: invalid hospital event`);
        for (const profile of new Set(Object.values(phone.conditions).map(c => c.hospital))) {
          if (!open.some(h => h.profiles.includes(profile) && (h !== closed || (e.profile && e.profile !== profile)))) {
            err(`${s.id}: event leaves no ${profile} profile`);
          }
        }
      } else if (e.kind === 'bridge' && e.bridge === 'molitovsky' && cities[s.city].map === 'nn-center') {
        const m = loadMap(cities[s.city].map);
        const road = shiftRoad(m, s);
        const times = new Uint32Array(m.edges.a.length).fill(1);
        for (const [i, edge] of MOLITOVSKY.entries()) {
          if (m.edges.a[edge] !== [208, 126][i] || m.edges.b[edge] !== [207, 7][i]) err(`${s.id}: check bridge endpoints`);
          times[edge] = FAR;
        }
        for (const back of [false, true]) {
          if (search(road, times, 0, back).dist.includes(FAR)) err(`${s.id}: bridge isolates roads`);
        }
      } else err(`${s.id}: unknown event or bridge on wrong map`);
    }
    if (s.hospitalClosed !== undefined && cities[s.city]) {
      const open = cities[s.city].hospitals.filter(h => h.id !== s.hospitalClosed && (!s.hospitals || s.hospitals.includes(h.id)));
      for (const profile of new Set(Object.values(phone.conditions).map(c => c.hospital))) {
        if (!open.some(h => h.profiles.includes(profile))) err(`${s.id}: hospital closure leaves no ${profile} profile`);
      }
    }
    let prev = -1;
    for (const r of s.script) {
      if (!phone.conditions[r.condition]) err(`${s.id}: script ring at ${r.at} has unknown condition ${r.condition}`);
      const k = phone.callers[r.caller];
      if (!k) err(`${s.id}: script ring at ${r.at} has unknown caller ${r.caller}`);
      else if (!k.at.includes(r.where)) err(`${s.id}: ${r.caller} does not call from ${r.where}`);
      if (!(Number.isInteger(r.at) && r.at > prev && r.at < s.length)) err(`${s.id}: script times must go up inside the shift`);
      if (r.first && r.first !== 'clear' && r.first !== 'vague') err(`${s.id}: script ring at ${r.at}: first must be clear or vague`);
      if (r.askAddress !== undefined && r.askAddress !== true) err(`${s.id}: script ring at ${r.at}: askAddress must be true or absent`);
      if (r.askLandmark !== undefined && (r.askLandmark !== true || r.where !== 'street' || r.askAddress)) err(`${s.id}: askLandmark requires a street call without askAddress`);
      for (const [k, v] of Object.entries(r.params ?? {})) if (med.conditions[r.condition]?.params?.[k]?.[v] === undefined) err(`${s.id}: script ring at ${r.at}: ${k}=${v} is not a parameter of ${r.condition}`);
      prev = r.at;
    }
  }
  return { db: { roads, flow, crews, cities, shifts, weeks, phone, levels }, med, errors };
}

export function moduleText(db: Db): string {
  return [
    '// Сделано tools/content/build.ts из content/ — руками не править.',
    "import type { Db } from '../types';",
    '',
    `export const DB: Db = ${JSON.stringify(db, null, 1)};`,
    '',
  ].join('\n');
}

/** Справочные статьи и реплики «Анамнеза» не используются в диспетчерской.
 * В сборке нужны параметры модели и названия для докладов и разбора.
 * Полные тексты с источниками остаются в неизменной копии content/med. */
export function medText(source: ContentDb, phone: Db['phone']): string {
  const med = structuredClone(source);
  for (const c of Object.values(med.conditions)) {
    if (!phone.conditions[c.id]) c.name = { ru: '' };
    c.texts = { summary: { ru: '' } };
    c.sources = [];
  }
  for (const f of Object.values(med.findings)) {
    if (!phone.findings[f.id]) f.name = { ru: '' };
    f.texts = { present: [] };
  }
  for (const risk of Object.values(med.risks)) {
    risk.name = { ru: '' };
    risk.sources = [];
  }
  return [
    '// Сделано tools/content/build.ts из content/med/anamnez.json — руками не править. Подмножество базы «Анамнеза»:',
    '// content/med/FROM.yaml (ADR 0002).',
    "import type { ContentDb } from '../med';",
    '',
    '// строкой через JSON.parse: так тип не выводится из огромного литерала, а Hermes и V8 читают JSON быстрее кода',
    `export const MED: ContentDb = JSON.parse(${JSON.stringify(JSON.stringify(med))});`,
    '',
  ].join('\n');
}

if (import.meta.main) {
  const { db, med, errors } = buildDb();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  if (!process.argv.includes('--check')) {
    mkdirSync(join(ROOT, 'src/content/generated'), { recursive: true });
    writeFileSync(OUT, moduleText(db));
    writeFileSync(MED_OUT, medText(med, db.phone));
  }
  const p = db.phone;
  const n = Object.keys(db.crews).length + Object.keys(db.cities).length + Object.keys(db.shifts).length + 1 +
    Object.keys(p.findings).length + Object.keys(p.conditions).length + Object.keys(p.questions).length + Object.keys(p.callers).length + Object.keys(p.reasons).length;
  console.log(`содержание: ${n} записей, ошибок нет`);
}
