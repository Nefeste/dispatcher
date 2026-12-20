// Настройки игрока: автопауза на новом звонке, звук и «меньше движения» (ADR устава 0023, правило 6;
// docs/08-game-design.md, §10). Чистые функции: разбор сохранённой строки и что действует, если игрок
// «меньше движения» не трогал, — как в системе телефона. Читает и пишет их src/state/storage.ts.
// Разбор строки — из shelter: src/state/settings.ts @ 396daee, изменено: плюс автопауза.

export interface Settings {
  /** новый звонок ставит мир на паузу (ADR 0003) */
  autopause: boolean;
  sound: boolean;
  music: boolean;
  musicVolume: number;
  soundVolume: number;
  /** короткий отклик телефона на новый звонок (docs/08-game-design.md, §11) */
  haptics: boolean;
  /** «меньше движения»; не задано — как в системе телефона */
  lessMotion?: boolean;
  /** «Мягкий исход» (срез, С3; решение владельца #25): третья ступень исхода — «помощь опоздала, состояние тяжёлое»
   *  вместо слов о смерти; выключен по умолчанию, последствия на станции от него не меняются */
  softOutcome: boolean;
  /** размер текста — ступень 0–2 (§12 геймдизайна; срез, С8б): обычный, крупнее, крупный */
  textSize: 0 | 1 | 2;
}

export const DEFAULT_SETTINGS: Settings = { autopause: true, sound: true, music: true, musicVolume: 25, soundVolume: 80, haptics: true, softOutcome: false, textSize: 0 };

function volume(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 5 && value <= 100 && value % 5 === 0 ? value : fallback;
}

/** Сохранённая строка → настройки; мусор и пусто — по умолчанию. */
export function parseSettings(raw: string | null): Settings {
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : {};
    const s = v && typeof v === 'object' ? (v as Partial<Settings>) : {};
    const textSize = s.textSize === 1 || s.textSize === 2 ? s.textSize : 0;
    const sound = s.sound !== false;
    const out: Settings = {
      autopause: s.autopause !== false, sound, haptics: s.haptics !== false, softOutcome: s.softOutcome === true, textSize,
      // До 1.1 был общий выключатель. Сохранённая тишина распространяется на оба канала.
      music: typeof s.music === 'boolean' ? s.music : sound,
      soundVolume: volume(s.soundVolume, DEFAULT_SETTINGS.soundVolume),
      musicVolume: volume(s.musicVolume, DEFAULT_SETTINGS.musicVolume),
    };
    if (typeof s.lessMotion === 'boolean') out.lessMotion = s.lessMotion;
    return out;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Действует ли «меньше движения»: выбор игрока, а если он не выбирал — системная настройка. */
export function lessMotionOf(s: Settings, system: boolean): boolean {
  return s.lessMotion ?? system;
}
