import { expect, test } from 'bun:test';
import { callLayout, callPortrait } from '../../src/scenes/call/layout';
import { DESK, KEY, UI } from '../../src/scenes/palette';
import { pultLayout } from '../../src/scenes/pult/layout';

test('разговор сохраняет место для реплик, первого вопроса и решения даже с системными панелями', () => {
  for (const [w, h] of [[320, 496], [360, 566], [375, 745], [412, 833]]) {
    for (const s of [1, 1.15, 1.3]) {
      const l = callLayout(w, h, s);
      const portrait = callPortrait(l.picture, s);
      expect(l.picture.h).toBeGreaterThanOrEqual(111 * s + 59);
      if (portrait.compact) expect(portrait.clip.h + 60 * s + 32).toBeLessThanOrEqual(l.picture.h);
      expect(l.tabs.y).toBeGreaterThanOrEqual(l.fields.y);
      expect(l.forms[0].y - l.questions[0].y - 6).toBeGreaterThanOrEqual(l.questions[0].h);
      for (const form of l.forms) {
        expect(form.h).toBeGreaterThanOrEqual(48);
        expect(form.y + form.h).toBeLessThanOrEqual(h);
      }
      const desk = pultLayout(w, h, s);
      expect(desk.bar.h).toBeGreaterThanOrEqual(48);
      expect(desk.map.y).toBe(58 + Math.round(38 * (s - 1)));
    }
  }
});

function luminance(hex: string) {
  const linear = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

test('контраст подписей на сплошных фонах пульта и клавиш', () => {
  for (const [ink, bg] of [
    [UI.text, UI.panel], [UI.dim, UI.panel], [DESK.dim, DESK.bg], [UI.red, DESK.busy],
    [UI.amber, KEY.secondary.backgroundColor], [DESK.ink, KEY.primary.backgroundColor],
    [DESK.ink, KEY.urgent.backgroundColor], [UI.text, KEY.secondary.backgroundColor],
  ]) {
    expect((luminance(ink) + 0.05) / (luminance(bg) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});
