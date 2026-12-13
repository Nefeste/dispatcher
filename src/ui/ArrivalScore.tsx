// Одно и то же время доезда в итоге смены и за неделю. Числитель растёт от нуля,
// диктор читает сразу итог. Без экстренных вызовов нет доли и пустого индикатора.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { T } from '../i18n';
import { DESK, UI } from '../scenes/palette';
import { useCountUp } from './anim';
import { Meter, Txt } from './kit';
import { G, R, S } from './theme';

interface Props {
  inNorm: number;
  all: number;
  label: string;
  week?: boolean;
}

export function ArrivalScore({ inNorm, all, label, week }: Props) {
  const n = useCountUp(inNorm);
  const caption = !all ? T.end.noEmergency : week ? label : T.end.heroLabel;
  const color = inNorm === all ? UI.green : UI.amber;
  return (
    <View style={styles.card} accessible accessibilityLabel={all ? label : caption} testID={week ? undefined : 'end-emergency'}>
      {all > 0 ? (
        <View style={styles.numbers}>
          <Txt style={styles.count}>{String(n)}</Txt>
          <Txt style={styles.of}>{T.end.of(all)}</Txt>
        </View>
      ) : null}
      <Txt testID={week ? 'week-end-total' : undefined}>{caption}</Txt>
      {all > 0 ? <Meter share={inNorm / all} color={color} height={8} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: DESK.bg, borderRadius: R.card + 4, borderWidth: 1, borderColor: DESK.rule, padding: G.l, gap: G.s },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: G.s },
  count: { fontSize: 60, lineHeight: 64, fontWeight: '600', color: DESK.ink },
  of: { fontSize: S.title, lineHeight: 34, color: DESK.dim, fontWeight: '500' },
});
