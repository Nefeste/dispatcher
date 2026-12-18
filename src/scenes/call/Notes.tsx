// Всё содержание берём из вида вызова. Карточка не посылает команд и не меняет вкладку опросника.
import { Control } from '../../ui/Control';
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '../../i18n';
import type { CallView } from '../../state/callView';
import { Button, Txt } from '../../ui/kit';
import { ActionIcon } from '../../ui/ActionIcon';
import { useTextScale } from '../../ui/textScale';
import { DESK, GLASS, UI } from '../palette';
import type { CallLayout } from './layout';

export function Notes({ view, layout }: { view: CallView; layout: CallLayout }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null);
  const insets = useSafeAreaInsets();
  const { screen, tabs } = layout;
  const C = T.call;
  const space = screen.w / (useTextScale() * Math.max(1, useWindowDimensions().fontScale));
  const roomy = space >= 305;
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => {
      if (!trigger.current) return;
      if (Platform.OS === 'web') trigger.current.focus();
      else AccessibilityInfo.sendAccessibilityEvent(trigger.current, 'focus');
    });
  };
  const address = view.address;
  return (
    <>
      <Control ref={trigger} testID="call-notes" accessibilityRole="button" aria-expanded={open}
        accessibilityLabel={[C.headNo(view.no), C.learned, C.timer(view.seconds)].join('. ')} onPress={() => setOpen(true)}
        style={{ position: 'absolute', left: screen.x, top: screen.y, width: screen.w, height: tabs.y - screen.y }}>
        {({ pressed }) => (
          <View style={[styles.bar, { height: layout.fields.y - screen.y }, pressed && styles.pressed]}>
            <View style={styles.metric}>
              {roomy ? <ActionIcon name="clipboard" size={17} color={UI.text} /> : null}
              <Txt style={styles.number}>{C.brief(view.no)}</Txt>
            </View>
            <Txt style={[styles.label, styles.link]}>{C.openNotes}</Txt>
            <View style={styles.metric}>
              {space >= 240 ? <ActionIcon name="clock" size={15} color={UI.amber} /> : null}
              <Txt style={styles.time}>{C.timer(view.seconds, !roomy)}</Txt>
            </View>
          </View>
        )}
      </Control>
      {open ? (
        <Modal transparent visible onRequestClose={close} animationType="none">
          <View style={[styles.mask, { paddingTop: screen.y + insets.top, paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.sheet} testID="notes-panel" accessibilityViewIsModal>
              <View style={[styles.bar, styles.header]}>
                <View style={styles.metric}>
                  <ActionIcon name="clipboard" size={19} color={UI.green} />
                  <Txt style={styles.heading}>{C.learned}</Txt>
                </View>
                <Txt dim style={styles.label}>{roomy ? C.headNo(view.no) : C.brief(view.no)}</Txt>
              </View>
              <ScrollView style={styles.scroll} testID="notes-scroll" contentContainerStyle={styles.body}>
                <Txt dim style={styles.label}>{C.reason}</Txt>
                <Txt testID="notes-reason">{view.rows[0].value}</Txt>
                <View style={styles.address}>
                  <View style={styles.metric}>
                    <ActionIcon name="pin" size={16} color={UI.green} />
                    <Txt style={[styles.label, styles.link]}>{C.addressLabel}</Txt>
                  </View>
                  <Txt testID="notes-address">{address ? C.address(address) : C.addressUnknown}</Txt>
                  {view.district ? <Txt dim testID="notes-district">{view.district}</Txt> : null}
                  {address?.uncertain || (address?.approxNode !== undefined && !address.landmark) ? <Txt style={styles.flag}>{C.unsure}</Txt> : null}
                </View>
                {view.answers.map((a, i) => (
                  <View key={i} style={styles.row} testID={'notes-answer-' + i}>
                    {a.clarification ? <Txt style={styles.flag}>{C.clarification}</Txt> : null}
                    <View style={styles.metric}>
                      <ActionIcon name="headset" size={16} color={UI.dim} />
                      <Txt dim style={styles.label}>{a.question}</Txt>
                    </View>
                    <Txt style={styles.words}>{a.words}</Txt>
                    {a.unsure ? <Txt style={styles.flag}>{C.unsure}</Txt> : null}
                  </View>
                ))}
              </ScrollView>
              <View style={styles.footer}>
                <Button icon="back" label={C.backToCall} onPress={close} testID="notes-back" />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, paddingHorizontal: 14, backgroundColor: GLASS.scrim },
  sheet: { flex: 1, backgroundColor: UI.bg, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: UI.line },
  bar: { flexDirection: 'row', paddingHorizontal: 10, alignItems: 'center', justifyContent: 'space-between', backgroundColor: DESK.light, borderTopWidth: 1, borderTopColor: GLASS.edge, borderBottomWidth: 1, borderBottomColor: DESK.rule },
  header: { paddingVertical: 10, gap: 4, flexWrap: 'wrap' },
  metric: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  pressed: { backgroundColor: GLASS.pressed },
  number: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  words: { paddingLeft: 22, fontWeight: '500' },
  heading: { fontWeight: '600', fontSize: 17, lineHeight: 26 },
  label: { fontSize: 13, lineHeight: 19, flexShrink: 1, fontWeight: '500' },
  link: { color: UI.green, fontWeight: '600' },
  time: { fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'], lineHeight: 18, color: UI.amber },
  scroll: { flex: 1 },
  body: { padding: 14, gap: 6 },
  address: { backgroundColor: UI.panel, padding: 10, borderRadius: 8, marginVertical: 4, gap: 3 },
  row: { borderTopWidth: 1, borderColor: UI.line, paddingVertical: 8, gap: 4 },
  flag: { fontSize: 13, lineHeight: 19, color: UI.amber },
  footer: { padding: 12, borderTopWidth: 1, borderColor: UI.line },
});
