// «Виртуальный диспетчер» недели (срез, docs/specs/2026-11-vertical-slice.md, §4; части С1–С3).
// - Каждая смена «Первой недели» по отдельности — тем же ботам, что смена прототипа (tools/sim/shift.ts), по N зёрен:
//   смена проходится и по силам «по правилам» (С1).
// - Неделя целиком со станцией (С2): семь смен подряд, итог каждой идёт на станцию, станция решает по своему правилу
//   («без решений» или «лучшие» — укладки и бригады, пока хватает фонда), следующая смена выходит с её бригадами и
//   укладками. Порог «станция не решает смену»: «по правилам» без решений — не хуже чем на 10 п. п. экстренных в норму,
//   чем с лучшими; «без вопросов» с лучшими решениями — хуже «по правилам» без них. Ставки (С3): смертей до приезда
//   бригады у «по правилам» — не больше одной за неделю, у «без вопросов» — хотя бы втрое больше.
//
//   bun tools/sim/week.ts [смен=30] [недель=100] [--bots rules,noQuestions] [--week week.second] [--level hard] [--write]   # --write — отчёт в docs/reports/
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DB } from '../../src/content/generated/db';
import { DEFAULT_LEVEL, isLevel, type Level } from '../../src/content/types';
import { MED } from '../../src/content/generated/med';
import { shiftCtx, type ShiftCtx } from '../../src/engine/shift';
import { afterShift, canDecide, decide, type Decision, lineupOf, newStation, reportOf, type Station } from '../../src/engine/station';
import { firstWeek, weekShifts } from '../../src/state/week';
import { loadMap } from '../../src/map/load';
import { BOTS, play } from './bots';
import { pct, simulate } from './shift';

export const WEEK = weekShifts();

/** Как станция решает в перерыве. */
export type Policy = 'none' | 'best';

/** Лучшие решения: пополнить укладки, потом — новые бригады на подстанцию, где в следующей смене бригад меньше. */
export function policyMoves(st: Station, next: string | null, policy: Policy): Decision[] {
  if (policy === 'none' || !next) return [];
  const out: Decision[] = [];
  let x = st;
  const tryDo = (d: Decision) => {
    if (canDecide(x, d)) return false;
    const y = decide(x, d);
    if (typeof y === 'string') return false;
    x = y;
    out.push(d);
    return true;
  };
  const setup = DB.shifts[next];
  // укладки — бригадам следующей смены, у которых неполные (игра владельца 22.11.2026: заказ на выбранные)
  const onNext = new Set([...setup.crews.map(c => c.id), ...x.extra.map(c => c.id)]);
  const short = Object.keys(x.kits).filter(id => onNext.has(id));
  if (short.length) tryDo({ d: 'kits', crews: short });
  for (;;) {
    const count = (b: string) => setup.crews.filter(c => c.base === b).length + x.extra.filter(c => c.base === b).length;
    const base = DB.cities[setup.city].bases.reduce((best, b) => count(b.id) < count(best.id) ? b : best).id;
    if (!tryDo({ d: 'crew', base })) break;
  }
  return out;
}

export interface WeekRow {
  bot: string;
  policy: Policy;
  weeks: number;
  emergency: number;
  inNorm: number;
  /** фонд в конце недели, тыс. — среднее */
  fund: number;
  /** бригад станции к седьмой смене — среднее */
  extra: number;
  /** решений за неделю — среднее */
  decisions: number;
  /** писем с благодарностью и жалоб за неделю — среднее */
  thanks: number;
  complaints: number;
  /** смертей до приезда бригады и служебных проверок за неделю — среднее (срез, С3) */
  deaths: number;
  inquiries: number;
  /** просьб бригад о реанимационной за неделю и сколько из них — с приехавшей реанимационной (срез, С4) */
  asks: number;
  asksSent: number;
  /** просьб бригад на месте не про медицину за неделю (С4, вторая половина) и доля всех просьб на месте среди вызовов, куда
   *  бригада приехала: порог — не больше одной на три вызова (спецификация среза, §4) */
  snags: number;
  onsite: number;
}

const ctxs = new Map<string, ShiftCtx>();
const ctxOf = (id: string, level: Level) => {
  const key = `${id}:${level}`;
  let c = ctxs.get(key);
  if (!c) ctxs.set(key, (c = shiftCtx(DB, MED, id, loadMap(DB.cities[DB.shifts[id].city].map), level)));
  return c;
};

