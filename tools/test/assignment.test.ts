import { expect, test } from 'bun:test';
import { advance, apply, crewOptions, newShift, nextEvent } from '../../src/engine/shift';
import { slots } from '../../src/scenes/pult/slots';
import { pultLayout } from '../../src/scenes/pult/layout';
import { crewAt, crewPoint } from '../../src/state/crewView';
import { frameCamera, previewForDesk } from '../../src/state/dispatchView';
import { shiftContext } from '../../src/state/session';

function waiting() {
  const ctx = shiftContext('shift.week-1');
  const s = newShift(ctx, 2);
  advance(ctx, s, nextEvent(ctx, s));
  expect(apply(ctx, s, { c: 'answer' })).toBeNull();
  const call = s.open!;
  const record = s.calls.find(c => c.id === call)!;
  if (record.addressPending) expect(apply(ctx, s, { c: 'ask', q: 'q.address' })).toBeNull();
  expect(apply(ctx, s, { c: 'form', form: 'emergency' })).toBeNull();
  expect(apply(ctx, s, { c: 'hold', call })).toBeNull();
  const option = crewOptions(ctx, s, call)[0];
  return { ctx, s, call, record, ...option };
}

test('просмотр не меняет смену, доезд и путь совпадают с отправкой', () => {
  const { ctx, s, call, crew, eta, record } = waiting();
  const find = previewForDesk();
  const before = JSON.stringify(s);
  const preview = find(ctx, s, call, crew)!;
  expect(find(ctx, s, call, crew)).toBe(preview);
  expect(preview.route.at.at(-1)).toBe(eta);
  expect(JSON.stringify(s)).toBe(before);
  expect(apply(ctx, s, { c: 'send', call, crew })).toBeNull();
  expect(s.crews.find(c => c.id === crew)!.route).toEqual(preview.route);
  expect(find(ctx, s, call, crew)).toBeUndefined();
  record.state = 'wait';
  expect(find(ctx, s, call, crew)).toBeUndefined();
});

test('до уточнения виден только названный узел или ориентир, без адреса пути нет', () => {
  const { ctx, s, call, crew, record } = waiting();
  const find = previewForDesk();
  const route = find(ctx, s, call, crew)!.route;
  const [first, next] = route.nodes;
  expect(next).not.toBe(record.node);
  record.addr = { ...record.addr!, reportedNode: next, approxNode: first };
  expect(find(ctx, s, call, crew)!.route.nodes.at(-1)).toBe(first);
  delete record.addr.approxNode;
  expect(find(ctx, s, call, crew)!.route.nodes.at(-1)).toBe(next);
  record.addressPending = true;
  expect(find(ctx, s, call, crew)).toBeUndefined();
});

test('кадр включает повороты, номер вызова и строку OSM при крупном тексте', () => {
  const { ctx, s, call, crew } = waiting();
  const { frame, route } = previewForDesk()(ctx, s, call, crew)!;
  const { starts, pts } = ctx.map.edges.shape;
  for (const [width, height, scale] of [[360, 640, 1.3], [375, 745, 1], [412, 915, 1]]) {
    const { w, h } = pultLayout(width, height, scale, false, true, true).map;
    const cam = frameCamera(frame, w, h, Math.max(w / ctx.map.width, h / ctx.map.height), ctx.map);
    const station = cam.x + frame.originX * cam.z;
    expect(station >= 61 && station <= w - 61).toBe(true);
    if (width === 360) expect(cam.z * ctx.map.width).toBeGreaterThan(215);
    for (const e of route.edges) for (let i = starts[e]; i < starts[e + 1]; i++) {
      const x = cam.x + pts[2 * i] * cam.z, y = cam.y + pts[2 * i + 1] * cam.z;
      expect(x >= 25 && x <= w - 25 && y >= 47 && y <= h - 37).toBe(true);
    }
  }
});

test('у одной подстанции касание каждой смещённой машины выбирает её номер', () => {
  const { ctx, s } = waiting();
  const offsets = slots(s.crews);
  expect(offsets.some(([dx]) => dx !== 0)).toBe(true);
  for (const zoom of [0.3, 1.4]) s.crews.forEach((c, i) => {
    const [x, y] = crewPoint(ctx, s, i);
    const [dx, dy] = offsets[i];
    expect(crewAt(ctx, s, x + dx / zoom, y + dy / zoom, 24 / zoom, { zoom, offsets })).toBe(c.id);
  });
});

test('при пополнении гаража крайние номера и адрес остаются внутри кадра', () => {
  const { ctx, s, call, crew } = waiting();
  const find = previewForDesk();
  const car = s.crews.find(c => c.id === crew)!;
  const original = find(ctx, s, call, crew)!;
  for (let i = 0; i < 2; i++) s.crews.push({ ...car, id: 'extra.' + i });
  const { frame } = find(ctx, s, call, crew)!;
  expect(frame.parked).toBe(original.frame.parked + 2);
  for (const side of [-1, 1]) {
    const m = { width: 12000, height: 16000 };
    const f = { ...frame, x: 6000, y: 8000, width: 11000, height: 100, originX: 6000 + side * 5500 };
    const { x, z } = frameCamera(f, 360, 240, 0.03, m);
    const center = x + f.originX * z;
    const offsets = slots(s.crews);
    s.crews.forEach((c, i) => {
      if (c.at !== car.at) return;
      expect(center + offsets[i][0]).toBeGreaterThanOrEqual(22);
      expect(center + offsets[i][0]).toBeLessThanOrEqual(338);
    });
    const other = x + (6000 - side * 5500) * z;
    expect(other >= 25 && other <= 335).toBe(true);
  }
});
