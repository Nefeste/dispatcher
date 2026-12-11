// Адрес вызова (игра владельца 22.11.2026; tools/map/addr.ts, src/map/address.ts): улица и дом из OpenStreetMap у
// точки вызова. Сборка повторяет файл байт в байт (если выгрузка рядом), у каждого узла района есть дом, адрес вызова —
// всегда тот же и один на всех экранах, карта дорог и жизнь смены от адресов не меняются.
import { describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DB } from '../../src/content/generated/db';
import { MED } from '../../src/content/generated/med';
import { arrival } from '../../src/engine/road/pos';
import { ADDRESS_LOCAL_SEARCH, ADDRESS_SEARCH_RADIUS_M, AGAIN, ANSWER, ANSWER_OPENING } from '../../src/engine/rules';
import { advance, apply, knownCallNode, nextEvent, newShift, replay, shiftCtx } from '../../src/engine/shift';
import { addressesAt, callAddress, middleOfStreet } from '../../src/map/address';
import { UNIT_CM } from '../../src/map/format';
import { landmarkAt } from '../../src/map/landmarks';
import { callHint } from '../../src/state/tutorial';
import { loadMap } from '../../src/map/load';
import { addressOf, callView } from '../../src/state/callView';
import { reviewView } from '../../src/state/reviewView';
import { crewCard } from '../../src/state/crewView';
import { T } from '../../src/i18n';
import { weekShifts } from '../../src/state/week';
import { buildAddr, houseLabel, streetLabel, streetOf } from '../map/addr';
import { area } from '../map/areas';

const root = join(import.meta.dir, '../..');
const map = loadMap('nn-center');

describe('слова адреса', () => {
  test('тип улицы — вперёд и сокращённо; без типа — как есть', () => {
    expect(streetLabel('Большая Покровская улица')).toBe('ул. Большая Покровская');
    expect(streetLabel('улица Минина')).toBe('ул. Минина');
    expect(streetLabel('Проспект Гагарина')).toBe('просп. Гагарина');
    expect(streetLabel('площадь Минина и Пожарского')).toBe('пл. Минина и Пожарского');
    expect(streetLabel('Нижне-Волжская набережная')).toBe('наб. Нижне-Волжская');
    expect(streetLabel('Похвалинский съезд')).toBe('Похвалинский съезд');
    expect(streetLabel('улица')).toBe('улица');
  });

  test('ошибки разметки OSM: скобки тега, точка в конце, латиница', () => {
    expect(streetOf('addr:street=[Большая Печёрская улица]')).toBe('ул. Большая Печёрская');
    expect(streetOf('Молитовский затон 2-я линия.')).toBe('Молитовский затон 2-я линия');
    expect(streetOf('Кузнечиха д.')).toBe('Кузнечиха д.');
    expect(streetOf('Alexeevskaya ul.')).toBeNull();
    expect(houseLabel(' 12  к1 ')).toBe('12к1');
    expect(houseLabel('5/2')).toBe('5/2');
    expect(houseLabel('3;4')).toBeNull();
  });

  test('адрес словами: дом, «у дома» на улице, «около дома» далеко', () => {
    const a = { street: 'ул. Минина', house: '3А' };
    expect(T.call.address({ ...a, outside: false, far: false })).toBe('ул. Минина, 3А');
    expect(T.call.address({ ...a, outside: true, far: false })).toBe('ул. Минина, у дома 3А');
    expect(T.call.address({ ...a, outside: false, far: true })).toBe('ул. Минина, около дома 3А');
  });
});

