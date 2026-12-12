// Веб-сборка 0.42.0. Справка, два ответа о доме и остановка перехода на докладе.
import { BOTS, play } from '../sim/bots';
import { canSkip, untilChoice } from '../../src/engine/nextChoice';
import { replay } from '../../src/engine/shift';
import { fitOf } from '../../src/ui/map/scale';
import { labelsFor, town } from '../../src/map/districts';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { advance, apply, CURRENT_ADDRESS_RULES, type Logged, newShift, nextEvent } from '../../src/engine/shift';

import { SAVE_V, shiftContext } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';
import { T } from '../../src/i18n';

const out = join(import.meta.dir, 'out/location');
mkdirSync(out, { recursive: true });
const dist = join(import.meta.dir, '../../dist-web');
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
  const by = (name: string) => page.getByTestId(name);
  const tap = (name: string) => by(name).click();
  const shot = async (name: string) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  await tap('title-start');
  await tap('town-open');
  await by('town').waitFor();
  await shot('town');
  for (const d of town.districts) assert((await by('district-' + d.id).innerText()).includes(String(d.year)));
  await by('district-' + town.districts.at(-1)!.id).scrollIntoViewIfNeeded();
  await shot('districts');
  await tap('town-close');

  const setup = 'shift.week-2';
  const ctx = { ...shiftContext(setup), legacyCalls: true };
  const open = async (seed: number, t: number, log: Logged[]) => {
    const raw = JSON.stringify({ v: SAVE_V, seed, setup, t, log, addressRules: CURRENT_ADDRESS_RULES, flow: 5 });
    await page.evaluate(({ current, settings, data }) => {
      localStorage.setItem(current, data);
      localStorage.setItem(settings, JSON.stringify({ sound: false, lessMotion: true, textSize: 2 }));
    }, { current: KEYS.current, settings: KEYS.settings, data: raw });
    await page.reload();
    await tap('title-resume');
  };
  const s = newShift(ctx, 56);
  advance(ctx, s, nextEvent(ctx, s));
  const log: Logged[] = [];
  for (const cmd of [{ c: 'answer' }, { c: 'ask', q: 'q.address' }] as const) {
    log.push({ t: s.t, cmd });
    assert.equal(apply(ctx, s, cmd), null);
  }
  await open(56, s.t, log);
  await tap('call-notes');
  assert((await by('notes-address').innerText()).endsWith('?'));
  const district = await by('notes-district').innerText();
  assert(town.districts.some(d => d.name === district));
  await shot('uncertain');
  await tap('notes-back');
  await tap('call-tab-place');
  await tap('call-q-q.address');
  await tap('call-notes');
  assert(!(await by('notes-address').innerText()).endsWith('?'));
  assert((await by('notes-answer-1').innerText()).includes(T.call.clarification));
  await by('notes-answer-1').scrollIntoViewIfNeeded();
  await shot('corrected');

  let idle = -1;
  const source = play(ctx, 1, BOTS.rules, undefined, state => {
    if (idle < 0 && canSkip(ctx, state)) idle = state.t;
  });
  assert(idle >= 0);
  const history = source.log.filter(x => x.t <= idle);
  const copy = replay(ctx, 1, history);
  advance(ctx, copy, idle - copy.t);
  assert(canSkip(ctx, copy));
  untilChoice(ctx, copy);
  await open(1, idle, history);
  await by('next-choice').waitFor();
  await page.waitForTimeout(3200);
  await shot('closed');
  const box = (await by('map-view').boundingBox())!;
  const fit = fitOf(ctx.map, box.width, box.height);
  const label = labelsFor(ctx.map).find(d => d.index === 4 && d.minZoom <= fit)!;
  await page.mouse.click(box.x + box.width / 2 + (label.x - ctx.map.width / 2) * fit,
    box.y + box.height / 2 + (label.y - ctx.map.height / 2) * fit);
  await by('district-panel').waitFor();
  assert((await by('district-panel').innerText()).includes(town.districts[label.index].name));
  assert.equal(await by('next-choice').count(), 0);
  await shot('district');
  await tap('district-close');
  await tap('next-choice');
  await by('next-choice').waitFor({ state: 'hidden' });
  if (copy.over) await by('end').waitFor();
  else {
    await page.waitForFunction(({ key, t }) => JSON.parse(localStorage.getItem(key)!).t === t, { key: KEYS.current, t: copy.t });
    if (copy.calls.some(c => c.state === 'report')) await by('report').waitFor();
  }
  await shot('decision');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