/** Одна неделя бота с правилом станции: зёрна смен — от номера недели. */
export function runWeek(w: number, bot: string, policy: Policy, week = firstWeek(), level = DEFAULT_LEVEL): { st: Station; emergency: number; inNorm: number; decisions: number; deaths: number; asks: number; asksSent: number; snags: number; arrived: number } {
  let st = newStation();
  let emergency = 0, inNorm = 0, decisions = 0, deaths = 0, asks = 0, asksSent = 0, snags = 0, arrived = 0;
  const shifts = weekShifts(DB, week);
  shifts.forEach((sh, i) => {
    const ctx = ctxOf(sh.id, level);
    const { s } = play(ctx, w * 100 + i + 1, BOTS[bot], lineupOf(st));
    const rep = reportOf(ctx, s);
    emergency += rep.emergency;
    inNorm += rep.inNorm;
    deaths += rep.deaths;
    asks += s.calls.filter(c => c.second).length;
    asksSent += s.calls.filter(c => c.second?.came != null).length;
    snags += s.calls.filter(c => c.snag).length;
    arrived += s.calls.filter(c => c.arrivedAt !== null && c.crew !== null).length;
    st = afterShift(st, rep);
    for (const d of policyMoves(st, shifts[i + 1]?.id ?? null, policy)) {
      const y = decide(st, d);
      if (typeof y !== 'string') {
        st = y;
        decisions++;
      }
    }
  });
  return { st, emergency, inNorm, decisions, deaths, asks, asksSent, snags, arrived };
}

export function weekRuns(weeks: number, bots: readonly string[], week = firstWeek(), level = DEFAULT_LEVEL): WeekRow[] {
  const rows: WeekRow[] = [];
  for (const bot of bots) {
    for (const policy of ['none', 'best'] as const) {
      const r: WeekRow = { bot, policy, weeks, emergency: 0, inNorm: 0, fund: 0, extra: 0, decisions: 0, thanks: 0, complaints: 0, deaths: 0, inquiries: 0, asks: 0, asksSent: 0, snags: 0, onsite: 0 };
      let arrived = 0;
      for (let w = 1; w <= weeks; w++) {
        const x = runWeek(w, bot, policy, week, level);
        r.emergency += x.emergency;
        r.inNorm += x.inNorm;
        r.fund += x.st.fund / 1000;
        r.extra += x.st.extra.length;
        r.decisions += x.decisions;
        r.thanks += x.st.journal.filter(e => e.kind === 'thanks').length;
        r.complaints += x.st.journal.filter(e => e.kind === 'complaint').length;
        r.deaths += x.deaths;
        r.asks += x.asks;
        r.asksSent += x.asksSent;
        r.snags += x.snags;
        r.onsite += x.snags + x.asks;
        arrived += x.arrived;
        r.inquiries += x.st.journal.filter(e => e.kind === 'inquiry').length;
      }
      r.onsite = arrived ? r.onsite / arrived : 0;
      for (const k of ['fund', 'extra', 'decisions', 'thanks', 'complaints', 'deaths', 'inquiries', 'asks', 'asksSent', 'snags'] as const) r[k] /= weeks;
      rows.push(r);
    }
  }
  return rows;
}

const share = (r: { emergency: number; inNorm: number }) => (r.emergency ? (100 * r.inNorm) / r.emergency : 0);

