import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { T } from '../../i18n';
import { FONTS } from '../../ui/fonts';
import { Txt } from '../../ui/kit';
import { C } from '../../ui/theme';
import { DESK } from '../palette';

interface Props {
  no: number;
  form: 'emergency' | 'urgent';
  address: string;
  seconds: number;
  count: number;
  crew: number;
  kind: string;
  minutes: number;
  close: () => void;
  dial?: () => void;
  busy: boolean;
  list: () => void;
  send: () => void;
}

export function Assignment(p: Props) {
  const t = T.assignment;
  const n = String(p.crew).padStart(2, '0');
  const title = t.call(p.no);
  const urgency = t.form[p.form];
  const wait = t.wait(p.seconds);
  const eta = t.eta(p.minutes);
  const action = (label: string, id: string, press?: () => void) => (
    <Pressable accessibilityRole="button" testID={id} disabled={!press} onPress={press}
      accessibilityLabel={label} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Txt style={[styles.linkText, !press && styles.dim]}>{label}</Txt>
    </Pressable>
  );
  return (
    <View style={styles.sheet} testID="crews">
      <View style={styles.row}>
        <Txt style={styles.title}>{title}</Txt>
        <View style={[styles.badge, p.form === 'urgent' && styles.urgent]}><Txt style={styles.form}>{urgency}</Txt></View>
        <Txt style={styles.time}>{wait}</Txt>
      </View>
      <Txt style={styles.address} numberOfLines={1}>{p.address}</Txt>
      <View style={[styles.row, styles.crew]}>
        <Txt style={styles.number}>{t.crew(n)}</Txt>
        <Txt numberOfLines={1} style={styles.kind}>{p.kind}</Txt>
        <Txt style={styles.number}>{eta}</Txt>
      </View>
      <Pressable testID="crews-0" accessibilityRole="button" onPress={p.send}
        accessibilityLabel={[t.send(n), title, urgency, p.address, p.kind, eta].join('. ')}
        style={({ pressed }) => [styles.send, pressed && styles.pressed]}>
        <Txt style={styles.cta}>{t.send(n)}</Txt>
      </Pressable>
      <View style={styles.row}>
        {action(t.close, 'crews-close', p.close)}
        {p.dial || p.busy ? action(p.busy ? t.busy : T.crews.dial, p.dial ? 'crews-dial' : 'crews-busy', p.dial) : null}
        {action(t.all(p.count), 'crews-all', p.list)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: DESK.bg, paddingHorizontal: 12, paddingTop: 9, borderTopWidth: 1, borderColor: DESK.rule },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  title: { fontSize: 16, lineHeight: 21, fontFamily: FONTS.bold, color: DESK.ink },
  time: { fontSize: 13, lineHeight: 18, fontFamily: FONTS.medium, color: DESK.ink, fontVariant: ['tabular-nums'] },
  badge: { backgroundColor: C.kumach, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  urgent: { backgroundColor: DESK.urgent },
  form: { fontSize: 12, lineHeight: 16, color: DESK.ink, fontFamily: FONTS.bold },
  address: { marginTop: 2, fontSize: 13, lineHeight: 18, color: DESK.dim },
  crew: { marginTop: 6, paddingVertical: 7, borderTopWidth: 1, borderColor: DESK.rule, gap: 8 },
  number: { fontSize: 14, lineHeight: 19, fontFamily: FONTS.bold, color: DESK.ink },
  kind: { flex: 1, fontSize: 13, lineHeight: 18, color: DESK.dim },
  send: { backgroundColor: C.kumach, borderColor: DESK.edge, borderWidth: 1, borderRadius: 8, minHeight: 45, alignItems: 'center', justifyContent: 'center' },
  cta: { fontSize: 17, lineHeight: 23, fontFamily: FONTS.bold, color: C.kumachInk },
  link: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 13, lineHeight: 18, color: DESK.link, fontFamily: FONTS.medium },
  pressed: { opacity: 0.74 },
  dim: { color: DESK.dim },
});
