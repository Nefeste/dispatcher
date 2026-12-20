// Из Nefeste/nardy: tools/store/video.ts @ d0ffd28 — запись CDP, хронометраж, склейка FFmpeg.
// Сценарий и формат портретной игры — docs/specs/2026-12-store-video.md.
// Из корня после экспорта веб-сборки: bun tools/store/video.ts [--loop | --background | --check]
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
const h264 = (crf = 18) => ['-c:v', 'libx264', '-threads', '4', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', String(crf), '-movflags', '+faststart'];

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
// Начало каждого плана в секундах, кратно трём кадрам. Последняя фраза рояля оставлена под название.
type Part = [Shot | 'start' | 'depart' | 'end', number, string, string];
const parts: Part[] = [
  ['start', 0, 'Скорая, слушаю', 'Нижний Новгород. Восемь утра. Вы принимаете первый звонок.'],
  ['01-call', 4, '«Мама как будто не слышит»', 'На линии сын. Что вы спросите у него в первую очередь?'],
  ['02-crews', 10.8, 'Кого отправить?', 'Свободны три бригады. Ближайшей до дома ехать девять минут.'],
  ['03-map', 14.3, 'Улица Весенняя, 19', 'Сверьте адрес и путь бригады на карте Нижнего Новгорода.'],
  ['depart', 20, 'Бригада в пути', 'Кто поедет на следующий вызов?'],
  ['04-report', 25, 'Смена окончена', 'На три экстренных вызова из семи успели вовремя. Где потеряли минуты?'],
  ['05-call-review', 28.9, 'Первый звонок', 'Вернитесь к словам сына. Что вы знали, когда отправили машину?'],
  ['06-station', 32.3, 'На станции', 'Фонд станции ограничен. Чью укладку пополнить первой?'],
  ['07-week', 37.1, 'Семь смен', 'Пройдите неделю на одном уровне сложности и сравните результаты.'],
  ['08-desk', 42, 'Гололёд', 'Зимнее утро в Автозаводском и Ленинском районах. Машины идут медленнее.'],
  ['09-winter', 46.5, 'Другой берег', 'Вызов на проспекте Молодёжном. Сколько времени займёт дорога?'],
  ['10-free', 50.8, 'Свободная смена', 'Выберите район, погоду и состав бригад. Режим откроется вместе с зимней неделей.'],
  ['end', 55.6, 'Диспетчер', 'Семь смен бесплатно'],
];

const warning = 'Это игра. Если нужна помощь — звоните 103 или 112.';

const img = (path: string) => readFileSync(join(ROOT, path)).toString('base64');
const logo = 'Диспетчер <b>03</b>';
function fonts() {
  return [['Kurale', 'kurale/400Regular/Kurale_400Regular'], ['Onest', 'onest/400Regular/Onest_400Regular'],
    ['Strong', 'onest/600SemiBold/Onest_600SemiBold']].map(([family, path]) =>
    `@font-face{font-family:${family};src:url(data:font/ttf;base64,${img('node_modules/@expo-google-fonts/' + path + '.ttf')})}`).join('');
}

function background([key, at, title, line]: Part, poster = false) {
  const end = key === 'end';
  const image = end ? 'pult-desk.png' : 'title-hall.jpg';
  const url = 'data:image/' + (end ? 'png' : 'jpeg') + ';base64,' + img('assets/scenes/' + image);
  const chapter = at >= 42 ? 'Продолжение · разовая покупка' : 'Первая неделя · бесплатно';
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><style>${fonts()}
  *{box-sizing:border-box;margin:0}
  body{width:1920px;height:1080px;color:#f8f8f1;background:#081c20;overflow:hidden}
  main{position:absolute;inset:0;background:linear-gradient(90deg,rgba(4,26,30,.96),rgba(5,31,35,.84) 48%,rgba(2,17,20,.35)),
    linear-gradient(0deg,rgba(3,18,20,.9),transparent 60%),url(${url}) center 52%/cover}
  header,article,footer{position:absolute;left:108px}
  header{top:76px;font:64px/1.2 Kurale;display:flex;align-items:center;gap:20px}
  b{font:52px/74px Kurale;background:#b3162f;border-radius:52px;display:inline-block;text-align:center;width:96px;color:#fff}
  article{top:231px;width:984px;height:570px;display:flex;flex-direction:column;justify-content:center}
  small{font:34px Strong;color:#f3cd86}
  h1{font:96px/1.08 Kurale;margin:32px 0 28px;letter-spacing:-1px;text-wrap:balance}
  p{font:46px/1.32 Onest;color:#e0edeb;max-width:945px;text-wrap:pretty}
  footer{font:31px Onest;bottom:81px;color:#d0e1de;width:957px;display:flex;align-items:center;gap:27px}
  footer span{font:30px Strong;border:2px solid #88a3a0;border-radius:15px;padding:6px 15px;color:white}
  aside{position:absolute;left:1166px;top:14px;width:604px;height:1052px;background:#071416;border:2px solid #6a8f8b;border-radius:18px;box-shadow:0 12px 72px #001517a0}
  .rule{position:absolute;left:108px;top:870px;width:955px;height:3px;background:#42615f}
  .rule:before{content:"";background:#e55062;display:block;height:5px;width:${Math.round((at + 4) / 60 * 955)}px}
  .last main{background:linear-gradient(90deg,#051e21 8%,rgba(5,30,33,.99) 31%,rgba(5,30,33,.91) 43%,rgba(5,30,33,.02) 68%),
    linear-gradient(0deg,rgba(5,24,27,.64),transparent 32%),url(${url}) 325px center / auto 100% no-repeat}
  .last article{width:1240px;top:204px;height:603px}
  .last h1{display:flex;align-items:center;gap:34px;font-size:154px;line-height:1.12;letter-spacing:-3px;margin:32px 0 0}
  .last b{font-size:113px;line-height:148px;width:188px;border-radius:80px}
  .last h2{font:61px Onest;color:#eef5ed;margin:15px 0 65px}
  .last p{font:45px Strong;color:#94e3d2}
  .last small{font:36px Strong}
  .last .rule:before{width:100%}
  </style><body class="${end ? 'last' : ''}"><main></main>
  ${end ? `<article><small>Игра студии «Горница»</small><h1>${logo}</h1><h2>Скорая помощь</h2>
  <p>${poster ? 'Минута на пульте' : line + ' · RuStore'}</p></article>`
    : `<header>${logo}</header><article><small>${chapter}</small><h1>${title}</h1><p>${line}</p></article><aside></aside>`}
  <div class="rule"></div><footer><span>16+</span>${warning}</footer>`;
}

// Команды и ожидание загрузки на разных машинах занимают разное время.
// Сохраняем порядок и относительное время кадров. С первой и последней реплики даём время прочесть текст.
function frames(dir: string, name: string, seg: Segment, duration: number) {
  if (!seg?.frames.length) throw new Error('Нет записи ' + name);
  const list: string[] = [];
  const first = seg.frames[0].t, last = seg.frames.at(-1)!.t;
  // Маршрут должен быть виден до того, как откроется список остальных бригад.
  const hold = name === '03-map' ? 0.55 : name === '04-report' ? 0.56 : 0.25;
  const room = duration * (1 - hold - 0.17);
  for (const [i, f] of seg.frames.entries()) {
    const file = join(dir, name + '-' + i + '.jpg');
    writeFileSync(file, f.jpeg);
    const next = seg.frames[i + 1]?.t ?? f.t;
    const time = last <= first ? duration / seg.frames.length
      : room * (next - f.t) / (last - first) + (i === 0 ? duration * hold : i === seg.frames.length - 1 ? duration * 0.17 : 0);
    list.push("file '" + file + "'", 'duration ' + Math.max(0.001, time).toFixed(4));
  }
  list.push(list[list.length - 2]);
  const path = join(dir, name + '.txt');
  writeFileSync(path, list.join('\n'));
  return ['-f', 'concat', '-safe', '0', '-i', path];
}

const credit = 'Salamander Grand Piano by Alexander Holm (CC BY 3.0, https://creativecommons.org/licenses/by/3.0/, https://tonejs.github.io/audio/salamander/), VSCO 2 CE by Versilian Studios (CC0). Samples transposed, processed and mixed.';

// Музыкальные фразы в 1.1.0. Для звука достаточно самого репозитория, без MIDI и инструментов.
function soundtrack(video: string, out: string) {
  const inputs: string[] = [], mix: string[] = [], labels: string[] = [];
  function add(file: string, at: number, filters: string) {
    const i = labels.length + 1;
    inputs.push('-i', join(ROOT, 'assets', file));
    labels.push('[a' + i + ']');
    mix.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,${filters},adelay=${Math.round(1000 * at)}|${Math.round(1000 * at)}[a${i}]`);
  }
  // Начало в ролике, начало в теме, длина, нарастание и спад (секунды).
  function phrase(name: string, at: number, from: number, length: number, rise: number, fall: number, level: string) {
    add('music/' + name + '.mp3', at, [
      `atrim=start=${from}:duration=${length}`, 'asetpts=PTS-STARTPTS',
      `afade=t=in:d=${rise}:curve=qsin`, `afade=t=out:st=${length - fall}:d=${fall}:curve=qsin`,
      `volume='${level}':eval=frame`,
    ].join(','));
  }
  // Две трели перед снятием трубки. За вопросами оставляем тихий рояль.
  phrase('window', 0, 0, 10.83, 0.034, 0.69, '1-0.78*clip((t-2.36)/0.31,0,1)+0.24*clip((t-4.15)/1.8,0,1)');
  phrase('bridges', 10.56, 19.76, 14.45, 0.27, 0.86, '0.94-0.31*clip((t-9.16)/0.42,0,1)+0.25*clip((t-11.85)/1.2,0,1)');
  phrase('dawn', 24.65, 38.6, 17.48, 0.42, 1.23, '1');
  phrase('window', 41.71, 39.77, 18.29, 0.28, 1.84, '1');
  const fx = (name: string, at: number, db: number) => add('audio/' + name + '.wav', at, 'volume=' + db + 'dB');
  fx('ring', 2.61, -12);
  fx('pickup', 3.93, -1);
  fx('tap', 7.42, -1);
  fx('step', 8.53, 0);
  fx('radio', 14.31, -14);
  fx('send', 19.61, -6);
  fx('depart', 20, -6.5);
  fx('step', 28.91, 0);
  fx('tap', 34.72, -1);
  fx('step', 54.75, 0);
  mix.push(labels.join('') + `amix=inputs=${labels.length}:normalize=0:duration=longest,volume=2.7dB,alimiter=limit=0.81:attack=5:release=80:level=0:latency=1,atrim=duration=60[music]`);
  ff('-i', video, ...inputs, '-filter_complex', mix.join(';'), '-map', '0:v', '-map', '[music]',
    '-c:v', 'copy', '-c:a', 'aac', '-ar', '48000', '-b:a', '192k', '-movflags', '+faststart',
    '-metadata', 'title=Диспетчер 03 — скорая помощь | Минута на пульте', '-metadata', 'artist=Горница',
    '-metadata', 'comment=Свет в окне, Огни на мосту, Перед рассветом. ' + credit, out);
}

async function trailer(dir: string) {
  mkdirSync(dirname(OUT), { recursive: true });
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
    for (const [index, part] of parts.entries()) {
      const [key, at, title] = part;
      const duration = (parts[index + 1]?.[1] ?? 60) - at;
      await page.setContent(background(part));
      await page.evaluate(() => document.fonts.ready);
      if (await page.locator('article').evaluate(el =>
        el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth || el.getBoundingClientRect().bottom >= 870
      )) throw new Error(title);
      const bg = join(dir, key + '.png');
      await page.screenshot({ path: bg });
      const file = join(dir, key + '.mp4');
      const count = String(Math.round(duration * 30));
      const colour = 'out_range=tv:out_color_matrix=bt709,format=yuv420p';
      const params = 'setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
      if (key === 'end') {
        ff('-loop', '1', '-framerate', '30', '-i', bg, '-vf', `scale=${colour},${params}`,
          '-frames:v', count, ...h264(), '-an', file);
        await page.setContent(background(part, true));
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(dirname(OUT), 'poster-ru.png') });
      } else {
        const input = key === 'start' || key === 'depart' ? ['-i', scene(key)] : frames(dir, key, clips.get(key)!, duration);
        // У кадров Chromium и игровых MP4 разный диапазон яркости. Выравниваем до наложения,
        // чтобы при склейке поток оставался BT.709 с одним диапазоном во всех сценах.
        ff('-i', bg, ...input, '-filter_complex_threads', '3', '-filter_complex',
          `[0:v]scale=${colour},loop=loop=-1:size=1:start=0,fps=30[bg];` +
          `[1:v]fps=30,scale=576:1024:flags=lanczos:${colour},setsar=1,tpad=stop_mode=clone:stop_duration=10[game];` +
          '[bg][game]overlay=1180:28:shortest=1,' + params,
          '-frames:v', count, ...h264(), '-an', file);
      }
      files.push("file '" + file + "'");
      console.log(title);
    }
  } finally {
    await browser.close();
  }
  const list = join(dir, 'clips.txt');
  writeFileSync(list, files.join('\n'));
  const video = join(dir, 'picture.mp4');
  ff('-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video);
  soundtrack(video, OUT);
}

// Для отдельного поля «Фоновое видео». Смысл не зависит от звука, нижняя треть свободна от титров.
async function backdrop(dir: string) {
  mkdirSync(dirname(OUT), { recursive: true });
  const label = join(dir, 'label.png');
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.setContent(`<!doctype html><html lang="ru"><meta charset="utf-8"><style>${fonts()}
      body{margin:0;height:1080px;text-align:center;color:#f8f8f1;background:linear-gradient(#03191df5,#051a20d9 24%,transparent 53%,transparent 79%,#0313177d)}
      h1{padding-top:116px;margin:0;display:flex;justify-content:center;align-items:center;gap:26px;font:112px/1.15 Kurale}
      b{font:87px/108px Kurale;background:#b3162f;color:white;border-radius:60px;width:142px}
      p{font:33px Strong;color:#fff;margin:17px 0;text-shadow:0 2px 9px #03191d}
    </style><h1>${logo}</h1><p>16+ · ${warning}</p>`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: label, omitBackground: true });
  } finally {
    await browser.close();
  }
  const clips = ['start', 'depart', 'stop'];
  const crop = [391, 386, 462];
  const chain = clips.map((_, i) =>
    `[${i}:v]crop=540:304:0:${crop[i]},scale=1920:1080:flags=lanczos:out_color_matrix=bt709,setsar=1,fps=30[v${i}]`);
  chain.push('[v0][v1][v2]concat=n=3:v=1:a=0[street]',
    '[street][3:v]overlay=0:0,setparams=range=limited:colorspace=bt709:color_primaries=bt709:color_trc=bt709[v]',
    '[4:a]atrim=start=54.63:duration=12,asetpts=PTS-STARTPTS,aresample=48000,afade=in:d=0.17,afade=out:st=10.52:d=1.48,volume=2dB[a]');
  ff(...clips.flatMap(k => ['-i', scene(k)]), '-i', label, '-i', join(ROOT, 'assets/music/night.mp3'),
    '-filter_complex_threads', '3', '-filter_complex', chain.join(';'), '-map', '[v]', '-map', '[a]',
    ...h264(), '-c:a', 'aac', '-b:a', '192k', '-metadata', 'title=Диспетчер 03 — Ночная линия',
    '-metadata', 'artist=Горница', '-metadata', 'comment=Ночная линия. ' + credit,
    join(dirname(OUT), 'background-ru.mp4'));
}

function loop() {
  // Два игровых плана станции. Фонари и выезд машины остаются в центре альбомного кадра.
  const crop = (y: number) => `crop=540:304:0:${y},scale=960:540,setsar=1,fps=30`;
  ff('-i', scene('depart'), '-i', scene('stop'), '-filter_complex',
    `[0:v]${crop(330)}[a];[1:v]${crop(430)}[b];[a][b]concat=n=2:v=1:a=0,fade=in:d=0.3,fade=out:st=7.7:d=0.3`, ...h264(23), '-an', LOOP);
  if (statSync(LOOP).size > 1_500_000) throw new Error('Петля больше 1,5 МБ');
}

function checkFiles() {
  for (const [file, seconds] of [[OUT, 60], [join(dirname(OUT), 'background-ru.mp4'), 12]] as const) {
    const { streams } = JSON.parse(execFileSync('ffprobe', [
      '-v', 'error', '-show_streams', '-of', 'json', file,
    ], { encoding: 'utf8' }));
    const [video, audio] = streams;
    if (streams.length !== 2 || video.codec_name !== 'h264' || video.pix_fmt !== 'yuv420p' ||
        video.width !== 1920 || video.height !== 1080 || video.avg_frame_rate !== '30/1' ||
        Number(video.nb_frames) !== seconds * 30 || audio.codec_name !== 'aac' ||
        audio.channels !== 2 || Number(audio.sample_rate) !== 48000 ||
        ![video, audio].every(s => Math.abs(Number(s.duration) - seconds) < 0.03)) {
      throw new Error('Проверьте дорожки и длительность ' + file);
    }
    ff('-xerror', '-i', file, '-map', '0:v', '-map', '0:a', '-f', 'null', '-');
    console.log(file, seconds, 'с');
  }
  const poster = readFileSync(join(dirname(OUT), 'poster-ru.png'));
  if (poster.readUInt32BE(16) !== 1920 || poster.readUInt32BE(20) !== 1080) throw new Error('Размер обложки');
}

if (process.argv.includes('--check')) checkFiles();
else if (process.argv.includes('--loop')) loop();
else {
  const dir = mkdtempSync(join(tmpdir(), 'dispatcher-video-'));
  try {
    if (process.argv.includes('--background')) await backdrop(dir);
    else await trailer(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
