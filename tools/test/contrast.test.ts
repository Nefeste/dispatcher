// Цвета непрозрачных пар. Для окна берём белый фон, как у листа на столе станции.
import { expect, test } from 'bun:test';
import { DESK, GLASS, UI } from '../../src/scenes/palette';
import { C } from '../../src/ui/theme';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function onWhite(rgba: string) {
  const [r, g, b, a] = rgba.slice(5, -1).split(',').map(Number);
  return '#' + [r, g, b].map(v => Math.round(v * a + 255 * (1 - a)).toString(16).padStart(2, '0')).join('');
}

function check(fg: string, bg: string) {
  const l = [fg, bg].map(luminance);
  expect((Math.max(...l) + 0.05) / (Math.min(...l) + 0.05)).toBeGreaterThanOrEqual(4.5);
}

test('подписи, кнопки форм, активная вкладка и итоги читаются на своём фоне', () => {
  for (const bg of [UI.bg, UI.panel, onWhite(GLASS.window), onWhite(GLASS.panel)]) {
    for (const ink of [UI.text, UI.dim, UI.green, UI.amber]) check(ink, bg);
  }
  for (const fill of [UI.green, UI.red, UI.amber]) check(UI.bg, fill);
  for (const ink of [DESK.ink, DESK.dim]) check(ink, DESK.bg);
  check(C.kumachInk, C.kumach);
});
