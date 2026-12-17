// Сохранение для витрины за секунду до итога. Проверяем узкий экран и три ступени текста.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { recording } from '../store/shots';

const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/review');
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
  let score: string | null = null;
  for (const [width, height, textSize] of [[375, 745, 0], [360, 640, 2], [412, 915, 1]]) {
    const rows = { ...data, [KEYS.settings]: JSON.stringify({ textSize, lessMotion: true, sound: false }) };
    const localStorage = Object.entries(rows).map(([name, value]) => ({ name, value }));
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1,
      storageState: { cookies: [], origins: [{ origin, localStorage }] } });
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    const by = (id: string) => page.getByTestId(id);
    await page.goto(origin);
    await by('title-resume').click();
    await by('next-choice').click();
    await by('review-metrics').waitFor();
    const result = await by('end-emergency').getAttribute('aria-label');
    assert(result);
    score ??= result;
    assert.equal(result, score);
    await page.evaluate(async () => {
      await document.fonts.ready;
      for (const img of document.images) await img.decode();
    });
    await page.screenshot({ path: join(out, 'summary-' + width + '.png') });
    for (const name of ['review-scroll', 'review-metrics', 'review-main', 'review-row-1']) {
      const overflow = await by(name).evaluate(p => [p, ...p.querySelectorAll('*')]
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent?.slice(0, 40)));
      assert.deepEqual(overflow, [], name);
    }
    await by('review-row-1').scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(out, 'rows-' + width + '.png') });
    await by('review-row-1').click();
    await by('call-review-truth').waitFor();
    await by('call-review-back').click();
    await by('review-main').waitFor();
    assert.equal(await by('end-emergency').getAttribute('aria-label'), score);
    await page.close();
    console.log('OK', width, textSize, score);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
