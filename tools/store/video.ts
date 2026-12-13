// Из Nefeste/nardy: tools/store/video.ts @ d0ffd28 — запись CDP, хронометраж, склейка FFmpeg.
// Сценарий и формат портретной игры — docs/specs/2026-12-store-video.md.
// Из корня после экспорта веб-сборки: bun tools/store/video.ts [--loop]
import { chromium, type CDPSession, type Page } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type Film, shoot } from './shots';

const ROOT = join(import.meta.dir, '../..');
const OUT = join(ROOT, 'store/video/dispatcher-ru.mp4');
const LOOP = join(ROOT, 'store/site/loop.mp4');
const scene = (name: string) => join(ROOT, 'assets/scenes/insert-' + name + '.mp4');
const ff = (...args: string[]) => execFileSync('ffmpeg', ['-nostdin', '-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
const h264 = (crf = 18) => ['-c:v', 'libx264', '-threads', '4', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', String(crf), '-movflags', '+faststart', '-an'];

interface Frame { t: number; jpeg: Buffer }
interface Segment { frames: Frame[]; start: number; end: number }

/** Плёнка: куски экранной записи страниц, склеенные встык. Пока снимаются куски — время идёт, между ними — нет. */
class Reel {
  segments: Segment[] = [];
  private cdp: CDPSession | null = null;
  private seg: Segment | null = null;

  async start(p: Page): Promise<void> {
    this.cdp = await p.context().newCDPSession(p);
    const seg: Segment = { frames: [], start: Date.now() / 1000, end: 0 };
    this.seg = seg;
    const cdp = this.cdp;
    cdp.on('Page.screencastFrame', f => {
      seg.frames.push({ t: f.metadata.timestamp ?? Date.now() / 1000, jpeg: Buffer.from(f.data, 'base64') });
      void cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  }

  async stop(): Promise<void> {
    if (!this.cdp || !this.seg) return;
    this.seg.end = Date.now() / 1000;
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    await this.cdp.detach().catch(() => {});
    if (this.seg.frames.length) this.segments.push(this.seg);
    this.cdp = null;
    this.seg = null;
  }

  /** Снять `fn` на странице `p`. */
  async film(p: Page, fn: () => Promise<void>): Promise<void> {
    await this.start(p);
    // первый кадр приходит не сразу: короткая пауза, чтобы кусок не начинался с пустоты
    await p.waitForTimeout(500);
    try { await fn(); } finally { await this.stop(); }
  }
}

type Shot = Parameters<Film>[1];
type Part = [Shot | 'start' | 'depart', number, string, string];
const parts: Part[] = [
  ['start', 4, 'Заступайте на смену', 'Диспетчерская скорой помощи. Нижний Новгород.'],
  ['01-call', 7, 'Что случилось?', 'Сын звонит за маму. Какие вопросы задать, пока другие ждут на линии?'],
  ['02-crews', 4, 'Кого отправить?', 'Сравните время в пути у свободных бригад.'],
  ['03-map', 5, 'Дорога к дому', 'Проверьте адрес и маршрут до отправки.'],
  ['depart', 5, 'Бригада выехала', 'Эта машина занята. Кто поедет на следующий вызов?'],
  ['04-report', 6, 'Смена окончена', 'Сколько бригад успело вовремя? Посмотрите, где потеряли минуты.'],
  ['05-call-review', 5, 'Вернитесь к звонку', 'В разборе видно, что вы знали в момент решения.'],
  ['06-station', 6, 'Перерыв на станции', 'Фонд ограничен. Решите, кому пополнить укладки.'],
  ['07-week', 4, 'Семь смен', 'Первая неделя бесплатна. За каждую смену остаётся лучший результат.'],
  ['08-desk', 5, 'Зимняя неделя', 'Автозаводский и Ленинский районы. В гололёд бригады едут медленнее.'],
  ['09-winter', 4, 'Другой берег', 'Оцените расстояние до вызова в новом районе.'],
  ['10-free', 5, 'Свободная смена', 'Выберите район, погоду и состав бригад. Зимняя неделя и свободная смена открываются одной покупкой.'],
];

function background(title: string, line: string, paid: boolean) {
  const img = (path: string) => readFileSync(join(ROOT, path)).toString('base64');
  const fonts = [['Kurale', 'kurale/400Regular/Kurale_400Regular'], ['Onest', 'onest/400Regular/Onest_400Regular'],
    ['Strong', 'onest/600SemiBold/Onest_600SemiBold']].map(([family, path]) =>
    `@font-face{font-family:${family};src:url(data:font/ttf;base64,${img('node_modules/@expo-google-fonts/' + path + '.ttf')})}`).join('');
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
  *{box-sizing:border-box;margin:0}
  body{width:1920px;height:1080px;color:#f2f7f4;background:#071a1c;
    background-image:linear-gradient(90deg,rgba(6,28,30,.98),rgba(6,28,30,.83) 50%,rgba(4,21,22,.5)),
    url(data:image/jpeg;base64,${img('assets/scenes/title-hall.jpg')});background-size:cover;background-position:center 51%}
  header,article,footer{position:absolute;left:120px}
  header{top:86px;font:62px Kurale;display:flex;align-items:center;gap:18px}
  b{font:50px/66px Kurale;padding:0 19px;border-radius:38px;background:#b3162f;color:white}
  article{top:294px;width:944px}
  small{font:30px Strong;color:#f2d28a}
  h1{font:88px/1.15 Kurale;margin:28px 0 24px}
  i{display:block;width:90px;height:5px;background:#db364d}
  p{font:44px/1.34 Onest;color:#d9e8e5;margin-top:38px;max-width:875px}
  footer{font:27px Onest;bottom:94px;color:#bbd2cd}
  aside{position:absolute;left:1168px;top:16px;width:600px;height:1048px;background:#071416;border:2px solid #537775;border-radius:17px}
  </style><header>Диспетчер <b>03</b></header><article><small>${paid ? 'Продолжение · разовая покупка' : 'Первая неделя · бесплатно'}</small>
  <h1>${title}</h1><i></i><p>${line}</p></article><aside></aside>
  <footer>Это игра. Если нужна помощь — звоните 103 или 112.</footer>`;
}

// Команды и ожидание загрузки на разных машинах занимают разное время.
// Сохраняем порядок и относительное время кадров. С первой и последней реплики даём время прочесть текст.
function frames(dir: string, name: string, seg: Segment, duration: number) {
  if (!seg?.frames.length) throw new Error('Нет записи ' + name);
  const list: string[] = [];
  const first = seg.frames[0].t, last = seg.frames.at(-1)!.t;
  const room = duration * 0.58;
  for (const [i, f] of seg.frames.entries()) {
    const file = join(dir, name + '-' + i + '.jpg');
    writeFileSync(file, f.jpeg);
    const next = seg.frames[i + 1]?.t ?? f.t;
    const time = last <= first ? duration / seg.frames.length
      : room * (next - f.t) / (last - first) + (i === 0 ? duration * 0.25 : i === seg.frames.length - 1 ? duration * 0.17 : 0);
    list.push("file '" + file + "'", 'duration ' + Math.max(0.001, time).toFixed(4));
  }
  list.push(list[list.length - 2]);
  const path = join(dir, name + '.txt');
  writeFileSync(path, list.join('\n'));
  return ['-f', 'concat', '-safe', '0', '-i', path];
}

async function trailer(dir: string) {
  const clips = new Map<Shot, Segment>();
  await shoot(async (page, name, next) => {
    const reel = new Reel();
    await reel.film(page, next);
    const seg = reel.segments[0];
    if (!seg) throw new Error('Пустой кадр ' + name);
    console.log(name, seg.frames.length);
    clips.set(name, seg);
  });
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const files: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    for (const [key, duration, title, line] of parts) {
      await page.setContent(background(title, line, ['08-desk', '09-winter', '10-free'].includes(key)));
      await page.evaluate(() => document.fonts.ready);
      if (await page.locator('article').evaluate(el => el.getBoundingClientRect().bottom > 900)) throw new Error(title);
      const bg = join(dir, key + '.png');
      await page.screenshot({ path: bg });
      const input = key === 'start' || key === 'depart' ? ['-i', scene(key)] : frames(dir, key, clips.get(key)!, duration);
      const file = join(dir, key + '.mp4');
      // У кадров Chromium и игровых MP4 разный диапазон яркости. Выравниваем до наложения,
      // чтобы при склейке поток оставался BT.709 с одним диапазоном во всех сценах.
      const colour = 'out_range=tv:out_color_matrix=bt709,format=yuv420p';
      ff('-i', bg, ...input, '-filter_complex_threads', '3', '-filter_complex',
        `[0:v]scale=${colour},loop=loop=-1:size=1:start=0,fps=30[bg];` +
        `[1:v]fps=30,scale=576:1024:flags=lanczos:${colour},setsar=1,tpad=stop_mode=clone:stop_duration=10[game];` +
        '[bg][game]overlay=1180:28:shortest=1,setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
        '-frames:v', String(duration * 30), ...h264(), file);
      files.push("file '" + file + "'");
      console.log(title);
    }
  } finally {
    await browser.close();
  }
  const list = join(dir, 'clips.txt');
  writeFileSync(list, files.join('\n'));
  mkdirSync(dirname(OUT), { recursive: true });
  ff('-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', OUT);
}

function loop() {
  // Два игровых плана станции. Фонари и выезд машины остаются в центре альбомного кадра.
  const crop = (y: number) => `crop=540:304:0:${y},scale=960:540,setsar=1,fps=30`;
  ff('-i', scene('depart'), '-i', scene('stop'), '-filter_complex',
    `[0:v]${crop(330)}[a];[1:v]${crop(430)}[b];[a][b]concat=n=2:v=1:a=0,fade=in:d=0.3,fade=out:st=7.7:d=0.3`, ...h264(23), LOOP);
  if (statSync(LOOP).size > 1_500_000) throw new Error('Петля больше 1,5 МБ');
}

if (process.argv.includes('--loop')) loop();
else {
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-video-'));
  try { await trailer(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
