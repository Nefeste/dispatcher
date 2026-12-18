// Контрольные точки одной смены с системными отступами.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Locator } from 'playwright';
import { KEYS } from '../../src/state/storage';
import { recording } from '../store/shots';

const dist = process.env.E2E_DIST ?? join(import.meta.dir, '../../dist-web');
const out = process.env.E2E_OUT ?? join(import.meta.dir, 'out/visual');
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
  const call = recording('shift.week-1', 2, 'call');
  for (const [width, height, textSize, top, bottom] of [[320,568,2,24,48], [375,745,0,0,0], [360,640,1,26,48], [412,915,2,32,50]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(45000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
    page.on('pageerror', e => errors.push(e.message));
    const by = (id: string) => page.getByTestId(id);
    const tap = (id: string) => by(id).click();
    const load = async (state: Record<string, string>) => {
      await page.evaluate(rows => {
        localStorage.clear();
        for (const [k,v] of Object.entries(rows)) localStorage.setItem(k, v);
      }, { ...state, [KEYS.settings]: JSON.stringify({ textSize, lessMotion: true, sound: false }) });
      await page.reload();
      await tap('title-resume');
    };
    const box = async (target: Locator) => {
      const rect = await target.boundingBox();
      assert.ok(rect, String(target));
      return { ...rect, bottom: rect.y + rect.height };
    };
    const action = async (id: string) => {
      const r = await box(by(id));
      assert.ok(r.height >= 48 && r.y >= top && r.bottom <= height - bottom, width + ' ' + id + ' ' + JSON.stringify(r));
      return r;
    };
    const shot = async (name: string, id: string) => {
      await by(id).waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const img of document.images) await img.decode();
        for (let n = 0; n < 6; n++) await new Promise<void>(done => requestAnimationFrame(() => done()));
      });
      const clipped = await by(id).evaluate(node => [node, ...node.querySelectorAll('*')].filter(
        el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2).map(el => el.textContent?.slice(0, 24)));
      await page.screenshot({ path: join(out, name + '-' + width + '.png') });
      assert.deepEqual(clipped, [], width + ' ' + name + ' — текст вышел за границу');
      console.log(name, width);
    };
    await page.goto(origin);
    await load(call);
    await shot('call', 'call');
    const questions = by('questions');
    const first = await box(questions.getByRole('button').first());
    const list = await box(questions);
    assert.ok(first.y >= list.y && first.bottom <= list.bottom + 1, width + ' — первый вопрос с ценой');
    assert.ok(list.bottom <= (await action('call-form-emergency')).y);
    await tap('call-q-q.breathing');
    await tap('call-tab-who');
    await tap('call-q-q.age');
    await tap('call-form-emergency');
    await shot('crews', 'call-crews');
    const crew = await box(by('call-crew-0'));
    assert.ok(crew.bottom <= (await action('call-more')).y + 2, width + ' — первая бригада');
    await load(data);
    await tap('next-choice');
    await shot('end', 'end');
    assert.ok((await box(by('end-emergency'))).bottom <= (await action('end-home')).y, width + ' — итог смены');
    await tap('end-home');
    await by('station-bag').waitFor();
    await shot('station', 'station');
    await action('station-next');
    for (const item of ['roster', 'ledger', 'letter', 'bag']) {
      await tap('station-tag-' + item);
      const panel = 'station-panel-' + (item === 'bag' ? 'shop' : item);
      await shot(item, panel);
      await action('station-close');
      if (item === 'bag') {
        const firstKit = by(panel).getByRole('checkbox').first();
        assert.equal(await firstKit.isChecked(), true);
        await firstKit.click();
        assert.equal(await firstKit.isChecked(), false);
        await firstKit.click();
        assert.equal(await firstKit.isChecked(), true);
        await shot('kits', panel);
      }
      await tap('station-close');
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
