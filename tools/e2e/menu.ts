// От меню до станции. После контрольной смены проверяем все четыре предмета и возврат в неделю.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { recording } from '../store/shots';

const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/menu');
mkdirSync(out, { recursive: true });
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch(req) {
  const path = new URL(req.url).pathname;
  if (path === '/favicon.ico') return new Response(null, { status: 204 });
  return new Response(Bun.file(join(dist, path === '/' ? 'index.html' : path)));
} });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const errors: string[] = [];
  const data = recording('shift.week-1', 2, 'end');
  const origin = 'http://127.0.0.1:' + server.port;
  for (const [width, height, textSize] of [[375, 745, 0], [360, 640, 2], [412, 915, 1]]) {
    const settings = { name: KEYS.settings, value: JSON.stringify({ textSize, lessMotion: true, sound: false }) };
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1,
      storageState: { cookies: [], origins: [{ origin, localStorage: [settings] }] } });
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    const by = (id: string) => page.getByTestId(id);
    const shot = async (name: string) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map(img => img.decode()));
        for (let i = 0; i < 6; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
      });
      await page.screenshot({ path: join(out, name + '-' + width + '.png') });
      console.log(name, width);
    };
    const fits = async (id: string) => {
      const rect = await by(id).boundingBox();
      assert(rect && rect.x >= -1 && rect.y >= -1 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1, id);
      const overflow = await by(id).evaluate(p => [p, ...p.querySelectorAll('*')]
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent?.slice(0, 45)));
      assert.deepEqual(overflow, [], id);
    };
    await page.goto(origin);
    await by('title-start').waitFor();
    await shot('title');
    await fits('title-start');
    await fits('title-not-training');
    await by('title-start').click();
    await by('week-1').waitFor();
    await shot('week');
    await fits('week');
    const first = await by('week-1').boundingBox();
    const back = await by('week-back').boundingBox();
    assert(first && back && first.y + 48 <= back.y, 'Первая смена за нижней панелью');
    assert.match(await by('week-progress').innerText(), /0 из 7/);
    const level = await by('week-level').innerText();
    await by('week-level').click();
    await page.waitForFunction(old => document.querySelector<HTMLElement>('[data-testid="week-level"]')?.innerText !== old, level);
    await page.evaluate(rows => {
      localStorage.clear();
      for (const [key, value] of Object.entries(rows)) localStorage.setItem(key, value);
    }, { ...data, [settings.name]: settings.value });
    await page.reload();
    await by('title-resume').click();
    await by('next-choice').click();
    await by('end-home').click();
    await by('station-bag').waitFor();
    await shot('station');
    await fits('station');
    for (const item of ['letter', 'roster', 'ledger', 'bag']) {
      const id = 'station-tag-' + item;
      await fits(id);
      await by(id).click();
      await by('station-panel-' + (item === 'bag' ? 'shop' : item)).waitFor();
      await fits('station-close');
      if (item === 'bag') await shot('shop');
      await by('station-close').click();
    }
    await by('station-week').click();
    await by('week-station').waitFor();
    assert.match(await by('week-progress').innerText(), /1 из 7/);
    assert.equal(await by('week-level').getAttribute('aria-disabled'), 'true');
    const last = await by('week-7').boundingBox();
    const reset = await by('week-reset').boundingBox();
    assert(last && reset && reset.y >= last.y + last.height);
    await by('week-back').click();
    await by('title-week').waitFor();
    await shot('continue');
    await by('title-week').click();
    await by('station-next').waitFor();
    await fits('station-next');
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
