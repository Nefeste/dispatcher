import { Control } from '../../ui/Control';
import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { T } from '../../i18n';
import { ActionIcon } from '../../ui/ActionIcon';
import { useTextScale } from '../../ui/textScale';
import { Txt } from '../../ui/kit';
import { C, R, TOUCH } from '../../ui/theme';
import { DESK, KEY } from '../palette';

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
  const { width, fontScale } = useWindowDimensions();
  // Оставляем место двузначному номеру, длинной форме срочности и таймеру.
  const space = width / (useTextScale() * Math.max(fontScale, 1));
  const roomy = space >= 350;
  const n = String(p.crew).padStart(2, '0');
  const title = t.call(p.no);
  const urgency = t.form[p.form];
  const wait = t.wait(p.seconds);
  const eta = t.eta(p.minutes);
  const action = (label: string, id: string, press?: () => void) => (
    <Control accessibilityRole="button" testID={id} disabled={!press} onPress={press}
      accessibilityLabel={label} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Txt style={[styles.linkText, !press && styles.dim]}>{label}</Txt>
    </Control>
  );
  return (
    <View style={styles.sheet} testID="crews">
      <View style={styles.row}>
        <View style={styles.metric}>
          {roomy ? <ActionIcon name="clipboard" size={17} color={DESK.link} /> : null}
          <Txt style={styles.title}>{space < 300 ? T.call.brief(p.no) : title}</Txt>
        </View>
        <View style={[styles.badge, p.form === 'urgent' && styles.urgent]}><Txt style={styles.form}>{urgency}</Txt></View>
        <View style={styles.metric}>
          {roomy ? <ActionIcon name="clock" size={17} color={DESK.link} /> : null}
          <Txt style={styles.time}>{wait}</Txt>
        </View>
      </View>
      <Txt style={styles.address} numberOfLines={1}>{p.address}</Txt>
      <View style={[styles.row, styles.crew]}>
        <Txt style={styles.number}>{t.crew(n)}</Txt>
        <Txt numberOfLines={1} style={styles.kind}>{p.kind}</Txt>
        <Txt style={styles.number}>{eta}</Txt>
      </View>
      <Control feedback={false} testID="crews-0" accessibilityRole="button" onPress={p.send}
        accessibilityLabel={[t.send(n), title, urgency, p.address, p.kind, eta].join('. ')}
        style={({ pressed }) => [styles.send, pressed && styles.pressed]}>
        <ActionIcon name="van" size={24} />
        <Txt style={styles.cta}>{t.send(n)}</Txt>
      </Control>
      <View style={styles.row}>
        {action(t.close, 'crews-close', p.close)}
        {p.dial || p.busy ? action(p.busy ? t.busy : T.crews.dial, p.dial ? 'crews-dial' : 'crews-busy', p.dial) : null}
        {action(t.all(p.count), 'crews-all', p.list)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: DESK.bg, paddingHorizontal: 12, paddingTop: 7, borderTopWidth: 1, borderColor: DESK.rule },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: '600', color: DESK.ink },
  time: { fontSize: 13, lineHeight: 18, fontWeight: '500', color: DESK.ink, fontVariant: ['tabular-nums'] },
  badge: { backgroundColor: C.kumach, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  urgent: { backgroundColor: DESK.urgent },
  form: { fontSize: 12, lineHeight: 16, color: DESK.ink, fontWeight: '600' },
  address: { marginTop: 2, fontSize: 13, lineHeight: 18, color: DESK.dim },
  crew: { marginTop: 6, paddingVertical: 6, borderTopWidth: 1, borderColor: DESK.rule, gap: 8 },
  number: { fontSize: 14, lineHeight: 19, fontWeight: '600', color: DESK.ink },
  kind: { flex: 1, fontSize: 13, lineHeight: 18, color: DESK.dim },
  send: {
    ...KEY.primary, borderWidth: 1, borderBottomWidth: 3, borderRadius: R.button, minHeight: TOUCH,
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
  },
  cta: { flexShrink: 1, textAlign: 'center', fontSize: 17, lineHeight: 23, fontWeight: '600', color: C.kumachInk },
  link: { minHeight: TOUCH, minWidth: TOUCH, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 13, lineHeight: 18, color: DESK.link, fontWeight: '500' },
  pressed: { opacity: 0.74 },
  dim: { color: DESK.dim },
});