export function weekRunsReport(rows: readonly WeekRow[]): string {
  const name = (r: WeekRow) => `${BOTS[r.bot].name}, ${r.policy === 'none' ? 'без решений станции' : 'лучшие решения'}`;
  const out = [
    '| Диспетчер и станция | Экстренных в норму за неделю | Смертей до приезда | Проверок | Просьб о реанимационной (приехала) | Других просьб на месте | Просьб на вызов | Решений | Бригад станции | Благодарностей | Жалоб | Фонд в конце |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const r of rows) out.push(`| ${name(r)} | ${share(r).toFixed(1)} % (${r.inNorm} из ${r.emergency}) | ${r.deaths.toFixed(2)} | ${r.inquiries.toFixed(2)} | ${r.asks.toFixed(2)} (${r.asksSent.toFixed(2)}) | ${r.snags.toFixed(1)} | ${(100 * r.onsite).toFixed(1)} % | ${r.decisions.toFixed(1)} | ${r.extra.toFixed(1)} | ${r.thanks.toFixed(1)} | ${r.complaints.toFixed(1)} | ${r.fund.toFixed(0)} тыс. |`);
  return out.join('\n');
}

/** Пороги «станция не решает смену» (спецификация среза, §4). */
export function weekVerdict(rows: readonly WeekRow[]): string[] {
  const get = (bot: string, p: Policy) => rows.find(r => r.bot === bot && r.policy === p);
  const out: string[] = [];
  const rn = get('rules', 'none'), rb = get('rules', 'best'), nb = get('noQuestions', 'best');
  if (rn && rb) {
    const d = share(rb) - share(rn);
    out.push(`- «по правилам» с лучшими решениями лучше, чем без решений, на ${d.toFixed(1)} п. п. — порог не больше 10: ${d <= 10 ? 'да' : 'нет'}`);
  }
  if (rn && nb) out.push(`- «без вопросов» с лучшими решениями ${share(nb).toFixed(1)} % против «по правилам» без решений ${share(rn).toFixed(1)} % — хуже: ${share(nb) < share(rn) ? 'да' : 'нет'}`);
  // ставки ощутимы (срез, С3): «по правилам» — не больше одной смерти за неделю (и без решений станции, и с ними),
  // «без вопросов» — хотя бы втрое больше при тех же решениях станции. Сравнение — при лучших решениях: без них «по
  // правилам» теряет больных из-за нехватки бригад, а не из-за разговора (решение агента, спецификация среза, §12)
  if (rn) out.push(`- «по правилам» без решений: ${rn.deaths.toFixed(2)} смерти до приезда бригады за неделю — порог не больше 1: ${rn.deaths <= 1 ? 'да' : 'нет'}`);
  if (rb) out.push(`- «по правилам» с лучшими решениями: ${rb.deaths.toFixed(2)} — порог не больше 1: ${rb.deaths <= 1 ? 'да' : 'нет'}`);
  if (rb && nb) {
    const k = rb.deaths ? nb.deaths / rb.deaths : Infinity;
    // сравнение — по целым смертям за все недели: 1.14 / 0.38 в плавающей точке — 2.999…, хотя 114 — ровно втрое 38
    const all = (r: WeekRow) => Math.round(r.deaths * r.weeks);
    out.push(`- «без вопросов» с лучшими решениями: ${nb.deaths.toFixed(2)} — в ${Number.isFinite(k) ? k.toFixed(1) : '∞'} раза больше (${all(nb)} против ${all(rb)}) — порог хотя бы втрое: ${all(nb) > 0 && all(nb) >= 3 * all(rb) ? 'да' : 'нет'}`);
  }
  // решение на месте — не больше одного на три вызова (спецификация среза, §4; С4)
  const most = rows.reduce((a, r) => Math.max(a, r.onsite), 0);
  if (rows.length) out.push(`- просьб бригад на месте — до ${(100 * most).toFixed(1)} % вызовов, куда приехала бригада — порог не больше одной на три (33.3 %): ${most <= 1 / 3 ? 'да' : 'нет'}`);
  const nn = get('noQuestions', 'none');
  if (rn && nn) out.push(`- без решений станции: «без вопросов» ${nn.deaths.toFixed(2)}, «по правилам» ${rn.deaths.toFixed(2)} — в ${rn.deaths ? (nn.deaths / rn.deaths).toFixed(1) : '∞'} раза (для сведения)`);
  return out;
}

/** Пороги уровней (§4). Нижняя граница — без покупок, вопросы сравниваются при одном правиле станции. */
export function levelVerdict(rows: readonly WeekRow[], level: Level, week = firstWeek()): string[] {
  const gate = {
    calm: { score: week === 'week.second' ? 94 : 95, gap: 10, onsite: 1 / 5 },
    normal: { score: 85, gap: 20, onsite: 1 / 3 },
    hard: { score: 75, gap: 25, onsite: 1 / 2 },
    expert: { score: 65, gap: 30, onsite: 1 / 2 },
  }[level];
  const rules = rows.find(r => r.bot === 'rules' && r.policy === 'none');
  const best = rows.find(r => r.bot === 'rules' && r.policy === 'best');
  const noQuestions = rows.find(r => r.bot === 'noQuestions' && r.policy === 'best');
  if (!rules || !best || !noQuestions) return [];
  const score = share(rules), gap = share(best) - share(noQuestions), station = share(best) - score;
  const onsite = Math.max(...rows.map(r => r.onsite));
  const pass = (ok: boolean) => ok ? 'да' : 'нет';
  return [
    `- Экстренные в норму без покупок: ${score.toFixed(1)} % (не меньше ${gate.score} %) — ${pass(score >= gate.score)}`,
    `- Отрыв от «без вопросов» при лучших решениях: ${gap.toFixed(1)} п. п. (не меньше ${gate.gap}) — ${pass(gap >= gate.gap)}`,
    `- Вклад станции: ${station.toFixed(1)} п. п. (не больше 10) — ${pass(station <= 10)}`,
    `- Просьбы на месте: до ${(onsite * 100).toFixed(1)} % (не больше ${(gate.onsite * 100).toFixed(1)} %) — ${pass(onsite <= gate.onsite)}`,
  ];
}

export function weekReport(n: number, bots: readonly string[], week = firstWeek(), level = DEFAULT_LEVEL): string {
  const rows: string[] = ['| Смена | Диспетчер | Экстренных в норму | Неотложные ждут, медиана | Звонков | Смена кончается |', '|---|---|---|---|---|---|'];
  for (const sh of weekShifts(DB, week)) {
    for (const r of simulate(n, bots, 1, sh.id, level)) {
      rows.push(`| ${sh.week!.n}. ${sh.week!.day} | ${r.name} | ${pct(r).toFixed(1)} % (${r.inNorm} из ${r.emergency}) | ${r.urgentMedian.toFixed(0)} мин | ${r.calls.toFixed(1)} | ${r.end.toFixed(0)}-я минута |`);
    }
  }
  return rows.join('\n');
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const nums = args.filter(a => /^\d+$/.test(a)).map(Number);
  const n = nums[0] ?? 30;
  const weeks = nums[1] ?? 100;
  const bi = args.indexOf('--bots');
  const bots = bi >= 0 ? args[bi + 1].split(',') : ['rules', 'noQuestions'];
  const wi = args.indexOf('--week');
  const weekId = wi >= 0 ? args[wi + 1] : firstWeek();
  const def = DB.weeks[weekId];
  const li = args.indexOf('--level');
  const level = li >= 0 ? args[li + 1] : DEFAULT_LEVEL;
  if (!isLevel(level)) throw new Error(`Unknown level: ${level}`);
  if (!def) throw new Error(`Unknown week: ${weekId}`);
  const t0 = Date.now();
  const text = weekReport(n, bots, weekId, level);
  console.log(text);
  const runs = weekRuns(weeks, bots, weekId, level);
  const week = weekRunsReport(runs);
  const verdict = li < 0 ? weekVerdict(runs) : levelVerdict(runs, level, weekId);
  console.log(`\n${week}\n\n${verdict.join('\n')}\n\n${Math.round((Date.now() - t0) / 1000)} с`);
  if (args.includes('--write')) {
    const file = weekId === firstWeek() ? 'virtual-dispatcher-week.md' : `virtual-dispatcher-${weekId}.md`;
    const out = join(import.meta.dir, '../../docs/reports', li < 0 ? file : file.replace('.md', `-${level}.md`));
    const select = (weekId === firstWeek() ? '' : ` --week ${weekId}`) + (li < 0 ? '' : ` --level ${level}`);
    writeFileSync(out, `# «Виртуальный диспетчер» недели

\`bun tools/sim/week.ts ${n} ${weeks}${select} --write\`.

## Каждая смена по отдельности

Каждая смена недели «${def.title}» — ${n} зёрен на бота, с бригадами записи и полными укладками.
${weekId === firstWeek() ? 'Срез, часть С1' : 'Путь к 1.0, часть В3'}: смены
проходятся, «по правилам» — сколько экстренных в норму.

${text}

## Неделя со станцией

${weeks} недель на бота и правило станции (срез, часть С2): семь смен подряд, итог каждой — на станцию, следующая смена
выходит с её бригадами и укладками. «Лучшие решения» — пополнить укладки, потом новые общепрофильные бригады, пока
хватает фонда и места в гараже (\`policyMoves\`); «без решений» — станция только копит фонд, укладки переходят
неполными.

${week}

${verdict.join('\n')}
`);
    console.log('→', out);
  }
}
