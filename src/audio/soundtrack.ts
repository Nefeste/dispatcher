import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { session, watchSession } from '../state/session';
import type { Screen } from '../ui/screenMotion';
import { createMusic, sceneMusic, type Track } from './music';
import { newPlayer } from './player';

const files: Record<Track, number> = {
  window: require('../../assets/music/window.mp3'),
  bridges: require('../../assets/music/bridges.mp3'),
  night: require('../../assets/music/night.mp3'),
  dawn: require('../../assets/music/dawn.mp3'),
};

export const music = createMusic(track => {
  const player = newPlayer(files[track]);
  player.loop = true;
  return player;
});

// Смена сообщает о звонке и паузе даже при выключенных эффектах. Корень не перерисовывается на тиках.
export function useSoundtrack(screen: Screen) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    music.foreground(AppState.currentState === 'active');
    const sub = AppState.addEventListener('change', state => music.foreground(state === 'active'));
    return () => { sub.remove(); music.close(); };
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sync = () => {
      const x = session();
      const clock = x ? x.ctx.setup.start + x.s.t / 1000 : 0;
      const quiet = !x || x.s.over || !x.speed || !!x.s.open || x.s.rings.length > 0;
      music.scene(sceneMusic(screen, clock, quiet));
    };
    sync();
    if (screen === 'map') return watchSession(sync);
  }, [screen]);
}
