import { expect, test } from 'bun:test';
import { mixer } from '../../src/audio/mixer';
import { closeShift, command, dismissIntro, leaveShift, setCue, setSpeed, startShift, tick } from '../../src/state/session';
import { BOTS, botMove } from '../sim/bots';
import { memoryPhone } from './phone';

function recorder() {
  const events: string[] = [];
  const controls = mixer({
    play: c => events.push('play ' + c),
    stop: c => events.push('stop ' + c),
    pulse: c => events.push('pulse ' + c),
    hall: active => events.push('hall ' + active),
    silence: () => events.push('silence'),
  });
  return { ...controls, take: () => events.splice(0) };
}

test('выключение останавливает весь звук, возвращается только текущий фон', () => {
  const m = recorder();
  m.setAmbience(true);
  m.cue('ring');
  m.setFeedback({ sound: false, haptics: true });
  m.cue('disable');
  m.cue('radio');
  expect(m.take()).toEqual(['hall true', 'play ring', 'pulse ring', 'silence', 'pulse disable']);
  m.setFeedback({ sound: true, haptics: false });
  m.cue('enable');
  m.setAmbience(false);
  expect(m.take()).toEqual(['hall true', 'play enable', 'hall false']);
  m.setFeedback({ sound: false, haptics: false });
  m.setFeedback({ sound: true, haptics: false });
  expect(m.take()).toEqual(['silence']);
});

test('ответ обрывает трель, у рации и заставок нет вибрации', () => {
  const m = recorder();
  m.cue('ring');
  m.cue('pickup');
  m.cue('radio');
  m.cue('depart');
  expect(m.take()).toEqual(['play ring', 'pulse ring', 'stop ring', 'play pickup', 'pulse pickup', 'play radio', 'play depart']);
});

test('при быстрой смене клавиш звуки не накладываются', () => {
  const m = recorder();
  m.cue('step');
  m.cue('enable');
  m.cue('disable');
  expect(m.take()).toEqual(['play step', 'pulse step', 'stop step', 'play enable', 'pulse enable',
    'stop enable', 'play disable', 'pulse disable']);
});

test('все четыре сочетания звука и вибрации действуют сразу', () => {
  for (const sound of [false, true]) for (const haptics of [false, true]) {
    const m = recorder();
    m.setFeedback({ sound, haptics });
    m.take();
    m.cue('send');
    expect(m.take()).toEqual([...(sound ? ['play send'] : []), ...(haptics ? ['pulse send'] : [])]);
  }
});

test('один сигнал на отправку бригады, при отказе команды тихо', async () => {
  memoryPhone();
  const signals: string[] = [];
  setCue(cue => signals.push(cue));
  try {
    const x = startShift('shift.week-1', 2);
    dismissIntro();
    for (let i = 0; i < 500; i++) {
      const cmd = botMove(x.ctx, x.s, BOTS.rules);
      if (!cmd) {
        setSpeed(4);
        tick(1000);
        continue;
      }
      if (cmd.c === 'send') {
        signals.length = 0;
        expect(command(cmd)).toBeNull();
        expect(signals.filter(c => c === 'send')).toEqual(['send']);
        signals.length = 0;
        expect(command(cmd)).not.toBeNull();
        expect(signals).toEqual([]);
        return;
      }
      expect(command(cmd)).toBeNull();
    }
    throw new Error('за смену не было отправки');
  } finally {
    setCue(() => {});
    await leaveShift();
    closeShift();
  }
});
