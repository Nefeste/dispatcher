// Звук и вибрация только при завершённом нажатии, не в начале прокрутки.
// У телефона, отправки бригады и настроек свой сигнал по результату команды.
import React from 'react';
import { Pressable } from 'react-native';
import { cue, type KeySound } from '../audio/feedback';

export type Feedback = KeySound | false;

export function Control({ feedback = 'tap', onPress, ...props }: React.ComponentProps<typeof Pressable> & { feedback?: Feedback }) {
  return <Pressable {...props} android_disableSound onPress={onPress && (event => {
    if (feedback) cue(feedback);
    onPress(event);
  })} />;
}
