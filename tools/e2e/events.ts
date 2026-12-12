import { BOTS, play } from '../sim/bots';
import { CURRENT_ADDRESS_RULES } from '../../src/engine/shift';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SAVE_V, shiftContext, runSlot } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';

const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/events');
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
    await page.waitForTimeout(6400);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  for (const [setup, name] of [
    ['shift.week-6', 'bridge'], ['shift.second-4', 'profile'], ['shift.second-7', 'hospital'],
  ] as const) {
    const ctx = { ...shiftContext(setup), legacyCalls: true };
    const e = ctx.setup.event!;
    const from = e.from * 1000, until = e.until * 1000;
    const seed = 1;
    const waits: number[] = [];
    const { log } = play(ctx, seed, BOTS.rules, undefined, (s, to) => {
      if (!s.rings.length && !s.calls.some(c => c.state === 'report' || c.state === 'ask') && to - s.t > 2) waits.push(s.t + 1);
    });
    const resume = async (t: number, next?: number) => {
      const raw = JSON.stringify({ v: SAVE_V, setup, seed, t, flow: 4, addressRules: CURRENT_ADDRESS_RULES,
        log: next === undefined ? log.filter(l => l.t < t) : log.slice(0, next) });
      await page.evaluate(({ slots, key, data, settings, textSize }) => {
        for (const slot of slots) localStorage.removeItem(slot);
        localStorage.setItem(key, data);
        localStorage.setItem(settings, JSON.stringify({ lessMotion: true, sound: false, textSize }));
      }, { slots: [KEYS.current, KEYS.continuation], key: runSlot(setup), data: raw, settings: KEYS.settings,
        textSize: name === 'profile' ? 2 : 1 });
      await page.reload();
      await tap('title-resume');
    };
    if (name === 'bridge') {
      await resume(0);
      await by('shift-conditions').waitFor();
      assert.match(await by('shift-conditions').innerText(), /20:15–20:30/);
      await shot('before');
    }
    const at = waits.find(t => t >= from + 120000 && t < until);
    assert(at !== undefined);
    await resume(at);
    await by('shift-conditions').waitFor();
    const text = await by('shift-conditions').innerText();
    assert.match(text, name === 'bridge' ? /Молитовский/ : name === 'profile' ? /инфекция/ : /№ 73/);
    assert.match(text, /до \d\d:\d\d/);
    await shot(name);
    if (name === 'bridge') {
      const after = waits.find(t => t >= until && t < until + 300000);
      assert(after !== undefined);
      await resume(after);
      await by('shift-conditions').waitFor();
      assert.match(await by('shift-conditions').innerText(), /открыт/);
      await shot('after');
    }
    if (name === 'hospital') {
      const index = log.findIndex(l => l.cmd.c === 'hospital' && l.t >= from && l.t < until);
      assert(index >= 0);
      await resume(log[index].t, index);
      await by('report').waitFor();
      assert.match(await by('report').innerText(), /№ 73 не принимает/);
      assert.equal(await by('report-h-2').count(), 0);
      await shot('report');
      await tap('report-h-0');
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key) ?? '{}').log?.at(-1)?.cmd.c === 'hospital', runSlot(setup));
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
