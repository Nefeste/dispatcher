import { advance, apply, crewOptions, newShift, nextEvent, type Command, type Logged } from '../../src/engine/shift';
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SAVE_V, shiftContext, runSlot } from '../../src/state/session';
import { frameCamera, previewForDesk } from '../../src/state/dispatchView';
import { crewNo } from '../../src/state/callView';
import { crewPoint } from '../../src/state/crewView';
import { slots } from '../../src/scenes/pult/slots';
import { fitOf } from '../../src/ui/map/scale';
import { KEYS } from '../../src/state/storage';

// Тот же разговор до назначения. Снимок предыдущей версии воспроизводится с flow 5.
const before = !!process.env.E2E_BEFORE;
function waiting(setup: string, seed: number) {
  const ctx = { ...shiftContext(setup), legacyCalls: before };
  const s = newShift(ctx, seed);
  const log: Logged[] = [];
  const run = (cmd: Command) => {
    log.push({ t: s.t, cmd });
    assert.equal(apply(ctx, s, cmd), null);
  };
  advance(ctx, s, nextEvent(ctx, s));
  run({ c: 'answer' });
  const call = s.open!;
  const c = s.calls.find(v => v.id === call)!;
  if (c.addressPending) run({ c: 'ask', q: 'q.address' });
  run({ c: 'form', form: 'emergency' });
  run({ c: 'hold', call });
  return { data: JSON.stringify({ v: SAVE_V, seed, setup, flow: before ? 5 : 6, t: s.t, log }),
    count: crewOptions(ctx, s, call).length,
    position: (car: number, width: number, height: number) => {
      const first = crewOptions(ctx, s, call)[0].crew;
      const view = previewForDesk()(ctx, s, call, first)!;
      const cam = frameCamera(view.frame, width, height, fitOf(ctx.map, width, height), ctx.map);
      const i = s.crews.findIndex(c => crewNo(c.id) === car);
      const [x, y] = crewPoint(ctx, s, i), [dx, dy] = slots(s.crews)[i];
      return { x: x * cam.z + cam.x + dx, y: y * cam.z + cam.y + dy };
    } };
}
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/assignment');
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
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
  const by = (id: string) => page.getByTestId(id);
  const tap = (id: string) => by(id).click();
  const shot = async (name: string) => {
    // Панель React может появиться раньше отрисовки Skia после изменения высоты карты.
    await page.evaluate(async () => {
      for (let i = 0; i < 8; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    });
    await page.screenshot({ path: join(out, name + '.png') });
    console.log(name);
  };
  await page.goto('http://localhost:' + server.port);
  const cases = [
    { setup: 'shift.week-1', seed: 2, width: 375, height: 745, textSize: 0, name: 'route' },
    { setup: 'shift.week-1', seed: 2, width: 360, height: 640, textSize: 2, name: 'large' },
    { setup: 'shift.second-1', seed: 7, width: 412, height: 915, textSize: 0, name: 'winter' },
  ];
  for (const { setup, seed, width, height, textSize, name } of cases) {
    const { data, count, position } = waiting(setup, seed);
    await page.setViewportSize({ width, height });
    await page.evaluate(({ key, data, settings, textSize }) => {
      localStorage.clear();
      localStorage.setItem(key, data);
      localStorage.setItem(settings, JSON.stringify({ lessMotion: true, sound: false, textSize }));
    }, { key: runSlot(setup), data, settings: KEYS.settings, textSize });
    await page.reload();
    await tap('title-resume');
    await tap('pult-waiting-0');
    await by('crews-0').waitFor();
    if (before) { await shot(name); continue; }
    assert.match(await by('crews-0').innerText(), /Отправить бригаду/);
    assert.ok(await by('map-osm').isVisible());
    for (const id of ['pult-phone', 'pult-radio', 'map-back']) {
      await by(id).click({ trial: true });
      assert.ok(await by(id).evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 &&
          el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), id);
    }
    for (const el of await by('crews').getByRole('button').all()) {
      assert.ok(await el.evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1));
    }
    await shot(name);
    if (name === 'route') {
      // На этой карте № 4 и № 5 делят один узел. Нажимаем на левую машину.
      const map = by('map-view');
      const box = (await map.boundingBox())!;
      await map.click({ position: position(4, box.width, box.height) });
      await by('crews-0').filter({ hasText: 'Отправить бригаду 04' }).waitFor();
      await tap('crews-all');
      await by('crews-' + (count - 1)).waitFor();
      await tap('crews-close');
      await tap('pult-waiting-0');
    }
    if (name === 'large') {
      await tap('crews-dial');
      await by('call').waitFor();
    } else {
      await tap('crews-0');
      await by('crews').waitFor({ state: 'hidden' });
      assert.equal(await by('pult-waiting-0').count(), 0);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
