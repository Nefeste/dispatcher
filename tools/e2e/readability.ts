// После npm run export:web. При необходимости E2E_CASE=360-2 запускает одну комбинацию.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { advance, apply, CURRENT_ADDRESS_RULES, type Logged, newShift, nextEvent } from '../../src/engine/shift';
import { callView } from '../../src/state/callView';
import { SAVE_V, shiftContext } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';
import { T } from '../../src/i18n';

const out = join(import.meta.dir, 'out/readability');
mkdirSync(out, { recursive: true });
const dist = join(import.meta.dir, '../../dist-web');
const server = Bun.serve({ port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const setup = 'shift.week-2', seed = 1;
const ctx = { ...shiftContext(setup), legacyCalls: true };
const s = newShift(ctx, seed);
const log: Logged[] = [];
advance(ctx, s, nextEvent(ctx, s));
for (const q of ['', 'q.address', 'q.conscious', 'q.breathing', 'q.face', 'q.pain_where', 'q.skin', 'q.age', 'q.access', 'q.address']) {
  const cmd = q ? { c: 'ask' as const, q } : { c: 'answer' as const };
  log.push({ t: s.t, cmd });
  assert.equal(apply(ctx, s, cmd), null);
}
const view = callView(ctx, s, s.open!)!;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [width, height] of [[360, 640], [375, 745], [412, 915]]) for (const textSize of [2, 1, 0]) {
    const id = width + '-' + textSize;
    if (process.env.E2E_CASE && !id.startsWith(process.env.E2E_CASE)) continue;
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.setDefaultTimeout(45000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const raw = JSON.stringify({ setup, seed, t: s.t, v: SAVE_V, log, level: 'expert', flow: 5, addressRules: CURRENT_ADDRESS_RULES });
    await page.addInitScript(rows => {
      for (const [key, value] of Object.entries(rows)) localStorage.setItem(key, value);
    }, { [KEYS.current]: raw, [KEYS.settings]: JSON.stringify({ textSize, sound: false, lessMotion: true }) });
    await page.goto('http://localhost:' + server.port);
    const by = (name: string) => page.getByTestId(name);
    const tap = (name: string) => by(name).click();
    const shot = (name: string) => page.screenshot({ path: join(out, id + '-' + name + '.png') });
    await tap('title-resume');
    await tap('call-tab-place');
    const asked = by('call-q-q.address');
    assert((await asked.getAttribute('aria-label'))?.includes(T.call.asked));
    assert.equal(await by('call-tab-place').getAttribute('aria-selected'), 'true');
    for (const name of ['call-notes', 'questions']) {
      assert(await by(name).evaluate(p => [p, ...p.querySelectorAll('*')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    }
    await shot('card');
    const before = await by('call-notes').getAttribute('aria-label');
    await tap('call-notes');
    await by('notes-answer-0').waitFor();
    assert.equal(await by('notes-reason').innerText(), view.rows[0].value);
    assert.equal(await by('notes-address').innerText(), T.call.address(view.address!));
    for (const [i, a] of view.answers.entries()) {
      const row = by('notes-answer-' + i);
      const text = await row.innerText();
      assert(text.includes(a.words));
      assert.equal(text.includes(T.call.clarification), a.clarification);
      assert.equal(text.includes(T.call.unsure), a.unsure);
    }
    assert(await by('notes-panel').evaluate(p => [p, ...p.querySelectorAll('*')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    await shot('notes');
    await by('notes-answer-8').scrollIntoViewIfNeeded();
    await shot('last');
    await tap('notes-back');
    await by('notes-panel').waitFor({ state: 'detached' });
    assert(await by('call-q-q.address').isVisible());
    await by('call-notes').evaluate(node => { if (document.activeElement !== node) throw new Error('focus'); });
    assert.equal(await by('call-notes').getAttribute('aria-label'), before);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), KEYS.current), raw);
    await tap('call-form-emergency');
    assert.equal(await by('call-form-emergency').getAttribute('aria-selected'), 'true');
    await tap('call-crew-0');
    await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)!).log.at(-1).cmd.c === 'send', KEYS.current);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('OK', id);
  }
} finally {
  await browser.close();
  server.stop(true);
}
