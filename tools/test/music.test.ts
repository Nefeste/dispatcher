import { expect, test } from 'bun:test';
import { createMusic, sceneMusic, type Track } from '../../src/audio/music';

function desk() {
  const events: string[] = [];
  const queue = new Set<() => void>();
  const music = createMusic(track => {
    events.push('open ' + track);
    return {
      volume: 0,
      play() { events.push('play ' + track); },
      pause() { events.push('pause ' + track); },
      remove() { events.push('remove ' + track); },
      release() { events.push('release ' + track); },
    };
  }, fn => {
    queue.add(fn);
    return () => queue.delete(fn);
  });
  const finish = () => {
    for (let i = 0; i < 60 && queue.size; i++) [...queue][0]();
    expect(queue.size).toBe(0);
    return events.splice(0);
  };
  function start(track: Track) {
    music.scene(track);
    music.level(0.25);
    expect(finish()).toEqual([]);
    music.foreground(true);
    expect(finish()).toEqual(['open ' + track, 'play ' + track]);
  }
  return { music, start, finish };
}

test('темы меню, пульта и станции, в полночь звучит ночная вариация', () => {
  for (const s of ['title', 'week', 'settings', 'about'] as const) expect(sceneMusic(s, 0, false)).toBe('window');
  for (const s of ['end', 'callReview', 'station', 'weekEnd'] as const) expect(sceneMusic(s, 0, false)).toBe('dawn');
  for (const h of [0, 3, 22, 24, 27]) expect(sceneMusic('map', h * 3600, false)).toBe('night');
  for (const h of [6, 12, 20, 30]) expect(sceneMusic('map', h * 3600, false)).toBe('bridges');
  expect(sceneMusic('map', 36000, true)).toBe('hold');
  expect(sceneMusic('call', 36000, false)).toBe('hold');
  expect(sceneMusic('insert', 0, false)).toBe('hold');
  expect(sceneMusic('bench', 0, false)).toBe('off');
});

test('одна дорожка при смене экранов, звонок и пауза сохраняют позицию', () => {
  const { music, start, finish } = desk();
  start('window');
  music.scene('window');
  expect(finish()).toEqual([]);
  music.scene('bridges');
  expect(finish()).toEqual(['remove window', 'release window', 'open bridges', 'play bridges']);
  music.scene('hold');
  music.scene('hold');
  expect(finish()).toEqual(['pause bridges']);
  music.scene('bridges');
  expect(finish()).toEqual(['play bridges']);
  music.scene('night');
  music.scene('dawn');
  expect(finish()).toEqual(['remove bridges', 'release bridges', 'open dawn', 'play dawn']);
  music.close();
  expect(finish()).toEqual(['remove dawn', 'release dawn']);
});

test('звук не возвращается из фона во время разговора, старый переход не будит выключенную музыку', () => {
  const { music, start, finish } = desk();
  start('bridges');
  music.foreground(false);
  expect(finish()).toEqual(['pause bridges']);
  music.scene('hold');
  music.foreground(true);
  expect(finish()).toEqual([]);
  music.scene('bridges');
  music.level(0);
  expect(finish()).toEqual(['play bridges', 'pause bridges']);
  music.scene('night');
  expect(finish()).toEqual([]);
  music.level(0.3);
  expect(finish()).toEqual(['remove bridges', 'release bridges', 'open night', 'play night']);
  music.scene('off');
  expect(finish()).toEqual(['remove night', 'release night']);
});

test('уровень можно сменить при затухании, ошибка проигрывателя не останавливает игру', () => {
  const pending = new Set<() => void>();
  const p = { volume: 0, play() {}, pause() {}, remove() {}, release() {} };
  const music = createMusic(track => {
    if (track === 'night') throw Error();
    return p;
  }, fn => {
    pending.add(fn);
    return () => pending.delete(fn);
  });
  music.foreground(true);
  music.level(0.25);
  music.scene('night');
  music.scene('window');
  expect(p.volume).toBeLessThan(0.25);
  music.scene('hold');
  music.scene('window');
  music.level(0.65);
  for (let i = 0; i < 60 && pending.size; i++) [...pending][0]();
  expect(p.volume).toBe(0.65);
  expect(pending.size).toBe(0);
  music.level(0);
  expect(p.volume).toBe(0);
});
