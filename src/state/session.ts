// Сессия смены (часть П5; docs/02-architecture.md, §2–§3): живая смена на телефоне — движок (src/engine/shift.ts),
// часы с выбранной скоростью, автопауза, сохранение. Экраны подписываются на номер изменения и читают виды
// (src/state/callView.ts, src/state/pultView.ts), а не правду о больном (ADR 0005).
//
// Сохранение — зерно и команды с их временем, плюс где стояли часы (docs/04-data-model.md, §3): закрыли игру — смена
// продолжается с той же секунды, на паузе.
import { useSyncExternalStore } from 'react';
import { DB } from '../content/generated/db';
import { MED } from '../content/generated/med';
import { DEFAULT_LEVEL, isLevel, type Level } from '../content/types';
import { type AddressRules, CURRENT_ADDRESS_RULES, type Command, type Lineup, type Logged, NO_LINEUP, type Notice, newShift, nextEvent, type Refusal, replay, type Shift, type ShiftCtx, shiftCtx, timesAt, advance as advanceShift, apply } from '../engine/shift';
import { activeCard } from '../engine/cards';
import { type FlowVersion, recordedSetup, revisedSchedule } from '../engine/schedule';
import { canSkip, untilChoice } from '../engine/nextChoice';
import { finishShift, recoverResults } from './finish';
import { slotForWeek } from './station';
import { weekOfShift } from './week';
import { loadMap } from '../map/load';
import { dbFor, freeOf, setupOf } from './free';
import type { IntroNote } from './stationView';
import { KEYS, readGame, writeGame, storageBlocked } from './storage';

/** ×1 — игровая минута за 2,5 с настоящего времени (docs/08-game-design.md, §9): в 24 раза быстрее. */
export const SPEED_X1 = 24;
export const SPEEDS = [0, 1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];
/** Смена прототипа (docs/specs/2026-11-prototype.md, §3, шаг 7): её берёт «Замер». Смены игры — «Первая неделя»
 *  (content/shifts/week-*.yaml, срез, часть С1). */
export const PROTO_SHIFT = 'shift.proto';
/** Первая смена недели — с неё начинают. */
export const FIRST_SHIFT = 'shift.week-1';
/** Версия формата сохранения: изменился смысл — новая версия и шаг миграции (docs/04-data-model.md, §3).
 *  2 — 0.13.0: укладки и бригады станции меняют жизнь смены, у первой смены другие номера бригад; команды смены 0.12.0
 *  переигрались бы в другую смену — такая смена не продолжается (шага миграции нет: переиграть её по старым правилам
 *  нечем).
 *  3 — 0.14.0: смерть до приезда бригады (больного не везут) и повторный звонок после отказа меняют жизнь смены.
 *  4 — 0.15.0: просьба бригады о реанимационной и обученные станцией бригады меняют жизнь смены.
 *  5 — 0.16.0: у ночной смены 4 другой поток звонков.
 *  6 — 0.17.0: просьбы бригады на месте не про медицину (подъезд, адрес, второй пострадавший) меняют жизнь смены.
 *  7 — 0.19.0: передача в поликлинику (команда `pass`) и звонок её врача.
 *  8 — 0.20.0: четыре новых состояния в потоке звонков — те же зёрна дают другие вызовы. */
export const SAVE_V = 8;

export interface Session {
  result?: Promise<Awaited<ReturnType<typeof finishShift>>>;
  ctx: ShiftCtx;
  s: Shift;
  log: Logged[];
  speed: Speed;
  /** сколько извещений смены уже рассмотрела автопауза */
  looked: number;
  autopause: boolean;
  /** на какую скорость вернуться, когда всё, ради чего встала автопауза, решено; null — паузы-автомата нет */
  resume: Speed | null;
  /** ввод новой смены ещё на экране: часы стоят, пока игрок его не закрыл */
  intro: boolean;
  /** письмо старшего врача о тяжёлой ошибке прошлой смены — на вводе (срез, С3) */
  note: IntroNote | null;
  /** сколько настоящего времени идёт смена, мс: «время игры» в итоге (§5) */
  played: number;
  /** номер изменения: растёт с каждым шагом, экран перерисовывается по нему */
  v: number;
}

