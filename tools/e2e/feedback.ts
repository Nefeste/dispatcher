// Отклик кнопки и переключателя. Нативные сигналы проверяются отдельно.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { KEYS } from '../../src/state/storage';

const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/feedback');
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
  for (const lessMotion of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 375, height: 745 }, storageState: { cookies: [], origins: [
      { origin, localStorage: [{ name: KEYS.settings, value: JSON.stringify({ lessMotion, sound: true, haptics: false }) }] },
    ] } });
    page.setDefaultTimeout(60000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    const by = (id: string) => page.getByTestId(id);
    const sound = by('settings-sound');
    const vibration = by('settings-haptics');
    const shot = async (name: string) => page.screenshot({ path: join(out, (lessMotion ? 'still-' : '') + name + '.png') });
    await page.goto(origin);
    await by('title-settings').click();
    await sound.scrollIntoViewIfNeeded();
    await page.evaluate(async () => {
      await document.fonts.ready;
      for (const img of document.images) await img.decode();
    });
    await by('settings').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(600);
    const knob = sound.getByTestId('switch-knob');
    const x = () => knob.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m41);
    const press = () => sound.evaluate(el => new DOMMatrix(getComputedStyle(el.firstElementChild!).transform).m42);
    assert.equal(await x(), 22);
    assert.equal(await vibration.getAttribute('aria-checked'), 'false');
    await shot('ready');
    const music = by('settings-music');
    assert.equal(await music.getAttribute('aria-checked'), 'true');
    assert.equal(await by('settings-musicVolume').textContent(), '25%');
    assert.equal(await by('settings-soundVolume').textContent(), '80%');
    await by('settings-musicVolume-up').click();
    await by('settings-soundVolume-down').click();
    await music.click();
    assert.equal(await music.getAttribute('aria-checked'), 'false');
    assert.equal(await sound.getAttribute('aria-checked'), 'true');
    await music.click();
    await by('settings').evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(350);
    const b = (await sound.boundingBox())!;
    const point = [b.x + 60, b.y + b.height / 2] as const;
    await page.mouse.move(...point);
    await page.mouse.down();
    await page.waitForTimeout(250);
    assert.equal(await sound.getAttribute('aria-checked'), 'true');
    assert.equal(await press(), lessMotion ? 0 : 1.5);
    await shot('pressed');
    await page.mouse.move(3, 4);
    await page.mouse.up();
    await page.waitForTimeout(400);
    assert.equal(await press(), 0);
    assert.equal(await sound.getAttribute('aria-checked'), 'true');
    await sound.click();
    await page.waitForTimeout(400);
    assert.equal(await x(), 0);
    assert.equal(await sound.getAttribute('aria-checked'), 'false');
    await shot('off');
    await vibration.click();
    await page.waitForFunction(key => {
      const s = JSON.parse(localStorage.getItem(key) ?? '{}');
      return !s.sound && s.haptics;
    }, KEYS.settings);
    await page.reload();
    await by('title-settings').click();
    await sound.scrollIntoViewIfNeeded();
    assert.equal(await sound.getAttribute('aria-checked'), 'false');
    assert.equal(await vibration.getAttribute('aria-checked'), 'true');
    assert.equal(await music.getAttribute('aria-checked'), 'true');
    assert.equal(await by('settings-musicVolume').textContent(), '30%');
    assert.equal(await by('settings-soundVolume').textContent(), '75%');
    assert.equal(await x(), 0);
    await sound.click();
    await page.waitForTimeout(400);
    assert.equal(await x(), 22);
    assert.deepEqual(errors, []);
    console.log('OK', lessMotion ? 'без движения' : 'с движением');
    await page.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
