// Для прогресса обязательны readGame/writeGame с повтором. Для настроек и диагностики — readRaw/writeRaw. По образцу shelter: src/state/storage.ts @ 396daee.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_SETTINGS, type Settings, parseSettings } from './settings';

/** Ключи хранилища — с версией: изменился смысл — новый ключ и шаг миграции (docs/04-data-model.md). */
export const KEYS = {
  settings: 'dispatcher.settings.v1',
  /** До 0.40.0. Только удаление, доступ по этому ключу не выдаётся. */
  purchase: 'dispatcher.purchase.v1',
  current: 'dispatcher.shift.current.v1',
  continuation: 'dispatcher.shift.continuation.v1',
  history: 'dispatcher.shift.history.v1',
  progress: 'dispatcher.progress.v1',
  /** станция недели: фонд, свои бригады, укладки, журнал фонда, письмо (срез, часть С2) */
  station: 'dispatcher.station.v1',
  /** журнал недели: итоги и пути бригад каждой смены, принятой станцией, — для итога и снимка недели (срез, часть С8) */
  week: 'dispatcher.week.v1',
  /** журнал сбоев: последние 30 ошибок — только в отчёт, который игрок отправляет сам (путь к 1.0, В1) */
  crashlog: 'dispatcher.crashlog.v1',
} as const;

/** Ключ станции или журнала недели после первой (путь к 1.0, В2а): `dispatcher.station.<неделя>.v1`. */
export function weekKey(kind: 'station' | 'week', week: string): string {
  return `dispatcher.${kind}.${week}.v1`;
}

export async function readRaw(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
}

export async function writeRaw(key: string, raw: string | null): Promise<void> {
  try {
    if (raw === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, raw);
  } catch {
    // нет места или нет хранилища — значение живёт, пока приложение открыто
  }
}

export async function loadSettings(): Promise<Settings> {
  const raw = await readRaw(KEYS.settings);
  return raw === null ? { ...DEFAULT_SETTINGS } : parseSettings(raw);
}

export async function saveSettings(s: Settings): Promise<void> {
  await writeRaw(KEYS.settings, JSON.stringify(s));
}

// Потерю прогресса нельзя маскировать под чистую установку. Повторяем ровно ту операцию,
// которая не удалась. Один общий запрос игроку даже при параллельном чтении недель.
let retry: { wait: Promise<void>; resume: () => void } | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(fn => fn());
export function watchStorage(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const storageBlocked = () => retry !== null;
export function retryStorage() {
  retry?.resume();
  retry = null;
  notify();
}

async function reliable<T>(attempt: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await attempt();
    } catch {
      if (!retry) {
        let resume!: () => void;
        const wait = new Promise<void>(resolve => { resume = resolve; });
        retry = { wait, resume };
        notify();
        await wait;
      } else await retry.wait;
    }
  }
}

export const readGame = (key: string) => reliable(() => AsyncStorage.getItem(key));
export const writeGame = (key: string, raw: string | null) =>
  reliable(() => raw === null ? AsyncStorage.removeItem(key) : AsyncStorage.setItem(key, raw));
