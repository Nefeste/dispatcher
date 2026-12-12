// Всё содержание берём из вида вызова. Карточка не посылает команд и не меняет вкладку опросника.
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '../../i18n';
import type { CallView } from '../../state/callView';
import { Button, Txt } from '../../ui/kit';
import { FONTS } from '../../ui/fonts';
import { UI } from '../palette';
import type { CallLayout } from './layout';

export function Notes({ view, layout }: { view: CallView; layout: CallLayout }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null);
  const insets = useSafeAreaInsets();
  const { screen, tabs } = layout;
  const C = T.call;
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
      <Pressable ref={trigger} testID="call-notes" accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={[C.headNo(view.no), C.learned, C.timer(view.seconds)].join('. ')} onPress={() => setOpen(true)}
        style={{ position: 'absolute', left: screen.x, top: screen.y, width: screen.w, height: tabs.y - screen.y }}>
        <View style={styles.bar}>
          <Txt style={styles.label}>{C.brief(view.no)}</Txt>
          <Txt style={[styles.label, styles.link]}>{C.openNotes}</Txt>
          <Txt style={styles.time}>{C.timer(view.seconds)}</Txt>
        </View>
      </Pressable>
      {open ? (
        <Modal transparent visible onRequestClose={close} animationType="none">
          <View style={[styles.mask, { paddingTop: screen.y + insets.top, paddingBottom: insets.bottom + 12 }]}>
            <View style={styles.sheet} testID="notes-panel" accessibilityViewIsModal>
              <View style={styles.bar}>
                <Txt style={styles.heading}>{C.learned}</Txt>
                <Txt dim style={styles.label}>{C.headNo(view.no)}</Txt>
              </View>
              <ScrollView style={styles.scroll} testID="notes-scroll" contentContainerStyle={styles.body}>
                <Txt dim style={styles.label}>{C.reason}</Txt>
                <Txt testID="notes-reason">{view.rows[0].value}</Txt>
                <View style={styles.address}>
                  <Txt dim style={styles.label}>{C.addressLabel}</Txt>
                  <Txt testID="notes-address">{address ? C.address(address) : C.addressUnknown}</Txt>
                  {view.district ? <Txt dim testID="notes-district">{view.district}</Txt> : null}
                  {address?.uncertain || (address?.approxNode !== undefined && !address.landmark) ? <Txt style={styles.flag}>{C.unsure}</Txt> : null}
                </View>
                {view.answers.map((a, i) => (
                  <View key={i} style={styles.row} testID={'notes-answer-' + i}>
                    {a.clarification ? <Txt style={styles.flag}>{C.clarification}</Txt> : null}
                    <Txt dim style={styles.label}>{a.question}</Txt>
                    <Txt>{a.words}</Txt>
                    {a.unsure ? <Txt style={styles.flag}>{C.unsure}</Txt> : null}
                  </View>
                ))}
              </ScrollView>
              <View style={styles.footer}>
                <Button label={C.backToCall} onPress={close} testID="notes-back" />
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, paddingHorizontal: 14, backgroundColor: 'rgba(0,0,0,0.38)' },
  sheet: { flex: 1, backgroundColor: UI.bg, borderRadius: 10, overflow: 'hidden' },
  bar: { flexDirection: 'row', paddingHorizontal: 10, alignItems: 'center', justifyContent: 'space-between', backgroundColor: UI.panel, minHeight: 34, flexWrap: 'wrap' },
  heading: { fontFamily: FONTS.bold, fontSize: 17, lineHeight: 26 },
  label: { fontSize: 13, lineHeight: 19, fontFamily: FONTS.medium },
  link: { color: UI.green, fontFamily: FONTS.bold },
  time: { fontSize: 12, lineHeight: 18, color: UI.amber },
  scroll: { flex: 1 },
  body: { padding: 14, gap: 6 },
  address: { backgroundColor: UI.panel, padding: 10, borderRadius: 8, marginVertical: 4, gap: 3 },
  row: { borderTopWidth: 1, borderColor: UI.line, paddingVertical: 8, gap: 4 },
  flag: { fontSize: 13, lineHeight: 19, color: UI.amber },
  footer: { padding: 12, borderTopWidth: 1, borderColor: UI.line },
});
