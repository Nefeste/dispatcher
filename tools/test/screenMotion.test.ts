import { describe, expect, test } from 'bun:test';
import { easeOut, entryOf, navigate, type Location } from '../../src/ui/screenMotion';
import { pultLayout } from '../../src/scenes/pult/layout';
import { T } from '../../src/i18n';

describe('Переходы пульта', () => {
  test('ранний кадр не уводит экран дальше начальной точки', () => {
    expect([-0.8, 0, 0.5, 1, 1.2].map(easeOut)).toEqual([0, 0, 0.875, 1, 1]);
  });
  test('возврат из вложенного экрана направлен обратно', () => {
    expect(entryOf('title', 'week')).toBe('forward');
    expect(entryOf('week', 'title')).toBe('back');
    expect(entryOf('week', 'station')).toBe('forward');
    expect(entryOf('station', 'week')).toBe('back');
    expect(entryOf('end', 'callReview')).toBe('forward');
    expect(entryOf('callReview', 'end')).toBe('back');
    expect(entryOf('report', 'settings')).toBe('back');
  });
  test('загрузка и вставка открываются сразу, пульт не сдвигается', () => {
    expect(entryOf('week', 'loading')).toBe('still');
    expect(entryOf('loading', 'insert')).toBe('still');
    expect(entryOf('map', 'call')).toBe('rise');
    for (const from of ['insert', 'loading', 'call'] as const) expect(entryOf(from, 'map')).toBe('fade');
  });
  test('поздний ответ магазина не возвращает игрока в расписание', () => {
    const current: Location = { screen: 'map', entry: 'fade' };
    expect(navigate(current, 'map')).toBe(current);
    expect(navigate(current, s => s === 'purchase' ? 'week' : s)).toBe(current);
    expect(navigate({ screen: 'purchase', entry: 'forward' }, s => s === 'purchase' ? 'week' : s))
      .toEqual({ screen: 'week', entry: 'back' });
  });
});

describe('Доклады бригад', () => {
  test('номер соответствует табличке машины, секунды не теряют начальный ноль', () => {
    expect(T.report.head(2, 13).replace(/\s/g, ' ')).toBe('Бригада 02 · вызов № 13');
    expect([120, 69, 0].map(T.report.time)).toEqual(['2:00', '1:09', '0:00']);
  });
  for (const [w, h] of [[320, 568], [360, 640], [375, 745], [412, 915]]) {
    test(`${w} × ${h}: после расширения окна доклада телефон и рация доступны`, () => {
      const original = pultLayout(w, h, 1.3);
      const layout = pultLayout(w, h, 1.3, false, true, false, true);
      expect(layout.map.h).toBeGreaterThanOrEqual(original.map.h);
      expect(layout.map.h).toBeGreaterThanOrEqual(290);
      for (const { tap } of [layout.phone, layout.radio]) {
        expect(tap.y + tap.h).toBeLessThanOrEqual(h);
        expect(tap.h).toBeGreaterThanOrEqual(48);
      }
    });
  }
});
