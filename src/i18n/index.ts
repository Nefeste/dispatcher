// Все строки для игрока (AGENTS.md): экраны читают `T.раздел.ключ` в момент отрисовки, не в константах модуля.
// Тексты содержания (звонящие, вопросы, болезни) — в content/. В прототипе — только русский.
import { APP_BUILD, APP_VERSION } from '../version';
import type { LandmarkKind } from '../map/landmarks';
import { LANDMARK_WORDS } from './landmarks';
import { cards } from './cards';

const nb = '\u00a0';
const residents = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, nb);

/** Бригады по рации: «Четвёртая, на месте». */
const ORDINAL = ['Первая', 'Вторая', 'Третья', 'Четвёртая', 'Пятая', 'Шестая', 'Седьмая', 'Восьмая'];

export type RadioWhat = 'scene' | 'ask' | 'door' | 'address' | 'streetSearch' | 'victim' | 'report' | 'died' | 'grave' | 'auto' | 'free' | 'restock' | 'base' | 'recall';
const RADIO = { scene: 'на месте', ask: 'нужна реанимационная', door: 'не можем попасть в подъезд', address: 'адрес не тот', streetSearch: 'не можем найти место', victim: 'на месте второй пострадавший, нужна бригада', report: 'везём, куда?', stay: 'помощь на месте, свободна', died: 'смерть до нашего приезда', grave: 'помощь опоздала, состояние тяжёлое', auto: 'везём в предложенную', free: 'свободна', restock: 'укладка пустая, едем пополнять', base: 'на подстанции', recall: 'разворачиваемся на экстренный' } as const;
const RADIO_LCD = { scene: 'НА МЕСТЕ', ask: 'НУЖНА РЕАНИМ.', door: 'ПОДЪЕЗД', address: 'АДРЕС', streetSearch: 'ИЩЕМ МЕСТО', victim: 'ВТОРОЙ', report: 'ДОКЛАД', stay: 'СВОБОДНА', died: 'СМЕРТЬ', grave: 'ТЯЖЁЛЫЙ', auto: 'ВЕЗЁТ', free: 'СВОБОДНА', restock: 'УКЛАДКА', base: 'НА ПОДСТАНЦИИ', recall: 'РАЗВОРОТ' } as const;

