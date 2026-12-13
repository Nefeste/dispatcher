import { expect, test } from 'bun:test';
import { memoryPhone, settle } from './phone';
import { BOTS, play } from '../sim/bots';
import { CAMPAIGN_PRODUCT, saveAccess } from '../../src/money/rules';
import { finishShift, recoverResults } from '../../src/state/finish';
import { freeId } from '../../src/state/free';
import { closeShift, command, dismissIntro, enterRun, setSpeed, tick, leaveShift, prepareSaves, resumeShift, savedRuns, shiftContext, startShift, type Run, SAVE_V } from '../../src/state/session';
import { KEYS, readGame, retryStorage, storageBlocked, writeGame } from '../../src/state/storage';
import { keysOf } from '../../src/state/station';
import { weekOfShift, weekShifts, weeksOf } from '../../src/state/week';

const first: Run = { setup: weekShifts()[0].id, level: 'normal' };
const paid: Run = { setup: weeksOf()[1].shifts[0], level: 'expert' };
const free: Run = { setup: freeId({ hour: 10, hours: 2, general: 4, resus: 1 }), level: 'normal' };
const save = (r: Run) => JSON.stringify({ ...r, v: SAVE_V, log: [], seed: 42, t: 0 });

test('перенос смены 0.39.0 в два шага, бесплатная неделя и возврат права', async () => {
  for (const copied of [false, true]) {
    const rows = memoryPhone({ [KEYS.current]: save(paid) });
    if (copied) rows.set(KEYS.continuation, save(paid));
    await prepareSaves();
    expect(rows.has(KEYS.current)).toBe(false);
    expect(enterRun(await savedRuns(), paid, false).kind).toBe('offer');
    expect(enterRun(await savedRuns(), first, false).kind).toBe('new');
    startShift(first.setup, 17);
    await leaveShift();
    closeShift();
    await prepareSaves();
    const runs = await savedRuns();
    expect(runs.active).toEqual([first, paid]);
    for (const r of runs.active) expect(enterRun(runs, r, true).kind).toBe('resume');
    expect(enterRun(runs, free, true)).toEqual({ kind: 'expert', saved: paid });
    expect((await resumeShift(true, first))?.s.seed).toBe(17);
    expect((await resumeShift(true, paid))?.s.seed).toBe(42);
    closeShift();
    expect(rows.get(KEYS.continuation)).toBe(save(paid));
  }
});

test('неизвестная версия и конфликт при переносе не затирают записи', async () => {
  for (const raw of [save(paid), '{"v":999}', '{', '{"finish":1}']) {
    const input = { [KEYS.current]: raw, [KEYS.continuation]: save(free) };
    const rows = memoryPhone(input);
    await prepareSaves();
    const runs = await savedRuns();
    expect(enterRun(runs, first, true).kind).toBe('unknown');
    expect(enterRun(runs, free, true).kind).toBe('resume');
    expect(enterRun(runs, paid, true)).toEqual({ kind: 'replace', saved: free });
    expect(Object.fromEntries(rows)).toEqual(input);
  }
});

test('сбой до и после каждой записи итога, повторная загрузка, фонд и журнал', async () => {
  for (const r of [first, { ...paid, level: 'normal' as const }, free]) {
    const slot = r === first ? KEYS.current : KEYS.continuation;
    const rows = memoryPhone({ [slot]: save(r) });
    const ctx = shiftContext(r.setup);
    const { s } = play(ctx, 42, BOTS.rules);
    const snapshots = [Object.fromEntries(rows)];
    const set = rows.set.bind(rows);
    rows.set = (k, v) => {
      set(k, v);
      snapshots.push(Object.fromEntries(rows));
      return rows;
    };
    await finishShift(ctx, s);
    const expected = Object.fromEntries(rows);
    const week = weekOfShift(r.setup);
    expect(snapshots.length).toBe(week ? 5 : 3);
    expect(rows.has(slot)).toBe(false);
    expect(rows.has(KEYS.station)).toBe(r === first);
    if (week) expect(JSON.parse(rows.get(keysOf(week).log)!).shifts).toHaveLength(1);
    for (const [i, snapshot] of snapshots.entries()) {
      const reboot = memoryPhone(snapshot);
      await recoverResults();
      if (i === 0) {
        expect((await savedRuns()).active).toEqual([r]);
        await finishShift(ctx, s);
      }
      await recoverResults();
      expect(Object.fromEntries(reboot)).toEqual(expected);
    }
  }
});

