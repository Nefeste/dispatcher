// Один проигрыватель. Затухание, пауза и смена темы не зависят от скорости симуляции.
import type { Screen } from '../ui/screenMotion';
import { nightOf } from '../ui/map/palette';

export type Track = 'window' | 'bridges' | 'night' | 'dawn';
export type MusicScene = Track | 'hold' | 'off';

export function sceneMusic(screen: Screen, clock: number, quiet: boolean): MusicScene {
  switch (screen) {
    case 'call':
    case 'insert': return 'hold';
    case 'loading':
    case 'bench': return 'off';
    case 'map': return quiet ? 'hold' : nightOf(clock) >= 0.5 ? 'night' : 'bridges';
    case 'station':
    case 'weekEnd':
    case 'end':
    case 'callReview': return 'dawn';
    default: return 'window';
  }
}

interface Player {
  volume: number;
  play(): void;
  pause(): void;
  remove(): void;
  release(): void;
}

type Schedule = (fn: () => void) => () => void;
const schedule: Schedule = fn => {
  const id = setTimeout(fn, 32);
  return () => clearTimeout(id);
};

export function createMusic(open: (track: Track) => Player, later = schedule) {
  let scene: MusicScene = 'off';
  let level = 0;
  let active = false;
  let current: Track | undefined;
  let player: Player | undefined;
  let playing = false;
  let volume = 0;
  let cancel: (() => void) | undefined;

  function release() {
    // Сначала снять с учёта модуля Expo, затем освободить нативный декодер.
    try { player?.remove(); } catch { /* уже снят */ }
    try { player?.release(); } catch { /* уже закрыт */ }
    player = undefined;
    current = undefined;
    playing = false;
    volume = 0;
  }

  function update() {
    cancel?.();
    cancel = undefined;
    try {
      const target = active && level > 0 && scene !== 'hold' && scene !== 'off' ? scene : null;
      if (current !== target && player) {
        if (active && level > 0 && volume > 0) {
          volume = Math.max(0, volume - Math.max(volume / 3, level / 9));
          player.volume = volume;
          if (volume > 0) {
            cancel = later(update);
            return;
          }
        }
        if (scene === 'off' || (target && current !== target)) release();
        else {
          volume = 0;
          player.volume = 0;
          if (playing) player.pause();
          playing = false;
        }
      }
      if (!target) return;
      if (!player) {
        player = open(target);
        current = target;
        player.volume = 0;
      }
      if (!playing) {
        player.play();
        playing = true;
      }
      const goal = level * (target === 'bridges' || target === 'night' ? 0.7 : 1);
      const step = Math.max(level, volume) / 22;
      volume = Math.max(volume - step, Math.min(volume + step, goal));
      player.volume = volume;
      if (volume !== goal) cancel = later(update);
    } catch {
      release();
    }
  }

  return {
    scene(next: MusicScene) {
      if (next === scene) return;
      scene = next;
      update();
    },
    level(next: number) {
      if (next === level) return;
      level = next;
      update();
    },
    foreground(on: boolean) {
      if (active === on) return;
      active = on;
      update();
    },
    close() {
      cancel?.();
      cancel = undefined;
      release();
      active = false;
      scene = 'off';
    },
  };
}
