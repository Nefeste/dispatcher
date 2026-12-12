// bun tools/sim/pace.ts 100 --write. Те же команды и зёрна, что у одиночных смен в shift.ts.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { NORM_EMERGENCY } from '../../src/engine/rules';
import { formByTruth } from '../../src/engine/form';
import { type Shift, shiftCtx } from '../../src/engine/shift';
import { loadMap } from '../../src/map/load';
import { weeksOf, weekShifts } from '../../src/state/week';
import { BOTS, play } from './bots';

const minute = 60_000;
export function percentile(values: number[], p: number) {
  if (!values.length) return null;
  return [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
}

import { hasChoice } from '../../src/engine/nextChoice';
export { hasChoice };

// Даже без свободной машины ждущему можно перезвонить. Бездействие бота в такой ситуации — его выбор.
// Промежуточные события движения без решения не разрывают интервал.
export function pauses(end: number) {
  let start = -1, last = -1;
  const stats = { total: 0, after: 0, longest: 0, from: 0 };
  function observe(s: Shift, until: number) {
    if (hasChoice(s)) {
      last = -1;
      return;
    }
    if (last !== s.t) start = s.t;
    stats.total += until - s.t;
    stats.after += Math.max(0, until - Math.max(end, s.t));
    if (until - start > stats.longest) {
      stats.longest = until - start;
      stats.from = start;
    }
    last = until;
  }
  return { stats, observe };
}

const fmt = (ms: number) => (ms / minute).toFixed(1).replace('.', ',');
const pair = (xs: number[]) => [0.5, 0.95].map(p => {
  const n = percentile(xs, p);
  return n === null ? '—' : fmt(n);
}).join(' / ');

export function measure(id: string, count: number, ctx = shiftCtx(DB, MED, id, loadMap(DB.cities[DB.shifts[id].city].map))) {
  const end = ctx.setup.length * 1000;
  const waits: [number[], number[]] = [[], []];
  const deferred: number[] = [];
  let searched = 0, accepted = 0, emergencyCount = 0, onTime = 0;
  let tail = 0, sinceLast = 0, decisions = 0, total = 0, idle = 0, eligible = 0;
  let max = { seed: 0, from: 0, length: 0 };
  for (let seed = 1; seed <= count; seed++) {
    const { stats, observe } = pauses(end);
    const { s, log } = play(ctx, seed, BOTS.rules, undefined, observe);
    tail += s.t - end;
    sinceLast += s.t - Math.max(0, ...s.calls.map(c => c.ringAt));
    decisions += log.filter(x => x.t >= end).length;
    total += stats.total;
    idle += stats.after;
    if (stats.longest > max.length) max = { seed, from: stats.from, length: stats.longest };
    const urgent = new Set<string>();
    for (const c of s.calls) {
      if (c.answeredAt === null) continue;
      const emergency = formByTruth(ctx.db, c.truth) === 'emergency';
      accepted++;
      if (c.addressSearchAt !== undefined) searched++;
      if (emergency) {
        emergencyCount++;
        if (c.arrivedAt !== null && c.arrivedAt - c.ringAt <= NORM_EMERGENCY) onTime++;
      }
      if (c.arrivedAt !== null) waits[emergency ? 0 : 1].push(c.arrivedAt - c.ringAt);
      if (!emergency && c.ringAt < end) urgent.add(c.id);
    }
    if (urgent.size) {
      eligible++;
      if (!log.some(({ t, cmd }) => t < end && (cmd.c === 'send' || cmd.c === 'pass') && urgent.has(cmd.call))) deferred.push(seed);
    }
  }
  return { accepted, searched, emergencyCount, onTime, end, tail: tail / count, sinceLast: sinceLast / count, decisions: decisions / count, total: total / count,
    idle: idle / count, max, waits, deferred, eligible };
}

export function paceReport(n: number, sample = measure) {
  const out = ['# Темп смен после настройки утренней и вечерней нагрузки', '',
    'Версия 0.46.0. Команда `bun tools/sim/pace.ts ' + n + ' --write`. Уровень «Обычно», бот «по правилам», зёрна от 1 до ' + n +
    ' для каждой смены, исходные бригады и укладки без покупок станции. Единица времени — игровая минута.', '',
    'Приём — по расписанию. Остальные длительности и число команд даны в среднем, кроме максимума и процентилей. «От звонка» — от последнего нового вызова до итога. «После» — от конца приёма до итога. Команды после приёма включают ответы, вопросы и решения, с момента начала команды.', '',
    'Без выбора — отрезки между командами, когда нет разговора, входящего звонка, очереди, доклада или просьбы. Движение машин не разрывает интервал. При наличии очереди доступен перезвон, даже если нет свободных бригад. Чтение, ручная пауза и цена команд сюда не входят. Максимум указан с зерном и минутой начала от старта смены.', '',
    'Ожидание — от входящего звонка до прибытия по состоявшимся доездам, по фактической форме. Медиана и 95-й процентиль взяты по всем доездам методом ближайшего ранга. В последней колонке — смены, где до конца приёма бот ни одному неотложному не направил бригаду и ни одного не передал в поликлинику, из смен с такими вызовами. Указано первое зерно для проверки.']
  for (const week of weeksOf()) {
    const rows = weekShifts(DB, week.id).map(sh => ({ day: sh.week!.day, ...sample(sh.id, n) }));
    out.push('', '## ' + week.title, '',
      '| Смена | Приём | От звонка | После | Команд после | Без выбора всего | Из них после | Максимум (зерно, начало) |',
      '|---|---:|---:|---:|---:|---:|---:|---:|');
    for (const r of rows) out.push('| ' + [r.day, fmt(r.end), fmt(r.sinceLast), fmt(r.tail), r.decisions.toFixed(1).replace('.', ','), fmt(r.total), fmt(r.idle),
      fmt(r.max.length) + ' (' + r.max.seed + ', ' + fmt(r.max.from) + ')'].join(' | ') + ' |');
    const accepted = rows.reduce((n, r) => n + r.accepted, 0);
    const searches = rows.reduce((n, r) => n + r.searched, 0);
    out.push('', `Поиск на месте потребовался в ${searches} случаях из ${accepted} принятых (${(100 * searches / accepted).toFixed(2).replace('.', ',')} %).`);
    out.push('', '| Смена | Экстренные p50 / p95 | Неотложные p50 / p95 | Все отложены (зерно) |', '|---|---:|---:|---:|');
    for (const r of rows) out.push('| ' + [r.day, pair(r.waits[0]), pair(r.waits[1]), r.deferred.length + ' из ' + r.eligible +
      (r.deferred.length ? ' (' + r.deferred[0] + ')' : '')].join(' | ') + ' |');
  }
  return out.join('\n') + '\n';
}

if (import.meta.main) {
  const n = Number(process.argv[2] ?? 100);
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('count');
  const report = paceReport(n);
  if (process.argv.includes('--write')) writeFileSync(join(import.meta.dir, '../../docs/reports/pace-046.md'), report);
  else console.log(report);
}