describe('адреса района', () => {
  const passport = JSON.parse(readFileSync(join(root, 'assets/map/nn-center.addr.json'), 'utf8'));
  const text = readFileSync(join(root, 'src/map/generated/nn-center.addr.ts'), 'utf8');

  test('паспорт: ODbL, запрос, отпечаток файла', () => {
    expect(passport.licence).toBe('ODbL-1.0');
    expect(passport.source.query).toContain('addr:housenumber');
    expect(passport.output.sha256).toBe(createHash('sha256').update(text).digest('hex'));
  });

  test('у каждого узла дорог — хотя бы один дом; далеко (> 150 м) — меньше 2 % узлов', () => {
    let far = 0;
    for (let v = 0; v < map.nodes.x.length; v++) {
      const list = addressesAt('nn-center', v);
      expect(list.length).toBeGreaterThan(0);
      expect(list.length).toBeLessThanOrEqual(3);
      if (list[0].far) far++;
    }
    expect(far / map.nodes.x.length).toBeLessThan(0.02);
  });

  const src = join(root, 'map-src/nn-center.addr.osm.json');
  test.skipIf(!existsSync(src))('сборка из выгрузки повторяет файл байт в байт (если выгрузка есть)', () => {
    const raw = readFileSync(src, 'utf8');
    expect(createHash('sha256').update(raw).digest('hex')).toBe(passport.source.sha256);
    expect(buildAddr(area('nn-center'), raw, map).text).toBe(text);
  });
});

