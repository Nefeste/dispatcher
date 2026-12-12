// Между событиями нет команд. Повтор сохраняется обычным временем смены, без новой записи в журнал.
import { activeCard, waitingCards } from './cards';
import { FAR } from './road/route';
import { advance, nextEvent, type Shift, type ShiftCtx } from './shift';

export function hasChoice(s: Shift): boolean {
  return Boolean(activeCard(s) || waitingCards(s).length || s.open || s.rings.length || s.calls.some(c => c.state === 'wait' || c.state === 'report' || c.state === 'ask'));
}

export function canSkip(ctx: ShiftCtx, s: Shift): boolean {
  return ctx.setup.level !== 'expert' && !s.over && s.t >= ctx.setup.length * 1000 && !hasChoice(s);
}

export function untilChoice(ctx: ShiftCtx, s: Shift): void {
  if (s.t < ctx.setup.length * 1000) return;
  while (!s.over && !hasChoice(s)) {
    const at = nextEvent(ctx, s);
    if (at === FAR) throw new Error('no event');
    advance(ctx, s, Math.max(1, at - s.t));
  }
}
