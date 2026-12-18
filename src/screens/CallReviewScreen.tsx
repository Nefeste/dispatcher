// Разбор закрытой смены. Решение судим по услышанному в тот момент, исход показываем отдельно (ADR 0005).
import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { DEFAULT_LEVEL } from '../content/types';
import { T } from '../i18n';
import { reviewView, type ReviewRow } from '../state/reviewView';
import { softOutcome, useSession } from '../state/session';
import { DESK, GLASS, UI } from '../scenes/palette';
import { ActionIcon, type ActionName } from '../ui/ActionIcon';
import { Button, Card, Overline, Screen, Txt } from '../ui/kit';
import { G, R } from '../ui/theme';
import { FormMark } from '../ui/FormMark';
import { mistakeCost, mistakeText, mistakeWhy, tierWord } from './reviewWords';

function Heading({ name, title, color }: { name: ActionName; title: string; color: string }) {
  return (
    <View style={styles.heading}>
      <ActionIcon name={name} color={color} size={20} />
      <View style={styles.grow}><Overline color={color}>{title}</Overline></View>
    </View>
  );
}

function FormLine({ label, form }: { label: string; form: ReviewRow['decided'] }) {
  return (
    <View style={styles.compare}>
      <Txt dim style={styles.label}>{label}</Txt>
      <View style={styles.form}>
        <FormMark form={form} />
        <Txt style={styles.word}>{form ? T.review.formWord[form] : '—'}</Txt>
      </View>
    </View>
  );
}

