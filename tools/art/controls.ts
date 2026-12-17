// Свои пиктограммы на сетке 24 и условная панорама набережной. Как в tools/art/icon.ts,
// растеризуем один раз, чтобы кнопкам не понадобились отдельные поверхности Skia.
// NODE_PATH=… bun tools/art/controls.ts
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const icons = {
  route: 'M7 18h10a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h10M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M22 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  hospital: 'M4 21V4h16v17M2 21h20M9 8v7m6-7v7m-6-4h6',
  radio: 'M7 8V2m6 6V5h4v3M5 8h14v14H5ZM9 12h6M9 15h6M9 18h2M16 2q4 0 5 4',
  next: 'M8 4l8 8-8 8',
  lock: 'M5 10H19V21H5ZM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
  calendar: 'M3 5H21V21H3ZM3 10h18M8 3v4m8-4v4M7 14h2m3 0h4m-9 3h2',
  bag: 'M9 7V4h6v3M2 7h20v14H2ZM2 12h20M10 12v3h4v-3',
  mail: 'M2 5H22V20H2ZM2 6l10 8 10-8',
  ledger: 'M5 3H20V21H5ZM8 3v18M11 8h6m-6 4h4',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4M19 5l-1.4 1.4M5 19l1.4-1.4M19 19l-1.4-1.4',
  moon: 'M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z',
  dusk: 'M2 17h20M6 21h12M6 14a6 6 0 0 1 12 0M12 3v2M3 8l2 1M21 8l-2 1',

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

function van() {
  const wheel = (x: number) => `<circle cx="${x}" cy="62" r="7" fill="#092027"/><circle cx="${x}" cy="62" r="4" fill="#95b9b8"/><circle cx="${x}" cy="62" r="2" fill="#244449"/>`;
  return `<ellipse cx="116" cy="64" rx="47" ry="4" fill="#061f23"/>
    <path d="M80 61V31q0-4 4-4h48q4 0 7 4l9 13 8 2q4 1 4 5v10Z" fill="#dfede5" stroke="#102b30" stroke-width="1.4"/>
    <path d="M81 31q0-3 3-3h48l4 2H81Z" fill="#fffef1"/>
    <path d="M81 53h78v7H81Z" fill="#adc5bf"/>
    <path d="M81 47h78v5H81Z" fill="#b3162f"/>
    <path d="M87 33h15v10H87ZM105 33h14v10h-14ZM129 33h7l8 11h-15Z" fill="#174348"/>
    <path d="M94 33h4l-6 10h-4Zm17 0h4l-6 10h-3Zm21 0h4l6 10h-2Z" fill="#467a7d"/>
    <path d="M125 31v27M86 45h4m40 0h4" stroke="#70918e" stroke-width="1.2"/>
    <path d="M153 52h7v3h-7Z" fill="#fff1b9"/>
    <path d="M81 52h3v4h-3Z" fill="#9f2030"/>
    <path d="M120 26v-4h7v4Z" fill="#62b6f0"/><path d="M127 26v-4h7v4Z" fill="#e5585c"/>
    <path d="M118 26h18" stroke="#0c282d" stroke-width="2"/>
    ${wheel(95)}${wheel(145)}`;
}

// Дорога вдоль реки. Небо и застройка меняются вместе с районом, машина движется отдельным слоем.
function skyline(winter: boolean) {
  const repeat = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const horizon = winter ? '#9aaeba' : '#edac74';
  const blocks = repeat(24, i => {
    const x = i * 17 - 5, h = 10 + i * 23 % 28;
    return `<g transform="translate(${x} ${82-h})"><path fill="${i%2?'#244c51':'#193e46'}" d="M0 0h16v${h}H0Z"/>
      <rect y="-1" width="16" height="1.6" fill="${winter?'#b7cdd3':'#4e6b67'}"/>
      ${repeat(3 * Math.floor(h / 6), j => `<rect x="${2+j%3*5}" y="${3+Math.floor(j/3)*6}" width="2.7" height="3" fill="${(j*3+i)%7<2?'#f4ce83':'#527978'}"/>`)}</g>`;
  });
  return `<defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#0f343d"/><stop offset=".6" stop-color="${winter?'#507487':'#597f7f'}"/><stop offset="1" stop-color="${horizon}"/></linearGradient>
    <radialGradient id="glow"><stop stop-color="#ffe0a2" stop-opacity=".65"/><stop offset="1" stop-color="#ffe0a2" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="384" height="83" fill="url(#sky)"/>
  <circle cx="279" cy="44" r="62" fill="url(#glow)"/><circle cx="279" cy="44" r="18" fill="#ffe3aa"/>
  <path fill="#9cbbb4" opacity=".32" d="M14 25H76L113 29H44ZM142 18H200L225 21H116ZM308 32H384V35H296ZM235 51H298L320 55H211Z"/>
  <path d="M0 38L61 41L132 64L219 60L292 65L358 48L384 49V88H0Z" fill="#3a6066"/>
  ${winter ? repeat(3,i=>`<g transform="translate(${76+i*19} ${16+i*6})"><path d="M0 0H6L9 60H-3Z" fill="#a1594a"/><path d="M0 4H6M0 14H6M-1 24H7" stroke="#e7e7d8" stroke-width="5"/></g>`) :
    `<path d="M0 41L55 38L127 61V67L53 47L0 52Z" fill="#aa6848"/>
    ${[16,54,100].map((x,i)=>`<g transform="translate(${x} ${i===2?29:14})"><path d="M-7 18H7V38H-7Z" fill="#965441"/><path d="M-10 20L0 0L10 20Z" fill="#133a3b"/><path d="M0 0V-4" stroke="#edc27a"/><path d="M-2 23H2V29H-2Z" fill="#102f30"/></g>`).join('')}`}
  ${blocks}
  <rect y="81" width="384" height="26" fill="#366064"/>
  ${repeat(86,i=>`<rect x="${i*53%383}" y="${83+i*7%20}" width="${3+i%12}" height="1.2" fill="${i%5===0?'#d6b37e':'#64928f'}"/>`)}
  <path fill="#0b2a32" d="M0 71H227L367 96H0V91H25V78H0ZM48 93H101V87Q76 71 48 87ZM108 93H161V87Q135 71 108 87ZM168 93H221V87Q194 71 168 87Z" fill-rule="evenodd"/>
  <path d="M0 72H226L364 96" fill="none" stroke="#d0aa78" stroke-width="1.4"/>
  <path d="M0 99H384V150H0Z" fill="#0a2027"/>
  <path d="M0 102H384M0 141H384" stroke="#477376" stroke-width="2"/>
  <path d="M0 136H384" stroke="#b1beb1" stroke-width="2" stroke-dasharray="13 17"/>
  ${[34,179,353].map(x=>`<g transform="translate(${x} 0)"><path d="M0 103V50Q0 46 5 46H19" fill="none" stroke="#102a2e" stroke-width="2.5"/><circle cx="15" cy="48" r="18" fill="url(#glow)"/><rect x="9" y="46" width="13" height="3" rx="1" fill="#fff2c2"/></g>`).join('')}
  ${winter ? repeat(70, i=>`<circle cx="${i*53%384}" cy="${i*37%103}" r=".9" fill="#d7e7ef" opacity=".7"/>`) : ''}`;
}

// Вечер на набережной. Левая часть прозрачна под итоговое число.
function shiftEnd() {
  const blocks = Array.from({ length: 14 }, (_, i) => {
    const x = i * 15, y = 15 + (i * 23) % 22;
    const lights = Array.from({ length: 12 }, (_, j) => (i + j * 7) % 5 < 2 ?
      `<rect x="${x + 2 + j % 3 * 4}" y="${y + 3 + Math.floor(j / 3) * 5}" width="2" height="2.6" fill="${(i + j) % 3 ? '#73ada6' : '#f1ca84'}"/>` : '').join('');
    return `<path fill="${i % 2 ? '#285958' : '#214b4d'}" d="M${x} ${y}h14V53h-14Z"/>${lights}`;
  }).join('');
  return `<defs>
    <linearGradient id="sky" x2="0" y2="1"><stop stop-color="#113636"/><stop offset="1" stop-color="#63978b"/></linearGradient>
    <linearGradient id="fade"><stop stop-color="white" stop-opacity="0"/><stop stop-color="white" offset=".32"/><stop stop-color="white" offset=".79"/><stop stop-color="white" stop-opacity="0" offset="1"/></linearGradient>
    <mask id="crop"><rect width="200" height="78" fill="url(#fade)"/></mask>
  </defs>
  <g mask="url(#crop)">
    <rect width="200" height="54" fill="url(#sky)"/>
    <circle cx="68" cy="23" r="12" fill="#f8d996"/>
    <path d="M9 40L67 28l13 2 52-10 30 7 38-14v41H9Z" fill="#3a7170"/>
    ${blocks}
    <path d="M0 43h200v14H0Z" fill="#173c40"/>
    <path d="M0 48h200M0 52h200" stroke="#44827d" stroke-width="1"/>
    <path d="M18 55h182v20H18Z" fill="#103134"/>
    <path d="M170 55V11q0-4-4-4h-13M71 55V19q0-3-3-3h-9" fill="none" stroke="#143238" stroke-width="2"/>
    <path d="M150 8h9M57 17h7" stroke="#ffe3a7" stroke-width="2" stroke-linecap="round"/>
    <path d="M39 66h19m6 0h11m95 0h27M90 71h51" stroke="#467671" stroke-width="1.5"/>
    ${van()}
  </g>`;
}

// Гарнитура и шнур — рельефная клавиша первого экрана.
function phones() {
  return `<defs>
    <linearGradient id="steel" x2="0" y2="1"><stop stop-color="#eaf7ee"/><stop offset=".55" stop-color="#7da5a2"/><stop offset="1" stop-color="#28464d"/></linearGradient>
    <linearGradient id="cup"><stop stop-color="#17292f"/><stop offset=".42" stop-color="#416062"/><stop offset="1" stop-color="#0b1c21"/></linearGradient>
  </defs>
  <ellipse cx="36" cy="56" rx="30" ry="3" fill="#400c22" opacity=".38"/>
  <g transform="rotate(-10 34 32)" stroke-linecap="round">
    <path d="M10 33C1 -3 66 -7 57 34" stroke="#071c21" stroke-width="6" fill="none"/>
    <path d="M10 33C1 -3 66 -7 57 34" stroke="url(#steel)" stroke-width="4" fill="none"/>
    <path d="M13 19C19 4 48 2 54 19" fill="none" stroke="#12272d" stroke-width="7"/>
    <path d="M12 16C20 2 45 0 54 15" fill="none" stroke="#4f7373" stroke-width="2"/>
    ${[0,1].map(i=>`<g transform="${i?'translate(67 0) scale(-1 1)':''} rotate(-9 13 38)">
      <rect x="10" y="25" width="13" height="24" rx="5" fill="#081b20"/>
      <rect x="11" y="26" width="10" height="20" rx="4" fill="url(#cup)"/>
      <rect x="4" y="27" width="11" height="20" rx="5" fill="url(#steel)"/>
      <rect x="4" y="29" width="9" height="16" rx="4" fill="#163036"/>
      <path d="M9 23v8" stroke="#f7d299" stroke-width="3"/>
      <circle cx="8" cy="35" r="3" fill="#0b191b" stroke="#617f7b"/>
    </g>`).join('')}
    <path d="M59 36Q57 53 36 52" fill="none" stroke="#0e2126" stroke-width="3"/>
    <path d="M59 36Q57 52 36 51" fill="none" stroke="#aecac1"/>
    <rect x="27" y="48" width="15" height="8" rx="4" fill="#102128"/><path d="M30 50h7" stroke="#658381" stroke-width="1.5"/>
  </g>`;
}

// Условные панорамы. В центре — мост и башни, на второй неделе — завод и заснеженная улица.
function district(winter: boolean) {
  const repeat = (n: number, fn: (i: number) => string) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  const factory = `<rect width="360" height="92" fill="#365b72"/>
    <circle cx="305" cy="31" r="18" fill="#d7edeb"/>
    ${repeat(20,i=>`<rect x="${i*19}" y="${28+i*13%18}" width="18" height="42" fill="#567482"/>`)}
    ${[210,224,256].map((x,i)=>`<g transform="translate(${x} ${8+i*6})"><path fill="#a65e4c" d="M0 0H6L8 55H-2Z"/><path stroke="#e3eae0" stroke-width="5" d="M0 4H6M-1 15H7M-1 26H7"/></g>`).join('')}
    <path fill="#1b373f" d="M0 61H163l22-15v12l22-15v12l22-15v12l22-15v16h109v27H0Z"/>
    <path fill="#a8c9d0" d="M0 74H360V92H0Z"/>
    <path fill="#294652" d="M269 67V40H327V67H360V75H247V67Z"/>
    <path d="M262 40h72M265 43h65" stroke="#e5eeec" stroke-width="2"/>
    ${repeat(19,i=>`<rect x="${171+i*10}" y="${i>9&&i<16?49:60}" width="6" height="9" fill="${i%4?'#eec681':'#637c85'}"/>`)}
    ${[179,244,337,351].map((x,i)=>`<g transform="translate(${x} ${i%2?47:38})"><path fill="#123235" d="M0 0L13 36H-13Z"/><path fill="#ccdfdf" d="M0 0L6 17L0 13L-6 17Z"/></g>`).join('')}
    <path d="M0 88H360" stroke="#597889" stroke-width="7"/>
    ${repeat(56,i=>`<circle cx="${160+i*43%199}" cy="${i*29%82}" r="1" fill="#fcfcfc" opacity=".75"/>`)}`;
  return `${winter ? factory : river()}<defs><linearGradient id="fade"><stop offset=".35" stop-color="#0c3335"/><stop offset=".58" stop-color="#0c3335" stop-opacity=".72"/><stop offset=".71" stop-color="#0c3335" stop-opacity=".13"/><stop offset="1" stop-color="#0c3335" stop-opacity="0"/></linearGradient></defs><rect width="360" height="92" fill="url(#fade)"/>`;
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
  await draw('shift-end', 200, 78, shiftEnd());
  await draw('road-center', 384, 150, skyline(false));
  await draw('road-winter', 384, 150, skyline(true));
  await draw('road-van', 96, 52, `<g transform="translate(-69 -19)">${van()}</g>`);
  await draw('phones', 68, 60, phones());
  await draw('center', 360, 92, district(false));
  await draw('factory', 360, 92, district(true));
  await draw('trace', 108, 24, `<path d="M0 12H25L30 9L33 12H43L47 2L52 22L57 8L61 12H73Q78 3 83 12H108" stroke="#ff6575" fill="none" stroke-width="2" stroke-linejoin="round"/>`);
  await draw('river', 360, 92, river());
} finally {
  await browser.close();
}
