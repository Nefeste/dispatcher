// Сценарий в браузере (спецификация прототипа, критерий 1): веб-сборка, Chromium без окна, настоящие нажатия.
// Сейчас — первый экран → «Первая неделя» → выбор смены → пульт (карта района, автопауза на звонке) → разговор (вопросы по вкладкам,
// решение, бригада) → видеовставка → вся смена до конца (звонки, ожидание, доклады бригад, выбор больницы) → итог →
// разбор (главная ошибка, вызов: по известному и по правде) → станция (письмо, журнал, табель, укладки, решение) →
// неделя → рабочее место (сцена Three.js) → «Об игре» → «Сообщить об ошибке» → назад; экран сбоя (`?crash=1`);
// к П8 путь растёт до сквозного (§3).
// Снимки — tools/e2e/out/. Ошибка в консоли — провал. По образцу shelter: tools/e2e/browser.ts @ 396daee.
//
//   npm run export:web && NODE_PATH=/opt/node22/lib/node_modules bun tools/e2e/browser.ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { advance, apply, type Command, crewOptions, CURRENT_ADDRESS_RULES, type Logged, newShift, nextEvent, shiftCtx } from '../../src/engine/shift';
import { recordedSetup } from '../../src/engine/schedule';
import { pultView } from '../../src/state/pultView';
import { T } from '../../src/i18n';
import { waiting as waitingCall } from './waiting';
import { SAVE_V, runSlot } from '../../src/state/session';
import { FREE, freeId } from '../../src/state/free';
import { KEYS } from '../../src/state/storage';
import { weekStorage } from './weekStorage';
import { weekShifts } from '../../src/state/week';
import { BOTS, botMove } from '../sim/bots';
import { loadMap } from '../../src/map/load';
import { fitOf } from '../../src/ui/map/scale';

const ROOT = join(import.meta.dir, '../..');
const DIST = join(ROOT, process.env.E2E_DIST ?? 'dist-web');
// E2E_OUT, E2E_VIEW — другая папка и окно: снимки магазина 9 : 16 (`E2E_VIEW=432x768x2.5` → 1080 × 1920, tools/store/shots.ts)
const OUT = process.env.E2E_OUT ?? join(import.meta.dir, 'out');
const [VW, VH, VS] = (process.env.E2E_VIEW ?? '412x915x2').split('x').map(Number);
mkdirSync(OUT, { recursive: true });

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 0,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const file = Bun.file(join(DIST, path === '/' ? 'index.html' : path));
    return (await file.exists()) ? new Response(file) : new Response(Bun.file(join(DIST, 'index.html')));
  },
});

const origin = `http://127.0.0.1:${server.port}`;
// Заполняем хранилище до первого запроса. Лишний reload после goto прерывал загрузку CanvasKit.
function savedState(rows: Record<string, string>) {
  const localStorage = Object.entries(rows).map(([name, value]) => ({ name, value }));
  return { cookies: [], origins: [{ origin, localStorage }] };
}

const WEEK = weekStorage();
const SECOND = weekStorage('week.second', WEEK[6]);

const errors: string[] = [];
let shot = 0;
let checks = 0;
/** Текст кнопок — внутри кнопки (игра владельца 22.11.2026: «В поликлинику» не помещалось): у каждой видимой кнопки
 *  ни одна строка текста не выходит за её края. Проверяется на каждом снимке. */
async function buttonsFit(p: Page, name: string): Promise<void> {
  const out = await p.evaluate(() => {
    const bad: string[] = [];
    for (const b of Array.from(document.querySelectorAll<HTMLElement>('[role="button"]'))) {
      const r = b.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(b).visibility === 'hidden') continue;
      const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        if (t.left < r.left - 1 || t.right > r.right + 1) bad.push(`«${n.textContent.trim().slice(0, 40)}»: текст ${Math.round(t.width)} px, кнопка ${Math.round(r.width)} px`);
      }
    }
    return bad;
  });
  if (out.length) throw new Error(`${name}: текст не помещается в кнопку\n${out.join('\n')}`);
  checks++;
}
const snap = async (p: Page, name: string) => {
  // экран проявляется, части встают по очереди, числа итога досчитывают (src/ui/anim.tsx): снимок — когда всё встало
  console.log('Снимок', name);
  await p.waitForTimeout(1100);
  await buttonsFit(p, name);
  return p.screenshot({ path: join(OUT, `${String(++shot).padStart(2, '0')}-${name}.png`) });
};
const see = async (p: Page, id: string, text?: string) => {
  const el = p.getByTestId(id);
  // В новом окне при продолжении надо загрузить карту и воспроизвести команды до появления рации.
  await el.waitFor({ state: 'visible', timeout: id === 'insert' || id === 'snag-door' || id === 'pult-radio' ? 65000 : 15000 });
  if (text !== undefined) {
    const got = (await el.innerText()).replace(/\s+/g, ' ');
    if (!got.includes(text)) throw new Error(`${id}: ждали «${text}», на экране «${got}»`);
  }
  checks++;
};

// На компактной карточке проверяем и саму подсказку, и полную фразу для диктора.
const seeHint = async (page: Page, full: string, brief: string) => {
  await see(page, 'hint');
  const hint = page.getByTestId('hint');
  if ((await hint.innerText()).replace(/\s+/g, ' ').includes(full)) return;
  if (!(await hint.innerText()).includes(brief) || !(await hint.getAttribute('aria-label'))?.includes(full)) {
    throw new Error(`Не нашли подсказку «${full}» или её краткую форму «${brief}»`);
  }
};

// При уменьшении движения кадр исчезает сам через 1,5 с. Наблюдаем до нажатия,
// чтобы даже на медленном рендере проверить именно кадр и автоматический переход к вводу.
async function winterIntro(p: Page) {
  const frame = await p.evaluateHandle(() => {
    const result = { still: false, video: false };
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-testid="insert-still"]')) result.still = true;
      if (document.querySelector('[data-testid="insert-video"]')) result.video = true;
      if (document.querySelector('[data-testid="intro-go"]')) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return result;
  });
  await p.getByTestId('week-second-1').click();
  await p.getByTestId('intro-go').waitFor({ state: 'visible', timeout: 65000 });
  const { still, video } = await frame.jsonValue();
  await frame.dispose();
  if (!still || video) throw new Error('Вместо короткого кадра при уменьшении движения показан другой экран');
  checks++;
}

