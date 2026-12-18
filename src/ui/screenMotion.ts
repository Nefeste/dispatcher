// Вперёд по меню — справа, к родительскому экрану — слева. Координаты карты и видео не сдвигаем.
export type Screen = 'title' | 'week' | 'purchase' | 'weekEnd' | 'loading' | 'map' | 'call' | 'insert' | 'end' | 'callReview' | 'station' | 'desk' | 'bench' | 'settings' | 'about' | 'report';
export type Entry = 'still' | 'forward' | 'back' | 'rise' | 'fade';

// В браузере у первого кадра метка времени может быть раньше старта анимации.
// Не даём экрану отскочить назад, а полосе загрузки уйти за границы.
export function easeOut(t: number): number {
  'worklet';
  const left = 1 - Math.max(0, Math.min(1, t));
  return 1 - left * left * left;
}

export function entryOf(from: Screen, to: Screen): Entry {
  if (to === 'loading' || to === 'insert') return 'still';
  if (to === 'map' || to === 'desk' || to === 'bench') return 'fade';
  if (to === 'title' || (to === 'week' && from !== 'title') ||
      (to === 'end' && from === 'callReview') || (from === 'report' && (to === 'about' || to === 'settings'))) return 'back';
  if (to === 'call' || to === 'end' || (to === 'station' && from === 'end')) return 'rise';
  return 'forward';
}

export type Location = { screen: Screen; entry: Entry };

export function navigate(current: Location, action: Screen | ((screen: Screen) => Screen)): Location {
  const screen = typeof action === 'function' ? action(current.screen) : action;
  return screen === current.screen ? current : { screen, entry: entryOf(current.screen, screen) };
}
