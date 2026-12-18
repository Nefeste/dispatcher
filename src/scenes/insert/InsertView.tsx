// Видеовставка (ADR 0009; docs/08-game-design.md, §9 и §11): короткий ролик из Blender (blender/insert.py) на весь
// экран, без кнопок проигрывателя; сам ролик немой, звук — свой синтез (`sound`). Касание пропускает ролик. При «Меньше движения» — один кадр вместо
// ролика. Ролик не проигрался (нет кодека, ошибка) — тоже кадр: вставка никогда не держит игрока.
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { cue, type Cue } from '../../audio/feedback';
import { T } from '../../i18n';
import { FONTS } from '../../ui/fonts';
import { Txt } from '../../ui/kit';
import { useLessMotion } from '../../ui/motion';
import { SCENE } from '../palette';

/** Сколько ждать конца ролика сверх его длины, мс; кадр вместо ролика держится столько же. */
const GRACE = 1500;

export function InsertView({ video, still, seconds, sound, onDone }: { video: number; still: number; seconds: number; sound?: Cue; onDone: () => void }) {
  const less = useLessMotion();
  const done = useRef(false);
  const [firstFrame, setFirstFrame] = useState(false);
  const complete = useRef(onDone);
  useEffect(() => { complete.current = onDone; }, [onDone]);
  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    complete.current();
  }, []);
  const player = useVideoPlayer(less ? null : video, p => {
    p.muted = true;
    p.loop = false;
    p.play();
  });
  // звук вставки — один раз, с её началом; «Звук» выключен — молчит (src/audio/feedback.ts)
  useEffect(() => {
    if (sound) cue(sound);
  }, [sound]);
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => {
    const sub = player.addListener('playToEnd', finish);
    return () => sub.remove();
  }, [player, finish]);
  useEffect(() => {
    const t = setTimeout(finish, (less ? 0 : seconds * 1000) + GRACE);
    return () => clearTimeout(t);
  }, [less, seconds, finish]);
  const failed = status === 'error';
  return (
    <Pressable android_disableSound style={styles.root} onPress={finish} accessibilityRole="button" accessibilityLabel={T.insert.skip} testID="insert">
      {!less && !failed ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false}
            onFirstFrameRender={() => setFirstFrame(true)} testID="insert-video" />
        </View>
      ) : null}
      {/* Пока декодер готовится, виден кадр той же сцены. Загрузка не продлевает вставку. */}
      {less || failed || !firstFrame ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image source={still} style={StyleSheet.absoluteFill} resizeMode="cover" testID="insert-still" />
        </View>
      ) : null}
      <Txt style={styles.skip}>{T.insert.skip}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SCENE.hallTop },
  skip: { position: 'absolute', bottom: 16, alignSelf: 'center', color: 'rgba(230,233,228,0.75)', fontSize: 13, fontFamily: FONTS.body },
});
