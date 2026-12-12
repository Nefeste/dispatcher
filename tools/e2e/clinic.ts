// Дневная смена. Исходное состояние берём из того же журнала, что и при продолжении на телефоне.
import { clinicLife, doctorPoint } from '../../src/state/clinicLife';
import { BOTS, play } from '../sim/bots';
import { replay, advance, CURRENT_ADDRESS_RULES, type Logged } from '../../src/engine/shift';
import { fitOf } from '../../src/ui/map/scale';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SAVE_V, shiftContext } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';
import { T } from '../../src/i18n';

const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/clinic');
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
  const by = (name: string) => page.getByTestId(name);
  const tap = (name: string) => by(name).click();
  const shot = async (name: string) => {
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  const setup = 'shift.week-3', seed = 3;
  const ctx = { ...shiftContext(setup), incidents: false, legacyCalls: true };
  const { log } = play(ctx, seed, BOTS.rules);
  const pass = log.findIndex(l => l.cmd.c === 'pass');
  assert(pass > 0);
  const open = async (t: number, history: Logged[], less = false) => {
    const raw = JSON.stringify({ v: SAVE_V, seed, setup, t, log: history, addressRules: CURRENT_ADDRESS_RULES, flow: 2 });
    await page.evaluate(({ current, settings, data, lessMotion }) => {
      localStorage.setItem(current, data);
      localStorage.setItem(settings, JSON.stringify({ sound: false, lessMotion, textSize: 1 }));
    }, { current: KEYS.current, settings: KEYS.settings, data: raw, lessMotion: less });
    await page.reload();
    await tap('title-resume');
  };
  const click = async (x: number, y: number) => {
    const box = (await by('map-view').boundingBox())!;
    const fit = fitOf(ctx.map, box.width, box.height);
    await page.mouse.click(box.x + box.width / 2 + (x - ctx.map.width / 2) * fit,
      box.y + box.height / 2 + (y - ctx.map.height / 2) * fit);
  };
  const before = !!process.env.E2E_BEFORE;
  // По журналу первого разговора всё ещё можно уточнить вопрос.
  const first = log.findIndex(l => l.cmd.c === 'ask' && l.cmd.q === 'q.conscious');
  const second = log.findIndex(l => l.cmd.c === 'form' && l.cmd.form === 'emergency');
  assert(first > 0 && second > first);
  await open(log[first].t, log.slice(0, first));
  await tap('call-form-urgent');
  await by('call-pass').waitFor();
  await shot('question');
  if (!before) {
    await tap('call-more');
    await by('questions').waitFor();
  }
  await open(log[second].t, log.slice(0, second));
  await tap('call-form-urgent');
  await by('call-pass').waitFor();
  await shot('risk');
  if (!before) {
    await tap('call-pass');
    await page.getByText(T.crews.passWarning).waitFor();
    await shot('warning');
    await page.getByText(T.common.cancel, { exact: true }).last().click();
    await tap('call-more');
    await tap('call-form-emergency');
    await by('call-crews').waitFor();
    assert.equal(await by('call-pass').count(), 0);
  }
  await open(log[pass].t, log.slice(0, pass));
  await tap('call-pass');
  await by('map-view').waitFor();
  await page.waitForTimeout(5500);
  await shot('transfer');
  if (!before) {
    const node = ctx.city.clinics[0].node;
    await click(ctx.map.nodes.x[node], ctx.map.nodes.y[node]);
    await by('clinic-panel').waitFor();
    assert((await by('clinic-panel').innerText()).includes(ctx.city.clinics[0].name));
    await shot('clinic');
    await tap('clinic-close');
  }
  // Тот же журнал и время. При «Меньше движения» врач по передаче остаётся на пути.
  const s = replay(ctx, seed, log.slice(0, pass + 1));
  const v = clinicLife(ctx, s).find(d => d.call)!;
  const at = 6431000; // между решениями, на пути к первому вызову
  const history = log.filter(l => l.t <= at);
  const loaded = replay(ctx, seed, history);
  advance(ctx, loaded, at - loaded.t);
  assert.equal(loaded.t, at);
  const p = doctorPoint(ctx.map, v, at, true)!;
  for (const less of [false, true]) {
    await open(at, history, less);
    await by('map-view').waitFor();
    await page.waitForTimeout(4300);
    await shot(less ? 'reduced' : 'going');
    if (before) continue;
    await tap('clinic-list');
    assert((await by('clinic-panel').innerText()).includes(T.visits.action(1, T.visits.phase.going)));
    await shot('list');
    await tap('clinic-close');
    await click(...p);
    await by('clinic-panel').waitFor();
    assert((await by('clinic-panel').innerText()).includes(T.visits.phase.going));
    await tap('clinic-close');
  }
  if (!before) {
    const t = 1305000;
    const bg = log.filter(l => l.t <= t);
    await open(t, bg, true);
    await by('map-view').waitFor();
    await page.waitForTimeout(4300);
    await shot('houses');
    const visit = clinicLife(ctx, s).find(d => d.id === 'bg.12.1' && d.arrive < t && d.leave > t)!;
    await click(...doctorPoint(ctx.map, visit, t, true)!);
    await by('clinic-panel').waitFor();
    assert((await by('clinic-panel').innerText()).includes(T.visits.background));
    await shot('direct');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
