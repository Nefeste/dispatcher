import React from 'react';
import type { Card, CardCommand } from '../../engine/cards';
import { cardOptions, type Shift, type ShiftCtx } from '../../engine/shift';
import { compareView, description, headline } from '../../state/cardView';
import { callNo, crewNo } from '../../state/callView';
import { T } from '../../i18n';
import { ProgramPanel, type PanelRow } from '../panel';

export function DispatchPanel({ ctx, s, card, act, conditions }: {
  conditions?: string;
  ctx: ShiftCtx; s: Shift; card: Card; act: (cmd: CardCommand) => void;
}) {
  const { source, id } = card;
  const w = T.cards;
  const witness = source === 'witness';
  const clarify = witness && !card.checked && !card.address?.house;
  const voice = source === 'service' || source === 'police';
  const lines = [description(ctx, card)];
  const rows: PanelRow[] = [];
  function choice(key: string, text: string, cmd: CardCommand) {
    rows.push({ key, text, label: text, testID: 'dispatch-' + key, onPress: () => act(cmd) });
  }
  if (source === 'road') {
    choice('work', w.work, { c: 'card', id, action: 'work' });
    choice('release', w.release, { c: 'card', id, action: 'release' });
  } else {
    if (witness) {
      const { match, entries } = compareView(ctx, s, card);
      lines.push(...entries);
      if (match) choice('link', w.match(callNo(match)), { c: 'card', id, action: 'link', call: match });
      else if (!clarify) lines.push(w.ambiguous);
    }
    if (!clarify) {
      for (const [i, opt] of cardOptions(ctx, s, card).entries()) {
        const kind = ctx.db.crews[s.crews.find(c => c.id === opt.crew)!.kind].name;
        const text = w.send(crewNo(opt.crew), Math.ceil(opt.eta / 60000));
        const mark = opt.redirect ? T.crews.redirect : witness ? w.separate : w.assign;
        rows.push({ key: opt.crew, text, mark, sub: kind, label: [mark, text, kind].join('. '),
          testID: 'dispatch-send-' + i, onPress: () => act({ c: 'card', id, action: 'send', crew: opt.crew }) });
      }
    }
  }
  return <ProgramPanel conditions={conditions} testID={'dispatch-' + source} title={headline(ctx, card)}
    lead={lines.join('\n\n')} rows={rows} empty={clarify ? undefined : T.crews.none} note={voice ? w.emergency : undefined}
    actions={source === 'road' ? [] : [
      ...(clarify ? [{ label: w.clarify, testID: 'dispatch-check', onPress: () => act({ c: 'card', id, action: 'check' }) }] : []),
      ...(voice ? [{ label: w.voice, testID: 'dispatch-voice', onPress: () => act({ c: 'card', id, action: 'voice' }) }] : []),
      { label: w.hold, testID: 'dispatch-hold', onPress: () => act({ c: 'card', id, action: 'hold' }) },
    ]} />;
}
