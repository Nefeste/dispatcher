// Одни и те же команды до вопроса бригады. Проверяем также сохранённый ответ и загрузку без движения.
import { strict as assert } from 'node:assert';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { runSlot, SAVE_V, shiftContext } from '../../src/state/session';
import { BOTS, play } from '../sim/bots';

const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/radio');
mkdirSync(out, { recursive: true });
function until(setup: string, seed: number, action: 'hospital' | 'second') {
  const { log } = play(shiftContext(setup), seed, BOTS.rules);
  const i = log.findIndex(l => l.cmd.c === action);
  assert(i >= 0);
  return { [runSlot(setup)]: JSON.stringify({ v: SAVE_V, setup, seed, flow: 6, t: log[i].t, log: log.slice(0, i) }) };
}
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const errors: string[] = [];
  const origin = 'http://127.0.0.1:' + server.port;
  const page = await browser.newPage({ viewport: { width: 375, height: 745 } });
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(e.message));
  const by = (id: string) => page.getByTestId(id);
  const tap = (id: string) => by(id).click();
  const fits = async (id: string) => {
    const r = await by(id).boundingBox();
    const size = page.viewportSize()!;
    assert(r && r.x >= -1 && r.y >= -1 && r.x + r.width <= size.width + 1 && r.y + r.height <= size.height + 1, id);
    const clipped = await by(id).evaluate(node => [node, ...node.querySelectorAll('*')]
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent?.slice(0, 32)));
    assert.deepEqual(clipped, [], id);
  };
  const shot = async (name: string) => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      for (const img of document.images) await img.decode();
      for (let i = 0; i < 8; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
    });
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto(origin);
  const load = async (rows: Record<string, string>, textSize: number, hold = false) => {
    await page.evaluate(values => {
      localStorage.clear();
      for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    }, { ...rows, [KEYS.settings]: JSON.stringify({ lessMotion: true, sound: false, textSize }) });
    await page.goto(origin + (hold ? '/?loading=hold' : '/'));
    if (hold) {
      await tap('title-start');
      await tap('week-1');
      await by('loading-percent').filter({ hasText: '100' }).waitFor();
    } else await tap('title-resume');
  };
  const cases = [
    ['report', 'report', until('shift.week-4', 2, 'hospital'), 'report-h-0', 'hospital'],
    ['door', 'snag-door', { [KEYS.current]: readFileSync(join(import.meta.dir, 'door.json'), 'utf8') }, 'snag-wait', 'snag'],
    ['winter', 'report', until('shift.second-1', 2, 'hospital'), 'report-h-0', 'hospital'],
    ['resus', 'ask', until('shift.week-7', 13, 'second'), 'ask-own', 'second'],
  ] as const;
  for (const [width, height, textSize] of [[375, 745, 0], [360, 640, 2]]) {
    await page.setViewportSize({ width, height });
    await load({}, textSize, true);
    await shot('loading-' + width);
    await fits('loading-progress');
    assert.equal(await by('loading-progress').getAttribute('aria-valuenow'), '100');
    assert.equal(await by('loading-step').count(), 0);
    await tap('loading');
    await by('insert').waitFor();
    for (const [name, id, data, button, cmd] of cases) {
      await load(data, textSize);
      await by(id).waitFor();
      await shot(name + '-' + width);
      await fits(id);
      const list = by('radio-list');
      const region = await list.boundingBox();
      assert(region && region.height >= (id === 'report' ? 96 : 48), name);
      if (id === 'snag-door') assert((await by(button).boundingBox())!.height >= 48);
      const deadline = await by('radio-deadline').boundingBox();
      assert(deadline);
      if (id === 'report') {
        assert.match(await by(button).getAttribute('aria-label') ?? '', /Предлагает бригада/);
        assert.match(await by(button).innerText(), /мин/);
      }
      await list.evaluate(el => { el.scrollTop = el.scrollHeight; });
      assert.deepEqual(await by('radio-deadline').boundingBox(), deadline);
      await tap(button);
      await page.waitForFunction(([slot, action]) => JSON.parse(localStorage.getItem(slot) ?? '{}').log?.at(-1)?.cmd.c === action, [Object.keys(data)[0], cmd]);
    }
  }
  // Запуск сохранённой зимней смены с тем же индикатором, что у новой смены.
  await page.evaluate(() => localStorage.clear());
  const winter = cases[2][2];
  await page.evaluate(rows => {
    for (const [k, v] of Object.entries(rows)) localStorage.setItem(k, v);
  }, { ...winter, [KEYS.settings]: JSON.stringify({ lessMotion: true, sound: false, textSize: 2 }) });
  await page.goto(origin + '/?loading=hold');
  await tap('title-resume');
  await by('loading-percent').filter({ hasText: '100' }).waitFor();
  await shot('loading-winter');
  await fits('loading-progress');
  assert.match(await by('loading-shift').innerText(), /Автозаводский/);
  await tap('loading');
  await by('report').waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
