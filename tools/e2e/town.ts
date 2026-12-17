// Проверка границ полноэкранного Modal. Chromium передаёт CSS env(safe-area-inset-*)
// провайдеру как для основного экрана, так и для портала. На Android отдельно проверяем
// настоящее окно и аппаратную кнопку «Назад» на телефоне.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { town } from '../../src/map/districts';
import { T } from '../../src/i18n';

const out = join(import.meta.dir, 'out/town');
const dist = join(import.meta.dir, '../..', process.env.E2E_DIST ?? 'dist-web');
mkdirSync(out, { recursive: true });
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const origin = 'http://127.0.0.1:' + server.port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [width, height, top, bottom, textSize] of [
    [375, 745, 32, 48, 0], [360, 640, 36, 56, 2], [375, 745, 24, 16, 1], [320, 568, 0, 0, 2],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, storageState: { cookies: [], origins: [
      { origin, localStorage: [{ name: KEYS.settings, value: JSON.stringify({ lessMotion: true, sound: false, textSize }) }] },
    ] } });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
    page.setDefaultTimeout(60000);
    const by = (id: string) => page.getByTestId(id);
    const shot = (name: string) => page.screenshot({ path: join(out, `${width}-${bottom}-${name}.png`) });
    await page.goto(origin);
    await by('title-start').waitFor();
    await page.waitForFunction(() => Array.from(document.images).every(img => img.complete));
    await page.evaluate(() => document.fonts.ready);
    await shot('menu');
    await by('title-start').click();
    await by('town-open').click();
    const close = by('town-close');
    await close.waitFor();
    const content = (await by('town').boundingBox())!;
    assert.equal(content.y, top);
    assert.equal(content.y + content.height, height - bottom);
    const title = (await by('town').getByRole('heading', { name: T.town.name }).boundingBox())!;
    assert.ok(title.y >= top + 24 && title.y + title.height < height - bottom);
    const river = (await by('town-river').boundingBox())!;
    assert.ok(Math.abs(river.height - river.width * 92 / 360) < 1);
    const button = (await close.boundingBox())!;
    assert.ok(button.y + button.height <= height - bottom - 12 && button.height >= 48);
    await close.click({ trial: true });
    await shot('start');
    for (const d of town.districts) assert.ok((await by('district-' + d.id).innerText()).includes(String(d.year)));
    await by('town-scroll').evaluate(el => { el.scrollTop = el.scrollHeight; });
    const attribution = (await by('town-attribution').boundingBox())!;
    assert.ok(attribution.y + attribution.height <= button.y);
    assert.deepEqual(await close.boundingBox(), button);
    await shot('end');
    await close.click();
    await by('town').waitFor({ state: 'hidden' });
    await by('week-back').click();
    await by('title-start').waitFor();
    assert.deepEqual(errors, []);
    console.log({ width, height, top, bottom, textSize, titleY: title.y, buttonBottom: button.y + button.height });
    await page.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
