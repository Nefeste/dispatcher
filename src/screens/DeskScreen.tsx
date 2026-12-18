// Рабочее место диспетчера (docs/13-art.md, «Эталонные кадры»): сцена из Blender на Three.js, экраны — картинки Skia.
// Эталонный кадр для сравнения стеков (uprava#121); со сменой (П5) экраны оживут.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { GLASS, UI } from '../scenes/palette';
import { T } from '../i18n';
import { DeskView } from '../scenes/desk/DeskView';
import { Button, Txt } from '../ui/kit';

export function DeskScreen({ onBack }: { onBack: () => void }) {
  const [fps, setFps] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={styles.root}>
      <DeskView onFps={setFps} onReady={() => setReady(true)} onError={setError} />
      <View style={styles.bar} pointerEvents="box-none">
        <View style={styles.info}>
          <Txt style={styles.title}>{T.desk.title}</Txt>
          <Txt style={styles.fps} testID="desk-fps">{T.desk.fps(fps)}</Txt>
        </View>
        <Button icon="back" label={T.common.back} kind="onDark" onPress={onBack} testID="desk-back" />
      </View>
      <Txt dim style={styles.hint} testID={ready ? 'desk-ready' : 'desk-loading'}>{error ?? (ready ? T.desk.hint : T.desk.loading)}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.bg },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: GLASS.window, borderBottomColor: UI.line, borderBottomWidth: 1 },
  info: { flex: 1, gap: 2 },
  title: { color: UI.text, fontWeight: '600' },
  fps: { color: UI.amber, fontSize: 14, lineHeight: 18, fontVariant: ['tabular-nums'] },
  hint: { position: 'absolute', bottom: 18, left: 12, right: 12, padding: 10, borderRadius: 10, backgroundColor: GLASS.window, borderWidth: 1, borderColor: UI.line, textAlign: 'center', color: UI.dim },
});
