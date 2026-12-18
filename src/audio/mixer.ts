// Один жест — один ответ. Приоритет сигналов смены не зависит от громкости и наличия вибромотора.
import type { Settings } from '../state/settings';

export type KeySound = 'tap' | 'step' | 'enable' | 'disable';
export type Cue = KeySound | 'ring' | 'radio' | 'pickup' | 'send' | 'done' | 'depart' | 'idle' | 'scene';
export type Pulse = KeySound | 'ring' | 'pickup' | 'send';
type Prefs = Pick<Settings, 'sound' | 'haptics'>;

interface Output {
  play: (sound: Cue) => void;
  stop: (sound: Cue) => void;
  silence: () => void;
  pulse: (kind: Pulse) => void;
  hall: (on: boolean) => void;
}

export function mixer(out: Output) {
  let prefs: Prefs = { sound: true, haptics: true };
  let ambient = false;
  let lastKey: KeySound | undefined;
  const setFeedback = ({ sound, haptics }: Prefs) => {
    const changed = prefs.sound !== sound;
    prefs = { sound, haptics };
    if (!changed) return;
    if (!sound) {
      lastKey = undefined;
      out.silence();
    } else if (ambient) out.hall(true);
  };
  const setAmbience = (on: boolean) => {
    if (ambient === on) return;
    ambient = on;
    if (prefs.sound) out.hall(on);
  };
  const cue = (what: Cue) => {
    const key = what === 'tap' || what === 'step' || what === 'enable' || what === 'disable';
    if (prefs.sound) {
      if (key) {
        if (lastKey && lastKey !== what) out.stop(lastKey);
        lastKey = what;
      }
      if (what === 'pickup' || what === 'done') out.stop('ring');
      out.play(what);
    }
    if (prefs.haptics && (key || what === 'ring' || what === 'pickup' || what === 'send')) out.pulse(what);
  };
  return { setFeedback, setAmbience, cue, audible: () => prefs.sound };
}