export function CallReviewScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const x = useSession();
  const d = useMemo(() => (x ? reviewView(x.ctx, x.s).detail(id) : null), [x, id]);
  if (!d || !x) return null;
  const clock = T.pult.clock;
  const r = T.review;
  const known = d.mistakes.length ? UI.amber : UI.green;
  const outcome = d.row.tier === 'died' ? UI.red : d.row.tier === 'late' ? UI.amber : UI.green;
  return (
    <Screen
      overline={T.level.label(T.level.name[x.ctx.setup.level ?? DEFAULT_LEVEL])}
      title={r.head(d.row.no, clock(d.row.clock))}
      testID="call-review" scrollID="call-review-scroll"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="call-review-back" />}>
      <View style={styles.who}>
        <View style={styles.grow}>
          {d.address ? <Txt style={styles.address} testID="call-review-address">{T.call.address(d.address)}</Txt> : null}
          <Txt dim>{r.who(d.who, d.self)}</Txt>
        </View>
        <Image accessible={false} source={require('../../assets/controls/phones.png')} fadeDuration={0} resizeMode="contain" style={styles.phones} />
      </View>

      <Card accent={known} style={styles.panel} testID="call-review-known">
        <Heading name="headset" title={r.byKnown} color={known} />
        {d.decided ? (
          <>
            <FormLine label={r.selected} form={d.decided} />
            <FormLine label={r.expected} form={d.known} />
          </>
        ) : null}
        <View style={styles.divider}>
          {d.mistakes.length ? d.mistakes.map((m, i) => (
            <View key={i} style={[styles.note, i > 0 && styles.divider]}>
              <Txt style={styles.problem}>{mistakeText(m)}</Txt>
              <Txt dim>{mistakeWhy(m)}</Txt>
              {m.cost ? <Txt dim style={styles.cost}>{mistakeCost(m)}</Txt> : null}
            </View>
          )) : <Txt style={styles.verdict}>{d.unlucky ? r.unlucky : r.right}</Txt>}
        </View>
      </Card>
      <Card accent={UI.blue} style={styles.panel} testID="call-review-truth">
        <Heading name="pulse" title={r.byTruth} color={UI.blue} />
        <FormLine label={r.actual} form={d.row.real} />
        <Txt style={styles.verdict}>{r.reality(d.condition, d.sex, d.age)}</Txt>
        <View style={styles.divider}>
          <Txt style={[styles.verdict, { color: outcome }]} testID="call-review-tier">{tierWord(d.row.tier, softOutcome())}</Txt>
          <Txt dim>{r.arrived(d.wait, d.normMin)}</Txt>
          {d.mistakenHouse ? <Txt dim testID="wrong-house">{r.mistakenHouse}</Txt> : null}
          {d.addressSearch ? <Txt dim testID="call-review-address-search">{r.addressSearch(d.addressSearch.minutes, d.addressSearch.found)}</Txt> : null}
          {d.window ? <Txt dim>{r.window(d.window.minutes, d.window.met, Math.ceil(d.window.over / 60_000))}</Txt> : null}
        </View>
      </Card>
      {d.decided ? (
        <Card style={styles.panel}>
          <Heading name="clipboard" title={r.evidence} color={UI.amber} />
          <Txt dim testID="call-review-known-why">{r.knownWhy(d.threats, d.cleared)}</Txt>
        </Card>
      ) : null}
      <Card style={styles.panel} testID="call-review-talk">
        <Heading name="message" title={r.talk} color={UI.green} />
        {d.lines.map((line, i) => (
          <View key={i} style={styles.exchange}>
            <View style={styles.stamp}><Txt style={styles.time}>{clock(line.clock)}</Txt></View>
            <View style={styles.grow}>
              <Txt dim style={styles.question}>{line.q ?? r.first}</Txt>
              <Txt style={styles.answer}>{T.call.quote(line.words)}</Txt>
            </View>
          </View>
        ))}
      </Card>

      {d.dispatches.length ? (
        <Card style={styles.panel} testID="call-review-dispatch">
          <Heading name="pin" title={r.dispatchHead} color={UI.green} />
          {d.dispatches.map((dispatch, i) => (
            <View key={i} style={styles.note}>
              <Txt dim>{r.dispatch(clock(dispatch.clock), dispatch.crew)}</Txt>
              <Txt>{dispatch.address ? T.call.address(dispatch.address) : r.dispatchUnlisted}</Txt>
            </View>
          ))}
        </Card>
      ) : null}
      {d.changed || d.clinic || d.crew !== null || d.hospital ? (
        <Card style={styles.panel}>
          <Heading name="van" title={r.response} color={UI.green} />
          {d.changed ? <Txt>{r.changed(r.formWord[d.changed])}</Txt> : null}
          {d.clinic ? <Txt dim>{r.clinic[d.clinic]}</Txt> : null}
          {d.clinicTime ? (
            <Txt testID="clinic-time">{r.clinicTime(clock(d.clinicTime.at), clock(d.clinicTime.back), d.clinicTime.wait, d.clinicTime.after)}</Txt>
          ) : null}
          {d.crew !== null ? <Txt dim>{r.crew(d.crew)}</Txt> : null}
          {d.hospital ? <Txt dim>{r.hospital(d.hospital)}</Txt> : null}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  who: { flexDirection: 'row', alignItems: 'center', gap: G.m },
  grow: { flex: 1, gap: 4 },
  address: { fontSize: 18, fontWeight: '600' },
  phones: { width: 54, height: 48 },
  panel: { backgroundColor: DESK.bg, borderRadius: R.card + 4, borderTopColor: GLASS.edge, padding: G.m, gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  compare: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, justifyContent: 'space-between' },
  label: { flexBasis: 106, flexGrow: 1 },
  form: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  word: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  divider: { gap: 5, borderTopWidth: 1, borderColor: UI.line, paddingTop: 8 },
  note: { gap: 5 },
  problem: { color: UI.amber, fontWeight: '500', fontSize: 16, lineHeight: 22 },
  cost: { color: UI.red, fontWeight: '500' },
  verdict: { fontWeight: '500', fontSize: 16, lineHeight: 22 },
  exchange: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, paddingVertical: 4 },
  stamp: { paddingHorizontal: 6, paddingVertical: 3, backgroundColor: UI.bg, borderRadius: 6 },
  time: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: UI.green, fontVariant: ['tabular-nums'] },
  question: { color: DESK.dim, fontWeight: '500' },
  answer: { fontSize: 16, lineHeight: 22 },
});