/** Всё, что за смену не меняется: база, карта, дороги, город — по одному на смену; карта — одна на файл карты. */
const ctxCache = new Map<string, ShiftCtx>();
const mapCache = new Map<string, ShiftCtx['map']>();
function mapOf(shiftId: string): ShiftCtx['map'] {
  const id = DB.cities[setupOf(shiftId)!.city].map;
  let m = mapCache.get(id);
  if (!m) mapCache.set(id, (m = loadMap(id)));
  return m;
}
function ctxOf(shiftId: string): ShiftCtx {
  let c = ctxCache.get(shiftId);
  // В памяти только последний контекст «Свободной смены»: выбор района, погоды, времени и бригад даёт много записей.
  if (!c) {
    if (freeOf(shiftId)) for (const id of ctxCache.keys()) if (freeOf(id)) ctxCache.delete(id);
    ctxCache.set(shiftId, (c = shiftCtx(dbFor(shiftId), MED, shiftId, mapOf(shiftId))));
  }
  return c;
}
function atLevel(base: ShiftCtx, level: Level): ShiftCtx {
  return level === DEFAULT_LEVEL ? base : { ...base, setup: { ...base.setup, level } };
}

/** Смены «Замера» проходят через тот же контекст района, что и обычные смены. */
export function shiftContext(shiftId = PROTO_SHIFT): ShiftCtx {
  return ctxOf(shiftId);
}

export type LoadStep = 'pictures' | 'map' | 'roads' | 'paths' | 'medicine';
export const LOAD_STEPS: readonly LoadStep[] = ['pictures', 'map', 'roads', 'paths', 'medicine'];

/**
 * Загрузка с настоящим ходом (спецификация прототипа, §3, шаг 2): файл карты, граф дорог и время рёбер, пути Skia,
 * медицина — по шагу за кадр; `onStep` — какой шаг начался. Уже загружено — сразу. `paths` строит экран (Skia);
 * картинки сцен (стол пульта, звонящие) грузит тоже экран — `pictures`; без него шаг пуст.
 */
