import { advance, apply, crewOptions, newShift, nextEvent, type Command, type Logged } from '../../src/engine/shift';
import { callView } from '../../src/state/callView';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SAVE_V, shiftContext, runSlot } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';

// Три учебных звонка, затем на четвёртый уходит последняя машина.
// Перезвон по третьему вызову проверяем до и после этой отправки.
const setup = 'shift.week-1', seed = 2;
const ctx = { ...shiftContext(setup), legacyCalls: true };
const s = newShift(ctx, seed);
const log: Logged[] = [];
const run = (cmd: Command) => {
  log.push({ t: s.t, cmd });
  assert.equal(apply(ctx, s, cmd), null, JSON.stringify(cmd));
};
const save = () => JSON.stringify({ v: SAVE_V, seed, setup, flow: 2, t: s.t, log });
const answer = () => {
  while (!s.rings.length) advance(ctx, s, nextEvent(ctx, s) - s.t);
  run({ c: 'answer' });
  return s.calls.find(c => c.id === s.open)!;
};
const dispatch = (id: string) => {
  run({ c: 'form', form: 'emergency' });
  run({ c: 'send', call: id, crew: crewOptions(ctx, s, id)[0].crew });
};
const one = answer();
const first = save();
const vital = callView(ctx, s, one.id)!.groups.find(g => g.id === 'vital')!;
run({ c: 'ask', q: 'q.breathing' });
dispatch(one.id);
const two = answer();
run({ c: 'ask', q: 'q.address' });
run({ c: 'ask', q: 'q.conscious' });
run({ c: 'form', form: 'urgent' });
const pair = save();
dispatch(two.id);
const third = answer();
run({ c: 'ask', q: 'q.landmark' });
run({ c: 'ask', q: 'q.conscious' });
run({ c: 'form', form: 'emergency' });
run({ c: 'hold', call: third.id });
run({ c: 'dial', call: third.id });
const dial = save();
run({ c: 'hold', call: third.id });
let fourth = answer();
while (fourth.id === third.id) {
  run({ c: 'hold', call: third.id });
  fourth = answer();
}
if (fourth.addressPending) run({ c: 'ask', q: 'q.address' });
dispatch(fourth.id);
run({ c: 'dial', call: third.id });
assert.equal(crewOptions(ctx, s, third.id).length, 0);
const busy = save();
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/audit');
mkdirSync(out, { recursive: true });
const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const server = Bun.serve({ port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  const by = (id: string) => page.getByTestId(id);
  const tap = (id: string) => by(id).click();
  const shot = async (name: string) => {
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  const resume = async (data: string, textSize = 0) => {
    await page.evaluate(({ key, data, settings, textSize }) => {
      localStorage.setItem(key, data);
      localStorage.setItem(settings, JSON.stringify({ lessMotion: true, sound: false, textSize }));
    }, { key: runSlot(setup), data, settings: KEYS.settings, textSize });
    await page.reload();
    await tap('title-resume');
    await by('call').waitFor();
  };
  for (const size of [2, 0]) {
    await resume(first, size);
    for (const q of vital.questions) {
      const el = by('call-q-' + q.id);
      assert.ok((await el.innerText()).includes(q.text));
      assert.ok(await el.evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1));
    }
    await shot(size ? 'large' : 'questions');
  }
  await tap('call-q-q.breathing');
  await tap('call-form-emergency');
  await by('call-crews').waitFor();
  assert.match(await by('call-crews').innerText(), /бригад 3/);
  await shot('three');
  await tap('call-more');
  assert.match(await by('hint').innerText(), /выберите срочность/);
  await resume(pair);
  assert.match(await by('call-crews').innerText(), /бригад 2/);
  await shot('two');
  for (const data of [dial, busy]) {
    await resume(data);
    assert.match(await by('hint').innerText(), /выберите срочность/);
    assert.equal(await by('call-crews').count(), 0);
    if (data === busy) await shot('dial');
    await tap('call-form-emergency');
    await by('call-crews').waitFor();
    assert.match(await by('hint').innerText(), data === busy ? /Оставить ждать/ : /ближайшей/);
    if (data === busy) await shot('busy');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
