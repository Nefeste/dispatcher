// Графика карточки RuStore и страницы на сайте (store/README.md): значок 512 × 512 без прозрачности — из значка
// приложения (tools/art/icon.ts), баннер 1024 × 500 и картинка для ссылок 1200 × 630 — кадр рабочего места из Blender (assets/scenes/pult-desk.png)
// и название шрифтами студии. Рисует Chromium из Playwright: те же байты на любой машине с теми же шрифтами.
//
//   NODE_PATH=/opt/node22/lib/node_modules bun tools/store/graphics.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const ROOT = join(import.meta.dir, '..', '..');
const OUT = join(ROOT, 'store', 'graphics');
const b64 = (p: string) => readFileSync(join(ROOT, p)).toString('base64');
const font = (p: string) => `url(data:font/ttf;base64,${b64(p)})`;

const css = `
@font-face { font-family: Kurale; src: ${font('node_modules/@expo-google-fonts/kurale/400Regular/Kurale_400Regular.ttf')}; }
@font-face { font-family: Onest; src: ${font('node_modules/@expo-google-fonts/onest/400Regular/Onest_400Regular.ttf')}; }
@font-face { font-family: OnestSB; src: ${font('node_modules/@expo-google-fonts/onest/600SemiBold/Onest_600SemiBold.ttf')}; }
* { margin: 0; box-sizing: border-box; }
body { width: var(--w); height: var(--h); overflow: hidden; background: #071e20; position: relative; }
.desk { position: absolute; left: 36%; width: 73%; height: 100%; background: url(data:image/png;base64,${b64('assets/scenes/pult-desk.png')}) 40% center / cover; }
.fade { position: absolute; inset: 0; background: linear-gradient(90deg, #071e20 35%, rgba(7,30,32,.94) 39%, rgba(7,30,32,.1) 61%, transparent 80%); }
.text { position: absolute; left: 5%; height: 100%; width: 48%; display: flex; flex-direction: column; justify-content: center; gap: 1.9vw; }
h1 { font: 6.6vw/1.15 Kurale; color: #f7f7f2; display: flex; gap: 1.5vw; align-items: center; }
b { font: 4.9vw/6.4vw Kurale; background: #b3162f; color: #fff; padding: 0 1.55vw; border-radius: 4vw; }
p { font: 3vw/1.35 Onest; color: #e8f5f0; }
.tag { font: 1.9vw/1.2 OnestSB; letter-spacing: .08vw; color: #f2d28a; }
hr { border: 0; height: 4px; width: 36vw; background: linear-gradient(90deg, #dc5360 18%, #37615f 18%); }
`;
const html = (w: number, h: number) => `<!doctype html><meta charset="utf-8"><style>:root{--w:${w}px;--h:${h}px}${css}</style>
<div class="desk"></div><div class="fade"></div>
<div class="text"><span class="tag">Нижний Новгород</span><h1>Диспетчер <b>03</b></h1><hr><p>Ваша смена на пульте<br>скорой помощи</p></div>`;

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  // баннер карточки и картинка для ссылок (og, страница сайта) — один рисунок в двух размерах
  for (const [w, h, name] of [[1024, 500, 'feature-1024x500.png'], [1200, 630, 'og-1200x630.png']] as const) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(html(w, h));
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(OUT, name) });
  }
  // значок: значок приложения на его же фоне, без прозрачности (RuStore и сайт требуют квадрат без альфы)
  const icon = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 });
  await icon.setContent(`<!doctype html><style>*{margin:0}body{width:512px;height:512px;background:#ecede6}img{width:512px;height:512px;display:block}</style><img src="data:image/png;base64,${b64('assets/icon.png')}">`);
  await icon.waitForLoadState('load');
  await icon.screenshot({ path: join(OUT, 'icon-512.png'), omitBackground: false });
} finally {
  await browser.close();
}
console.log('store/graphics: icon-512.png, feature-1024x500.png, og-1200x630.png');
