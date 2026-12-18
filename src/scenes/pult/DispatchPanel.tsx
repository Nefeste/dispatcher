import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ActionIcon } from '../../ui/ActionIcon';
import { Txt } from '../../ui/kit';
import { DESK, UI } from '../palette';
import type { Card, CardCommand } from '../../engine/cards';
import { cardOptions, type Shift, type ShiftCtx } from '../../engine/shift';
import { compareView, headline, messageFields } from '../../state/cardView';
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
  const message = messageFields(ctx, card);
  const lines: string[] = [];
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
        rows.push({ key: opt.crew, icon: 'van', text, mark, sub: kind, label: [mark, text, kind].join('. '),
          feedback: false, testID: 'dispatch-send-' + i, onPress: () => act({ c: 'card', id, action: 'send', crew: opt.crew }) });
      }
    }
  }
  return <ProgramPanel conditions={conditions} testID={'dispatch-' + source} title={headline(ctx, card)}
    icon={voice ? 'headset' : witness ? 'message' : 'van'}
    lead={<View style={styles.message}>
      {message.source ? <Txt style={styles.source}>{message.source}</Txt> : null}
      {message.words ? <Txt style={styles.words}>{message.words}</Txt> : null}
      {message.address ? <View style={styles.location}>
        <ActionIcon name="pin" size={17} color={UI.green} />
        <Txt style={styles.address}>{message.address}</Txt>
      </View> : null}
      {message.rough ? <Txt style={styles.rough}>{message.rough}</Txt> : null}
      {lines.map((entry, i) => <View key={i} style={styles.history}><Txt style={styles.previous}>{entry}</Txt></View>)}
    </View>}
    rows={rows} empty={clarify ? undefined : T.crews.none} note={voice ? w.emergency : undefined}
    actions={source === 'road' ? [] : [
      ...(clarify ? [{ label: w.clarify, testID: 'dispatch-check', onPress: () => act({ c: 'card', id, action: 'check' }) }] : []),
      ...(voice ? [{ label: w.voice, testID: 'dispatch-voice', onPress: () => act({ c: 'card', id, action: 'voice' }) }] : []),
      { label: w.hold, testID: 'dispatch-hold', onPress: () => act({ c: 'card', id, action: 'hold' }) },
    ]} />;
}

const styles = StyleSheet.create({
  message: { gap: 4, paddingTop: 7, borderTopWidth: 1, borderTopColor: DESK.rule },
  source: { color: UI.dim, fontSize: 13, lineHeight: 18 },
  words: { fontSize: 15, lineHeight: 20, fontWeight: '500' },
  location: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  address: { color: UI.green, fontSize: 14, lineHeight: 19, flex: 1 },
  rough: { color: UI.amber, fontSize: 13, lineHeight: 18 },
  history: { padding: 9, borderLeftWidth: 2, borderLeftColor: DESK.rule, backgroundColor: DESK.bg },
  previous: { fontSize: 13, lineHeight: 18 },
});