describe('адрес вызова', () => {
  test('тот же ключ — тот же дом; разные вызовы — разные дома у одного узла', () => {
    const v = [...Array(map.nodes.x.length).keys()].find(i => addressesAt('nn-center', i).length === 3)!;
    expect(callAddress('nn-center', v, '7:call.1')).toEqual(callAddress('nn-center', v, '7:call.1'));
    const houses = new Set(Array.from({ length: 30 }, (_, i) => callAddress('nn-center', v, `7:call.${i}`)!.house));
    expect(houses.size).toBeGreaterThan(1);
    expect(callAddress('no-such-map', 0, 'x')).toBeNull();
  });

  test('старые правила сообщают адрес сразу и восстанавливают время разговора', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[1].id, map);
    const legacy = { ...ctx, addressRules: 'lesson' } as const;
    const s = newShift(legacy, 5);
    advance(legacy, s, nextEvent(legacy, s));
    const call = s.calls.find(c => c.id === s.rings[0].call)!;
    expect(addressOf(ctx, s, call)).toBeNull();

    const t = s.t;
    expect(apply(legacy, s, { c: 'answer' })).toBeNull();
    expect(s.t - t).toBe(ANSWER);
    const address = callAddress(ctx.city.map, call.node, `${s.seed}:${call.id}`);
    if (!address) throw new Error('Нет адреса у узла испытательного района');
    expect(addressOf(ctx, s, call)).toEqual({ ...address, outside: call.truth.where === 'street' });

    const restored = replay(legacy, s.seed, [{ t, cmd: { c: 'answer' } }]);
    expect(callView(ctx, restored, call.id)?.address).toEqual(callView(ctx, s, call.id)?.address);
  });

  test('обычные звонки называют дом сразу или после вопроса, тот же журнал даёт тот же ответ', () => {
    const ctx = { ...shiftCtx(DB, MED, weekShifts()[1].id, map), addressRules: 'flow' } as const;
    let asked = 0;
    let offered = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const s = newShift(ctx, seed);
      advance(ctx, s, nextEvent(ctx, s));
      const log: Parameters<typeof replay>[2][number][] = [];
      const run = (cmd: Parameters<typeof apply>[2]) => {
        log.push({ t: s.t, cmd });
        expect(apply(ctx, s, cmd)).toBeNull();
      };
      const t = s.t;
      run({ c: 'answer' });
      const call = s.calls.find(c => c.id === s.open)!;
      if (!call.addressFlow) continue;
      expect(s.t - t).toBe(ANSWER_OPENING);
      const expected = callAddress(ctx.city.map, call.node, `${seed}:${call.id}`);
      if (!expected) throw new Error('Нет дома для звонка с адресом');
      if (call.addressPending) {
        asked++;
        expect(callView(ctx, s, call.id)?.address).toBeNull();
        expect(callView(ctx, s, call.id)?.said).not.toContain(expected.street);
        run({ c: 'form', form: 'urgent' });
        expect(apply(ctx, s, { c: 'send', call: call.id, crew: s.crews[0].id })).toBe('noAddress');
        run({ c: 'hold', call: call.id });
        run({ c: 'dial', call: call.id });
        run({ c: 'ask', q: 'q.address' });
      } else {
        offered++;
        expect(callView(ctx, s, call.id)?.said).toContain(expected.street);
      }
      expect(callView(ctx, s, call.id)?.address).toMatchObject(expected);
      expect(callView(ctx, replay(ctx, seed, log), call.id)?.address).toMatchObject(expected);
    }
    expect(asked).toBeGreaterThan(offered);
    expect(offered).toBeGreaterThan(0);
  });

  test('вопросы о месте идут в карточку, а переспрос дешевле', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[1].id, map);
    const s = newShift(ctx, 5);
    advance(ctx, s, nextEvent(ctx, s));
    expect(apply(ctx, s, { c: 'answer' })).toBeNull();
    const id = s.open!;
    const place = () => callView(ctx, s, id)!.groups.find(g => g.id === 'place')!.questions;
    expect(place().map(q => q.id)).toEqual(['q.address', 'q.landmark', 'q.access']);
    for (const q of ['q.address', 'q.landmark']) {
      const t = s.t;
      expect(apply(ctx, s, { c: 'ask', q })).toBeNull();
      expect(s.t - t).toBe(DB.phone.questions[q].cost * 1000);
      const address = callView(ctx, s, id)!.address;
      if (!address) throw new Error('Адрес не появился после вопроса');
      expect(callView(ctx, s, id)!.said).toContain(address.street);
      expect(place().find(x => x.id === q)?.cost).toBe(AGAIN / 1000);
    }
    const t = s.t;
    expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
    expect(s.t - t).toBe(AGAIN);
    expect(callView(ctx, s, id)!.rows.filter(row => row.label === DB.phone.questions['q.address'].label)).toHaveLength(1);
  });

  test('во втором учебном звонке адрес узнают вопросом, в старом сохранении он по-прежнему сообщается сразу', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[0].id, map);
    const s = newShift(ctx, 5);
    const log: Parameters<typeof replay>[2][number][] = [];
    const run = (cmd: Parameters<typeof apply>[2]) => {
      log.push({ t: s.t, cmd });
      expect(apply(ctx, s, cmd)).toBeNull();
    };
    const nextRing = () => {
      advance(ctx, s, nextEvent(ctx, s));
      run({ c: 'answer' });
      return s.open!;
    };
    expect(callView(ctx, s, nextRing())?.address).not.toBeNull();
    run({ c: 'form', form: 'none' });
    const call = nextRing();
    expect(callView(ctx, s, call)).toMatchObject({ address: null, addressPending: true });
    const legacy = { ...ctx, addressRules: 'original' } as const;
    expect(callView(legacy, replay(legacy, s.seed, log), call)?.address).not.toBeNull();
    run({ c: 'form', form: 'urgent' });
    expect(callView(ctx, s, call)?.options).toEqual([]);
    expect(apply(ctx, s, { c: 'send', call, crew: s.crews[0].id })).toBe('noAddress');
    expect(apply(ctx, s, { c: 'pass', call })).toBe('noAddress');
    run({ c: 'hold', call });
    run({ c: 'dial', call });
    run({ c: 'ask', q: 'q.address' });
    const known = callView(ctx, s, call)!;
    expect(known.addressPending).toBe(false);
    if (!known.address) throw new Error('Адрес не появился после вопроса');
    expect(known.said).toContain(known.address.street);
    expect(callView(ctx, replay(ctx, s.seed, log), call)?.address).toEqual(known.address);
    expect(known.options.length).toBeGreaterThan(0);
    run({ c: 'send', call, crew: known.options[0].crew });
  });

  test('улица даёт приблизительную точку; поиск рядом и запрос вдали ведут к настоящему месту', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[1].id, map);
    const cases = new Set<'near' | 'far'>();
    for (let seed = 1; seed <= 400 && cases.size < 2; seed++) {
      const s = newShift(ctx, seed);
      advance(ctx, s, nextEvent(ctx, s));
      expect(apply(ctx, s, { c: 'answer' })).toBeNull();
      const call = s.calls.find(c => c.id === s.open)!;
      if (!call.streetOnly || call.landmarkFirst) continue;
      expect(knownCallNode(call)).toBeNull();
      expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
      const addr = callView(ctx, s, call.id)!.address;
      if (addr?.approxNode === undefined) throw new Error('В карточке нет приблизительной точки');
      const point = addr.approxNode;
      const middle = middleOfStreet(map, addr.street);
      if (middle === undefined) throw new Error('У улицы нет срединного узла');
      expect(point).toBe(middle);
      expect(addr.house).toBe('');
      expect(T.call.address(addr)).toContain('дом не узнан');
      expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
      expect(knownCallNode(call)).toBe(point);
      const { x, y } = map.nodes;
      const near = Math.hypot(x[point] - x[call.node], y[point] - y[call.node]) * UNIT_CM / 100 <= ADDRESS_SEARCH_RADIUS_M;
      const kind = near ? 'near' : 'far';
      if (cases.has(kind)) continue;

      expect(apply(ctx, s, { c: 'form', form: 'emergency' })).toBeNull();
      const crew = callView(ctx, s, call.id)!.options[0].crew;
      const sentAt = s.t;
      expect(apply(ctx, s, { c: 'send', call: call.id, crew })).toBeNull();
      const sent = s.crews.find(c => c.id === crew)!;
      if (!sent.route) throw new Error('У бригады нет маршрута к улице');
      expect(sent.route.nodes.at(-1)).toBe(point);
      advance(ctx, s, Math.max(1, arrival(sent.route) - s.t));
      expect(call.arrivedAt).toBeNull();
      const t = s.t;
      expect(call.addressSearchAt).toBe(t);
      expect(call.dispatchAddresses).toEqual([{ at: sentAt, crew, node: point, address: addr }]);
      if (near) {
        if (call.nearAddressAt === undefined) throw new Error('Бригада не начала искать рядом');
        expect(call.snag).toBeNull();
        expect(call.nearAddressAt - t).toBeGreaterThanOrEqual(ADDRESS_LOCAL_SEARCH[0]);
        expect(call.nearAddressAt - t).toBeLessThanOrEqual(ADDRESS_LOCAL_SEARCH[1]);
        advance(ctx, s, call.nearAddressAt - t);
      } else {
        expect(call.snag).toMatchObject({ kind: 'address', streetSearch: true, node: call.node });
        expect(apply(ctx, s, { c: 'snag', call: call.id, act: 'phone' })).toBeNull();
      }
      expect(call.addr?.approxNode).toBeUndefined();
      expect(knownCallNode(call)).toBe(call.node);
      expect(call.dispatchAddresses?.[0].address).toEqual(addr);
      const detail = reviewView(ctx, s).detail(call.id);
      expect(detail?.dispatches[0].address).toEqual(addr);
      expect(detail?.addressSearch?.minutes).toBeGreaterThan(0);
      cases.add(kind);
    }
    expect([...cases].sort()).toEqual(['far', 'near']);
  });

  test('новые смены сохраняют точный адрес, старые журналы повторяют бросок подмены', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[1].id, map);
    const legacy = { ...ctx, addressRules: 'landmarks' } as const;
    for (let seed = 1; seed <= 400; seed++) {
      const previous = newShift(legacy, seed);
      advance(legacy, previous, nextEvent(legacy, previous));
      const original = previous.calls[0];
      if (original.plan !== 'address' || original.streetOnly) continue;

      const s = newShift(ctx, seed);
      advance(ctx, s, nextEvent(ctx, s));
      const call = s.calls[0];
      expect(call.node).toBe(original.node);
      expect(call.plan).toBeNull();
      expect(apply(ctx, s, { c: 'answer' })).toBeNull();
      if (call.addressPending) expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
      expect(knownCallNode(call)).toBe(call.node);
      expect(apply(ctx, s, { c: 'form', form: 'emergency' })).toBeNull();
      const crew = callView(ctx, s, call.id)!.options[0].crew;
      expect(apply(ctx, s, { c: 'send', call: call.id, crew })).toBeNull();
      const sent = s.crews.find(c => c.id === crew)!;
      if (sent.route) advance(ctx, s, Math.max(1, arrival(sent.route) - s.t));
      expect(call.snag).toBeNull();
      expect(call.arrivedAt).not.toBeNull();
      expect(call.addressSearchAt).toBeUndefined();
      expect(call.dispatchAddresses?.[0]).toMatchObject({ crew, node: original.node, address: call.addr ?? null });
      return;
    }
    throw new Error('Не найдено зерно с подменой точного адреса в старых правилах');
  });

  test('третий учебный звонок приводит к настоящему ориентиру на карте района', () => {
    const ctx = shiftCtx(DB, MED, weekShifts()[0].id, map);
    const s = newShift(ctx, 5);
    for (let i = 0; i < 2; i++) {
      advance(ctx, s, nextEvent(ctx, s));
      expect(apply(ctx, s, { c: 'answer' })).toBeNull();
      expect(apply(ctx, s, { c: 'form', form: 'none' })).toBeNull();
    }
    advance(ctx, s, nextEvent(ctx, s));
    expect(apply(ctx, s, { c: 'answer' })).toBeNull();
    const call = s.calls.find(c => c.id === s.open)!;
    expect(callHint(ctx, s, call.id)).toBe('askLandmark');
    expect(knownCallNode(call)).toBeNull();
    expect(apply(ctx, s, { c: 'ask', q: 'q.landmark' })).toBeNull();
    const landmark = landmarkAt(ctx.city.map, call.node);
    const view = callView(ctx, s, call.id)!;
    if (!landmark || !view.address) throw new Error('У учебного звонка нет ориентира');
    expect(view.address).toMatchObject({ house: '', landmark: landmark.kind, approxNode: landmark.node });
    expect(knownCallNode(call)).toBe(landmark.node);
    const words = T.call.landmark[landmark.kind];
    expect(view.said.toLowerCase()).toContain(words);
    expect(T.call.address(view.address)).toBe(words);
    expect(apply(ctx, s, { c: 'form', form: 'emergency' })).toBeNull();
    const crew = callView(ctx, s, call.id)!.options[0].crew;
    expect(apply(ctx, s, { c: 'send', call: call.id, crew })).toBeNull();
    expect(s.crews.find(c => c.id === crew)?.route?.nodes.at(-1)).toBe(landmark.node);
  });

  test('карточка вызова, бригада и окно ждущего — один адрес; на улице — «у дома»', () => {
    const ctx = { ...shiftCtx(DB, MED, weekShifts()[1].id, map), addressRules: 'street' } as const;
    const s = newShift(ctx, 5);
    for (let k = 0; k < 6; k++) {
      advance(ctx, s, nextEvent(ctx, s));
      if (!s.rings.length) continue;
      expect(apply(ctx, s, { c: 'answer' })).toBeNull();
      const call = s.calls.find(c => c.id === s.open)!;
      if (call.addressPending) expect(apply(ctx, s, { c: 'ask', q: 'q.landmark' })).toBeNull();
      const v = callView(ctx, s, call.id)!;
      expect(v.address).not.toBeNull();
      expect(v.address).toEqual(addressOf(ctx, s, call));
      expect(v.address!.outside).toBe(call.truth.where === 'street');
      apply(ctx, s, { c: 'form', form: 'emergency' });
      const crew = v.options[0]?.crew ?? callView(ctx, s, call.id)!.options[0]?.crew;
      if (crew && !apply(ctx, s, { c: 'send', call: call.id, crew })) {
        expect(crewCard(ctx, s, crew)!.call!.address).toEqual(v.address);
      } else apply(ctx, s, { c: 'hold', call: call.id });
    }
  });
});
