// Разбор, недельный график и подтверждение сброса на узком экране с системными отступами.
import { strict as assert } from 'node:assert';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import type { WeekLog } from '../../src/state/weekLog';
import { KEYS } from '../../src/state/storage';
import { weekStorage } from './weekStorage';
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
  const week = weekStorage()[6];
  const log: WeekLog = JSON.parse(week[KEYS.week]);
  const peak = Math.max(...log.shifts.map(s => s.emergency));
  assert(peak > 0);
  for (const [width, height, textSize, top, bottom] of [[375, 745, 0, 0, 0], [320, 568, 2, 28, 48], [360, 640, 1, 32, 56]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => errors.push(e.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top, bottom } });
    const by = (id: string) => page.getByTestId(id);
    const tap = (id: string) => by(id).click();
    const fits = async (id: string) => {
      const clipped = await by(id).evaluate(root => [root, ...root.querySelectorAll('*')].filter(
        el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.textContent?.slice(0, 50)));
      assert.deepEqual(clipped, [], id);
    };
    const inside = async (id: string) => {
      const b = (await by(id).boundingBox())!;
      assert(b.y >= top - 1 && b.y + b.height <= height - bottom + 1, id);
      return b;
    };
    const shot = async (name: string) => {
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const img of document.images) await img.decode();
        for (let n = 0; n < 8; n++) await new Promise<void>(done => requestAnimationFrame(() => done()));
      });
      await page.screenshot({ path: join(out, name + '-' + width + '.png') });
      console.log(name, width);
    };
    await page.goto(origin);
    const load = async (rows: Record<string, string>) => {
      await page.evaluate(values => {
        localStorage.clear();
        for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
      }, { ...rows, [KEYS.settings]: JSON.stringify({ textSize, lessMotion: true, sound: false }) });
      await page.reload();
    };
    await load(data);
    await tap('title-resume');
    await tap('next-choice');
    await tap('review-row-1');
    await by('call-review-truth').waitFor();
    await shot('call');
    await fits('call-review-scroll');
    const y = async (name: string) => (await by('call-review-' + name).boundingBox())!.y;
    assert(await y('known') < await y('truth') && await y('truth') < await y('talk'));
    assert.match(await by('call-review-known').innerText(), /По словам звонящего/);
    assert.match(await by('call-review-truth').innerText(), /По состоянию/);
    await inside('call-review-back');
    await by('call-review-talk').scrollIntoViewIfNeeded();
    await shot('talk');
    await tap('call-review-back');
    await load(week);
    await tap('title-start');
    await tap('week-end-open');
    await by('week-end-total').waitFor();
    await shot('week');
    await fits('week-end-scroll');
    await inside('week-end-back');
    await inside('week-end-snapshot');
    for (const [i, row] of log.shifts.entries()) {
      const n = i + 1;
      const rail = (await by('week-chart-' + n).boundingBox())!;
      if (!row.emergency) {
        assert.equal(await by('week-bar-' + n).count(), 0);
        continue;
      }
      const bar = (await by('week-bar-' + n).boundingBox())!;
      const good = (await by('week-ok-' + n).boundingBox())!;
      assert(Math.abs(bar.height - rail.height * row.emergency / peak) < 1);
      assert(Math.abs(good.height - rail.height * row.inNorm / peak) < 1);
    }
    const saved = () => page.evaluate(keys => keys.map(k => localStorage.getItem(k)), [KEYS.week, KEYS.station, KEYS.progress]);
    const before = await saved();
    await by('week-end-again').scrollIntoViewIfNeeded();
    await shot('fund');
    await tap('week-end-again');
    await page.getByText('Начать заново', { exact: true }).waitFor();
    await shot('dialog');
    await fits('dialog');
    await inside('dialog');
    const confirm = await inside('dialog-action-0');
    const cancel = await inside('dialog-cancel');
    assert(confirm.height >= 48 && cancel.height >= 48 && cancel.y >= confirm.y + confirm.height);
    await by('dialog-scroll').evaluate(el => { el.scrollTop = el.scrollHeight; });
    const kept = await inside('dialog-kept');
    assert(kept.y + kept.height <= confirm.y + 1);
    assert.deepEqual(await inside('dialog-cancel'), cancel);
    await tap('dialog-cancel');
    await by('dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await saved(), before);
    await tap('week-end-again');
    await by('dialog').waitFor();
    await page.mouse.click(5, height / 2);
    await by('dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await saved(), before);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.stop(true);
}