async function controls(p: Page) {
  return new Set(await p.locator('[data-testid]:visible').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-testid'))));
}

// Короткая смена без снимков. Все звонки обслуживаются, иначе смена не закроется.
async function finishShortShift(p: Page): Promise<void> {
  const by = (id: string) => p.getByTestId(id).first();
  const visible = (id: string) => by(id).isVisible();
  const tap = (id: string) => by(id).click({ timeout: 5000 }).catch(() => {});
  // Программная отрисовка карты в Chromium замедляет нажатия. Проверяем продвижение смены.
  const deadline = Date.now() + 600_000;
  let lastStep = Date.now();
  let previous = '';
  while (Date.now() < deadline) {
    const shown = await controls(p);
    if (shown.has('end')) break;
    const step = await p.evaluate(key => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '{}');
      return [saved.log?.length, saved.t].join('/');
    }, KEYS.continuation);
    if (step !== previous) {
      previous = step;
      lastStep = Date.now();
    } else if (Date.now() - lastStep > 90_000) break;
    if (shown.has('insert')) await tap('insert');
    else if (shown.has('dispatch-work')) await tap('dispatch-work');
    else if (shown.has('dispatch-check')) await tap('dispatch-check');
    else if (shown.has('dispatch-link')) await tap('dispatch-link');
    else if (shown.has('dispatch-send-0')) await tap('dispatch-send-0');
    else if (shown.has('dispatch-hold')) await tap('dispatch-hold');
    else if (shown.has('call-crews')) {
      await tap(shown.has('call-crew-0') ? 'call-crew-0' : 'call-hold');
    } else if (shown.has('call')) {
      const place = await by('call-tab-place').getAttribute('aria-label', { timeout: 5000 }).catch(() => null);
      if (place?.includes('Спросите адрес')) {
        await tap('call-tab-place');
        await tap(await visible('call-q-q.landmark') ? 'call-q-q.landmark' : 'call-q-q.address');
      }
      await tap('call-form-emergency');
    } else if (shown.has('report-h-0')) await tap('report-h-0');
    else if (shown.has('snag-wait')) await tap('snag-wait');
    else if (shown.has('ask-own')) await tap('ask-own');
    else if (shown.has('crews')) await tap(shown.has('crews-0') ? 'crews-0' : 'crews-close');
    else if (shown.has('next-choice')) await tap('next-choice');
    else if (shown.has('pult')) {
      const phone = await by('pult-phone').getAttribute('aria-label', { timeout: 5000 }).catch(() => null);
      if (Number(/на линии (\d+)/.exec(phone ?? '')?.[1] ?? 0)) await tap('pult-phone');
      else if (shown.has('pult-waiting-0')) await tap('pult-waiting-0');
      else await p.waitForTimeout(100);
    } else await p.waitForTimeout(100);
  }
  if (!(await visible('end'))) {
    await snap(p, 'unfinished');
    throw new Error('Смена не завершена. Видны ' + (await p.locator('[data-testid]:visible').evaluateAll(
      nodes => nodes.map(node => node.getAttribute('data-testid')))).join(', '));
  }
  await see(p, 'end');
  await see(p, 'dispatch-history', T.cards.log);
  console.log('Смена завершена, история карточек доступна');
}

