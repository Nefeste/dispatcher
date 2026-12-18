// из votchina: src/ui/dialog.tsx @ ec856e0 — окно подтверждения. У Android Modal свои системные отступы.
// Длинный текст и варианты ответа прокручиваются вместе. Отказ доступен при любой прокрутке.
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { T } from '../i18n';
import { ActionIcon, type ActionName } from './ActionIcon';
import { Button, Overline, Txt } from './kit';
import { useLessMotion } from './motion';
import { DESK, GLASS, UI } from '../scenes/palette';
import { G, R } from './theme';

export interface DialogAction { label: string; kind?: 'primary' | 'ghost'; onPress?: () => void }
export interface DialogSpec {
  context?: keyof typeof T.dialog;
  title: string;
  text?: string;
  actions: DialogAction[];
  cancel?: string;
  /** Закрыт самим игроком — любой кнопкой или касанием мимо. */
  onDismiss?: () => void;
}

const icons: Record<keyof typeof T.dialog, ActionName> = {
  reset: 'again', call: 'headset', station: 'bag', save: 'ledger', info: 'info',
};

export function Dialog({ spec, onClose }: { spec: DialogSpec | null; onClose: () => void }) {
  const less = useLessMotion();
  if (!spec) return null;
  const close = () => { spec.onDismiss?.(); onClose(); };
  const run = (a: DialogAction) => { close(); a.onPress?.(); };
  const context = spec.context ?? 'info';
  const single = spec.actions.length === 1 ? spec.actions[0] : null;
  const tone = context === 'reset' || context === 'call' ? UI.amber : UI.green;
  return (
    <Modal visible transparent animationType={less ? 'none' : 'fade'} onRequestClose={close}>
      <SafeAreaProvider>
        <Pressable android_disableSound style={styles.backdrop} onPress={close} accessible={false} testID="dialog-outside" />
        <SafeAreaView style={styles.center} pointerEvents="box-none">
          <View style={styles.box} accessibilityViewIsModal testID="dialog">
            <ScrollView style={styles.scroll} contentContainerStyle={styles.body} testID="dialog-scroll" persistentScrollbar>
              <View style={styles.header}>
                <View style={styles.icon}><ActionIcon name={icons[context]} size={21} color={tone} /></View>
                <View style={styles.label}><Overline color={tone}>{T.dialog[context]}</Overline></View>
              </View>
              <Txt title style={styles.title}>{spec.title}</Txt>
              {spec.text ? <Txt dim>{spec.text}</Txt> : null}
              {context === 'reset' ? (
                <View style={styles.kept} testID="dialog-kept">
                  <ActionIcon name="check" size={18} color={UI.green} />
                  <Txt dim style={styles.label}>{T.weekEnd.kept}</Txt>
                </View>
              ) : null}
              {!single && spec.actions.map((a, i) => (
                <Button key={a.label} label={a.label} kind={a.kind ?? 'primary'} onPress={() => run(a)} testID={`dialog-action-${i}`} />
              ))}
            </ScrollView>
            <View style={styles.footer}>
              {single ? <Button label={single.label} kind={single.kind ?? 'primary'} onPress={() => run(single)} testID="dialog-action-0" /> : null}
              <Button label={spec.cancel ?? T.common.cancel} kind="ghost" onPress={close} testID="dialog-cancel" />
            </View>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(1,13,15,0.78)' },
  center: { flex: 1, justifyContent: 'center', padding: G.l },
  box: { flexShrink: 1, width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: R.card + 8, borderWidth: 1,
    borderColor: DESK.rule, borderTopColor: GLASS.edge, backgroundColor: UI.bg, elevation: 8, overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { padding: G.l, gap: G.m },
  header: { flexDirection: 'row', alignItems: 'center', gap: G.s, paddingBottom: G.m, borderBottomColor: UI.line, borderBottomWidth: 1 },
  icon: { width: 34, height: 34, borderRadius: R.card, alignItems: 'center', justifyContent: 'center', backgroundColor: UI.panel },
  label: { flex: 1 },
  title: { fontSize: 24, lineHeight: 30 },
  kept: { flexDirection: 'row', gap: G.s, padding: G.m, backgroundColor: DESK.bg, borderRadius: R.card },
  footer: { padding: G.l, gap: G.s, borderTopColor: UI.line, borderTopWidth: 1, backgroundColor: DESK.bg },
});