test('прерванный зимний итог не откатывает рекорды первой недели и не меняет её начатую смену', async () => {
  const other = { emergency: 4, inNorm: 4, urgentMedian: null, accepted: 5 };
  const result = { emergency: 3, inNorm: 1, urgentMedian: 40, accepted: 6 };
  const progress = { best: { [first.setup]: other, [paid.setup]: other } };
  const input = { [KEYS.current]: save(first), [KEYS.progress]: JSON.stringify(progress) };
  const pending = (best: unknown, rows: unknown = null) => JSON.stringify({
    finish: 1, setup: paid.setup, seed: 42, progress: { best }, rows,
  });
  for (const raw of [pending({}), pending({ [paid.setup]: {} }),
    pending({ [paid.setup]: result }, { station: { done: [paid.setup] }, log: { shifts: [{ shift: paid.setup }] } })]) {
    const original = { ...input, [KEYS.continuation]: raw };
    const phone = memoryPhone(original);
    await prepareSaves();
    expect(Object.fromEntries(phone)).toEqual(original);
    expect((await savedRuns()).unreadable).toContain(KEYS.continuation);
  }
  const raw = pending({ [first.setup]: result, [paid.setup]: result });
  const phone = memoryPhone({ ...input, [KEYS.continuation]: raw });
  await prepareSaves();
  expect(Object.fromEntries(phone)).toEqual(input);
  const older = memoryPhone({ ...input, [KEYS.progress]: JSON.stringify({ best: { [first.setup]: other } }), [KEYS.continuation]: raw });
  await prepareSaves();
  expect(JSON.parse(older.get(KEYS.progress)!)).toEqual({ best: { [first.setup]: other, [paid.setup]: result } });
  expect(older.get(KEYS.current)).toBe(save(first));
});

test('ошибки параллельного чтения и записи требуют повтора', async () => {
  const rows = memoryPhone({ [KEYS.current]: save(first) });
  const { get, set } = rows;
  rows.get = rows.set = () => { throw new Error('storage'); };
  const read = readGame(KEYS.current);
  const write = writeGame(KEYS.continuation, save(free));
  await settle();
  const blocked = storageBlocked();
  Object.assign(rows, { get, set });
  retryStorage();
  expect(blocked).toBe(true);
  expect(await read).toBe(save(first));
  await write;
  expect(rows.get(KEYS.continuation)).toBe(save(free));
  expect(storageBlocked()).toBe(false);
});

test('подтверждение права требует успешной записи и чтения файла', () => {
  let value = '';
  const file = { create() {}, write(v: string) { value = v; }, textSync: () => value };
  expect(saveAccess(() => file)).toBe(true);
  expect(value).toBe(CAMPAIGN_PRODUCT);
  expect(saveAccess(() => ({ ...file, textSync: () => '' }))).toBe(false);
  expect(saveAccess(() => { throw new Error('storage'); })).toBe(false);
});

test('после уточнения адреса возвращаются открытый разговор, бригады и пауза', async () => {
  const rows = memoryPhone();
  const setup = weekShifts()[1].id;
  const x = startShift(setup, 202);
  dismissIntro();
  setSpeed(4);
  for (let i = 0; i < 500 && !x.s.rings.length; i++) tick(1000);
  expect(command({ c: 'answer' })).toBeNull();
  expect(command({ c: 'ask', q: 'q.address' })).toBeNull();
  await leaveShift();
  closeShift();
  memoryPhone(Object.fromEntries(rows));
  await prepareSaves();
  const picked: Run = { setup, level: 'normal' };
  expect(enterRun(await savedRuns(), picked, true).kind).toBe('resume');
  const y = await resumeShift(true, picked);
  expect(y?.speed).toBe(0);
  expect(y?.s.open).toBeTruthy();
  expect(y?.s.open).toBe(x.s.open);
  expect(y?.s.t).toBe(x.s.t);
  expect(y?.s.seed).toBe(x.s.seed);
  expect(y?.s.calls).toEqual(x.s.calls);
  expect(y?.s.lineup).toEqual(x.s.lineup);
  expect(y?.log).toEqual(x.log);
  closeShift();
});

test('копия 0.39.0, раннее восстановление, ошибка файла и двойное нажатие оплаты', () => {
  const child = Bun.spawnSync(['bun', import.meta.dir + '/restore-phone.ts']);
  expect(child.stderr.toString()).toBe('');
  expect(child.exitCode).toBe(0);
});