export async function prepare(shiftId: string, onStep: (step: LoadStep, i: number) => void, buildPaths: (map: ShiftCtx['map']) => void, pictures?: () => Promise<void>): Promise<void> {
  const frame = () => new Promise<void>(r => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
  onStep('pictures', 0);
  await frame();
  if (pictures) await pictures();
  onStep('map', 1);
  await frame();
  const map = mapOf(shiftId);
  onStep('roads', 2);
  await frame();
  const ctx = ctxOf(shiftId);
  timesAt(ctx, 0);
  onStep('paths', 3);
  await frame();
  buildPaths(map);
  onStep('medicine', 4);
  await frame();
  // первый больной смены — чтобы его рождение не пришлось на первый кадр пульта
  newShift(ctx, 1);
  await frame();
}

let cur: Session | null = null;
let version = 0;
const subs = new Set<() => void>();
const emit = () => {
  version += 1;
  if (cur) cur.v = version;
  subs.forEach(f => f());
};

export function session(): Session | null {
  return cur;
}

export function watchSession(f: () => void) {
  subs.add(f);
  return () => { subs.delete(f); };
}

/** Подписка экрана: перерисовка на каждое изменение сессии. */
export function useSession(): Session | null {
  useSyncExternalStore(watchSession, () => version, () => version);
  return cur;
}

/** Новая смена `shiftId` с тем, что дала станция. Зерно — от часов телефона: случайность смены живёт в состоянии,
 *  движок её не берёт сам. */
export function startShift(shiftId: string, seed = fixedSeed ?? (Date.now() ^ 0x5bd1e995) >>> 0, autopause = true, lineup: Lineup = NO_LINEUP, note: IntroNote | null = null, level: Level = DEFAULT_LEVEL): Session {
  const ctx = atLevel(ctxOf(shiftId), level);
  cur = { ctx, s: newShift(ctx, seed, lineup), log: [], speed: 0, looked: 0, autopause: autopause && level !== 'expert', resume: null, intro: true, note, played: 0, v: 0 };
  lastTouch = Date.now();
  save();
  emit();
  return cur;
}

/** Есть ли сохранённая незаконченная смена. */
export async function hasSaved(): Promise<boolean> {
  return (await savedShift()) !== null;
}

/** Какая смена сохранена незаконченной; нет — null. */
export async function savedShift(): Promise<string | null> {
  return (await savedRun())?.setup ?? null;
}

export interface Run { setup: string; level: Level }
export const runSlot = (setup: string) => slotForWeek(weekOfShift(setup));

/** 0.39.0 писала в один ключ. Сначала копируем, только затем убираем старую запись. */
export async function prepareSaves() {
  await recoverResults();
  const raw = await readGame(KEYS.current);
  const old = raw && parseSave(raw);
  if (!old || runSlot(old.setup) === KEYS.current) return;
  const other = await readGame(KEYS.continuation);
  if (other !== null && other !== raw) return;
  if (!other) await writeGame(KEYS.continuation, raw);
  await writeGame(KEYS.current, null);
}

export type Runs = { active: Run[]; unreadable: string[] };
export async function savedRuns(): Promise<Runs> {
  await writes;
  const active: Run[] = [];
  const unreadable: string[] = [];
  for (const slot of [KEYS.current, KEYS.continuation]) {
    const raw = await readGame(slot);
    if (raw === null) continue;
    const sv = parseSave(raw);
    if (!sv || runSlot(sv.setup) !== slot) unreadable.push(slot);
    else active.push({ setup: sv.setup, level: sv.level ?? DEFAULT_LEVEL });
  }
  return { active, unreadable };
}

export async function savedRun(): Promise<Run | null> {
  return (await savedRuns()).active[0] ?? null;
}

/** Все пути входа проверяют право и сохранения до блокировки уровня станции. */
export function enterRun(runs: Runs, picked: Run, campaign: boolean) {
  const slot = runSlot(picked.setup);
  if (slot === KEYS.continuation && !campaign) return { kind: 'offer' } as const;
  if (runs.unreadable.includes(slot)) return { kind: 'unknown' } as const;
  const saved = runs.active.find(x => runSlot(x.setup) === slot);
  if (saved?.setup === picked.setup && saved.level === picked.level) return { kind: 'resume', saved } as const;
  const expert = runs.active.find(x => x.level === 'expert' && (campaign || runSlot(x.setup) === KEYS.current));
  if (expert && expert.setup !== picked.setup) return { kind: 'expert', saved: expert } as const;
  if (!saved) return { kind: 'new' } as const;
  return saved.level === 'expert' ? { kind: 'expert', saved } as const : { kind: 'replace', saved } as const;
}

interface Save {
  v: number;
  setup: string;
  seed: number;
  t: number;
  log: Logged[];
  flow?: FlowVersion;
  addressRules?: AddressRules;
  level?: Level;
  /** Прежние поля сохранения для совместимости. */
  addressLesson?: boolean;
  addressFlow?: boolean;
  /** время игры, мс */
  played?: number;
  /** что дала станция (срез, С2); нет — бригады записи с полными укладками */
  lineup?: Lineup;
}

/** Состав из сохранения: только знакомые виды и подстанции; не та форма — без станции. */
function lineupFrom(x: unknown): Lineup {
  const l = x as Partial<Lineup> | undefined;
  if (!l || !Array.isArray(l.extra) || typeof l.kits !== 'object' || !l.kits) return NO_LINEUP;
  const trained = Array.isArray(l.trained) ? l.trained.filter((id): id is string => typeof id === 'string') : [];
  const bases = new Set(Object.values(DB.cities).flatMap(c => c.bases.map(b => b.id)));
  const extra = l.extra.filter(c => c && typeof c.id === 'string' && Boolean(DB.crews[c.kind]) && bases.has(c.base));
  const kits: Record<string, number> = {};
  for (const [id, n] of Object.entries(l.kits)) if (Number.isInteger(n)) kits[id] = n as number;
  // расширенные укладки и склады станции (игра владельца 22.11.2026); сохранено раньше — их нет, смена та же
  const plus = Array.isArray(l.plus) ? l.plus.filter((id): id is string => typeof id === 'string') : [];
  const stock = Array.isArray(l.stock) ? l.stock.filter((id): id is string => typeof id === 'string' && bases.has(id)) : [];
  return { extra, kits, trained, ...(plus.length ? { plus } : {}), ...(stock.length ? { stock } : {}) };
}

function parseSave(raw: string): Save | null {
  try {
    const x = JSON.parse(raw) as Save;
    return x.v === SAVE_V && typeof x.setup === 'string' && Boolean(setupOf(x.setup)) && Number.isSafeInteger(x.t) && x.t >= 0 && Number.isInteger(x.seed) && Array.isArray(x.log) && (x.level === undefined || isLevel(x.level)) ? x : null;
  } catch {
    return null;
  }
}

/** Продолжить сохранённую смену: переиграть команды и довести часы до той же секунды; на паузе. */
export async function resumeShift(autopause = true, expected?: Run): Promise<Session | null> {
  await writes;
  const raw = await readGame(expected ? runSlot(expected.setup) : KEYS.current);
  const sv = raw ? parseSave(raw) : null;
  if (!sv || (expected && (expected.setup !== sv.setup || expected.level !== (sv.level ?? DEFAULT_LEVEL)))) return null;
  const base = atLevel(ctxOf(sv.setup), sv.level ?? DEFAULT_LEVEL);
  const addressRules = (sv.flow ?? 1) >= 2 ? 'clarify' : sv.addressRules ?? (sv.addressFlow === true ? 'flow' : sv.addressLesson === true ? 'lesson' : 'original');
  const setup = recordedSetup(base.setup, sv.flow);
  const ctx: ShiftCtx = { ...base, setup, addressRules, legacyCalls: sv.flow !== 6, incidents: (sv.flow ?? 1) >= 3 && base.incidents };
  const s = replay(ctx, sv.seed, sv.log, lineupFrom(sv.lineup));
  if (sv.t > s.t) advanceShift(ctx, s, sv.t - s.t);
  cur = { ctx, s, log: sv.log, speed: 0, looked: s.notices.length, autopause: autopause && sv.level !== 'expert', resume: null, intro: false, note: null, played: sv.played ?? 0, v: 0 };
  lastTouch = Date.now();
  emit();
  return cur;
}

let lastSave = 0;
// Снимок сериализуем сейчас, пока следующая команда не изменила журнал.
// Завершение всегда идёт после всех снимков этой смены.
let writes = Promise.resolve();
export const flushed = () => writes;

function save(): void {
  if (!cur) return;
  const x = cur;
  lastSave = Date.now();
  if (x.s.over) {
    if (x.result) return;
    x.result = writes.then(() => finishShift(x.ctx, x.s));
    writes = x.result.then(() => undefined);
    return;
  }
  const sv: Save = { v: SAVE_V, setup: x.ctx.setup.id, seed: x.s.seed, t: x.s.t, log: x.log, played: x.played, lineup: x.s.lineup, flow: !x.ctx.legacyCalls ? 6 : revisedSchedule(x.ctx.setup) ? 5 : x.ctx.setup.event ? 4 : x.ctx.incidents ? 3 : (x.ctx.addressRules ?? CURRENT_ADDRESS_RULES) === 'clarify' ? 2 : 1, addressRules: x.ctx.addressRules ?? CURRENT_ADDRESS_RULES };
  if (x.ctx.setup.level) sv.level = x.ctx.setup.level;
  const raw = JSON.stringify(sv);
  writes = writes.then(() => writeGame(runSlot(sv.setup), raw));
}

export function leaveShift() {
  if (cur) {
    cur.speed = 0;
    save();
  }
  return writes;
}

/** Время игры: настоящее время между касаниями смены; перерыв дольше `GAP` (игру свернули) не считается. */
const GAP = 5000;
let lastTouch = 0;
function touch(x: Session): void {
  const now = Date.now();
  if (!x.s.over) x.played += Math.min(GAP, Math.max(0, now - lastTouch));
  lastTouch = now;
}

/** «Мягкий исход» (срез, С3): какими словами говорить о третьей ступени исхода — рация, итог, разбор. Слова, не смена:
 *  движок о настройке не знает. */
let soft = false;
export function setSoftOutcome(on: boolean): void {
  soft = on;
  emit();
}
export const softOutcome = (): boolean => soft;

/** Настройка «Автопауза» поменялась — идущая смена слушается сразу. */
export function setAutopause(on: boolean): void {
  if (cur) cur.autopause = on && cur.ctx.setup.level !== 'expert';
}

/** Закрыть ввод новой смены: часы пошли. */
export function dismissIntro(): void {
  if (!cur) return;
  cur.intro = false;
  cur.speed = 1;
  emit();
}

/** Закончить: сохранение больше не нужно. */
export function closeShift(): void {
  cur = null;
  emit();
}

/** Отклик на извещения: звонок телефона, щелчок рации (src/audio/feedback.ts подставляет App). */
type CueFn = (what: 'ring' | 'radio' | 'send') => void;
let cueFn: CueFn = () => {};
export function setCue(f: CueFn): void {
  cueFn = f;
}
const RADIO: readonly Notice['kind'][] = ['scene', 'ask', 'door', 'address', 'victim', 'report', 'auto', 'free', 'restock', 'base', 'recall'];
/** Просьбы бригады на месте — мир встаёт по автопаузе, пока ждут ответа. */
const ASKS: readonly Notice['kind'][] = ['ask', 'door', 'address', 'victim'];

/** Новые извещения: звук и автопауза на звонке, докладе и повторном звонке (ADR 0003; настройка «автопауза»). */
function look(x: Session, fresh: readonly Notice[]): void {
  const incoming = fresh.find(n => n.kind === 'ring' || n.kind === 'repeat');
  if (incoming) cueFn(x.s.cards?.some(k => k.id === incoming.call && k.reporter) ? 'radio' : 'ring');
  else if (fresh.some(n => RADIO.includes(n.kind))) cueFn('radio');
  if (!x.autopause) return;
  const stop = fresh.some(n => n.kind === 'ring' || n.kind === 'repeat' || (n.kind === 'report' && x.s.calls.find(c => c.id === n.call)?.state === 'report') || (ASKS.includes(n.kind) && x.s.calls.find(c => c.id === n.call)?.state === 'ask'));
  if (!stop) return;
  if (x.speed !== 0) x.resume = x.speed;
  x.speed = 0;
}

/** Ничего не ждёт диспетчера: ни разговора, ни звонка на линии, ни доклада. */
const settled = (s: Shift) => !s.open && !activeCard(s) && !s.rings.length && !s.calls.some(c => c.state === 'report' || c.state === 'ask');

function after(x: Session, rev: number): void {
  const fresh = x.s.notices.slice(x.looked);
  x.looked = x.s.notices.length;
  if (fresh.length) look(x, fresh);
  if (x.s.rev !== rev || fresh.length) emit();
}

/** Кадр: сдвинуть часы на `realMs` настоящего времени со скоростью смены. Будит экран, когда в смене что-то
 *  случилось или сменилась игровая минута. */
export function tick(realMs: number): void {
  const x = cur;
  if (storageBlocked()) return;
  if (x) touch(x);
  if (!x || x.speed === 0 || x.s.open || activeCard(x.s) || x.s.over) return;
  const rev = x.s.rev;
  const minute = Math.floor(x.s.t / 60_000);
  // с автопаузой — от события к событию: мир встаёт ровно на звонке, просьбе или докладе, а не после целого кадра (на
  // ×4 кадр — до 24 игровых секунд; у сценария в браузере, часы которого ускорены, — минуты, и просьба успевала решиться
  // сама, не встав)
  let left = Math.round(realMs * SPEED_X1 * x.speed * pace);
  while (left > 0 && (x.speed as number) !== 0 && !x.s.open && !activeCard(x.s) && !x.s.over) {
    const step = x.autopause ? Math.min(left, Math.max(1, nextEvent(x.ctx, x.s) - x.s.t)) : left;
    advanceShift(x.ctx, x.s, step);
    left -= step;
    const fresh = x.s.notices.slice(x.looked);
    x.looked = x.s.notices.length;
    if (fresh.length) look(x, fresh);
  }
  const changed = Math.floor(x.s.t / 60_000) !== minute;
  if (x.s.over || (changed && Date.now() - lastSave > 5000)) save();
  // доклад ждёт ответа (автопауза выключена): его отсчёт в секундах — на экране, перерисовать раз в четверть секунды
  const now = Date.now();
  const countdown = now - lastCountdown >= COUNTDOWN_MS && x.s.calls.some(c => c.state === 'report' || c.state === 'ask');
  if (countdown) lastCountdown = now;
  // извещения этого кадра уже прочитаны в шагах выше — будить экран, если смена менялась
  if (x.s.rev !== rev || changed || countdown) emit();
}

/** Отсчёт доклада на экране — не чаще раза в `COUNTDOWN_MS` настоящего времени. */
const COUNTDOWN_MS = 250;
let lastCountdown = 0;

/** Команда диспетчера: принята — в журнал сохранения. */
export function command(cmd: Command): Refusal | null {
  const x = cur;
  if (!x) return 'over';
  touch(x);
  const t = x.s.t;
  const rev = x.s.rev;
  const why = apply(x.ctx, x.s, cmd);
  if (why) return why;
  x.log.push({ t, cmd });
  // Все пути назначения, включая очередь и запрос второй машины. При воспроизведении журнала молчим.
  if (cmd.c === 'send' || (cmd.c === 'card' && cmd.action === 'send') ||
      (cmd.c === 'second' && cmd.crew) || (cmd.c === 'snag' && cmd.act === 'send')) cueFn('send');
  save();
  after(x, rev);
  // автопауза держит мир, пока звонок и доклад не решены; решены — часы идут дальше с прежней скоростью
  if (x.resume !== null && x.speed === 0 && settled(x.s)) {
    x.speed = x.resume;
    x.resume = null;
  }
  emit();
  return null;
}

export function skipWaiting(): void {
  const x = cur;
  if (!x || x.intro || storageBlocked() || !canSkip(x.ctx, x.s)) return;
  const rev = x.s.rev;
  untilChoice(x.ctx, x.s);
  after(x, rev);
  save();
}

export function setSpeed(speed: Speed): void {
  if (!cur) return;
  cur.speed = speed;
  cur.resume = null;
  emit();
}

export function togglePause(): void {
  if (!cur) return;
  setSpeed(cur.speed === 0 ? (cur.resume ?? 1) : 0);
}

/** Для сценария в браузере: зерно каждой новой смены (`?seed=` веб-сборки) — смена с тем же потоком звонков и теми же
 *  просьбами бригад на месте. На телефоне — нет: зерно от часов. */
let fixedSeed: number | null = null;
export function setSeed(k: number): void {
  fixedSeed = Number.isInteger(k) && k > 0 ? k >>> 0 : null;
}

/** Для сценария в браузере: во сколько раз быстрее ×1 идут часы (`?pace=` веб-сборки). На телефоне — 1. */
let pace = 1;
export function setPace(k: number): void {
  pace = k > 0 ? k : 1;
}

/** Следующая скорость по касанию: пауза → ×1 → ×2 → ×4 → ×1. */
export function nextSpeed(): void {
  if (!cur) return;
  if (cur.speed === 0) return togglePause();
  const i = SPEEDS.indexOf(cur.speed);
  setSpeed(SPEEDS[i + 1 < SPEEDS.length ? i + 1 : 1]);
}
