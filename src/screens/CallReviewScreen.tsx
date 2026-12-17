// Разбор одного вызова (часть П6; docs/08-game-design.md, §7, «Каждый вызов»): разговор, решение и две строки
// оценки — по известному и по правде, не смешанные (ADR 0005).
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { DEFAULT_LEVEL } from '../content/types';
import { T } from '../i18n';
import { reviewView } from '../state/reviewView';
import { softOutcome, useSession } from '../state/session';
import { UI } from '../scenes/palette';
import { Button, Card, Overline, Screen, Txt } from '../ui/kit';
import { G } from '../ui/theme';
import { mistakeCost, mistakeText, mistakeWhy, tierWord } from './reviewWords';

export function CallReviewScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const x = useSession();
  const d = useMemo(() => (x ? reviewView(x.ctx, x.s).detail(id) : null), [x, id]);
  if (!d || !x) return null;
  const clock = (sec: number) => T.pult.clock(sec);
  return (
    <Screen
      overline={T.level.label(T.level.name[x.ctx.setup.level ?? DEFAULT_LEVEL])}
      title={T.review.head(d.row.no, clock(d.row.clock))}
      testID="call-review"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="call-review-back" />}>
      <View style={styles.who}>
        {d.address ? <Txt testID="call-review-address">{T.call.address(d.address)}</Txt> : null}
        <Txt dim>{T.review.who(d.who, d.self)}</Txt>
      </View>

      <Card style={styles.talk}>
        <Overline>{T.review.talk}</Overline>
        {d.lines.map((l, i) => (
          <View key={i} style={[styles.line, i > 0 && styles.lineTop]}>
            <Txt dim style={styles.q}>{`${clock(l.clock)} · ${l.q ?? T.review.first}`}</Txt>
            <Txt>{T.call.quote(l.words)}</Txt>
          </View>
        ))}
      </Card>

      {d.dispatches.length ? (
        <Card style={styles.talk} testID="call-review-dispatch">
          <Overline>{T.review.dispatchHead}</Overline>
          {d.dispatches.map((dispatch, i) => (
            <View key={i} style={styles.line}>
              <Txt dim>{T.review.dispatch(clock(dispatch.clock), dispatch.crew)}</Txt>
              <Txt>{dispatch.address ? T.call.address(dispatch.address) : T.review.dispatchUnlisted}</Txt>
            </View>
          ))}
        </Card>
      ) : null}

      <View style={styles.who}>
        {d.decided ? <Txt>{T.review.decision(T.review.formWord[d.decided], d.known ? T.review.formWord[d.known] : '—')}</Txt> : null}
        {d.decided ? <Txt dim testID="call-review-known-why">{T.review.knownWhy(d.threats, d.cleared)}</Txt> : null}
        {d.changed ? <Txt>{T.review.changed(T.review.formWord[d.changed])}</Txt> : null}
        {d.clinic ? <Txt dim>{T.review.clinic[d.clinic]}</Txt> : null}
        {d.clinicTime ? (
          <Txt testID="clinic-time">
            {T.review.clinicTime(clock(d.clinicTime.at), clock(d.clinicTime.back), d.clinicTime.wait, d.clinicTime.after)}
          </Txt>
        ) : null}
        {d.crew !== null ? <Txt dim>{T.review.crew(d.crew)}</Txt> : null}
        {d.hospital ? <Txt dim>{T.review.hospital(d.hospital)}</Txt> : null}
      </View>

      <Card accent={d.mistakes.length ? UI.red : UI.green} style={styles.verdict} testID="call-review-known">
        <Overline color={d.mistakes.length ? UI.red : UI.green}>{T.review.byKnown}</Overline>
        {d.mistakes.length ? (
          d.mistakes.map((m, i) => (
            <View key={i} style={styles.line}>
              <Txt style={styles.bad}>{mistakeText(m)}</Txt>
              <Txt dim>{mistakeWhy(m)}</Txt>
              {m.cost ? <Txt dim>{mistakeCost(m)}</Txt> : null}
            </View>
          ))
        ) : (
          <Txt>{d.unlucky ? T.review.unlucky : T.review.right}</Txt>
        )}
      </Card>
      <Card accent={UI.blue} style={styles.verdict} testID="call-review-truth">
        <Overline color={UI.blue}>{T.review.byTruth}</Overline>
        <Txt>{T.review.reality(d.condition, d.sex, d.age)}</Txt>
        <Txt style={d.row.tier === 'died' ? styles.bad : undefined} testID="call-review-tier">{tierWord(d.row.tier, softOutcome())}</Txt>
        <Txt>{T.review.arrived(d.wait, d.normMin)}</Txt>
        {d.mistakenHouse ? <Txt testID="wrong-house">{T.review.mistakenHouse}</Txt> : null}
        {d.addressSearch ? <Txt testID="call-review-address-search">{T.review.addressSearch(d.addressSearch.minutes, d.addressSearch.found)}</Txt> : null}
        {d.window ? <Txt>{T.review.window(d.window.minutes, d.window.met, Math.ceil(d.window.over / 60_000))}</Txt> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { gap: 4 },
  talk: { gap: G.s },
  line: { gap: 2 },
  lineTop: { borderTopWidth: 1, borderTopColor: UI.line, paddingTop: G.s },
  q: { fontSize: 13 },
  verdict: { gap: 6 },
  bad: { color: UI.red, fontWeight: '500' },
});
