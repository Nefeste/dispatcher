// Лучший итог смены (спецификация прототипа, §5; docs/08-game-design.md, §7: «лучший итог смены хранится; серий и
// звёзд нет»). Лучше — больше экстренных в норму по доле, при равной — короче ожидание неотложных. Хранилище — ключ
// `progress` (docs/04-data-model.md, §3), без дат.
import type { Totals } from '../engine/totals';
import { KEYS, readGame, writeGame } from './storage';

export type Best = Pick<Totals, 'emergency' | 'inNorm' | 'urgentMedian' | 'accepted'>;

/** Лучше ли итог `a`, чем `b`. */
export function better(a: Best, b: Best | null): boolean {
  if (!b) return true;
  const share = (x: Best) => (x.emergency ? x.inNorm / x.emergency : 1);
  if (share(a) !== share(b)) return share(a) > share(b);
  return (a.urgentMedian ?? Infinity) < (b.urgentMedian ?? Infinity);
}

function parse(raw: string | null): Record<string, Best> {
  try {
    const x = raw ? (JSON.parse(raw) as { best?: Record<string, Best> }) : {};
    return x.best && typeof x.best === 'object' ? x.best : {};
  } catch {
    return {};
  }
}

/** Подготовить итог смены; вернуть прежний лучший (до этой смены) и новый ли рекорд. */
export async function prepareBest(shift: string, t: Best) {
  const best = parse(await readGame(KEYS.progress));
  const before = best[shift] ?? null;
  const isBest = better(t, before);
  if (isBest) {
    best[shift] = { emergency: t.emergency, inNorm: t.inNorm, urgentMedian: t.urgentMedian, accepted: t.accepted };
  }
  return { before, isBest, progress: isBest ? { best } : null };
}

export async function recordBest(shift: string, t: Best) {
  const { before, isBest, progress } = await prepareBest(shift, t);
  if (progress) await writeGame(KEYS.progress, JSON.stringify(progress));
  return { before, isBest };
}

/** Лучшие итоги всех смен. */
export async function readBest(): Promise<Record<string, Best>> {
  return parse(await readGame(KEYS.progress));
}
