import { BOTS, play } from '../sim/bots';
import { CURRENT_ADDRESS_RULES } from '../../src/engine/shift';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SAVE_V, shiftContext } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';

const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/cards');
mkdirSync(out, { recursive: true });
const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const server = Bun.serve({ port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 745 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on("console", e => { if (e.type() === "error") errors.push(e.text()); });
  const by = (name: string) => page.getByTestId(name);
  const tap = (name: string) => by(name).click();
  const shot = async (name: string) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  const setup = 'shift.week-3';
  const ctx = { ...shiftContext(setup), legacyCalls: true };
  for (const [seed, id, name, action] of [
    [1, 'card.10', 'service', 'send-0'],
    [1, 'card.17', 'police', 'voice'],
    [2, 'card.18', 'road', 'work'],
    [1, 'job.5', 'transfer', 'send-0'],
    [20, 'witness.10.0', 'witness', 'link'],
    [1, 'witness.7.0', 'witness', 'check'],
    [42, 'card.15', 'service', 'voice'],
  ] as const) {
    const { log } = play(ctx, seed, BOTS.rules);
    const i = log.findIndex(l => l.cmd.c === 'card' && l.cmd.id === id);
    assert.equal(log[i - 1].cmd.c, 'answer');
    const raw = JSON.stringify({ v: SAVE_V, seed, setup, t: log[i - 1].t, log: log.slice(0, i - 1),
      addressRules: CURRENT_ADDRESS_RULES, flow: 3 });
    await page.evaluate(({ current, settings, data }) => {
      localStorage.setItem(current, data);
      localStorage.setItem(settings, JSON.stringify({ sound: false, lessMotion: true, textSize: 1 }));
    }, { current: KEYS.current, settings: KEYS.settings, data: raw });
    await page.reload();
    await tap('title-resume');
    await tap(name === 'road' ? 'pult-radio' : 'pult-phone');
    const panel = by('dispatch-' + name);
    await panel.waitFor();
    if (name === 'service' || name === 'police') {
      const voice = await by('dispatch-voice').boundingBox();
      const hold = await by('dispatch-hold').boundingBox();
      assert(voice && hold && Math.abs(voice.height - hold.height) < 1);
      assert(await panel.evaluate(p => [p, ...p.querySelectorAll('*')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    }
    await shot(action === 'check' ? 'ambiguous' : seed === 42 ? 'rough' : name);
    await tap('dispatch-' + action);
    if (action === 'check') {
      await by('dispatch-send-0').waitFor();
      assert.equal(await by('dispatch-link').count(), 0);
      await tap('dispatch-hold');
    }
    await panel.waitFor({ state: 'hidden' });
    await page.waitForFunction(({ key, id, expected }) => {
      const cmd = JSON.parse(localStorage.getItem(key) ?? '{}').log?.at(-1)?.cmd;
      return cmd?.id === id && cmd.action === expected;
    }, { key: KEYS.current, id, expected: action === 'check' ? 'hold' : action.split('-')[0] });
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
