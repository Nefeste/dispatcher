// Раскладка сцены «Разговор» (ADR 0009) — чистая функция: картинка звонящего сверху, строка его ответа поверх неё,
// монитор с опросником под ней: шапка вызова, карточка, вкладки групп вопросов, вопросы группы, решение. Вопросы и
// решение — в нижней половине, под большим пальцем (docs/08-game-design.md, §12); касания — не меньше 44 точек.
import type { Rect } from '../pult/layout';

export interface CallLayout {
  picture: Rect;
  monitor: Rect;
  screen: Rect;
  /** карточка вызова: строки от шапки до вкладок */
  fields: Rect;
  fieldStep: number;
  /** сколько строк карточки помещается */
  rows: number;
  /** полоса вкладок групп вопросов */
  tabs: Rect;
  /** места под вопросы группы до прокрутки */
  questions: Rect[];
  /** где список бригад после решения — на месте вкладок и вопросов */
  choice: Rect;
  forms: Rect[];
}

/** Картинка звонящего — 9 : 8 (blender/caller.py); на длинном экране обрезается по бокам («cover»). */
const PICTURE_ASPECT = 8 / 9;
const GAP = 6;
const TAP_MIN = 44;
const HEAD_MIN = 34;

/** `s` — множитель размера текста (src/ui/textScale.ts): касания, шапка и шаг строк карточки растут вместе со шрифтом. */
export function callLayout(width: number, height: number, s = 1): CallLayout {
  const TAP = Math.max(48, Math.round(TAP_MIN * s));
  const HEAD = Math.round(HEAD_MIN * s);
  // низ экрана монитора от картинки не зависит: решение, вопросы и вкладки считаются от него снизу вверх
  const bottom = height - 14;
  const formY = bottom - TAP - 10;
  const fieldStep = Math.round(22 * s);
  // Речь занимает до трёх строк, вопрос — до двух. Если высоты не хватает,
  // оставляем меньше рядов в прокручиваемом опроснике.
  const minPicture = Math.ceil(111 * s + 59);
  const room = formY - GAP * 3 - TAP - HEAD - 2 - 2 * fieldStep - minPicture;
  const gridRows = Math.min(4, Math.max(2, Math.floor(room / (TAP + GAP))));
  const idealHeight = Math.max(height * 0.31, Math.min(width * PICTURE_ASPECT, height * 0.33));
  const topLimit = idealHeight + HEAD + 2 + 2 * fieldStep + GAP * 2 + TAP;
  const idealGrid = Math.min(formY - GAP - gridRows * (TAP + GAP), gridRows < 4 ? topLimit : height);
  const roomAbove = idealGrid - 2 * GAP - TAP - HEAD - 2;
  // Системные панели могут отнять целый ряд. Полный текст всегда доступен по «Что узнали».
  const ph = Math.max(minPicture, Math.min(idealHeight, roomAbove - 2 * fieldStep));
  const tabsY = Math.max(idealGrid - GAP - TAP, ph + HEAD + 2);
  const gridTop = tabsY + GAP + TAP;
  const picture = { x: 0, y: 0, w: width, h: ph };
  const monitor = { x: 6, y: ph - 6, w: width - 12, h: height - ph };
  const screen = { x: monitor.x + 8, y: monitor.y + 8, w: monitor.w - 16, h: monitor.h - 16 };
  const inner = { x: screen.x + 12, w: screen.w - 24 };
  const forms: Rect[] = [];
  const margin = width / s < 330 ? screen.x + 3 : inner.x;
  const fw = (width - 2 * margin - GAP * 2) / 3;
  for (let i = 0; i < 3; i++) forms.push({ x: margin + i * (fw + GAP), y: formY, w: fw, h: TAP });
  const qw = (inner.w - GAP) / 2;
  const questions: Rect[] = [];
  for (let i = 0; i < gridRows * 2 && (i < 2 || gridTop + Math.floor(i / 2) * (TAP + GAP) + TAP <= formY - GAP); i++) questions.push({ x: inner.x + (i % 2) * (qw + GAP), y: gridTop + Math.floor(i / 2) * (TAP + GAP), w: qw, h: TAP });
  const tabs = { x: inner.x, y: tabsY, w: inner.w, h: TAP };
  const fields = { x: screen.x, y: screen.y + HEAD, w: screen.w, h: Math.max(0, tabs.y - GAP - screen.y - HEAD) };
  const rows = Math.floor(fields.h / fieldStep);
  const choice = { x: screen.x, y: tabs.y, w: screen.w, h: formY - GAP - tabs.y };
  return { picture, monitor, screen, fields, fieldStep, rows, tabs, questions, choice, forms };
}

/** Где рисовать картинку звонящего с отношением сторон 9 : 8, чтобы она закрыла окно `box` целиком: по ширине — посередине, по высоте
 *  — от верха кадра. Лишнее срезается снизу, а не поровну сверху и снизу («cover»): голова у кадров — в верхней трети,
 *  и на низком окне (маленький экран, крупный текст) её не срезает. */
export function pictureRect(box: Rect): Rect {
  const w = Math.max(box.w, box.h / PICTURE_ASPECT);
  const h = w * PICTURE_ASPECT;
  return { x: box.x + (box.w - w) / 2, y: box.y, w, h };
}

/** На низком экране крупный ответ закрыл бы лицо. Отводим под портрет отдельное
 *  место слева от вопроса, над самой длинной репликой из трёх строк. */
export function callPortrait(box: Rect, scale: number) {
  const compact = box.h < 111 * scale + 72 || (box.h < box.w * 0.64 && scale > 1);
  const clip = compact
    ? { x: 0, y: 0, w: Math.round(box.w * 0.36), h: Math.min(box.w * 0.38, box.h - 60 * scale - 32) }
    : box;
  const pic = pictureRect(compact ? { ...clip, h: clip.h * 1.45 } : clip);
  return { clip, pic, whoX: compact ? clip.x + clip.w + 12 : 16, compact };
}

/** Строки текста не шире `max` по мерке `measure` — переносом по словам; длинное слово режется. */
export function wrap(text: string, max: number, measure: (s: string) => number, limit = 3): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= max || !line) line = next;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  if (out.length <= limit) return out;
  const cut = out.slice(0, limit);
  cut[limit - 1] = fit(`${cut[limit - 1]} ${out.slice(limit).join(' ')}`, max, measure);
  return cut;
}

/** Подпись кнопки, нарисованной Skia (игра владельца 22.11.2026: текст не должен выходить за кнопку): первый вариант,
 *  что помещается в `max`; не помещается ни один — самый короткий, уменьшенный до `max`; меньше `MIN_SCALE` — ещё и
 *  с многоточием. `scale` — во сколько раз уменьшить шрифт при рисовании. */
export const MIN_SCALE = 0.7;
export function fitLabel(variants: readonly string[], max: number, measure: (s: string) => number): { text: string; scale: number } {
  for (const v of variants) if (measure(v) <= max) return { text: v, scale: 1 };
  const short = [...variants].sort((a, b) => measure(a) - measure(b))[0];
  const scale = max / measure(short);
  if (scale >= MIN_SCALE) return { text: short, scale };
  return { text: fit(short, max / MIN_SCALE, measure), scale: MIN_SCALE };
}

/** Строка не шире `max`: лишнее — многоточием. */
export function fit(text: string, max: number, measure: (s: string) => number): string {
  if (measure(text) <= max) return text;
  let s = text;
  while (s.length > 1 && measure(`${s}…`) > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
