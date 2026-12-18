// Вспомогательные экраны, переходы и настройки на телефонах с разными системными отступами.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { town } from '../../src/map/districts';

const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/support');
const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
mkdirSync(out, { recursive: true });
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const origin = 'http://127.0.0.1:' + server.port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  for (const [width, height, top, bottom, textSize] of [[375,745,0,0,0], [360,640,32,48,2], [320,568,24,48,2]]) {
    const page = await browser.newPage({ viewport: { width, height }, storageState: { cookies: [], origins: [
      { origin, localStorage: [{ name: KEYS.settings, value: JSON.stringify({ lessMotion: true, textSize }) }] },
    ] } });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
    const errors: string[] = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    const by = (id: string) => page.getByTestId(id);
    const tap = (id: string) => by(id).click();
    const check = async (scroll: string, back: string) => {
      const box = (await by(back).boundingBox())!;
      assert(box.height >= 48 && box.y + box.height <= height - bottom - 12, back);
      const clipped = await by(scroll).evaluate(node => Array.from(node.querySelectorAll('*'))
        .filter(el => el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0)
        .map(el => el.textContent?.slice(0, 40)));
      assert.deepEqual(clipped, [], scroll);
    };
    const shot = async (name: string, id: string) => {
      await by(id).waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const img of document.images) await img.decode();
        for (let i = 0; i < 6; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
      });
      await page.screenshot({ path: join(out, name + '-' + width + '.png') });
      console.log(name, width);
    };
    await page.goto(origin + '/?campaign=locked');
    await tap('title-settings');
    await shot('settings', 'settings-back');
    await check('settings', 'settings-back');
    for (const value of [2, 0, 1, textSize]) {
      await tap('settings-size-' + value);
      for (const i of [0, 1, 2]) {
        assert.equal(await by('settings-size-' + i).getAttribute('aria-checked'), String(value === i));
      }
      await page.waitForFunction(([key, n]) => JSON.parse(localStorage.getItem(key) ?? '{}').textSize === Number(n),
        [KEYS.settings, String(value)]);
    }
    await page.reload();
    await tap('title-settings');
    assert.equal(await by('settings-size-' + textSize).getAttribute('aria-checked'), 'true');
    await tap('settings-back');
    await tap('title-about');
    await shot('about', 'about-back');
    await check('about-scroll', 'about-back');
    await by('about-town').scrollIntoViewIfNeeded();
    const offset = await by('about-scroll').evaluate(el => el.scrollTop);
    await tap('about-town');
    await by('town-close').waitFor();
    const first = town.districts[0].id;
    const last = town.districts.at(-1)!.id;
    for (const [id, expanded] of [[first, false], [last, true]] as const) {
      await tap('district-toggle-' + id);
      assert.equal(await by('district-toggle-' + id).getAttribute('aria-expanded'), String(expanded));
      assert.equal(await by('district-land-' + id).count(), Number(expanded));
    }
    await check('town-scroll', 'town-close');
    await tap('town-close');
    await by('town').waitFor({ state: 'hidden' });
    assert.equal(await by('about-scroll').evaluate(el => el.scrollTop), offset);
    await tap('about-report');
    await by('report-what').fill('Карта погасла после третьего вызова');
    await shot('report', 'report-back');
    await check('report', 'report-back');
    await by('report-what').fill('я'.repeat(601));
    assert.equal((await by('report-what').inputValue()).length, 600);
    assert.equal(await by('report-length').innerText(), '600 / 600');
    await tap('report-back');
    await tap('about-back');
    await tap('title-start');
    await tap('town-open');
    await shot('town', 'town-close');
    await tap('town-close');
    await tap('week-second-purchase');
    await shot('purchase', 'purchase-condition');
    const cover = (await by('purchase-cover').boundingBox())!;
    assert(Math.abs(cover.width / 3.6 - cover.height) < 1);
    assert.equal(await by('purchase-buy').count(), 0);
    await check('purchase-scroll', 'purchase-back');
    await tap('purchase-back');
    await tap('week-back');
    await tap('title-bench');
    await shot('bench', 'bench-back');
    await check('bench-scroll', 'bench-back');
    await tap('bench-district-avtozavod');
    assert.equal(await by('bench-district-avtozavod').getAttribute('aria-checked'), 'true');
    await tap('bench-back');
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
