// Одно и то же время доезда в итоге смены и за неделю. Числитель растёт от нуля,
// диктор читает сразу итог. Без экстренных вызовов нет доли и пустого индикатора.
import React from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { T } from '../i18n';
import { DESK, GLASS, UI } from '../scenes/palette';
import { useTextScale } from './textScale';
import { useCountUp } from './anim';
import { Meter, Txt } from './kit';
import { G, R, S } from './theme';

interface Props {
  inNorm: number;
  all: number;
  label: string;
  week?: boolean;
  children?: React.ReactNode;
}

export function ArrivalScore({ inNorm, all, label, week, children }: Props) {
  const n = useCountUp(inNorm);
  const { width, height } = useWindowDimensions();
  const tight = width / useTextScale() < 310 || height < 620;
  const caption = !all ? T.end.noEmergency : week ? T.weekEnd.heroLabel : T.end.heroLabel;
  const color = inNorm === all ? UI.green : UI.amber;
  return (
    <View style={styles.card}>
      <View accessible accessibilityLabel={all ? label : caption} testID={week ? 'week-score' : 'end-emergency'} style={[styles.hero, tight && styles.tight]}>
        {all > 0 ? (
          <View style={styles.line}>
            <View style={styles.numbers}>
              <Txt style={[styles.count, tight && styles.smallCount]}>{String(n)}</Txt>
              <Txt style={[styles.of, tight && styles.smallOf]}>{T.end.of(all)}</Txt>
            </View>
            <Image source={require('../../assets/controls/shift-end.png')} resizeMode="contain" fadeDuration={0} accessible={false} style={[styles.art, tight && styles.smallArt]} />
          </View>
        ) : null}
        <Txt style={styles.caption} testID={week ? 'week-end-total' : undefined}>{caption}</Txt>
        {all > 0 ? <Meter share={inNorm / all} color={color} height={7} /> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: DESK.bg, borderRadius: R.card + 4, borderWidth: 1, borderColor: DESK.rule, borderTopColor: GLASS.edge, overflow: 'hidden' },
  hero: { paddingHorizontal: 16, paddingVertical: 14, gap: G.s },
  line: { flexDirection: 'row', alignItems: 'center' },
  art: { flex: 1, height: 70, maxWidth: 190 },
  tight: { paddingHorizontal: 12, paddingVertical: 10, gap: 5 },
  smallCount: { fontSize: 40, lineHeight: 48 },
  smallOf: { fontSize: 21, lineHeight: 28 },
  smallArt: { height: 52 },
  caption: { fontSize: 16, lineHeight: 22, fontWeight: '500' },
  numbers: { maxWidth: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: G.s },
  count: { fontSize: 56, lineHeight: 64, fontWeight: '600', color: DESK.ink },
  of: { fontSize: S.title, lineHeight: 34, color: DESK.dim, fontWeight: '500' },
});
