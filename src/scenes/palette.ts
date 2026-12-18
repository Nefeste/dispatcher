// Цвета сцен (ADR 0009; docs/13-art.md): программа диспетчерской на мониторах — тёмная тема, как вечером; рамки,
// зал, перегородка. Цвета предметов из Blender — в src/art/palette.ts, токены студии — в src/ui/theme.ts.
import { COLORS } from '../art/palette';
import { C } from '../ui/theme';

/** Программа диспетчерской на мониторе. */
export const UI = {
  bg: '#081f21',
  panel: '#113735',
  line: '#37615f',
  text: '#f2f7f4',
  dim: '#bbd2cd',
  red: '#ff8491',
  green: '#91e2c9',
  amber: '#f2d28a',
  blue: '#97c9ed',
} as const;

/* Кромки клавиш на пульте и в меню. */
export const KEY = {
  primary: { backgroundColor: C.kumach, borderColor: '#dc5360', borderTopColor: '#fb8993', borderBottomColor: '#74152a' },
  urgent: { backgroundColor: '#865206', borderColor: '#bd8f46', borderTopColor: UI.amber, borderBottomColor: '#4c330e' },
  secondary: { backgroundColor: '#154140', borderColor: UI.line, borderTopColor: '#52817d', borderBottomColor: '#092829' },
} as const;

/** Стекло программы (docs/13-art.md, §7): окна и панели поверх зала и карты — полупрозрачные, с тонкой линией. */
export const GLASS = {
  /** окно поверх картинки зала */
  window: 'rgba(8,31,33,0.96)',
  /** строка и карточка внутри окна или прямо на фоне */
  panel: 'rgba(17,55,53,0.93)',
  /** под пальцем */
  pressed: 'rgba(28,78,75,0.98)',
  /** светлая кромка стекла сверху */
  edge: 'rgba(174,231,219,0.35)',
  /** затемнение под окном поверх сцены */
  scrim: 'rgba(3,14,16,0.62)',
} as const;

/** Форма вызова: цвет и буква — цвет никогда не единственный знак (docs/08-game-design.md, §11). */
export const FORM = { emergency: UI.red, urgent: UI.amber } as const;

export const SCENE = {
  hallTop: '#071a1c',
  hallBottom: '#0d302f',
  partition: COLORS.partition,
  partitionShade: '#28342d',
  bezel: '#14171a',
  bezelEdge: '#2a2f34',
  led: '#8fd3a8',
  underDesk: '#101315',
  lamp: C.kumach,
  lcdPhone: '#a9c7b1',
  lcdPhoneInk: '#13261a',
  lcdRadio: '#e0b45a',
  lcdRadioInk: '#2a1a05',
} as const;

/** Стекло рабочего монитора, ориентир dispatcher-v1. */
export const DESK = {
  bg: '#092b2b', light: '#123e3c', rule: '#3d6764', ink: '#ffffff',
  dim: '#c3d7d3', link: '#a5e3d7', edge: '#dc5360', urgent: '#885707', ready: '#4dd987', busy: '#47232d',
} as const;
