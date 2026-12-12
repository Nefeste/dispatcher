// Условия на мониторе зависят только от расписания и игровых часов.
import type { ShiftCtx } from '../engine/shift';
import { T } from '../i18n';

export function eventView(ctx: ShiftCtx, t: number) {
  const e = ctx.setup.event;
  if (!e) return;
  const words = T.events;
  const clock = (seconds: number) => T.pult.clock(ctx.setup.start + seconds);
  const from = clock(e.from), until = clock(e.until);
  const active = t >= e.from * 1000 && t < e.until * 1000;
  const ended = t >= e.until * 1000;
  const number = e.kind === 'hospital' ? e.hospital.split('.')[1] : '';
  const restriction = e.kind === 'bridge' ? words.bridge : e.profile
    ? words.profile(number, T.profiles[e.profile]) : words.closed(number);
  const plan = words.schedule(from, until, restriction);
  const current = active ? words.until(until, restriction) : ended
    ? (t < e.until * 1000 + 300000 ? e.kind === 'bridge' ? words.open : words.accepting(number) : '') : plan;
  return { plan, current, active, ended };
}
