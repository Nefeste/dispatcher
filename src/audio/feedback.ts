// По образцу nardy: src/ui/feedback.ts @ f0ee88a. Синтез — tools/sound/gen.ts.
// Один проигрыватель на сигнал. Системный отклик Android следует настройкам телефона.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { mixer, type Cue, type Pulse } from './mixer';

export type { Cue, KeySound } from './mixer';
type Sound = Cue | 'hall';

const FILES: Record<Sound, number> = {
  ring: require('../../assets/audio/ring.wav'),
  radio: require('../../assets/audio/radio.wav'),
  tap: require('../../assets/audio/tap.wav'),
  step: require('../../assets/audio/step.wav'),
  enable: require('../../assets/audio/enable.wav'),
  disable: require('../../assets/audio/disable.wav'),
  pickup: require('../../assets/audio/pickup.wav'),
  send: require('../../assets/audio/send.wav'),
  done: require('../../assets/audio/done.wav'),
  depart: require('../../assets/audio/depart.wav'),
  idle: require('../../assets/audio/idle.wav'),
  scene: require('../../assets/audio/scene.wav'),
  hall: require('../../assets/audio/hall.wav'),
};
/** Громкость фона зала: под остальными звуками. */
const HALL_VOLUME = 0.5;

// в браузере — тишина: там игру только проверяют, а звук до первого касания браузер запрещает
const native = Platform.OS !== 'web';
const players: Partial<Record<Sound, AudioPlayer | null>> = {};
let moded = false;

function player(c: Sound): AudioPlayer | null {
  if (players[c] !== undefined) return players[c] ?? null;
  try {
    if (!moded) {
      moded = true;
      // игра не перебивает музыку и молчит, когда телефон на беззвучном
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => {});
    }
    players[c] = createAudioPlayer(FILES[c]);
  } catch {
    players[c] = null;
  }
  return players[c] ?? null;
}

/** Заранее завести проигрыватели: первый звонок смены не должен ждать файла. */
export function preloadSounds(): void {
  if (!native || !controls.audible()) return;
  player('ring');
  player('radio');
  player('tap');
  player('pickup');
}

function stop(sound: Sound) {
  try { players[sound]?.pause(); } catch { /* проигрыватель уже закрыт */ }
}

const H = Haptics.AndroidHaptics;
const pulses: Record<Pulse, Haptics.AndroidHaptics> = {
  tap: H.Keyboard_Tap, step: H.Clock_Tick, enable: H.Toggle_On, disable: H.Toggle_Off,
  ring: H.Context_Click, pickup: H.Keyboard_Press, send: H.Confirm,
};

const controls = mixer({
  play(sound) {
    if (!native) return;
    try {
      const p = player(sound);
      if (!p) return;
      void p.seekTo(0).catch(() => {});
      p.play();
    } catch { /* смена продолжается и без звука */ }
  },
  stop,
  silence() {
    for (const sound of Object.keys(players) as Sound[]) stop(sound);
  },
  pulse(kind) {
    if (Platform.OS !== 'android') return;
    try {
      void Haptics.performAndroidHapticsAsync(pulses[kind]).catch(() => {});
    } catch { /* на устройстве нет такого отклика */ }
  },
  hall(on) {
    if (!native) return;
    if (!on) return stop('hall');
    try {
      const p = player('hall');
      if (!p) return;
      p.loop = true;
      p.volume = HALL_VOLUME;
      p.play();
    } catch { /* без фона */ }
  },
});

export const { cue, setAmbience, setFeedback } = controls;
