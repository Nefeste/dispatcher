// Снимки для RuStore и сайта. Из корня после npm run export:web — bun tools/store/shots.ts.
// Готовим сохранения движком. Игровые окна, текст и карта рисуются самой веб-сборкой.
import { strict as assert } from 'node:assert';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { chromium, type Page } from 'playwright';
import { advance, apply, type Command, type Logged, newShift, nextEvent } from '../../src/engine/shift';
import { runSlot, SAVE_V, shiftContext } from '../../src/state/session';
import { KEYS } from '../../src/state/storage';
import { weekStorage } from '../e2e/weekStorage';
import { BOTS, play } from '../sim/bots';
import { SHOTS } from './gallery';

export function recording(setup: string, seed: number, scene: 'call' | 'waiting' | 'end' | 'desk') {
  const ctx = shiftContext(setup);
  const encode = (t: number, log: Logged[]) => ({
    [runSlot(setup)]: JSON.stringify({ v: SAVE_V, flow: 6, seed, setup, t, log }),
  });
  if (scene === 'end') {
    const { s, log } = play(ctx, seed, { ...BOTS.rules, questions: ['q.breathing', 'q.age'] });
    assert.ok(log.at(-1)!.t < s.t);
    return encode(s.t - 1, log);
  }
  const s = newShift(ctx, seed);
  const log: Logged[] = [];
  const act = (cmd: Command) => {
    log.push({ t: s.t, cmd });
    assert.equal(apply(ctx, s, cmd), null);
  };
  if (scene !== 'desk') {
    advance(ctx, s, nextEvent(ctx, s));
    act({ c: 'answer' });
    if (scene === 'waiting') {
      const call = s.open!;
      if (setup === 'shift.week-1') {
        act({ c: 'ask', q: 'q.breathing' });
        act({ c: 'ask', q: 'q.age' });
      }
      if (s.calls.find(c => c.id === call)!.addressPending) act({ c: 'ask', q: 'q.address' });
      act({ c: 'form', form: 'emergency' });
      act({ c: 'hold', call });
    }
  }
  return encode(s.t, log);
}

type Shot = typeof SHOTS[number];
export type Film = (page: Page, name: Shot, next: () => Promise<void>) => Promise<void>;

export async function shoot(film?: Film) {
  const root = resolve(import.meta.dir, '../..');
  const dist = join(root, 'dist-web');
  const out = join(root, 'store/screenshots/ru');
  // При замене JPEG Metro иногда оставляет в JS старый адрес, хотя в assets уже новый файл.
  const scripts = join(dist, '_expo/static/js/web');
  const entry = readdirSync(scripts).find(name => /^index-.*[.]js$/.test(name));
  assert.ok(entry, 'Сначала выполните npm run export:web -- --clear');
  const code = readFileSync(join(scripts, entry), 'utf8');
  for (const { file } of Object.values(JSON.parse(readFileSync(join(root, 'assets/scenes/callers.json'), 'utf8')).callers) as { file: string }[]) {
    const hash = createHash('md5').update(readFileSync(join(root, file))).digest('hex');
    const path = file.replace('.jpg', '.' + hash + '.jpg');
    assert.ok(code.includes(path) && existsSync(join(dist, 'assets', path)), file + ' — обновите сборку через npm run export:web -- --clear');
  }
  const temp = mkdtempSync(join(tmpdir(), 'dispatcher-shots-'));
  const errors: string[] = [];
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, async fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/favicon.ico') return new Response(null, { status: 204 });
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(dist + sep)) return new Response(null, { status: 404 });
    return new Response(Bun.file(file));
  } });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 432, height: 768 }, deviceScaleFactor: film ? 1.5 : 2.5 });
    page.setDefaultTimeout(90000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    const by = (id: string) => page.getByTestId(id);
    const tap = (id: string) => by(id).click();
    const settle = async () => page.evaluate(async () => {
      await document.fonts.ready;
      for (let i = 0; i < 12; i++) await new Promise<void>(done => requestAnimationFrame(() => done()));
    });
    const snap = async (name: Shot, ready: string, next = async () => {}) => {
      await by(ready).waitFor();
      await settle();
      if (film) {
        await film(page, name, async () => { await next(); await settle(); });
        return;
      }
      const png = await page.screenshot({ path: join(temp, name + '.png') });
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1920]);
      assert.ok(png.length < 5 * 1024 * 1024);
      console.log(name, png.length);
      await next();
    };
    const load = async (data: Record<string, string>, action = 'title-resume') => {
      await page.evaluate(rows => {
        localStorage.clear();
        for (const [k, v] of Object.entries(rows)) localStorage.setItem(k, v);
      }, { ...data, [KEYS.settings]: JSON.stringify({ lessMotion: true, sound: false }) });
      await page.reload();
      await tap(action);
    };
    await page.goto('http://127.0.0.1:' + server.port);
    await by('title-start').waitFor();
    await load(recording('shift.week-1', 2, 'call'));
    await snap('01-call', 'call-notes', async () => {
      await tap('call-q-q.breathing');
      await tap('call-tab-who');
      await tap('call-q-q.age');
      await tap('call-form-emergency');
      await by('call-crew-0').waitFor();
    });
    await snap('02-crews', 'call-crew-0');
    await load(recording('shift.week-1', 2, 'waiting'));
    await tap('pult-waiting-0');
    await by('map-osm').waitFor();
    await snap('03-map', 'crews-0', async () => {
      await tap('crews-all');
      await by('crews-1').waitFor();
    });
    await load(recording('shift.second-1', 7, 'waiting'));
    await tap('pult-waiting-0');
    await by('map-osm').waitFor();
    await snap('09-winter', 'crews-0');
    await load(recording('shift.second-2', 89, 'desk'));
    await by('map-osm').waitFor();
    await snap('08-desk', 'shift-conditions');
    await load(recording('shift.week-1', 2, 'end'));
    await tap('next-choice');
    await snap('04-report', 'end-emergency', async () => { await tap('review-row-1'); await by('call-review-address').waitFor(); });
    await snap('05-call-review', 'call-review-address');
    await tap('call-review-back');
    await tap('end-home');
    await snap('06-station', 'station-next', async () => { await tap('station-shop'); await by('station-close').waitFor(); });
    const complete = weekStorage()[6];
    await load(complete, 'title-start');
    await tap('week-end-open');
    await snap('07-week', 'week-end-total');
    await load(complete, 'title-start');
    await by('free-go').scrollIntoViewIfNeeded();
    await tap('free-district');
    await tap('free-weather');
    await snap('10-free', 'free-go', async () => { await tap('free-general-less'); });
    assert.deepEqual(errors, []);
    if (film) return;
    mkdirSync(out, { recursive: true });
    for (const name of SHOTS) assert.ok(existsSync(join(temp, name + '.png')), name);
    for (const name of SHOTS) copyFileSync(join(temp, name + '.png'), join(out, name + '.png'));
  } finally {
    rmSync(temp, { recursive: true, force: true });
    await browser.close();
    server.stop(true);
  }
}

if (import.meta.main) await shoot();
