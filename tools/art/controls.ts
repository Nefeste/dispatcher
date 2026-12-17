// Свои пиктограммы на сетке 24 и условная панорама набережной. Как в tools/art/icon.ts,
// растеризуем один раз, чтобы кнопкам не понадобились отдельные поверхности Skia.
// NODE_PATH=… bun tools/art/controls.ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const icons = {
  autopause: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M10 9v6m4-6v6',
  sound: 'M3 9h4l5-5v16l-5-5H3ZM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12',
  haptics: 'M7 4h10v16H7ZM4 8v8m16-8v8M1 10v4m22-4v4M11 17h2',
  lessMotion: 'M2 8h5M1 12h4m-3 4h5m3-12 11 8-11 8Z',
  softOutcome: 'M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z',
  textSize: 'M3 20 9 4l6 16M5 15h8m2-5h7m-3.5 0v10',
  check: 'M4 12l5 5L20 6',
  pin: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  message: 'M3 4h18v13H10l-6 4v-4H3ZM7 9h10M7 13h6',

  back: 'M21 12H3m8-8-8 8 8 8',
  headset: 'M3 14v-3a9 9 0 0 1 18 0v6q0 4-5 4h-3M3 11h4v7H5q-2 0-2-2ZM21 11h-4v6h4M11 21h3',
  settings: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  info: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0M11 11h1v6m-1.5 0h3M12 7v.4',
  map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17',
  desk: 'M2 4H22V17H2ZM12 17v4m-5 0h10M6 13l3-3 3 2 5-5',
  pulse: 'M1 12h5L10 3l4 18 4-9h5',
  van: 'M3 18H1.5V6H15l4 6 3 1v5h-2M8 18h7m-2-12v6h6M6 3h3M4 10h5m-5 3h3M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M20 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
  clipboard: 'M8 5H4V22H20V5H16M8 3h8v4H8ZM8 12h8m-8 5h5',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  again: 'M4 10a8.5 8.5 0 1 1 1 7M3 4v7h7',
};

// Низкий берег, высокий берег с башнями, пролёты моста и свет на воде.
function river() {
  const repeat = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  return `<rect width="360" height="92" fill="#19484e"/>
    <circle cx="104" cy="37" r="19" fill="#f6d294"/>
    <path fill="#366468" d="M0 47L84 43 130 49 197 35 254 38 332 27 360 29V66H0Z"/>
    <g fill="#71908b" opacity=".6"><path d="M0 19H38L60 22H0ZM67 28H101L80 30H49ZM119 12H159L199 15H141Z"/></g>
    ${repeat(33,i=>`<rect x="${i*11}" y="${32+(i*17)%13}" width="10" height="23" fill="#2a555b"/>`)}
    <path fill="#103338" d="M0 44L61 48 123 54 176 50 217 37 279 29 360 30V68H0Z"/>
    <path fill="#a86850" d="M195 41L268 25 360 27V35L270 34 195 48Z"/>
    ${[212,263,326].map((x,i)=>`<g transform="translate(${x} ${i===0?15:4})"><path fill="#c3845e" d="M-6 15H6V32H-6Z"/><path fill="#0a292e" d="M-8 16L0 1 8 16ZM-2 20H2V24H-2Z"/><path d="M0 1V-2" stroke="#f5cc88"/></g>`).join('')}
    <path fill="#255258" d="M0 66H360V92H0Z"/>
    <path fill="#09292d" d="M0 41H240L268 36 360 34V61L196 66V55Q173 40 150 55V66H143V55Q117 40 91 55V66H84V55Q58 40 32 55V66H25V55L0 47Z"/>
    <path d="M0 41H235" stroke="#e0b07b" stroke-width="1.6"/>
    ${repeat(9,i=>`<path d="M${i*26+12} 41v-8h3" stroke="#112e34" fill="none"/><circle cx="${i*26+15}" cy="33" r="1.3" fill="#ffdfa4"/>`)}
    ${repeat(32,i=>`<rect x="${i*11}" y="${52+(i*13)%9}" width="3" height="1.6" fill="#ebba7a"/>`)}
    ${repeat(67,i=>`<rect x="${(i*79)%360}" y="${67+i*7%25}" width="${3+i*7%18}" height="1.2" fill="${i%6?'#4e7778':'#c99767'}"/>`)}
    <path fill="#09292d" d="M0 76L41 84 64 92H0ZM360 52L298 69 247 79 220 92H360Z"/>
    <path fill="#0b292d" d="M153 74h34l-5 5h-24Z"/><path fill="#f3dfbe" d="M159 70h18v4h-18Z"/> `;
}

const dir = join(import.meta.dir, '../../assets/controls');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 3 });
  async function draw(name: string, width: number, height: number, body: string) {
    await page.setViewportSize({ width, height });
    await page.setContent(`<body style="margin:0"><svg width="${width}" height="${height}">${body}</svg></body>`);
    await page.screenshot({ path: join(dir, name + '.png'), omitBackground: true });
  }
  for (const [name, path] of Object.entries(icons)) {
    await draw(name, 24, 24, `<path d="${path}" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
  }
  await draw('river', 360, 92, river());
} finally {
  await browser.close();
}