/** Секунды отсчёта: «1:05». */
function mmss(s: number): string {
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Игровые рубли фонда станции: «320 тыс. ₽», «−15 тыс. ₽». */
function money(rub: number): string {
  const k = Math.round(Math.abs(rub) / 1000);
  return `${rub < 0 ? '−' : ''}${k}${nb}тыс.${nb}₽`;
}

/** Русское число: 1 звонок, 2 звонка, 5 звонков. */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const landTypes = ['Промышленный', 'Парки и зелень', 'Жилой', 'Деловой', 'Смешанный'];
const landNames = ['Промзоны', 'Зелень', 'Жильё', 'Деловая застройка'];
const decimal = (n: number) => n.toFixed(1).replace('.', ',');
export const T = {
  cards,
  events: {
    bridge: 'Молитовский мост закрыт',
    open: 'Молитовский мост открыт',
    closed: (n: string) => `Больница № ${n} не принимает`,
    accepting: (n: string) => `Больница № ${n} снова принимает`,
    profile: (n: string, profile: string) => `Больница № ${n} не принимает по профилю «${profile}»`,
    schedule: (from: string, to: string, text: string) => `${from}–${to} · ${text}`,
    until: (to: string, text: string) => `${text} до ${to}`,
    history: 'Условия смены',
    detour: 'Бригады в пути получат объезд. Машины на мосту закончат проезд.',
    agreed: 'Пациентов, которых уже везут, и согласованные переводы примут.',
  },
  visits: {
    letter: 'П',
    intro: '«П» на карте — поликлиника. Саквояж показывает врача на пути к дому. Врачи выезжают и по своим вызовам. Управлять ими не нужно.',
    hours: (from: number, to: number) => `Вызовы на дом принимают с ${from}:00 до ${to}:00.`,
    closed: 'Приём завершён.',
    own: (count: number) => `Передано · ${count}`,
    label: (count: number) => `Поликлиника. Передано вызовов на дом — ${count}. Узнать, где врач`,
    background: 'Врач поликлиники на вызове. Его вызвали на дом напрямую.',
    heading: 'Врач поликлиники',
    action: (n: number, stage: string) => `Вызов № ${n} · ${stage}`,
    phase: { waiting: 'передан врачу', going: 'врач едет', there: 'врач у больного', returning: 'врач возвращается' },
  },
  town: {
    open: 'О городе',
    districts: 'Районы города',
    methodHead: 'Как считали',
    populationLabel: 'Население',
    areaLabel: 'Площадь',
    residents,
    year: (y: number) => `${y} г.`,
    land: (i: number) => landNames[i],
    percent: (n: number) => `${decimal(n)} %`,
    share: (i: number, n: number) => `${landNames[i]} ${decimal(n)} %`,
    name: 'Нижний Новгород',
    about: 'Здесь Ока впадает в Волгу. На первой карте Ока разделяет город на нагорную и заречную части. До вызова на другом берегу бригаде придётся ехать через мост.',
    method: 'Тип района определён по размеченной земле. В зелень входят парки, леса, газоны и кладбища. Вода и земля без разметки в расчёт долей не входят. Тип района не влияет на вызовы.',
    sources: 'Население на 1 января по бюллетеням Росстата о муниципальных образованиях за 2023 и 2025 годы. Площадь по границам восьми районов и доли земли по OpenStreetMap на 12 декабря 2026 года.',
    area: (n: number) => `${decimal(n)} км²`,
    population: (d: { population: number; year: number }) => `${residents(d.population)} жителей · ${d.year} г.`,
    type: (kind: number) => landTypes[kind],
    shares: (xs: number[]) => xs.map((x, i) => `${landNames[i]} ${decimal(x)} %`).join(' · '),
    district: 'Район выезда',
  },
  dialog: { reset: 'Сброс недели', call: 'Решение по вызову', station: 'Решение станции', save: 'Сохранение', info: 'Диспетчер 03' },
  common: {
    back: 'Назад',
    cancel: 'Отмена',
  },
  save: {
    blocked: 'Нет доступа к сохранениям',
    error: 'Игра приостановлена. Проверьте свободное место на устройстве и повторите попытку.',
    retry: 'Повторить',
    unknown: 'Не удалось открыть смену',
    preserved: 'Запись сохранена. Проверьте версию игры или сообщите об ошибке через настройки.',
    replace: 'Начать другую смену?',
    warn: (name: string) => `Начатая смена будет потеряна.
${name}`,
    another: 'Начать другую',
    choose: 'Какую смену продолжить?',
    name: (day: string, time: string, level: string) => `${day} · ${time} · ${level}`,
  },
  title: {
    name: 'Диспетчер 03',
    /** логотип: слово — шрифтом Kurale, номер — в метке кумачом, как на значке (docs/13-art.md, §7) */
    logo: { word: 'Диспетчер', no: '03' },
    /** подпись над логотипом */
    over: 'Скорая помощь · пульт',
    /** две пробы прототипа — мелко, под меню */
    probes: 'Проверка устройства',
    lead: 'Смена диспетчера скорой помощи в большом городе.',
    /** ADR 0007: на первом экране, в «Об игре» и в карточке магазина */
    notTraining: `Это игра. Если нужна помощь —${nb}звоните 103 или 112.`,
    start: 'Выбрать смену',
    resume: 'Продолжить смену',
    /** неделя начата и не пройдена — на станцию, к следующей смене (срез, С8) */
    continueWeek: 'Продолжить неделю',
    desk: 'Рабочее место',
    bench: 'Замер',
    settings: 'Настройки',
    about: 'Об игре',
  },
  map: {
    distance: (m: number) => m >= 1000 ? `${m / 1000} км` : `${m} м`,
    title: 'Нижний Новгород: центр и Канавино',
    districts: { 'nn-center': 'Центр и Канавино', 'nn-avtozavod': 'Автозаводский и Ленинский районы' } as Readonly<Record<string, string>>,
    /** ADR 0004: указание OpenStreetMap на карте — всегда */
    osm: '© участники OpenStreetMap',
  },
  desk: {
    title: 'Рабочее место диспетчера',
    hint: 'Проведите пальцем — оглядеться',
    fps: (n: number) => `${n} к/с`,
    loading: 'Готовим рабочее место…',
    /** экраны мониторов — картинки на Skia (src/scenes/desk/screens.ts); данные — пример вызова для эталонного кадра.
     *  Номер пульта и счётчик времени приёма — как в электронной карте вызова (docs/13-art.md, «Рабочее место») */
    call: {
      head: 'Пульт 7 · Вызов № 41 · 17:42',
      timer: 'на линии 01:24',
      rows: [
        ['Адрес', 'ул. Большая Покровская, 12, кв. 5'],
        ['Кто звонит', 'дочь'],
        ['Повод', 'Маме плохо, не встаёт'],
        ['Возраст', '78 лет'],
        ['Спросили', 'в сознании · дышит · давление'],
      ] as readonly (readonly [string, string])[],
      form: 'экстренная',
      crew: 'Бригада 4 · доезд 9 мин',
    },
    crews: {
      head: 'Бригады',
      rows: [
        ['1', 'общепроф.', 'на подстанции', 'free'],
        ['2', 'общепроф.', 'едет · 6 мин', 'drive'],
        ['3', 'реаним.', 'на месте', 'scene'],
        ['4', 'общепроф.', 'едет на вызов 41', 'drive'],
        ['5', 'общепроф.', 'везёт в больницу', 'transport'],
        ['6', 'общепроф.', 'возвращается', 'back'],
      ] as readonly (readonly [string, string, string, string])[],
    },
    wall: {
      head: 'Оперативная обстановка',
      line: 'На линии: 2 · ждут бригаду: 3 · свободно бригад: 1',
      /** табло загрузки рядом с картой, как в зале Московской станции; доли — в screens.ts (пример кадра) */
      board: 'Загрузка',
      bars: ['Ждут звонка', 'Говорят', 'Бригады на вызовах'],
    },
  },
  /** Сцена «Пульт» (ADR 0009): строки на мониторе, экранчики телефона и рации */
  assignment: {
    close: 'К очереди',
    call: (n: number) => `Вызов №${n}`,
    crew: (n: string) => `Бригада ${n}`,
    form: { emergency: 'Экстренный', urgent: 'Неотложный' },
    wait: (sec: number) => `Ждёт ${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`,
    eta: (min: number) => `Доезд ${min} мин`,
    send: (n: string) => `Отправить бригаду ${n}`,
    all: (n: number) => `Все · ${n}`,
    busy: 'Линия занята',
  },
  pult: {
    shift: (n: number) => `Смена ${n}`,
    freeLine: 'Линия свободна',
    freeShort: 'Свободна',
    /** часы смены: часы и минуты от полуночи */
    clock: (secOfDay: number) => {
      const m = Math.floor(secOfDay / 60) % 1440;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    },
    speed: (x: number) => `×${x}`,
    paused: 'пауза',
    line: (n: number) => `Звонки · ${n}`,
    phoneLcd: (n: number) => `ЛИНИЯ ${n}`,
    /** рация: экранчик и строка бригады — «Четвёртая, на месте» */
    radioLcd: (n: number, what: RadioWhat, transport = true) => `${n} · ${RADIO_LCD[what === 'report' && !transport ? 'stay' : what]}`,
    radioSays: (n: number, what: RadioWhat, transport = true) => `«${ORDINAL[n - 1] ?? n}, ${RADIO[what === 'report' && !transport ? 'stay' : what]}»`,
    radioIdle: 'ЭФИР',
    shortForm: { emergency: 'экстр.', urgent: 'неотл.' },
    openQueue: 'Открыть очередь  ›',
    waitingHead: 'Ждут бригаду',
    queue: (n: number) => `Ждут бригаду · ${n}`,
    queueRow: (no: number, form: string) => `№ ${no} · ${form}`,
    queueLabel: (no: number, form: string, min: number, address: string) => `Вызов № ${no}, ${form}, ждёт ${min} минут. ${address}. Открыть вызов`,
    waitingNone: 'В очереди никого',
    /** буква формы (цвет — не единственный знак) и слово */
    forms: { emergency: ['Э', 'экстренная'], urgent: ['Н', 'неотложная'] } as const,
    callNo: (id: string) => `№ ${id.split('.')[1]}`,
    waited: (min: number) => `ждёт ${min} мин`,
    repeats: (n: number) => (n > 0 ? ` · ${n + 1}-й раз` : ''),
    conditions: 'Условия',
    nextChoice: 'До следующего решения  ›',
    closing: 'Приём завершён',
    remaining: {
      ring: 'Ответьте на звонок',
      ask: 'Бригада ждёт решения',
      report: 'Выберите больницу',
      moving: 'Бригады на выезде',
      pending: 'Завершаем вызовы',
    },
    tileLabel: (no: number, form: string, min: number) => `Вызов № ${no}, ${form}, ждёт ${min} минут. Выбрать бригаду`,
    phoneLabel: (n: number) => `Телефон: на линии ${n} ${plural(n, 'звонок', 'звонка', 'звонков')}`,
    /** с последней строкой бригады — её слышно и без экрана (§12 геймдизайна; срез, С8б) */
    radioLabel: (said: string | null) => (said ? `Рация: ${said}. Касание — карточка бригады` : 'Рация: тихо'),
    /** подпись часов для чтения с экрана: время смены и что делает касание (§12 геймдизайна) */
    clockLabel: (clock: string) => `Часы смены: ${clock}. Касание — пауза`,
    speedLabel: (now: string) => `Скорость смены: ${now}`,
  },
  /** Сцена «Разговор» (ADR 0009): звонящий и опросник на мониторе; вопросы и ответы — из content/ (часть П4) */
  call: {
    /** вкладки опросника по группам вопросов (content/questions, group) */
    tabs: { who: 'Кто', vital: 'Сознание', what: 'Что было', see: 'Видно', history: 'Болезни', place: 'Место' } as const,
    learned: 'Что узнали',
    openNotes: 'Что узнали  ›',
    asked: 'Уже спрашивали',
    brief: (no: number) => `№ ${no}`,
    clarification: 'Уточнение',
    unsure: 'Ответ неточный',
    backToCall: 'Вернуться к вызову',
    headNo: (no: number) => `Пульт 7 · Вызов № ${no}`,
    timer: (s: number, brief = false) => `${brief ? '' : 'на линии '}${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
    repeat: 'звонят второй раз',
    /** вызов, переданный в поликлинику, вернулся: звонит её врач (срез, С5) */
    clinicWho: 'Врач поликлиники',
    clinic: {
      emergency: 'Неотложная помощь поликлиники, по вашему вызову. Врач у больного: угроза жизни, нужна скорая — срочно',
      urgent: 'Неотложная помощь поликлиники, по вашему вызову. Врач у больного: нужна больница, пришлите бригаду',
    } as const,
    reason: 'Повод',
    addressLabel: 'Адрес',
    addressUnknown: 'адрес не узнан',
    hintAddress: 'Спросите адрес, чтобы послать бригаду',
    hintHouse: 'Номер дома под вопросом. Переспросите адрес',
    hintStreet: 'Уточните ориентир, чтобы бригада не искала место',
    /** адрес вызова: «ул. Минина, 3А»; на улице — «у дома»; дом далеко — «около дома» */
    landmark: LANDMARK_WORDS,
    address: (a: { street: string; house: string; outside: boolean; far: boolean; uncertain?: boolean; approxNode?: number; landmark?: LandmarkKind }) =>
      a.uncertain ? `${a.street}, ${a.house}?` : a.landmark ? LANDMARK_WORDS[a.landmark] : a.approxNode !== undefined || !a.house ? `${a.street}, дом не узнан` : a.far ? `${a.street}, около дома ${a.house}` : a.outside ? `${a.street}, у дома ${a.house}` : `${a.street}, ${a.house}`,
    quote: (s: string) => `«${s}»`,
    tabLabel: (name: string) => `Вопросы: ${name}`,
    cost: (s: number) => `${s} с`,
    forms: [
      ['Э', 'Экстренная', 'emergency'],
      ['Н', 'Неотложная', 'urgent'],
      ['—', 'Без выезда', 'none'],
    ] as readonly (readonly [string, string, 'emergency' | 'urgent' | 'none'])[],
    questionLabel: (q: string, s: number) => `Спросить: ${q} Стоит ${s} секунд`,
    formLabel: (f: string) => `Решение: ${f}`,
    /** строка диспетчера над словами звонящего — как по телефону (игра владельца 22.11.2026) */
    me: {
      answer: 'Скорая, слушаю',
      dial: 'Скорая беспокоит, по вашему вызову',
      asked: (q: string) => q,
    },
    /** точка у вопроса: может решить форму — по услышанному (docs/specs/2026-11-call-flow.md, §5) */
    hint: 'может решить форму',
    /** звонящий ответил на перезвон диспетчера */
    dialAnswer: 'Да, слушаю. Бригада едет?',
    /** «Без выезда» закрывает вызов — с подтверждением (игра владельца 22.11.2026: нельзя было вернуться) */
    noneAsk: 'Закрыть вызов без бригады?',
    noneText: 'Вызов закроется, звонящий останется без бригады. Если повод был — позвонят снова.',
    noneYes: 'Закрыть без бригады',
    noneNo: 'Вернуться к разговору',
  },
  /** Выбор бригады (docs/08-game-design.md, §5) — на мониторе после решения и по касанию вызова, ждущего бригаду */
  /** карточка бригады по касанию на карте (src/state/crewView.ts) */
  crewCard: {
    head: (no: number, kind: string) => `Бригада ${no} · ${kind}`,
    state: {
      base: 'На подстанции, свободна',
      drive: 'Едет на вызов',
      scene: 'На месте вызова',
      transport: 'Везёт в больницу',
      hospital: 'В больнице, сдаёт больного',
      back: 'Возвращается на подстанцию — свободна, можно послать с дороги',
      toRestock: 'Укладка пустая — едет на подстанцию пополнять, не свободна',
      restock: 'Пополняет укладку на подстанции',
    } as const,
    kit: (n: number) => (n ? `Укладки хватит ещё на ${n} ${plural(n, 'вызов', 'вызова', 'вызовов')}` : 'Укладка пустая'),
    call: (no: number, form: string | null) => `Вызов № ${no}${form ? ` · ${form}` : ''}`,
    hospital: (name: string) => `Больница: ${name}`,
    left: {
      drive: (min: number) => `Доедет через ${min} мин`,
      scene: (min: number) => `На месте ещё около ${min} мин`,
      transport: (min: number) => `Доедет до больницы через ${min} мин`,
      hospital: (min: number) => `Освободится через ${min} мин`,
      back: (min: number) => `На подстанции через ${min} мин`,
      restock: (min: number) => `Пополнит через ${min} мин`,
    } as const,
    close: 'Закрыть',
  },
  crews: {
    head: (no: number, count?: number) => count === undefined ? `Кого послать на вызов № ${no}` : `Кого послать · № ${no} · бригад ${count}`,
    row: (no: number, kind: string, min: number) => `Бригада ${no} · ${kind} · ${min} мин`,
    redirect: 'снять с неотложного',
    none: 'Свободных бригад нет. Время освобождения пока неизвестно.',
    available: (no: number, min: number) => `Свободных бригад нет. Бригада ${no} освободится через ${min} мин. Другая может освободиться раньше.`,
    hold: 'Оставить ждать',
    /** неотложный — врачу поликлиники на дом (срез, С5; игра владельца 22.11.2026: было непонятно, что это и когда) */
    pass: 'Врач поликлиники на дом',
    passSub: (from: number, to: number) => `Врач приедет за ${from}–${to} мин. Бригада свободна. Если врач перезвонит, срок идёт с первого звонка.`,
    passCheck: (label: string) => `Ещё спросить — «${label}».`,
    passThreat: 'Уже назван признак угрозы жизни',
    passWarning: 'Врач приедет позже срока экстренного вызова. Можно отменить передачу и выбрать «Экстренная».',
    passAnyway: 'Всё равно передать',
    passClosed: (from: number, to: number) => `Поликлиника закрыта: врача на дом — с ${from} до ${to}`,
    /** вернуться к вопросам, пока бригаду не послали (игра владельца 22.11.2026) */
    more: 'Ещё спросить',
    shortHead: 'Кого послать',
    compact: (no: number, kind: string, min: number) => `№ ${no} · ${kind} · ${min} мин`,
    questions: 'Вопросы',
    wait: 'В очередь',
    /** перезвонить ждущему (игра владельца 22.11.2026) */
    dial: 'Перезвонить',
    close: 'Закрыть',
    label: (no: number, kind: string, min: number, redirect: boolean) => `Послать бригаду ${no}, ${kind}, доедет за ${min} минут${redirect ? ', снять её с неотложного' : ''}`,
  },
  /** Доклад бригады (§5): что нашла и куда везти */
  report: {
    head: (crew: number, no: number) => `Бригада${nb}${String(crew).padStart(2, '0')} · вызов${nb}№${nb}${no}`,
    says: (diagnosis: string) => `Подозрение: ${diagnosis}. Везём — куда?`,
    eta: (min: number) => `${min}${nb}мин`,
    offered: 'Предлагает бригада',
    time: mmss,
    remaining: (time: string, action: string) => `На ответ осталось ${time}. ${action}`,
    auto: 'Без ответа — в предложенную больницу',
    label: (name: string, min: number) => `Везти в ${name}, ${min} минут`,
  },
  /** Бригада на месте просит реанимационную (срез, С4; 388н, прил. 2, п. 17) */
  ask: {
    head: 'Нужна реанимационная бригада',
    says: 'Больному нужна интубация и ИВЛ — это делает бригада анестезиологии-реанимации. Бригада работает на месте до её приезда.',
    row: (no: number) => `Реанимационная бригада ${no}`,
    label: (no: number, min: number) => `Послать реанимационную бригаду ${no}, ${min} минут`,
    none: 'Свободной реанимационной нет',
    own: 'Пусть везут сами',
    auto: 'Без ответа повезут сами',
  },
  /** Просьбы бригады на месте не про медицину (срез, С4, вторая половина; решение владельца #34): одно касание */
  snag: {
    head: { door: 'Не можем попасть в подъезд', address: 'Адрес не тот', victim: 'На месте второй пострадавший' } as const,
    streetHead: 'Не можем найти место',
    streetLead: 'Бригада у указанного места. Можно уточнить ориентир у звонящего или дать бригаде время на поиск.',
    says: {
      door: 'Домофон молчит. Узнать код — минута вашего времени. Или ждём, пока откроют.',
      address: 'Здесь о вызове не знают. Уточнить адрес — минута вашего времени. Искать самим дольше.',
      victim: 'Вторая бригада займётся им. Если справляться самим, задержимся на месте.',
    } as const,
    phone: { door: 'Перезвонить, узнать код', address: 'Уточнить у звонящего' } as const,
    wait: { door: 'Пусть ждут', address: 'Пусть ищут сами', victim: 'Справитесь сами' } as const,
    auto: {
      door: 'Без ответа будут ждать, пока откроют',
      address: 'Без ответа будут искать сами',
      victim: 'Без ответа справятся сами',
    } as const,
    row: (no: number, kind: string) => `Бригада ${no} · ${kind}`,
    label: (no: number, kind: string, min: number) => `Послать бригаду ${no}, ${kind}, ${min} минут`,
    none: 'Свободной бригады нет',
  },
  /** Профили больниц: строка под именем */
  profiles: { stroke: 'сосудистый центр', cardio: 'кардиология', trauma: 'травма', neuro: 'неврология', uro: 'урология', infect: 'инфекция', general: 'общий' } as const,
  /** Конец смены (§7, «Итог смены»): три числа; разбор — с частью П6 */
  end: {
    title: 'Смена окончена',
    /** итог крупно (docs/13-art.md, §7): число, «из скольких», подпись; плитки — число и подпись под ним */
    heroLabel: 'Экстренные с доездом до 20 минут',
    of: (all: number) => `из ${all}`,
    noEmergency: 'Экстренных вызовов не было',
    tile: {
      urgent: `мин ждали неотложные, медиана`,
      noUrgent: 'неотложных не было',
      accepted: (n: number) => plural(n, 'звонок принят', 'звонка принято', 'звонков принято'),
      played: (n: number) => `${plural(n, 'минута', 'минуты', 'минут')} игры`,
    },
    shift: (day: string, from: string, to: string) => `${day} · ${from}⁠–⁠${to}`,
    emergency: (inNorm: number, all: number) => `Экстренные с доездом до 20 минут: ${inNorm} из ${all}`,
    urgent: (min: number | null) => (min === null ? 'Неотложных вызовов не было' : `Неотложные ждали бригаду: ${min} мин по медиане`),
    accepted: (n: number) => `Принято звонков: ${n}`,
    played: (min: number) => `Время игры: ${min} ${plural(min, 'минута', 'минуты', 'минут')}`,
    best: (inNorm: number, all: number) => `Лучший итог этой смены: ${inNorm} из ${all} экстренных в норму`,
    newBest: 'Это лучший итог этой смены',
    snapshot: 'Снимок смены',
    snapshotTitle: (day: string, from: string, to: string) => `Диспетчер 03 · ${day}, ${from}–${to}`,
    snapshotCrews: 'Пути бригад:',
    snapshotSaved: 'Снимок готов',
    snapshotFailed: 'Снимок не сохранился',
    home: 'На заглавный экран',
  },
  purchase: {
    title: 'Продолжение игры',
    lead: 'Первая неделя бесплатна. В продолжение входят «Вторая неделя», «Свободная смена» и следующие недели.',
    needWeek: 'Чтобы купить продолжение, пройдите первую неделю на одном уровне сложности. Подойдёт любой итог.',
    restored: 'Покупка восстановлена. Для доступа к сменам пройдите первую неделю на одном уровне сложности.',
    migration: 'Если вы уже покупали продолжение, восстановите его через RuStore. Повторно платить не нужно.',
    once: 'Оплата один раз через RuStore. После покупки можно играть без интернета.',
    week: 'Входит в продолжение игры.',
    free: 'Входит в продолжение игры.',
    offer: 'О продолжении',
    buy: (price: string) => `Купить · ${price}`,
    restore: 'Восстановить покупку',
    noPrice: 'Цена сейчас недоступна. Проверьте соединение с интернетом.',
    refresh: 'Обновить цену',
    checking: 'Узнаём цену в RuStore…',
    saving: 'Повторить сохранение',
    wait: 'Проверяем покупку…',
    status: {
      priceChanged: 'Не удалось подтвердить прежнюю цену. Обновите её и проверьте сумму перед покупкой.',
      localError: 'Покупка подтверждена. Освободите место на телефоне и повторите сохранение. Платить ещё раз не нужно.',
      open: 'Продолжение открыто.',
      empty: 'RuStore не нашёл покупку. Проверьте, в тот ли аккаунт вы вошли.',
      noStore: 'Для покупки и восстановления установите RuStore.',
      signIn: 'Войдите в RuStore и повторите действие.',
      error: 'Не удалось связаться с RuStore. Если уже оплатили, восстановите покупку.',
      cancelled: 'Покупка отменена.',
    },
  },
  level: {
    name: { calm: 'Спокойно', normal: 'Обычно', hard: 'Трудно', expert: 'Эксперт' },
    label: (name: string) => `Сложность · ${name}`,
    explain: {
      calm: 'Звонков и сложных случаев меньше. Есть подсказки, штрафы ниже.',
      normal: 'Обычный поток звонков. Есть подсказки. Штрафы за жалобы и проверки.',
      hard: 'Больше тяжёлых случаев. Подсказок нет. За каждую минуту опоздания на экстренный вызов — штраф.',
      expert: 'Самые высокие штрафы. Без подсказок и автопаузы. Пауза вручную. Итог окончательный, прерванную смену можно продолжить.',
    },
    expertLocked: '«Эксперт» откроется после первой пройденной недели.',
    weekLocked: '«Неделя заново» сбросит станцию, журнал и начатую смену этой недели. Лучшие итоги на каждом уровне сохранятся.',
    expertDone: 'Смена пройдена на «Эксперте».',
    expertContinue: 'Продолжите незавершённую смену на «Эксперте».',
    resume: 'Продолжить смену',
  },
  /** Выбор смены «Первой недели» (docs/08-game-design.md, §8, §10; срез, часть С1) */
  week: {
    title: 'Смены',
    lead: 'Подойдёт любой результат.',
    progress: (done: number, total: number) => `Смены этой недели · ${done} из ${total}`,
    head: (n: number, day: string, from: string, to: string) => `${n}. ${day} · ${from}–${to}`,
    /** строка смены в списке: номер стоит в кружке слева */
    hours: (from: string, to: string) => `${from}–${to}`,
    best: (inNorm: number, all: number) => (all ? `Лучший итог: ${inNorm} из ${all} экстренных в норму` : 'Пройдена'),
    locked: (n: number) => `Откроется после смены ${n}`,
    /** следующая неделя (путь к 1.0, В2а): откроется, когда у каждой смены предыдущей есть итог */
    weekLocked: (prev: string) => `Откроется, когда у каждой смены недели «${prev}» будет итог`,
    label: (n: number, day: string, open: boolean) => (open ? `Смена ${n}, ${day}. Начать` : `Смена ${n}, ${day}: закрыта`),
    toWeek: 'К неделе',
    toStation: 'К станции',
    /** неделя начата — путь на станцию с выбора смены (игра владельца 22.11.2026) */
    station: 'Станция: письмо, табель, закупки',
    /** неделя пройдена: строка над сменами (срез, С8) */
    end: 'Итог недели',
    endLabel: 'Неделя пройдена. Итог недели',
  },
  /** «Свободная смена» (§8 геймдизайна; С8в и В4): условия и бригады на выбор. */
  free: {
    title: 'Свободная смена',
    lead: 'Отдельная смена со своим итогом. Фонд и бригады станции в ней не участвуют.',
    district: (name: string) => `Район · ${name}`,
    roads: (name: string) => `Дороги · ${name}`,
    weather: { clear: 'Обычные условия', ice: 'Гололёд', snow: 'Снегопад' } as const,
    nextOption: (label: string) => `${label}. Касание меняет вариант.`,
    locked: 'Откроется, когда пройдена вся неделя',
    start: (h: string) => `Начало: ${h}`,
    hours: (n: number) => `Длина: ${n} ${plural(n, 'час', 'часа', 'часов')}`,
    general: (n: number) => `Общепрофильных бригад: ${n}`,
    resus: (n: number) => (n ? 'Реанимационная бригада: есть' : 'Реанимационной бригады нет'),
    less: (what: string) => `${what}: меньше`,
    more: (what: string) => `${what}: больше`,
    best: (inNorm: number, all: number) => `Лучший итог такой смены: ${inNorm} из ${all} экстренных в норму`,
    go: 'Начать свободную смену',
    /** подпись снимка и итога — вместо дня недели */
    day: 'Свободная смена',
  },
  /** Итог недели (спецификация среза, §3, шаг 9; §5): семь смен, что стало со станцией, снимок недели, «Неделя заново». */
  weekEnd: {
    title: 'Неделя пройдена',
    chart: 'Экстренные вызовы по сменам',
    within: 'До 20 минут',
    over: 'Вне нормы',
    groups: 'Смены станции',
    bestHint: 'Лучшие итоги указаны для выбранной сложности.',
    earned: 'Смены и премии',
    spent: 'Решения станции',
    fines: 'Штрафы',
    amount: money,
    decisions: (n: number) => `Принято решений — ${n}`,
    heroLabel: 'Экстренные с доездом до 20 минут',
    rowScore: (inNorm: number, all: number) => (all ? `${inNorm} из ${all}` : '—'),
    lead: 'Семь смен этой станции: экстренные с доездом до 20 минут. Лучший итог смены — на этой сложности.',
    row: (n: number, day: string) => `${n}. ${day}`,
    played: (inNorm: number, all: number) => (all ? `${inNorm} из ${all} экстренных в норму` : 'экстренных не было'),
    deaths: (k: number, soft: boolean) => (soft ? `помощь опоздала — ${k}` : `умерли до приезда — ${k}`),
    best: (inNorm: number, all: number) => `лучший итог — ${inNorm} из ${all}`,
    total: (inNorm: number, all: number) => `За неделю: ${inNorm} из ${all} экстренных вызовов с доездом в норму.`,
    totalDeaths: (k: number, soft: boolean) => (soft ? `Помощь опоздала, состояние тяжёлое — ${k} ${plural(k, 'больной', 'больных', 'больных')}.` : `Умерли до приезда бригады — ${k} ${plural(k, 'больной', 'больных', 'больных')}.`),
    stationHead: 'Что стало со станцией',
    fund: (rub: number) => `Фонд в конце недели — ${money(rub)}.`,
    money: (earned: number, spent: number, fined: number) => `Заработано сменами и премиями — ${money(earned)}, ушло на решения — ${money(spent)}${fined ? `, штрафы — ${money(fined)}` : ''}.`,
    crews: (list: string) => (list ? `Бригады станции сверх табеля: ${list}.` : 'Новых бригад станция не выводила.'),
    crew: (no: number, base: string) => `${no} на «${base}»`,
    trained: (nos: number[]) => (nos.length ? `Обучены до реанимационных: ${nos.map(n => `бригада ${n}`).join(', ')}.` : ''),
    letters: (thanks: number, complaints: number, inquiries: number) =>
      `Благодарностей — ${thanks}, жалоб — ${complaints}${inquiries ? `, служебных проверок — ${inquiries}` : ''}.`,
    snapshot: 'Снимок недели',
    /** название недели — из записи (content/weeks/), с маленькой буквы */
    snapshotTitle: (week: string) => `Диспетчер 03 · ${week.charAt(0).toLowerCase()}${week.slice(1)}`,
    snapshotShifts: 'Смены:',
    snapshotRow: (n: number, day: string, inNorm: number, all: number) => `${n}. ${day}: ${inNorm} из ${all} в норму`,
    snapshotStation: (fund: number, crews: number) => `Станция: фонд ${money(fund)}, своих бригад — ${crews}`,
    again: 'Неделя заново',
    againAsk: 'Начать неделю заново?',
    againText: 'Начатая смена и журнал этой недели удалятся. Фонд, бригады и укладки вернутся к начальным.',
    kept: 'Лучшие итоги на каждом уровне сохранятся. Сложность можно будет выбрать снова.',
    againYes: 'Начать заново',
    toWeek: 'К неделе',
  },
  /** Станция между сменами (срез, часть С2; docs/08-game-design.md, §15): письмо, табель, журнал фонда, укладки */
  station: {
    title: 'Станция',
    pause: (n: number) => `После смены ${n}`,
    titleWeek: 'Неделя пройдена',
    balance: (rub: number) => `Фонд: ${money(rub)}`,
    remaining: (left: number, all: number) => `решений осталось: ${left} из ${all}`,
    tags: { letter: 'Письмо', roster: 'Табель', ledger: 'Журнал', bag: 'Укладки' },
    toWeek: 'К неделе',
    /** всё, что можно купить, — за одной кнопкой (игра владельца 22.11.2026: «как попасть в меню закупки?») */
    shopButton: 'Закупки',
    next: (n: number) => `Смена ${n}`,
    close: 'Закрыть',
    items: {
      letter: 'Письмо старшего врача',
      roster: 'Табель бригад на следующую смену',
      ledger: 'Журнал фонда станции',
      bag: 'Укладки бригад',
    },
    /** строки на предметах сцены — коротко, крупно */
    on: {
      letterHead: 'Старший врач',
      letterNone: 'Писем нет',
      letterScore: (n: number, inNorm: number, all: number) => `Смена ${n}: ${inNorm} из ${all}`,
      letterThanks: 'Благодарность',
      letterComplaints: (k: number) => `Жалоб: ${k}`,
      letterInquiry: 'Служебная проверка',
      rosterHead: (n: number) => `На смену ${n}`,
      rosterDone: 'Неделя пройдена',
      rosterRow: (no: number, base: string, kit: number, all: number) => `${no} · ${base} · ${kit}/${all}`,
      ledgerHead: 'ФОНД',
      bagHead: 'УКЛАДКИ',
      bagFull: 'полные',
      bagShort: (k: number) => `неполных: ${k}`,
    },
    letter: {
      title: (n: number) => `Письмо старшего врача после смены ${n}`,
      none: 'Писем пока нет: первое придёт после первой смены.',
      score: (n: number, day: string, inNorm: number, all: number) => `Смена ${n}, ${day.toLowerCase()}: экстренных с доездом до 20 минут — ${inNorm} из ${all}.`,
      income: (rub: number, perShift: number, perInNorm: number) => `На счёт станции — ${money(rub)}: ${money(perShift)} за смену и по ${money(perInNorm)} за каждый экстренный вызов в норму.`,
      thanks: (rub: number) => `Ошибок, которые стоили больным времени, не было. Спасибо за смену — станции премия ${money(rub)}.`,
      mistakes: 'В разборе смены есть ошибки, которые стоили больным времени, — посмотрите, где решение было против услышанного.',
      longWaits: (k: number) => `Родные жалуются: неотложный вызов ждал бригаду дольше двух часов — ${k} ${plural(k, 'раз', 'раза', 'раз')}.`,
      refusals: (k: number) => `Родные жалуются: «без выезда», когда повод к выезду был, — ${k} ${plural(k, 'раз', 'раза', 'раз')}.`,
      fine: (rub: number) => `С фонда за жалобы и проверки — ${money(rub)}.`,
      deaths: (k: number, soft: boolean) => (soft ? `Помощь опоздала, состояние тяжёлое — ${k} ${plural(k, 'больной', 'больных', 'больных')}.` : `Умерли до приезда бригады — ${k} ${plural(k, 'больной', 'больных', 'больных')}.`),
      inquiry: (nos: number[]) => `Служебная проверка по ${nos.length > 1 ? 'вызовам' : 'вызову'} № ${nos.join(', ')}: решение шло против того, что сказал звонящий.`,
      end: 'Что выйдет на следующую смену — решать вам: «Закупки» внизу, табель и укладки на столе.',
    },
    roster: {
      title: (n: number, day: string) => `Табель на смену ${n} — ${day.toLowerCase()}`,
      row: (no: number, kind: string, base: string) => `Бригада ${no} · ${kind} · «${base}»`,
      own: 'бригада станции',
      kit: (n: number, all: number) => (n ? `укладка на ${n} из ${all}` : 'укладка пустая — смену начнёт с пополнения'),
      crew: (base: string) => `Вывести ещё общепрофильную бригаду на подстанцию «${base}»`,
      crewSub: (car: number, two: number) => `Машина класса B — ${money(car)}, два фельдшера — ${money(two)}. Бригада выходит на каждую следующую смену.`,
      resus: (no: number, base: string) => `Реанимобиль на «${base}»: обучить бригаду ${no} до реанимационной`,
      resusSub: (car: number, train: number) => `Машина класса C — ${money(car)}, обучение — ${money(train)}. Бригада выходит реанимационной: её зовут, когда больному нужны интубация и ИВЛ.`,
      none: 'Неделя пройдена: следующей смены нет.',
    },
    kits: {
      title: 'Укладки бригад',
      lead: (kit: number, min: number) => `Обычной укладки хватает на ${kit} ${plural(kit, 'вызов', 'вызова', 'вызовов')}. С пустой укладкой бригада едет на подстанцию и пополняет запас ${min} минут.`,
      short: (no: number, kit: number) => (kit ? `Бригада ${no}: укладка на ${kit} ${plural(kit, 'вызов', 'вызова', 'вызовов')}` : `Бригада ${no}: укладка пустая`),
      full: 'Все укладки полные.',
    },
    /** «Закупки» (игра владельца 22.11.2026: выбирать, что докупать; §15 геймдизайна) */
    shop: {
      title: 'Закупки станции',
      lead: (left: number) => `Осталось решений — ${left}. Покупка или общий заказ укладок стоит одно решение.`,
      kitsHead: 'Пополнить укладки — отметьте бригады',
      kitsFull: 'Укладки у всех полные.',
      kitRow: (no: number, base: string, kit: number, cap: number) => `Бригада ${no} · «${base}» · укладка на ${kit} из ${cap}`,
      kitNext: 'выходит на следующую смену',
      kitLater: 'не выходит на следующую смену — укладка перейдёт дальше',
      kitPrice: (per: number) => `${money(per)} за вызов до полной`,
      chosen: 'в заказе',
      order: (k: number, rub: number) => (k ? `Заказать на ${k} ${plural(k, 'бригаду', 'бригады', 'бригад')} — ${money(rub)}` : 'Отметьте бригады'),
      plus: (no: number) => `Расширенная укладка бригаде ${no}`,
      plusSub: (calls: number) => `До конца недели укладки хватает на ${calls} ${plural(calls, 'вызов', 'вызова', 'вызовов')} больше — реже ездит пополнять.`,
      stock: (base: string) => `Склад на подстанции «${base}»`,
      stockSub: (fast: number, slow: number) => `Пополнение там — за ${fast} минут вместо ${slow}: бригады этой подстанции быстрее возвращаются на вызовы.`,
      more: 'Бригады, машины, склады',
    },
    ledger: {
      title: 'Журнал фонда',
      lead: 'Фонд пополняют смены и премии. Покупки и штрафы уменьшают остаток. Купить фонд за реальные деньги нельзя.',
      empty: 'Записей пока нет.',
      shift: (n: number) => `Смена ${n}: за смену и экстренные в норму`,
      thanks: (n: number) => `Смена ${n}: премия — благодарность`,
      complaint: (n: number) => `Смена ${n}: жалоба родных`,
      inquiry: (n: number) => `Смена ${n}: служебная проверка`,
      late: (n: number) => `Смена ${n}: штраф за опоздание на экстренный вызов`,
      crew: (no: number, base: string) => `Бригада ${no} на подстанции «${base}»: машина и люди`,
      resus: (no: number) => `Бригада ${no}: реанимобиль и обучение`,
      kits: (nos: number[]) => (nos.length ? `Укладки пополнены: ${nos.length > 1 ? 'бригады' : 'бригада'} ${nos.join(', ')}` : 'Укладки пополнены'),
      plus: (no: number) => `Бригада ${no}: расширенная укладка`,
      stock: (base: string) => `Склад на подстанции «${base}»`,
      amount: (rub: number) => `${rub > 0 ? '+' : rub < 0 ? '−' : ''}${money(Math.abs(rub))}`,
      total: (rub: number) => `Сейчас в фонде: ${money(rub)}`,
    },
    price: (rub: number) => money(rub),
    no: {
      noShift: 'после первой смены',
      limit: 'решения перерыва кончились',
      fund: 'не хватает фонда',
      garage: 'в гараже нет места',
      full: 'укладки полные',
      trained: 'уже реанимационная',
      none: 'не отмечено ни одной бригады',
      has: 'уже есть',
    } as const,
    confirm: {
      crew: (base: string) => `Вывести бригаду на подстанцию «${base}»?`,
      resus: (no: number) => `Обучить бригаду ${no} до реанимационной?`,
      kits: (nos: number[]) => `Пополнить укладки: ${nos.length > 1 ? 'бригады' : 'бригада'} ${nos.join(', ')}?`,
      plus: (no: number) => `Расширенная укладка бригаде ${no}?`,
      stock: (base: string) => `Склад на подстанции «${base}»?`,
      text: (rub: number, left: number) => `Из фонда — ${money(rub)}. Решений в этом перерыве останется: ${left}.`,
      yes: 'Да',
    },
  },
  /** Настройки (docs/08-game-design.md, §10) */
  settings: {
    title: 'Настройки',
    shift: 'Смена',
    alerts: 'Звук и вибрация',
    sample: 'Аа',
    on: 'вкл.',
    off: 'выкл.',
    autopause: { name: 'Автопауза', hint: 'Пауза при звонке и докладе бригады' },
    music: { name: 'Музыка', hint: 'В меню и в смене. Стихает при звонке' },
    adjust: (channel: 'music' | 'sound', up: boolean, percent: number) =>
      `${up ? 'Увеличить' : 'Уменьшить'} громкость ${channel === 'music' ? 'музыки' : 'эффектов'}. Сейчас ${percent}%`,
    sound: { name: 'Звуковые эффекты', hint: 'Клавиши, звонки и рация' },
    haptics: { name: 'Отклик', hint: 'Вибрация при нажатии, звонке и отправке бригады' },
    lessMotion: { name: 'Меньше движения', hint: 'Без роликов и плавных переходов. По умолчанию — как в телефоне.' },
    softOutcome: { name: 'Мягкий исход', hint: 'Вместо слов о смерти — «помощь опоздала, состояние тяжёлое». Последствия на станции те же.' },
    /** три ступени (§12 геймдизайна; срез, С8б): выбор по образцу */
    textSize: { name: 'Размер текста', hint: 'Текст на карте останется прежним.', steps: ['обычный', 'крупнее', 'крупный'] as const },
  },
  /** Загрузка смены (§3, шаг 2): что грузится сейчас */
  loading: {
    title: 'Готовим смену',
    ready: 'Смена готова',
    steps: { pictures: 'Картинки сцен', map: 'Карта района', roads: 'Дороги и время в пути', paths: 'Улицы на мониторе', medicine: 'Звонки и больные' } as const,
    shift: (n: number, from: string, to: string) => `Смена ${n} · ${from}–${to}`,
    percent: (n: number) => `${n}${nb}%`,
    label: (n: number, step: string) => `Загрузка смены: ${n} процентов. ${step}`,
  },
  /** Ввод и учебные звонки (спецификация прототипа, §3, шаги 3–6): что сделать сейчас */
  intro: {
    lines: [
      'Вы — диспетчер скорой помощи.',
      'Звонящий говорит, что случилось. Расспросите, решите, насколько срочно, и отправьте бригаду.',
      'Звонок ставит смену на паузу: в разговоре время идёт только от вопросов.',
    ],
    go: 'Начать',
    district: (name: string) => `Район смены — ${name}`,
    weather: { ice: 'Гололёд. Бригады едут медленнее.', snow: 'Снегопад. Бригады едут медленнее.' } as const,
    hospitalClosed: (name: string) => `На эту смену закрыта ${name}.`,
    /** тяжёлая ошибка прошлой смены — письмо старшего врача в начале этой (срез, С3; спецификация, §4) */
    consequence: (n: number, inquiries: number[], refusals: number) =>
      [
        `Старший врач о смене ${n}:`,
        ...(inquiries.length ? [`служебная проверка по ${inquiries.length > 1 ? 'вызовам' : 'вызову'} № ${inquiries.join(', ')} — решение шло против того, что сказал звонящий.`] : []),
        ...(refusals ? [`отказ в выезде, когда повод был, — ${refusals} ${plural(refusals, 'раз', 'раза', 'раз')}. Родные жалуются.`] : []),
      ].join(' '),
  },
  shortHint: {
    askBreathing: 'Сознание → Как дышит?',
    askSafe: 'Сознание → Как дышит?',
    askConscious: 'Спросите о сознании',
    askAddress: 'Место → Адрес',
    askLandmark: 'Место → Что рядом?',
    sendNearest: 'Ближайшая — первая',
    sendUrgent: 'Можно оставить ждать',
    chooseAgain: 'Выберите срочность',
    returnToAsk: 'Вернитесь к вопросам',
    formEmergency: 'Выберите «Экстренная»',
    formUrgent: 'Выберите «Неотложная»',
    holdBusy: 'Все заняты. В очередь',
    passOrWait: 'Врач или очередь',
    formKnown: 'Решите по услышанному',
  },
  tutorial: {
    ring: 'Звонок на линии — коснитесь телефона, чтобы принять',
    clock: 'Бригада едет по улицам. Касание часов — пауза, касание скорости — быстрее',
    report: 'Бригада на месте и спрашивает, куда везти. Больница с нужным профилем — первой в списке',
    askBreathing: 'Не отвечает — спросите, как дышит: «Сознание» → «Как дышит?»',
    formEmergency: 'Не отвечает — это угроза жизни. Решите: «Экстренная»',
    returnToAsk: 'Нажмите «Ещё спросить», чтобы вернуться к вопросам.',
    chooseAgain: 'Уточните ответы и выберите срочность внизу. Так откроется список бригад.',
    holdBusy: 'Все заняты. Нажмите «Оставить ждать», чтобы вернуть вызов в очередь.',
    passOrWait: 'Можно вызвать врача поликлиники или нажать «Оставить ждать».',
    sendNearest: 'Экстренный — ближайшей бригаде: она первая в списке',
    askAddress: 'Спросите адрес во вкладке «Место».',
    askLandmark: 'Спросите «Что рядом?» во вкладке «Место».',
    askSafe: 'Звонит сам больной. Убедитесь, что угрозы нет: «Сознание» → «Как дышит?»',
    formUrgent: 'Угрозы жизни не слышно — «Неотложная»',
    sendUrgent: 'Неотложному — общепрофильная бригада, когда экстренные не ждут. Можно и «Оставить ждать»',
    askConscious: 'Прохожий не знает болезней. Спросите о сознании: «Сознание» → «В сознании?»',
    formKnown: 'Решите форму по тому, что услышали: угроза жизни — «Экстренная»',
  },
  /** Разбор закрытой смены (§7; ADR 0005): по известному и по правде — отдельно */
  review: {
    mainHead: 'Главная ошибка',
    noMistakes: 'Ошибок нет: решения сходятся с тем, что было слышно, и порядок соблюдён',
    toCall: 'К вызову',
    callsHead: 'Вызовы смены',
    legend: 'Форма: решили → по правде · доезд против нормы',
    row: (no: number, clock: string) => `№ ${no} · ${clock}`,
    form: { emergency: 'Э', urgent: 'Н', none: '—' } as const,
    formWord: { emergency: 'экстренная', urgent: 'неотложная', none: 'без выезда' } as const,
    late: (min: number | null) => (min === null ? 'без бригады' : min === 0 ? 'в норму' : `+${min} мин`),
    /** исход тремя ступенями (срез, С3; §7 геймдизайна); `grave` — «Мягкий исход» */
    tier: { ok: 'Помощь вовремя', late: 'С опозданием', died: 'Смерть до приезда бригады', grave: 'Помощь опоздала, состояние тяжёлое' } as const,
    deaths: (n: number, soft: boolean) => (soft ? `Помощь опоздала, состояние тяжёлое: ${n}` : `Смерть до приезда бригады: ${n}`),
    transfer: 'перевод',
    hasMistake: 'ошибка',
    unluckyMark: 'не знали',
    rowLabel: (no: number, decided: string, truth: string, late: string) => `Вызов № ${no}: решили — ${decided}, по правде — ${truth}, доезд — ${late}. Открыть`,
    again: 'Ещё раз',
    home: 'На заглавный экран',
    head: (no: number, clock: string) => `Вызов № ${no} · ${clock}`,
    who: (who: string, self: boolean) => (self ? 'Звонил сам больной' : `Звонил: ${who}`),
    talk: 'Разговор',
    dispatchHead: 'Адрес при отправке',
    dispatch: (clock: string, crew: number) => `${clock} · бригада № ${crew}`,
    dispatchUnlisted: 'Точка на карте без подписанного адреса',
    mistakenHouse: 'Звонящий уверенно назвал не тот дом. По телефону этого было не узнать. Это не ошибка диспетчера.',
    addressSearch: (min: number, found: boolean) => found ? `От прибытия в район до пациента: ${min} мин` : `К концу смены место ещё искали: ${min} мин`,
    first: 'Первые слова',
    decision: (decided: string, known: string) => `Решили: ${decided}. По услышанному в ту минуту — ${known}`,
    changed: (form: string) => `Потом поменяли на: ${form}`,
    crew: (no: number) => `Бригада ${no}`,
    hospital: (name: string) => `Больница: ${name}`,
    clinic: {
      served: 'Передали в поликлинику — её врач помог на месте',
      emergency: 'Передали в поликлинику — её врач нашёл угрозу жизни, вызов вернулся',
      urgent: 'Передали в поликлинику — её врач попросил бригаду в больницу',
    } as const,
    clinicTime: (at: string, back: string, wait: number, after: number | null) =>
      `Передали в ${at}. Врач перезвонил в ${back}, через ${wait} мин.` +
      (after === null ? '' : ` После этого до приезда бригады прошло ещё ${after} мин.`),
    selected: 'Решили',
    expected: 'По словам звонящего',
    actual: 'По состоянию',
    response: 'Помощь на месте',
    evidence: 'К моменту решения',
    byKnown: 'По известному',
    byTruth: 'По правде',
    right: 'Решение сходится с тем, что было слышно',
    unlucky: 'По ответам распознать угрозу не удалось. Вины диспетчера нет.',
    mistake: {
      noDispatch: () => 'Без выезда, а помощь была нужна',
      underTriage: (heard?: string) => `Неотложная, а по услышанному — угроза жизни${heard ? `: «${heard}»` : ''}`,
      missedQuestion: (q: string, answer: string) => `Не спросили «${q}» — звонящий ответил бы: «${answer}»`,
      order: (nos: number[]) => `Бригаду отправили на вызов, отмеченный как неотложный. В очереди уже ждали экстренные вызовы № ${nos.join(', ')}`,
      hospital: (chosen: string, right: string) => `Не та больница: ${chosen}. Нужна была ${right} — перевод`,
      crew: () => 'Реанимационная бригада на неотложный — хватило бы общепрофильной',
      noSecond: (no: number) => `Бригада ${no} просила реанимационную — свободная была, её не послали`,
      door: (min: number, waited: boolean) =>
        waited ? `Бригада ${min}${nb}мин стояла у закрытого подъезда: как пройти, не спросили, код не узнали` : `Бригада ${min}${nb}мин стояла у подъезда: «Подъезд, этаж, код?» не спросили`,
      uncertain: (min: number) => `Номер дома был под вопросом. Отправили без уточнения, на поиск ушло ${min} мин.`,
      landmark: (min: number) => `Не спросили, что рядом. С ориентиром поиск был бы на ${min} мин короче.`,
      address: (min: number, streetSearch = false) => streetSearch
        ? `Бригада попросила уточнить место и искала сама ещё ${min}${nb}мин`
        : `Адрес оказался не тот, уточнять не стали — бригада искала ${min}${nb}мин`,
      alone: (min: number) => `Второй пострадавший: свободная бригада была, а первая осталась одна — на ${min}${nb}мин дольше`,
      taken: (nos: number[]) => `Ко второму пострадавшему послали бригаду, пока ждали экстренные: № ${nos.join(', ')}`,
      overTriage: (said: string) => `Экстренная, а угрозы жизни не прозвучало${said ? `: «${said}»` : ''}`,
    },
    /** почему это ошибка — строкой под ней: правило и что было слышно (388н, пп. 11–12) */
    why: {
      noDispatch: () => 'Без выезда — только когда повода для выезда нет. Здесь он был.',
      underTriage: () => 'Это признак угрозы жизни (388н, п. 11): с ним вызов экстренный и бригада едет сразу, а неотложный ждёт свободную.',
      missedQuestion: () => 'Такой ответ — признак угрозы жизни (388н, п. 11): с ним форма была бы экстренной и бригада поехала бы сразу. Звонящий знал — нужно было спросить.',
      order: () => 'Экстренные — первыми (388н, п. 12): неотложному — бригаду, когда экстренных среди ждущих нет.',
      hospital: () => 'Бригада везёт туда, где лечат это состояние; не тот профиль — перевод и потерянное время.',
      crew: () => 'Реанимационная — для угрозы жизни. На неотложный хватило бы общепрофильной, а реанимационная могла понадобиться экстренному.',
      door: () => 'Подъезд, этаж и код домофона спрашивают в разговоре: у экстренного больного минуты на счету, а бригада у двери их теряет. Не спросили — перезвонить звонящему быстрее, чем ждать, пока откроют.',
      uncertain: () => 'Знак вопроса рядом с домом означает, что звонящий сомневается. Можно переспросить адрес.',
      landmark: () => 'Была известна только улица. Звонящий мог назвать ориентир рядом.',
      address: () => 'Звонящий знает, где он: минута звонка ему короче, чем бригада будет искать сама.',
      alone: () => 'Одна бригада на двоих задерживается на месте, и больной экстренного вызова дольше ждёт больницы. Свободная бригада была.',
      taken: () => 'Экстренные — первыми (388н, п. 12): свободную бригаду — тем, кто ждёт с угрозой жизни. Со вторым пострадавшим бригада на месте справилась бы сама, только дольше.',
      noSecond: () => 'Бригада вызывает специализированную, когда больному нужны специальные методы (388н, прил. 2, п. 17): интубацию и ИВЛ проводит бригада анестезиологии-реанимации. Общепрофильная везла сама — без того, что было нужно.',
      overTriage: (cleared: string[]) =>
        `Экстренная форма — при признаке угрозы жизни (388н, п. 11), например нарушенном сознании или дыхании. ${
          cleared.length ? `Звонящий его не назвал, а на вопросы ответил: ${cleared.join('; ')}.` : 'Звонящий ни одного такого признака не назвал.'
        } По услышанному вызов неотложный. Ничего не упущено — но экстренная бригада ушла туда, где могли подождать, и могла не успеть к тем, кому нужнее.`,
    },
    /** почему форма по услышанному такая */
    knownWhy: (threats: string[], cleared: string[]) =>
      threats.length
        ? `Прозвучал признак угрозы жизни: ${threats.join(', ')}`
        : cleared.length
          ? `Признаков угрозы жизни не прозвучало: ${cleared.join('; ')}`
          : 'Признаков угрозы жизни не прозвучало',
    orderCost: (no: number, min: number) => `На вызов № ${no} приехали на ${min} мин позже нормы. Это опоздание в очереди. Выбор срочности разбирается отдельно.`,
    cost: (min: number) => (min > 0 ? `стоило ${min} мин` : ''),
    reality: (condition: string, sex: 'm' | 'f', age: number) => `${condition}; ${sex === 'm' ? 'мужчина' : 'женщина'}, ${age} ${plural(age, 'год', 'года', 'лет')}`,
    arrived: (wait: number | null, norm: number) =>
      wait === null ? 'Бригада не приезжала' : wait <= norm ? `Бригада через ${wait} мин — в норму (${norm} мин)` : `Бригада через ${wait} мин — позже нормы на ${wait - norm} мин`,
    window: (minutes: number, met: boolean, over: number) => (met ? `Уложились в окно лечения: ${minutes} мин` : `Окно лечения ${minutes} мин упущено на ${over} мин`),
    mainLine: (no: number, text: string) => `Вызов № ${no}: ${text.charAt(0).toLowerCase()}${text.slice(1)}`,
  },
  /** Почему команду не приняли (src/engine/shift.ts, Refusal) */
  refusal: {
    over: 'Смена закончилась',
    talking: 'Сначала закончите разговор',
    noRing: 'На линии никого',
    notOpen: 'Разговор не открыт',
    unknown: 'Так нельзя',
    noForm: 'Сначала решите форму вызова',
    crewBusy: 'Бригада занята',
    noRoute: 'Бригада туда не доедет',
    noAddress: 'Адрес не узнан. Бригаду некуда послать.',
    approxAddress: 'Для передачи в поликлинику уточните дом.',
    notReport: 'Бригада уже не ждёт ответа',
    clinicClosed: 'Поликлиника принимает вызовы с 8 до 20',
    clinicBack: 'Поликлиника этот вызов уже вернула',
    ringing: 'Сначала ответьте на звонок: линия одна',
    notWaiting: 'Этот вызов не ждёт бригаду',
  },
  insert: {
    skip: 'Коснитесь, чтобы пропустить',
  },
  bench: {
    title: 'Замер',
    choose: 'Карта для замера',
    result: 'Частота кадров интерфейса',
    fps: (n: number) => `${n} к/с`,
    districts: { center: 'Центр и Канавино', avtozavod: 'Автозаводский и Ленинский районы' } as const,
    district: (name: string) => `Район: ${name}`,
    lead: 'Игра сама двигает карту, ведёт смену на пульте и ищет пути — и меряет кадры и время. Займёт около полуминуты; телефон не трогайте.',
    run: 'Начать замер',
    again: 'Ещё раз',
    share: 'Поделиться итогом',
    running: (what: string, i: number, n: number) => `Идёт: ${what} (${i} из ${n})`,
    scenes: { pan: 'сдвиг карты', zoom: 'приближение карты', pult: 'смена на пульте, ×4', search: 'поиск пути' } as const,
    head: (version: string) => `Замер «Диспетчера 03», версия ${version}`,
    screen: (w: number, h: number, scale: number) => `Экран ${Math.round(w)} × ${Math.round(h)}, плотность ${scale}`,
    frames: (what: string, fps: number, longPct: string, worst: number, n: number) =>
      `${what}: ${fps.toFixed(0)} к/с по медиане, долгих кадров ${longPct} %, худший ${worst.toFixed(0)} мс (${n} кадров)`,
    ui: 'интерфейс',
    js: 'JS',
    search: (p50: number, p95: number, max: number, n: number) =>
      `Поиск пути по району: медиана ${p50.toFixed(1)} мс, 95 % — ${p95.toFixed(1)} мс, худший ${max.toFixed(1)} мс (${n} поисков)`,
    heap: (mb: number) => `Память JS: ${mb.toFixed(0)} МБ`,
    noHeap: 'Память JS: нет данных (не Hermes)',
    cold: (ms: number) => `Запуск: от значка до заглавного экрана — ${(ms / 1000).toFixed(2)} с`,
    noCold: 'Запуск: нет данных (в браузере начала процесса нет)',
    load: (ms: number) => `Загрузка смены: от выбора смены до готовности — ${(ms / 1000).toFixed(2)} с`,
    pultFirst: (ms: number) => `Пульт после вставки — ${(ms / 1000).toFixed(2)} с`,
    noLoad: 'Загрузка смены: нет данных — начните смену, потом вернитесь в «Замер»',
    total: (ms: number) => `От значка до карты без экранов, где ждут игрока: ${(ms / 1000).toFixed(2)} с`,
    verdict: (ok: boolean, what: string) => `${what} — ${ok ? 'в бюджете' : 'сверх бюджета'}`,
  },
  about: {
    title: 'Об игре',
    changes: 'Что нового',
    latest: 'У меню, дневных и ночных смен и станции появились свои мелодии. Громкость музыки и эффектов можно настроить отдельно.',
    music: 'Музыка',
    themes: '«Свет в окне», «Огни на мосту», «Ночная линия» и «Перед рассветом».',
    instruments: 'Рояль — Salamander Grand Piano, Alexander Holm (CC BY 3.0). Записи транспонированы, обработаны и сведены. Струнные и арфа — Versilian Studios, VSCO 2 CE (CC0).',
    licenses: 'tonejs.github.io/audio/salamander/\ncreativecommons.org/licenses/by/3.0/\ngithub.com/sgossner/VSCO-2-CE',
    city: 'Город и карта',
    rules: 'Условности игры',
    what: 'Звонит человек — вы расспрашиваете, решаете, насколько вызов срочный, и отправляете бригаду. После смены — разбор: где ошиблись и чего это стоило.',
    notTraining: `Это игра, а не обучение. Советов, что делать до приезда бригады, в ней нет. Если нужна помощь —${nb}звоните 103 или 112.`,
    fictional: 'Улицы в игре настоящие, а подстанции, больницы и все звонящие — вымышленные.',
    /** §4 геймдизайна: передачу в поликлинику федеральные акты не описывают — в игре это её правило */
    clinic: 'Передача неотложного вызова в поликлинику — правило игры по образцу региональной практики: федеральные акты её не описывают.',
    map: `Данные карты — © участники OpenStreetMap, лицензия ODbL: openstreetmap.org/copyright.`,
    medicine: 'Медицина — из названных источников. Каждая запись — черновик, пока её не проверит человек.',
    sourcesHead: 'Источники медицины',
    sources: [
      'Приказ Минздрава России от 20.06.2013 № 388н — порядок оказания скорой медицинской помощи: формы вызова, поводы, бригады',
      'Порядки оказания медицинской помощи: при остром нарушении мозгового кровообращения (928н), сердечно-сосудистых заболеваниях (918н), травмах (901н), по нейрохирургии (931н), урологии (907н), аллергологии (606н), неврологии (926н), пульмонологии (916н), инфекционных болезнях (69н)',
      'Клинические рекомендации Минздрава России: ишемический инсульт, геморрагический инсульт, острый коронарный синдром, расслоение аорты, анафилактический шок, сахарный диабет, эпилепсия, бронхиальная астма, переломы бедра, сотрясение мозга, грипп, артериальная гипертензия, мочекаменная болезнь, боль в спине',
      'Болезни и признаки — медицинская модель игры студии «Анамнез», у каждой записи — свой источник',
    ],
    studio: 'Игра студии «Горница» · gornitsa.games',
    version: `Версия ${APP_VERSION} (сборка ${APP_BUILD})`,
    report: 'Сообщить об ошибке',
  },
  /** «Сообщить об ошибке» (путь к 1.0, В1): игрок видит отчёт целиком и отправляет сам; сети у игры нет. */
  /** экран сбоя — граница ошибок (путь к 1.0, В1) */
  crash: {
    title: 'Что-то пошло не так',
    text: 'Этот экран сломался, ошибка записана в журнал сбоев. Если шла смена, она сохранена — её можно продолжить с заглавного экрана.',
    home: 'На заглавный экран',
  },
  bugReport: {
    title: 'Сообщить об ошибке',
    note: 'Отчёт уйдёт письмом в студию, только если вы его отправите. В нём — версия игры, телефон и последние ошибки игры; правды о больных и ваших данных в нём нет.',
    noteWeb: (email: string) => `В браузере письмо не откроется — выделите текст ниже и пришлите на ${email}.`,
    what: 'Что случилось',
    length: (n: number, max: number) => `${n} / ${max}`,
    whatPlaceholder: 'Что делали, что ожидали, что вышло',
    preview: 'Так выглядит отчёт',
    send: 'Отправить',
    opened: 'Письмо открыто в почте — осталось нажать «Отправить» там.',
    shared: 'Отчёт передан.',
    failed: (email: string) => `Не вышло открыть почту — выделите текст и пришлите на ${email}.`,
    subject: (version: string) => `Диспетчер 03 ${version}: ошибка`,
    labels: {
      what: 'Что случилось',
      version: 'Версия',
      device: 'Телефон',
      screen: 'Экран',
      shift: 'Смена',
      log: 'Последние ошибки игры',
      noLog: 'ошибок не записано',
      logUnread: 'журнал не прочитался',
    },
  },
} as const;