// WebGL без видеокарты — программный SwiftShader через ANGLE: без флагов Chromium без окна сцену не покажет
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  {
    const locked = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: VS });
    locked.on('console', m => { if (m.type() === 'error') errors.push('locked: ' + m.text()); });
    locked.on('pageerror', e => errors.push(e.message));
    await locked.goto(`${origin}/?campaign=locked`);
    await locked.getByTestId('title-start').click();
    await see(locked, 'week-1', 'Понедельник');
    await see(locked, 'week-second-purchase', 'О продолжении');
    await see(locked, 'week-free', 'Входит в продолжение');
    if (await locked.getByTestId('week-second-1').count()) throw new Error('смена второй недели доступна без покупки');
    await locked.getByTestId('week-second-purchase').click();
    await see(locked, 'purchase', 'Первая неделя бесплатна');
    await see(locked, 'purchase-condition', 'пройдите первую неделю');
    if (await locked.getByTestId('purchase-buy').count()) throw new Error('Ранняя покупка');
    await see(locked, 'purchase-restore', 'Восстановить покупку');
    await locked.getByTestId('purchase-back').click();
    await see(locked, 'week-1');
    // После первой недели без SDK нет придуманной цены. Повтор остаётся на том же экране.
    await locked.evaluate(rows => {
      for (const [key, value] of Object.entries(rows)) localStorage.setItem(key, value);
    }, WEEK[6]);
    await locked.reload();
    await locked.getByTestId('title-start').click();
    await locked.getByTestId('week-second-purchase').click();
    await see(locked, 'purchase-refresh', 'Обновить цену');
    await locked.getByTestId('purchase-refresh').click();
    await see(locked, 'purchase-status', 'Цена сейчас недоступна');
    if (await locked.getByTestId('purchase-buy').count()) throw new Error('Покупка без цены');
    await snap(locked, 'purchase-offline');
    await locked.close();
  }
  // «Спокойно» — настоящее прохождение смены с отдельным итогом, затем сброс станции и продолжение «Эксперта».
  {
    const levels = await browser.newPage({
      viewport: { width: VW, height: VH }, deviceScaleFactor: VS,
      storageState: savedState({ ...WEEK[6], [KEYS.settings]: JSON.stringify({ autopause: false, lessMotion: true }) }),
    });
    levels.on('console', m => { if (m.type() === 'error') errors.push('levels: ' + m.text()); });
    levels.on('pageerror', e => errors.push(e.message));
    await levels.goto(`${origin}/?pace=30&seed=7`);
    await levels.getByTestId('title-start').click();
    const seeLevel = async (level: keyof typeof T.level.explain) => {
      const name = T.level.name[level];
      await levels.getByTestId('week-second-level').filter({ hasText: name }).waitFor({ state: 'visible' });
      await see(levels, 'week-second-level-help', T.level.explain[level]);
      checks++;
    };
    await seeLevel('normal');
    for (const name of ['hard', 'expert', 'calm'] as const) {
      await levels.getByTestId('week-second-level').click();
      await seeLevel(name);
    }
    await winterIntro(levels);
    await levels.getByTestId('intro-go').click();
    await see(levels, 'pult');
    await finishShortShift(levels);
    await see(levels, 'end', 'Спокойно');
    await levels.getByTestId('end-home').click();
    await levels.getByTestId('station-week').click();
    await levels.getByTestId('week-second-1').filter({ hasText: /Лучший итог|Пройдена/ }).waitFor({ state: 'visible' });
    await see(levels, 'week-second-level', 'Спокойно');
    if (await levels.getByTestId('week-second-level').getAttribute('aria-disabled') !== 'true') throw new Error('уровень меняется после начала недели');
    await levels.getByTestId('week-second-reset').click();
    await levels.getByRole('button', { name: 'Начать заново', exact: true }).click();
    await seeLevel('normal');
    await levels.evaluate(key => localStorage.setItem(key, JSON.stringify({ autopause: true, lessMotion: true })), KEYS.settings);
    await levels.reload();
    await levels.getByTestId('title-start').click();
    for (const name of ['hard', 'expert'] as const) {
      await levels.getByTestId('week-second-level').click();
      await seeLevel(name);
    }
    await winterIntro(levels);
    await levels.getByTestId('intro-go').click();
    await levels.getByTestId('pult-clock').click();
    if (!(await levels.getByTestId('pult-speed').getAttribute('aria-label'))?.includes('пауза')) throw new Error('у «Эксперта» не работает ручная пауза');
    await levels.getByTestId('map-back').click();
    await levels.getByTestId('title-resume').click();
    await see(levels, 'pult');
    if (!(await levels.getByTestId('pult-speed').getAttribute('aria-label'))?.includes('пауза')) throw new Error('продолженная смена не на паузе');
    await levels.getByTestId('pult-clock').click();
    await finishShortShift(levels);
    await see(levels, 'end', 'Эксперт');
    if (await levels.getByTestId('review-again').count()) throw new Error('на «Эксперте» доступно переигрывание');
    await levels.getByTestId('end-home').click();
    await levels.getByTestId('station-week').click();
    await see(levels, 'week-second-1', 'Смена пройдена на «Эксперте»');
    await levels.close();
    console.log('Зимняя смена и история карточек проверены на двух уровнях');
  }

  // телефон в портрете (ADR 0006); снимки для людей — с плотностью 2
  const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: VS });
  page.on('console', m => { if (m.type() === 'error') errors.push('page: ' + m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  // часы смены — в 20 раз быстрее ×1: смена проходится за минуты (src/state/session.ts, setPace)
  // «Замер» — короткий (bench=quick): сцены по секунде, десять поисков
  // зерно 2: первый звонок потока учебной смены — из дома, и подъезд закрыт (срез, С4): «как пройти» сценарий не спрашивает
  await page.goto(`${origin}/?pace=20&bench=quick&seed=2`);

  await see(page, 'title-name', 'Диспетчер 03');
  await see(page, 'title-not-training', 'Это игра. Если нужна помощь');
  await see(page, 'title-start', 'Выбрать смену');
  await snap(page, 'title');

  // настройки: переключатели пишутся сразу
  await page.getByTestId('title-settings').click();
  await see(page, 'settings-sound', 'Звук');
  const haptics = page.getByTestId('settings-haptics');
  for (const checked of [false, true]) {
    await haptics.click();
    if (await haptics.getAttribute('role') !== 'switch' || await haptics.getAttribute('aria-checked') !== String(checked)) {
      throw new Error('Неверное состояние переключателя отклика');
    }
    checks++;
  }
  // «Мягкий исход» (срез, С3) — выключен по умолчанию, переключается и пишется сразу
  await see(page, 'settings-softOutcome', 'Мягкий исход');
  await see(page, 'settings-softOutcome', 'выкл.');
  await page.getByTestId('settings-softOutcome').click();
  await see(page, 'settings-softOutcome', 'вкл.');
  await page.getByTestId('settings-softOutcome').click();
  await see(page, 'settings-softOutcome', 'выкл.');
  await snap(page, 'settings');
  await page.getByTestId('settings-back').click();
  await see(page, 'title-start');

  // смена: загрузка с ходом полосы → вставка «начало смены» (касание пропускает) → пульт с вводом поверх карты; часы
  // стоят, пока ввод не закрыт
  await page.getByTestId('title-start').click();
  // выбор смены «Первой недели» (срез, часть С1): открыта только первая
  await see(page, 'week', 'Понедельник, утро');
  await see(page, 'week-2', 'Откроется после смены 1');
  await see(page, 'week-second-locked', 'Первая неделя');
  // «Свободная смена» (срез, С8в) — закрыта, пока не пройдена неделя
  await see(page, 'week-free', 'Откроется, когда пройдена вся неделя');
  await see(page, 'week-progress', '0 из 7');
  await snap(page, 'week');
  await page.getByTestId('week-1').click();
  await see(page, 'insert');
  await page.waitForTimeout(1500);
  await snap(page, 'insert-start');
  await page.getByTestId('insert').click();
  await see(page, 'pult');
  await see(page, 'intro', 'диспетчер скорой');
  await page.waitForTimeout(500);
  await snap(page, 'intro');
  await page.getByTestId('intro-go').click();
  await see(page, 'map-view');
  await see(page, 'map-osm', '© участники OpenStreetMap');
  const box = (await page.getByTestId('map-view').boundingBox())!;
  // касание знака бригады на подстанции — карточка бригады (#26): карта ещё как при открытии, район в окне целиком
  {
    const ctx = shiftCtx(DB, MED, 'shift.proto', loadMap(DB.cities['city.proto'].map));
    const m = ctx.map;
    const fit = fitOf(m, box.width, box.height);
    const clampPan = (v: number, size: number, view: number) => (size * fit <= view ? (view - size * fit) / 2 : Math.min(0, Math.max(view - size * fit, v)));
    const tx = clampPan((box.width - m.width * fit) / 2, m.width, box.width);
    const ty = clampPan((box.height - m.height * fit) / 2, m.height, box.height);
    // знак ниже строки подсказки и дальше от краёв
    const spots = newShift(ctx, 1).crews
      .map(c => ({ x: box.x + tx + m.nodes.x[c.at] * fit, y: box.y + ty + m.nodes.y[c.at] * fit }))
      .filter(p => p.x > box.x + 30 && p.x < box.x + box.width - 30 && p.y > box.y + 120 && p.y < box.y + box.height - 40);
    if (!spots.length) throw new Error('на открытой карте нет знака бригады, куда коснуться');
    await page.mouse.click(spots[0].x, spots[0].y);
    await see(page, 'crew-card', 'Бригада');
    await see(page, 'crew-card', 'На подстанции');
    await snap(page, 'crew-card');
    await page.getByTestId('crew-card-close').click();
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2 - 80, { steps: 8 });
  await page.mouse.up();
  // первый учебный звонок: автопауза, на линии — один
  // подписи пульта читаются без ожидания: смена может кончиться между проверкой экрана и чтением — тогда пульта уже нет
  const label = (id: string) => page.getByTestId(id).getAttribute('aria-label', { timeout: 1500 }).catch(() => null);
  const speed = async () => /Скорость смены: (.+)/.exec((await label('pult-speed')) ?? '')?.[1] ?? null;
  const line = async () => Number(/на линии (\d+)/.exec((await label('pult-phone')) ?? '')?.[1] ?? 0);
  for (let i = 0; i < 100 && (await line()) === 0; i++) await page.waitForTimeout(100);
  if ((await line()) !== 1) throw new Error('первый звонок не пришёл');
  if ((await speed()) !== 'пауза') throw new Error(`звонок не поставил паузу: ${await speed()}`);
  await see(page, 'hint', 'коснитесь телефона');
  await snap(page, 'pult-ring');
  checks++;

  // разговор: вопросы — по вкладкам, каждый двигает часы на свою цену; решение — форма, потом бригада
  // первый учебный звонок (§3, шаг 4): подсказки ведут — спросить, как дышит, экстренная, ближайшая бригада
  await page.getByTestId('pult-phone').click();
  await see(page, 'call');
  await seeHint(page, 'спросите, как дышит', 'Сознание → Как дышит?');
  await page.waitForTimeout(500);
  await snap(page, 'call');
  await page.getByTestId('call-q-q.breathing').click();
  await see(page, 'hint', '«Экстренная»');
  await page.getByTestId('call-tab-who').click();
  await page.getByTestId('call-q-q.age').click();
  await page.waitForTimeout(300);
  await snap(page, 'call-asked');
  // «Без выезда» — с подтверждением: «Вернуться к разговору» оставляет вызов открытым (игра владельца 22.11.2026)
  await page.getByTestId('call-form-none').click();
  await page.getByText('Закрыть вызов без бригады?').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByText('Вернуться к разговору', { exact: true }).click();
  await see(page, 'call-q-q.age');
  checks++;
  await page.getByTestId('call-form-emergency').click();
  await seeHint(page, 'ближайшей бригаде', 'Ближайшая — первая');
  await see(page, 'call-crews', 'Кого послать');
  // «Ещё спросить» — вопросы снова, форму можно назвать заново
  await page.getByTestId('call-more').click();
  await see(page, 'call-q-q.age');
  await page.getByTestId('call-form-emergency').click();
  await see(page, 'call-crews', 'Кого послать');
  await snap(page, 'call-crews');
  await page.getByTestId('call-crew-0').click();
  // первый выезд — видеовставка «бригада выезжает»: ролик или кадр вместо него, потом снова пульт
  await see(page, 'insert');
  await page.waitForTimeout(2500);
  const video = await page.locator('video').count();
  console.log(`вставка: ${video ? 'ролик' : 'кадр вместо ролика'}`);
  await snap(page, 'insert');
  await page.getByTestId('pult').waitFor({ state: 'visible', timeout: 15000 });
  checks++;
  await page.waitForTimeout(1500);
  await snap(page, 'pult-crews');

  // На ускоренной смене следующий звонок может занять линию ещё до нажатия.
  // Отдельно проверяем живой перезвон из сохранения на паузе, до нового звонка.
  {
    const setup = 'shift.week-1';
    const callback = await browser.newPage({
      viewport: { width: VW, height: VH }, deviceScaleFactor: VS,
      storageState: savedState({
        [runSlot(setup)]: waitingCall(setup, 2).data,
        [KEYS.settings]: JSON.stringify({ lessMotion: true, sound: false }),
      }),
    });
    callback.on('pageerror', e => errors.push(e.message));
    callback.on('console', m => { if (m.type() === 'error') errors.push('callback: ' + m.text()); });
    try {
      await callback.goto(origin);
      await callback.getByTestId('title-resume').click();
      await callback.getByTestId('pult-waiting-0').click({ timeout: 65000 });
      await callback.getByTestId('crews-dial').click();
      await see(callback, 'call-form-emergency');
      const said = await callback.getByTestId('call-said').getAttribute('aria-label');
      if (!said?.includes('Скорая беспокоит')) throw new Error(`перезвон: на экране «${said}»`);
      if (await callback.getByTestId('call-crews').count()) throw new Error('перезвон: сразу окно бригад');
      await snap(callback, 'call-dialed');
    } finally {
      await callback.close();
    }
  }

  // дальше — вся смена до конца: звонки, ожидание, доклады бригад, выбор больницы (часы ускорены: ?pace=)
  const visible = (id: string) => page.getByTestId(id).first().isVisible();
  // экран живой: часы идут, строки пересобираются — касание, которое не успело, просто повторится на следующем шаге
  const tap = (id: string) => page.getByTestId(id).first().click({ timeout: 1500 }).then(() => true, () => false);
  let addressChecked = false;
  let flowAddressChecked = false;
  let landmarkChecked = false;
  let calls = 1, reports = 0, held = 0, picked = 0, shotReport = false, shotWaiting = false, lastTile = 0, snags = 0;
  for (let i = 0; i < 3000; i++) {
    // Для выбора следующего действия читаем один кадр. После нажатия проверяем уже новое состояние.
    const shown = await controls(page);
    if (shown.has('end')) break;
    if (i % 50 === 0) console.log('Пульт', { calls, reports, held, snags });
    const snag = shown.has('snag-door') ? 'door' : shown.has('snag-address') ? 'address' : shown.has('snag-victim') ? 'victim' : null;
    if (snag) {
      // Сначала снимаем просьбу, затем сохраняем ответ. Сцену у подъезда проверим на паузе.
      if ((await speed()) !== 'пауза') await tap('pult-clock');
      if (!snags && (await visible(`snag-${snag}`))) {
        const text = await page.getByTestId(`snag-${snag}`).first().innerText({ timeout: 1500 }).catch(() => '');
        if (!text.includes('Бригада')) throw new Error(`окно просьбы без бригады: ${text}`);
        await snap(page, `snag-${snag}`);
        checks++;
      }
      if (await tap('snag-wait')) snags++;
    } else if (shown.has('ask-own')) {
      await tap('ask-own');
    } else if (shown.has('crew-card-close')) {
      await tap('crew-card-close');
    } else if (shown.has('report')) {
      if (!shotReport) { await snap(page, 'report'); shotReport = true; }
      if (await tap('report-h-0')) reports++;
    } else if (shown.has('call-crews')) {
      // Один раз оставляем вызов ждать для проверки очереди. Повторный звонок открывает
      // выбор бригады сразу, без новой формы и без увеличения calls.
      if ((!held && calls === 3) || !shown.has('call-crew-0')) { if (await tap('call-hold')) held++; }
      else await tap('call-crew-0');
    } else if (shown.has('call')) {
      if (shown.has('call-q-q.conscious')) await tap('call-q-q.conscious');
      if (shown.has('call-q-q.breathing')) await tap('call-q-q.breathing');
      if (calls === 1 && !addressChecked) {
        await seeHint(page, 'Спросите адрес', 'Место → Адрес');
        await page.getByTestId('call-form-urgent').click();
        await see(page, 'call-crews', 'Адрес не узнан');
        if (await visible('call-crew-0')) throw new Error('Можно послать бригаду без адреса');
        await page.getByTestId('call-more').click();
        await page.getByTestId('call-tab-place').click();
        await see(page, 'call-q-q.address');
        await page.getByTestId('call-q-q.address').click();
        const reply = await page.getByTestId('call-said').getAttribute('aria-label');
        if (!reply?.includes('дом')) throw new Error(`После вопроса не появился адрес: ${reply}`);
        addressChecked = true;
        checks++;
      }
      const placeLabel = await page.getByTestId('call-tab-place').getAttribute('aria-label').catch(() => null);
      if (placeLabel?.includes('Спросите адрес')) {
        await page.getByTestId('call-tab-place').click();
        await page.getByTestId(calls === 2 && !landmarkChecked ? 'call-q-q.landmark' : 'call-q-q.address').click();
        if (calls === 2 && !landmarkChecked) {
          const reply = (await page.getByTestId('call-said').getAttribute('aria-label')) ?? '';
          if (!/у (остановки|школы|детского сада|магазина|рынка|аптеки|парка|моста|станции метро)/i.test(reply)) throw new Error(`Учебный звонок без ориентира: ${reply}`);
          landmarkChecked = true;
        }
        const label = await page.getByTestId('call-tab-place').getAttribute('aria-label');
        if (label?.includes('Спросите адрес')) throw new Error('Адрес остался неизвестным после вопроса');
        if (calls >= 3) flowAddressChecked = true;
      }
      if (await tap(calls % 2 ? 'call-form-urgent' : 'call-form-emergency')) calls++;
    } else if (shown.has('insert')) {
      await page.waitForTimeout(200);
    } else if (shown.has('crews')) {
      if (!shotWaiting) { await snap(page, 'pult-waiting'); shotWaiting = true; }
      if (await visible('crews-0')) { if (await tap('crews-0')) picked++; }
      else await tap('crews-close');
    } else if (shown.has('pult')) {
      const now = await speed();
      if ((await line()) > 0) await tap('pult-phone');
      else if (now === 'пауза') await tap('pult-clock');
      else if (now === '×1') await tap('pult-speed');
      else if (Date.now() - lastTile > 2000 && (await visible('pult-waiting-0'))) { lastTile = Date.now(); await tap('pult-waiting-0'); }
      else await page.waitForTimeout(150);
    } else await page.waitForTimeout(100);
  }
  if (!addressChecked) throw new Error('Учебный звонок об адресе не проверен');
  if (!landmarkChecked) throw new Error('Учебный звонок об ориентире не проверен');
  if (!flowAddressChecked) throw new Error('Уточнение адреса в потоке звонков не проверено');
  await see(page, 'end-emergency', 'Экстренные с доездом до 20 минут');
  // Кто к какому дому успеет, зависит от времени нажатий. На том же зерне дверь может
  // вообще не встретиться. Отдельно воспроизводим реальную запись 0.51.0 до ответа по вызову № 4.
  console.log('Итог смены. Проверяем запрос бригады, запись ответа и рацию');
  const onsiteSave = await Bun.file(join(import.meta.dir, 'door.json')).text();
  const onsite = await browser.newPage({
    viewport: { width: VW, height: VH }, deviceScaleFactor: VS,
    storageState: savedState({ [KEYS.current]: onsiteSave }),
  });
  onsite.on('pageerror', e => errors.push(e.message));
  onsite.on('console', m => { if (m.type() === 'error') errors.push('onsite: ' + m.text()); });
  try {
    await onsite.goto(`${origin}/`);
    await onsite.getByTestId('title-resume').click();
    await see(onsite, 'snag-door', 'Бригада');
    await snap(onsite, 'door-request');
    await onsite.getByTestId('snag-wait').click();
    await onsite.waitForFunction(key => {
      const last = JSON.parse(localStorage.getItem(key) ?? '{}').log?.at(-1)?.cmd;
      return last?.c === 'snag' && last.call === 'call.4' && last.act === 'wait';
    }, KEYS.current);
    // При повторной загрузке читаем то, что игра записала сама.
    await onsite.reload();
    await onsite.getByTestId('title-resume').click();
    await see(onsite, 'pult-radio');
    if (!(await onsite.getByTestId('pult-speed').getAttribute('aria-label'))?.includes('пауза')) throw new Error('Смена не на паузе');
    // Слушаем загрузку до касания, пока не потеряли первый кадр короткого ролика.
    // Первая отрисовка карты в другом окне может задержать следующий опрос Playwright.
    const media = await onsite.evaluateHandle(() => {
      const seen = { ready: false };
      const record = (event: Event) => {
        const el = event.target;
        if (!(el instanceof Element) || !el.closest('[data-testid="insert"]')) return;
        if ((el instanceof HTMLVideoElement && el.readyState >= 2 && el.videoWidth > 0)
          || (el instanceof HTMLImageElement && el.closest('[data-testid="insert-still"]') && el.naturalWidth > 0)) {
          seen.ready = true;
        }
      };
      for (const type of ['loadeddata', 'playing', 'timeupdate', 'load']) document.addEventListener(type, record, true);
      return seen;
    });
    await onsite.getByTestId('pult-radio').click();
    await see(onsite, 'insert');
    await onsite.waitForFunction(state => state.ready, media, { timeout: 6000 });
    await media.dispose();
    await onsite.screenshot({ path: join(OUT, `${String(++shot).padStart(2, '0')}-insert-onsite.png`) });
    await onsite.getByTestId('insert').waitFor({ state: 'hidden' });
    await see(onsite, 'crew-card');
    await snap(onsite, 'crew-card-onsite');
    await onsite.getByTestId('crew-card-close').click();
  } catch (error) {
    await onsite.screenshot({ path: join(OUT, 'onsite-failure.png') }).catch(() => {});
    throw error;
  } finally {
    await onsite.close();
  }
  console.log(`смена: ${calls} звонков, ${reports} докладов с больницей, ${held} ждали, ${picked} посланы с пульта, ${snags} просьб на месте, проверена вставка у подъезда`);
  // послать с пульта удаётся, только когда свободна бригада, — это не всегда; звонки и доклады — всегда
  // первая смена недели — учебная, поток вполовину (§8 геймдизайна): около девяти звонков
  if (calls < 7 || reports < 1) throw new Error('смена прошла не вся');
  await see(page, 'review-main', 'Главная ошибка');
  await snap(page, 'review');
  // снимок смены: в браузере — скачивается картинкой
  const download = page.waitForEvent('download', { timeout: 15000 });
  await page.getByTestId('end-snapshot').click();
  const file = await download;
  await file.saveAs(join(OUT, `${String(++shot).padStart(2, '0')}-snapshot.png`));
  await see(page, 'end-snapshot-done', 'Снимок готов');
  // разбор вызова: разговор, решение, по известному и по правде — отдельно
  if (await visible('review-main-call')) await page.getByTestId('review-main-call').click();
  else await page.getByTestId('review-row-1').click();
  // адрес вызова — улица и дом из OpenStreetMap (игра владельца 22.11.2026)
  await see(page, 'call-review-address');
  checks++;
  await see(page, 'call-review-known', 'По известному');
  await see(page, 'call-review-truth', 'По правде');
  await snap(page, 'call-review');
  await page.getByTestId('call-review-back').click();
  await see(page, 'review-main');
  await page.getByTestId('review-row-1').click();
  await see(page, 'call-review-dispatch', 'Адрес при отправке');
  await page.getByTestId('call-review-back').click();
  // «К станции» (срез, С2): письмо старшего врача, журнал фонда, табель следующей смены, укладки; решение — с
  // подтверждением, решений в перерыве — три
  await page.getByTestId('end-home').click();
  await see(page, 'station-fund', 'решений осталось: 3 из 3');
  await page.waitForTimeout(800);
  await snap(page, 'station');
  await page.getByTestId('station-letter').click();
  await see(page, 'station-panel-letter', 'Письмо старшего врача после смены 1');
  await see(page, 'station-panel-letter', 'На счёт станции');
  await snap(page, 'station-letter');
  await page.getByTestId('station-close').click();
  await page.getByTestId('station-ledger').click();
  await see(page, 'station-panel-ledger', 'Смена 1: за смену и экстренные в норму');
  await page.getByTestId('station-close').click();
  await page.getByTestId('station-roster').click();
  await see(page, 'station-panel-roster', 'Табель на смену 2');
  await snap(page, 'station-roster');
  // из табеля — в «Закупки» (игра владельца 22.11.2026: «как попасть в меню закупки?»)
  await page.getByTestId('station-roster-shop').click();
  await see(page, 'station-panel-shop', 'Закупки станции');
  // после первой смены на новую бригаду фонда ещё нет: машина и два фельдшера — 320 тыс.
  await see(page, 'station-crew-base.north', 'не хватает фонда');
  await see(page, 'station-stock-base.north', 'Склад на подстанции');
  await page.getByTestId('station-close').click();
  // «Закупки» — и кнопкой внизу станции: укладки — отметить бригады и заказать одним решением
  await page.getByTestId('station-shop').click();
  await see(page, 'station-panel-shop', 'Пополнить укладки');
  const refill = (await page.getByTestId('station-kits').count()) > 0 && !(await page.getByTestId('station-kits').innerText()).includes('Отметьте');
  if (refill) {
    await see(page, 'station-kits', 'Заказать на');
    await page.getByTestId('station-kits').click();
    await page.getByRole('button', { name: 'Да', exact: true }).click();
    await see(page, 'station-fund', 'решений осталось: 2 из 3');
  }
  await snap(page, 'station-shop');
  await page.getByTestId('station-close').click();
  console.log(`станция: ${(await page.getByTestId('station-fund').innerText()).trim()}${refill ? ', укладки пополнены' : ''}`);
  // «К неделе»: первая смена пройдена — вторая открыта, у первой — лучший итог
  await page.getByTestId('station-week').click();
  await see(page, 'week-1', 'Лучший итог');
  await see(page, 'week-2', 'Понедельник, вечер');
  // неделя начата — с выбора смены есть путь на станцию
  await see(page, 'week-station', 'Станция');
  await see(page, 'week-progress', '1 из 7');
  await snap(page, 'week-after');
  await page.getByTestId('week-station').click();
  await see(page, 'station-next', 'Смена 2');
  await page.getByTestId('station-week').click();
  await page.getByTestId('week-back').click();
  await see(page, 'title-name');
  // неделя начата — «Продолжить неделю» ведёт на станцию (срез, С8; §3, шаг 1)
  await see(page, 'title-week', 'Продолжить неделю');
  await page.getByTestId('title-week').click();
  await see(page, 'station-next', 'Смена 2');
  await page.getByTestId('station-week').click();
  await page.getByTestId('week-back').click();

  // рабочее место: модель из Blender на Three.js, экраны мониторов — Skia; палец поворачивает взгляд
  await page.getByTestId('title-desk').click();
  await see(page, 'desk-gl');
  await page.getByTestId('desk-ready').waitFor({ state: 'visible', timeout: 90000 });
  await see(page, 'desk-ready', 'оглядеться');
  await see(page, 'desk-fps', 'к/с');
  await page.waitForTimeout(1500);
  await snap(page, 'desk');
  const gl = (await page.getByTestId('desk-gl').boundingBox())!;
  await page.mouse.move(gl.x + gl.width / 2, gl.y + gl.height / 2);
  await page.mouse.down();
  await page.mouse.move(gl.x + gl.width / 2 + 150, gl.y + gl.height / 2 - 40, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(1500);
  await snap(page, 'desk-look');
  await page.getByTestId('desk-back').click();
  await see(page, 'title-name');

  await page.getByTestId('title-about').click();
  await see(page, 'about-not-training', 'звоните 103 или 112');
  await see(page, 'about-osm', '© участники OpenStreetMap');
  await see(page, 'about-version', 'Версия');
  await snap(page, 'about');

  // «Сообщить об ошибке» (путь к 1.0, В1): отчёт виден целиком до отправки — версия, экран, слова игрока и журнал сбоев;
  // запись журнала кладём в хранилище сами (ошибка в консоли — провал сценария)
  await page.evaluate(([key]) => localStorage.setItem(key, JSON.stringify([{ at: Date.UTC(2026, 10, 21, 8, 0), kind: 'error', message: 'PultScreen\nError: проба сценария' }])), [KEYS.crashlog]);
  await page.getByTestId('about-report').click();
  await see(page, 'report-text', 'Версия: ');
  await see(page, 'report-text', 'Экран: about');
  await see(page, 'report-text', 'Error: проба сценария');
  await page.getByTestId('report-what').fill('Карта погасла после третьего вызова');
  await see(page, 'report-text', 'Что случилось Карта погасла после третьего вызова');
  await snap(page, 'report');
  await page.getByTestId('report-back').click();
  await see(page, 'about-version', 'Версия');
  await page.evaluate(([key]) => localStorage.removeItem(key), [KEYS.crashlog]);

  await page.getByTestId('about-back').click();
  await see(page, 'title-name');
  // из настроек — туда же и обратно в настройки
  await page.getByTestId('title-settings').click();
  await page.getByTestId('settings-report').click();
  await see(page, 'report-text', 'Экран: settings');
  await see(page, 'report-text', 'ошибок не записано');
  await page.getByTestId('report-back').click();
  await see(page, 'settings-sound', 'Звук');
  await page.getByTestId('settings-back').click();
  await see(page, 'title-name');

  // «Замер» (§8): карта сама двигается и приближается, смена идёт на пульте, поиски пути; итог — текстом, с загрузкой
  // смены, которую сценарий прошёл выше
  await page.getByTestId('title-bench').click();
  await see(page, 'bench-run', 'Начать замер');
  await page.getByTestId('bench-run').click();
  await see(page, 'bench-running', 'сдвиг карты');
  await page.waitForTimeout(600);
  await snap(page, 'bench-pan');
  await page.getByTestId('bench-running').filter({ hasText: 'смена на пульте' }).waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForTimeout(700);
  await snap(page, 'bench-pult');
  await page.getByTestId('bench-result').waitFor({ state: 'visible', timeout: 60000 });
  await see(page, 'bench-result', 'Замер «Диспетчера 03»');
  await see(page, 'bench-result', 'Поиск пути по району');
  await see(page, 'bench-result', 'Загрузка смены: от выбора смены до готовности');
  console.log((await page.getByTestId('bench-result').innerText()).split('\n').map(l => `  ${l}`).join('\n'));
  await snap(page, 'bench');
  checks++;
  await page.getByTestId('bench-district-avtozavod').click();
  await see(page, 'bench-run', 'Начать замер');
  await page.getByTestId('bench-run').click();
  await see(page, 'bench-running', 'сдвиг карты');
  await see(page, 'map-osm', '© участники OpenStreetMap');
  await page.getByTestId('bench-running').filter({ hasText: 'смена на пульте' }).waitFor({ state: 'visible', timeout: 20000 });
  await see(page, 'pult');
  await see(page, 'bench-result', 'Район: Автозаводский и Ленинский районы');
  await see(page, 'bench-result', 'Поиск пути по району');
  console.log((await page.getByTestId('bench-result').innerText()).split('\n').map(l => `  ${l}`).join('\n'));
  await snap(page, 'bench-avtozavod');
  await page.getByTestId('bench-back').click();
  await see(page, 'title-name');

  // итог недели (срез, С8; §3, шаги 9–10) — в конце: перезагрузка страницы стирает замеры загрузки смены в памяти,
  // которые читает «Замер»: шесть смен сыграны — станция зовёт на седьмую; семь — итог недели, снимок
  // недели, «Неделя заново»
  const put = async (rows: Record<string, string>) => {
    await page.evaluate(keys => keys.forEach(k => localStorage.removeItem(k)), [KEYS.current, KEYS.continuation]);
    await page.evaluate(r => { for (const [k, v] of Object.entries(r)) localStorage.setItem(k, v); }, rows);
    await page.reload();
    await see(page, 'title-name');
  };
  await put(WEEK[5]);
  await see(page, 'title-week', 'Продолжить неделю');
  await page.getByTestId('title-week').click();
  await see(page, 'station-next', 'Смена 7');
  await put(WEEK[6]);
  if (await visible('title-week')) throw new Error('неделя пройдена, а на заглавном экране «Продолжить неделю»');
  await page.getByTestId('title-start').click();
  await see(page, 'week-end-open', 'Итог недели');
  await see(page, 'week-progress', '7 из 7');
  await snap(page, 'week-done');
  await page.getByTestId('week-end-open').click();
  await see(page, 'week-end', 'Неделя пройдена');
  await see(page, 'week-end-7', 'Суббота, ночь');
  await see(page, 'week-end-total', 'Экстренные с доездом до 20 минут');
  if (!(await page.getByTestId('week-score').getAttribute('aria-label'))?.includes('За неделю')) throw new Error('Итог недели недоступен диктору');
  await see(page, 'week-end-station', 'Фонд в конце недели');
  await snap(page, 'week-end');
  const weekShot = page.waitForEvent('download', { timeout: 15000 });
  await page.getByTestId('week-end-snapshot').click();
  await (await weekShot).saveAs(join(OUT, `${String(++shot).padStart(2, '0')}-week-snapshot.png`));
  await see(page, 'week-end-snapshot-done', 'Снимок готов');
  // «Неделя заново»: с подтверждением; станция с нуля, лучшие итоги — на месте
  await page.getByTestId('week-end-again').click();
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click();
  await see(page, 'week-1', 'Лучший итог');
  await see(page, 'week-7', 'Лучший итог');
  if (await visible('week-end-open')) throw new Error('после «Неделя заново» над сменами всё ещё «Итог недели»');
  await see(page, 'week-progress', '0 из 7');
  await snap(page, 'week-again');
  // «Свободная смена» (срез, С8в): у всех смен недели есть итог — открыта; час на выбор — пульт с этого часа
  await page.getByTestId('week-free').scrollIntoViewIfNeeded();
  await see(page, 'free-hour', 'Начало: 19:00');
  await page.getByTestId('free-hour-more').click();
  await see(page, 'free-hour', 'Начало: 20:00');
  await page.getByTestId('free-general-less').click();
  await see(page, 'free-general', 'Общепрофильных бригад: 4');
  await snap(page, 'week-free');
  await page.getByTestId('free-go').click();
  await see(page, 'insert');
  await page.getByTestId('insert').click();
  await see(page, 'pult');
  if (await visible('intro-go')) await page.getByTestId('intro-go').click();
  // часы рисует Skia — время смены в подписи для чтения с экрана
  {
    const label = (await page.getByTestId('pult-clock').getAttribute('aria-label')) ?? '';
    if (!/Часы смены: 20:0/.test(label)) throw new Error(`свободная смена с 20:00, а часы: «${label}»`);
    checks++;
  }
  await snap(page, 'free-pult');
  await page.getByTestId('map-back').click();
  await see(page, 'title-name');

  // размер текста — три ступени (срез, С8б; критерий 8): снимок каждого экрана на каждой ступени — заглавный, выбор
  // смены, пульт (свободная смена продолжается), настройки; вернуть обычный
  for (const step of ['крупнее', 'крупный', 'обычный']) {
    await page.getByTestId('title-settings').click();
    await page.getByTestId('settings-size-' + T.settings.textSize.steps.findIndex(s => s === step)).click();
    await see(page, 'settings-textSize', step);
    if (step === 'обычный') { await page.getByTestId('settings-back').click(); break; }
    await snap(page, `text-${step}-settings`);
    await page.getByTestId('settings-back').click();
    await see(page, 'title-name');
    await snap(page, `text-${step}-title`);
    await page.getByTestId('title-start').click();
    await see(page, 'week-free');
    await snap(page, `text-${step}-week`);
    await page.getByTestId('week-back').click();
    await page.getByTestId('title-resume').click();
    await see(page, 'pult');
    if (await visible('intro-go')) await page.getByTestId('intro-go').click();
    await page.waitForTimeout(600);
    await snap(page, `text-${step}-pult`);
    await page.getByTestId('map-back').click();
    await see(page, 'title-name');
  }
  await see(page, 'title-name');

  // В свободной смене район и погода отличают номер смены и лучший итог. Сохранённый номер ведёт на ту же карту.
  {
    const oldId = freeId(FREE.first);
    const snowId = freeId({ ...FREE.first, district: 'nn-avtozavod', weather: 'snow' });
    const progress = JSON.parse(WEEK[6][KEYS.progress]);
    progress.best[oldId] = { inNorm: 4, emergency: 9, urgentMedian: null, accepted: 12 };
    progress.best[snowId] = { inNorm: 7, emergency: 9, urgentMedian: null, accepted: 12 };
    await put({ ...WEEK[6], [KEYS.progress]: JSON.stringify(progress) });
    await page.getByTestId('title-start').click();
    await see(page, 'free-district', 'Центр и Канавино');
    await see(page, 'week-free', 'Лучший итог такой смены: 4 из 9');
    await page.getByTestId('free-district').click();
    await see(page, 'free-district', 'Автозаводский и Ленинский районы');
    await page.getByText('Лучший итог такой смены: 4 из 9').waitFor({ state: 'detached' });
    await page.getByTestId('free-weather').click();
    await see(page, 'free-weather', 'Гололёд');
    await page.getByTestId('free-weather').click();
    await see(page, 'free-weather', 'Снегопад');
    await see(page, 'week-free', 'Лучший итог такой смены: 7 из 9');
    await page.getByTestId('free-go').click();
    await see(page, 'insert');
    await page.getByTestId('insert').click();
    await see(page, 'intro', 'Автозаводский и Ленинский районы');
    await page.getByTestId('intro-go').click();
    await see(page, 'shift-conditions', 'Снегопад');
    await snap(page, 'free-avtozavod-snow');
    await page.waitForFunction(([key, id]) => JSON.parse(localStorage.getItem(key) ?? 'null')?.setup === id, [KEYS.continuation, snowId]);
    await page.reload();
    await page.getByTestId('title-resume').click();
    await see(page, 'shift-conditions', 'Снегопад');
    await see(page, 'map-osm', 'OpenStreetMap');
    await page.getByTestId('map-back').click();
    // Идём через список с другими условиями. Отмена не меняет ни секунды старой смены.
    await see(page, 'title-name');
    const snapshot = () => page.evaluate(k => localStorage.getItem(k), KEYS.continuation);
    const before = await snapshot();
    await page.getByTestId('title-start').click();
    await page.getByTestId('free-go').click();
    await page.getByText(T.save.replace, { exact: true }).waitFor();
    await page.getByText(T.common.cancel, { exact: true }).click();
    if (!before || await snapshot() !== before) throw new Error('Отмена затёрла смену');
    await page.getByTestId('free-go').click();
    await page.getByText(T.level.resume, { exact: true }).last().click();
    await see(page, 'shift-conditions', 'Снегопад');
    await page.getByTestId('map-back').click();
    await page.getByTestId('title-start').click();
    await page.getByTestId('free-go').click();
    await page.getByText(T.save.another, { exact: true }).click();
    await see(page, 'insert');
    await page.getByTestId('insert').click();
    await see(page, 'intro', 'Центр и Канавино');
    await page.getByTestId('intro-go').click();
    await page.getByTestId('map-back').click();
    await see(page, 'title-name');
    if (JSON.parse((await snapshot())!).setup === snowId) throw new Error('Замена не сработала');
  }

  // Сохранённая очередь на узком экране с самым крупным текстом. До последнего вызова
  // с адресом нужно прокрутить список.
  {
    const setup = weekShifts(DB, 'week.second')[1].id;
    // Очередь записана до появления карточек. Продолжаем с тем же потоком, что и в сохранении.
    const base = shiftCtx(DB, MED, setup, loadMap(DB.cities[DB.shifts[setup].city].map));
    const ctx = { ...base, setup: recordedSetup(base.setup, 2), incidents: false, legacyCalls: true };
    const seed = 2;
    const s = newShift(ctx, seed);
    const log: Logged[] = [];
    const run = (cmd: Command) => {
      const t = s.t;
      const refusal = apply(ctx, s, cmd);
      if (refusal) throw new Error(`Команда для очереди: ${refusal}`);
      log.push({ t, cmd });
    };
    for (let i = 0; i < 100 && pultView(ctx, s).waiting.length < 6; i++) {
      if (!s.rings.length) advance(ctx, s, nextEvent(ctx, s) - s.t);
      run({ c: 'answer' });
      const call = s.calls.find(c => c.id === s.open)!;
      if (call.form === null) {
        const last = pultView(ctx, s).waiting.length === 5;
        if (last && call.addressPending) run({ c: 'ask', q: 'q.address' });
        run({ c: 'form', form: last ? 'urgent' : 'emergency' });
      }
      run({ c: 'hold', call: call.id });
    }
    const waiting = pultView(ctx, s).waiting;
    if (waiting.length !== 6) throw new Error('Не собрали шесть ждущих вызовов');
    const target = waiting[5];
    if (target.addressPending || !target.address) throw new Error('У последнего вызова нет адреса');
    const queue = await browser.newPage({
      viewport: { width: 360, height: 720 }, deviceScaleFactor: 2,
      storageState: savedState({
        [KEYS.continuation]: JSON.stringify({ v: SAVE_V, setup, seed, t: s.t, log, flow: 2, addressRules: CURRENT_ADDRESS_RULES }),
        [KEYS.settings]: JSON.stringify({ textSize: 2, lessMotion: true, sound: false }),
      }),
    });
    queue.on('console', m => { if (m.type() === 'error') errors.push('queue: ' + m.text()); });
    queue.on('pageerror', e => errors.push(String(e)));
    await queue.goto(`${origin}/`);
    await queue.getByTestId('title-resume').click();
    await see(queue, 'pult-queue');
    await queue.getByTestId('pult-queue').click();
    await see(queue, 'waiting-queue', 'Ждут бригаду · 6');
    await see(queue, `waiting-queue-${target.id}`, T.call.address(target.address));
    await queue.getByTestId(`waiting-queue-${target.id}`).click();
    await see(queue, 'crews', T.call.address(target.address));
    await see(queue, 'crews', T.call.brief(target.no));
    const sendLabel = await queue.getByTestId('crews-0').getAttribute('aria-label');
    if (!sendLabel?.includes(T.assignment.call(target.no))) throw new Error('Нет полного номера вызова в названии действия');
    await see(queue, 'crews', T.assignment.form[target.form]);
    await see(queue, 'crews', T.assignment.wait(Math.floor((s.t - s.calls.find(c => c.id === target.id)!.ringAt) / 1000)));
    await snap(queue, 'winter-route');
    await queue.getByTestId('crews-all').click();
    await see(queue, 'crews', T.pult.waited(target.minutes));
    await see(queue, 'crews', T.crews.head(target.no, crewOptions(ctx, s, target.id).length));
    if (await queue.getByTestId('shift-conditions').count()) throw new Error('Погода поверх выбора');
    await queue.getByTestId('panel-conditions').click();
    await see(queue, 'panel-weather', 'Гололёд');
    await queue.getByTestId('panel-conditions').click();
    await snap(queue, 'winter-choice');
    await queue.getByTestId('crews-close').click();
    await see(queue, 'waiting-queue', 'Ждут бригаду · 6');
    const back = queue.getByTestId(`waiting-queue-${target.id}`);
    await queue.waitForFunction(id => {
      const el = document.querySelector('[data-testid="waiting-queue-' + id + '"]');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }, target.id);
    await snap(queue, 'winter-return');
    await back.click();
    await queue.getByTestId('crews-0').click();
    await see(queue, 'waiting-queue', 'Ждут бригаду · 5');
    await queue.getByTestId(`waiting-queue-${target.id}`).waitFor({ state: 'detached' });
    await queue.getByTestId('waiting-queue-close').click();
    await queue.getByTestId('waiting-queue').waitFor({ state: 'hidden' });
    // На той же карте и с тем же масштабом дождаться доклада при длинной очереди.
    let steps = 0;
    while (!pultView(ctx, s).report && ++steps < 800 && !s.over) {
      const cmd = botMove(ctx, s, BOTS.rules);
      if (cmd && (cmd.c !== 'send' || !s.calls.some(c => c.sentAt !== null))) run(cmd);
      else if (cmd?.c === 'send' && s.open) run({ c: 'hold', call: s.open });
      else advance(ctx, s, Math.max(1, nextEvent(ctx, s) - s.t));
    }
    if (!pultView(ctx, s).report || pultView(ctx, s).waiting.length < 3) throw new Error('Нужен доклад при очереди');
    await queue.evaluate(([key, value]) => localStorage.setItem(key, value), [KEYS.continuation,
      JSON.stringify({ v: SAVE_V, setup, seed, t: s.t, log, flow: 2, addressRules: CURRENT_ADDRESS_RULES })]);
    await queue.reload();
    await queue.getByTestId('title-resume').click();
    await see(queue, 'report');
    if (await queue.getByTestId('shift-conditions').count()) throw new Error('Погода поверх доклада');
    await queue.getByTestId('panel-conditions').click();
    await see(queue, 'panel-weather', 'Гололёд');
    await see(queue, 'pult-clock');
    await snap(queue, 'winter-report');
    await queue.getByTestId('report-h-0').click();
    await queue.close();
  }

  // Кампания на новом районе: весь первый цикл остаётся в хранилище, а станция второй недели ведёт своё расписание.
  await put(WEEK[6]);
  await page.getByTestId('title-start').click();
  await see(page, 'week-section-week.second', 'Автозаводский и Ленинский районы');
  await page.getByTestId('week-second-1').click();
  await see(page, 'insert');
  await page.getByTestId('insert').click();
  await see(page, 'intro', 'Автозаводский и Ленинский районы');
  await page.getByTestId('intro-go').click();
  await see(page, 'map-osm', 'OpenStreetMap');
  await page.getByTestId('map-back').click();
  await put(SECOND[0]);
  await page.getByTestId('title-week').click();
  await see(page, 'station-week-title', 'Вторая неделя');
  await see(page, 'station-next', 'Смена 2');
  await page.getByTestId('station-next').click();
  await see(page, 'insert');
  await page.getByTestId('insert').click();
  await see(page, 'intro', 'Гололёд');
  await page.getByTestId('intro-go').click();
  await see(page, 'shift-conditions', 'Гололёд');
  await snap(page, 'second-week-ice');
  await page.getByTestId('map-back').click();
  await put(SECOND[1]);
  await page.getByTestId('title-start').click();
  await page.getByTestId('week-second-3').click();
  await see(page, 'insert');
  await page.getByTestId('insert').click();
  await see(page, 'intro', 'закрыта Городская больница № 73');
  await page.getByTestId('intro-go').click();
  await see(page, 'shift-conditions', 'Городская больница № 73');
  await page.getByTestId('map-back').click();
  await put(SECOND[6]);
  await page.getByTestId('title-start').click();
  await page.getByTestId('week-end-open-second').click();
  await see(page, 'week-end', 'Вторая неделя');
  await see(page, 'week-end-7', 'Воскресенье, день');
  await snap(page, 'second-week-end');
  await page.close();

  // граница ошибок (путь к 1.0, В1): заглавный экран падает при рисовании (`?crash=1`, один раз) — вместо пустого
  // экрана «Что-то пошло не так», ошибка — в журнале сбоев и в отчёте. Своя страница: ошибка в её консоли — та самая
  {
    const crash = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: VS });
    const own: string[] = [];
    crash.on('console', m => { if (m.type() === 'error') own.push(m.text()); });
    crash.on('pageerror', e => own.push(String(e)));
    await crash.goto(`${origin}/?crash=1`);
    await see(crash, 'crash-screen', 'Что-то пошло не так');
    await snap(crash, 'crash');
    await crash.getByTestId('crash-report').click();
    await see(crash, 'report-text', 'Экран: title');
    await see(crash, 'report-text', ' render] ');
    await see(crash, 'report-text', 'error boundary probe');
    await crash.getByTestId('report-back').click();
    await see(crash, 'title-name');
    await crash.close();
    const foreign = own.filter(e => !e.includes('error boundary probe') && !/The above error occurred|ErrorBoundary/.test(e));
    if (foreign.length) throw new Error(`ошибки в консоли страницы сбоя:\n${foreign.join('\n')}`);
  }

  // загрузка смены (премиум-отделка): какая смена начинается и шаги с настоящим ходом. В браузере шаги идут одним
  // куском — экран не успеть снять; `?loading=hold` держит его, пока не коснутся: все шаги сделаны, 100 %
  {
    const load = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
    load.on('console', m => { if (m.type() === 'error') errors.push('load: ' + m.text()); });
    load.on('pageerror', e => errors.push(String(e)));
    await load.goto(`${origin}/?loading=hold`);
    await load.getByTestId('title-start').click();
    await load.getByTestId('week-1').click();
    await see(load, 'loading-shift', 'Понедельник, утро');
    await load.getByTestId('loading-percent').filter({ hasText: '100' }).waitFor({ state: 'visible', timeout: 15000 });
    checks++;
    await see(load, 'loading', 'Карта района');
    await snap(load, 'loading');
    await load.getByTestId('loading').click();
    await see(load, 'insert');
    await load.close();
  }

  if (errors.length) throw new Error(`ошибки в консоли:\n${errors.join('\n')}`);
  console.log(`сценарий пройден: ${checks} проверок, ${shot} снимков в ${OUT}`);
} finally {
  await browser.close();
  server.stop(true);
}
