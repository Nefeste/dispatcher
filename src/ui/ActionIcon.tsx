import React from 'react';
import { Image } from 'react-native';

// tools/art/controls.ts. Значок дублирует действие, его название читает сама кнопка.
const icons = {
  route: require('../../assets/controls/route.png'),
  hospital: require('../../assets/controls/hospital.png'),
  radio: require('../../assets/controls/radio.png'),
  next: require('../../assets/controls/next.png'),
  lock: require('../../assets/controls/lock.png'),
  calendar: require('../../assets/controls/calendar.png'),
  bag: require('../../assets/controls/bag.png'),
  mail: require('../../assets/controls/mail.png'),
  ledger: require('../../assets/controls/ledger.png'),
  sun: require('../../assets/controls/sun.png'),
  moon: require('../../assets/controls/moon.png'),
  dusk: require('../../assets/controls/dusk.png'),

  autopause: require('../../assets/controls/autopause.png'),
  sound: require('../../assets/controls/sound.png'),
  haptics: require('../../assets/controls/haptics.png'),
  lessMotion: require('../../assets/controls/lessMotion.png'),
  softOutcome: require('../../assets/controls/softOutcome.png'),
  textSize: require('../../assets/controls/textSize.png'),
  check: require('../../assets/controls/check.png'),
  pin: require('../../assets/controls/pin.png'),
  message: require('../../assets/controls/message.png'),

  headset: require('../../assets/controls/headset.png'),
  settings: require('../../assets/controls/settings.png'),
  info: require('../../assets/controls/info.png'),
  desk: require('../../assets/controls/desk.png'),
  pulse: require('../../assets/controls/pulse.png'),
  map: require('../../assets/controls/map.png'),
  back: require('../../assets/controls/back.png'),
  clipboard: require('../../assets/controls/clipboard.png'),
  clock: require('../../assets/controls/clock.png'),
  van: require('../../assets/controls/van.png'),
  camera: require('../../assets/controls/camera.png'),
  again: require('../../assets/controls/again.png'),
};

export type ActionName = keyof typeof icons;

export function ActionIcon({ name, size, color }: { name: ActionName; size: number; color?: string }) {
  return <Image source={icons[name]} accessible={false} fadeDuration={0} style={{ width: size, height: size, tintColor: color }} />;
}
