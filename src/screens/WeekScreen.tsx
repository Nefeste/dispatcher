// Выбор смены (docs/08-game-design.md, §8, §10; срез, docs/specs/2026-11-vertical-slice.md, часть С1): по неделям
// (путь к 1.0, В2а) — семь смен по порядку; у пройденной — лучший итог; следующая открывается, когда пройдена
// предыдущая — с любым итогом; следующая неделя — когда у каждой смены предыдущей есть итог.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Town } from './Town';
import { T } from '../i18n';
import { type Best, readBest } from '../state/progress';
import { chooseWeekLevel, readStation, resetWeek } from '../state/station';
import { savedRuns, type Run } from '../state/session';
import { DEFAULT_LEVEL, LEVELS, type Level } from '../content/types';
import { stationView } from '../state/stationView';
import { FREE, type FreeChoice, freeId, freeOpen, setupOf } from '../state/free';
import { bestKey, expertUnlocked, weekOfShift, weekOpen, weekRows, weeksOf } from '../state/week';
import { DB } from '../content/generated/db';
import { GLASS, UI } from '../scenes/palette';
import { Button, Card, Row, Screen, Txt } from '../ui/kit';
import { Dialog, type DialogSpec } from '../ui/dialog';
import { G, R, S, TOUCH } from '../ui/theme';

type WeekStation = Awaited<ReturnType<typeof readStation>>;
type PickShift = (shiftId: string, level?: Level) => void;

export function WeekScreen({ campaign, onOffer, onPick, onBack, onWeekEnd, onStation }: { campaign: boolean; onOffer: () => void; onPick: PickShift; onBack: () => void; onWeekEnd: (week: string) => void; onStation: (week: string) => void }) {
  const [townOpen, showTown] = useState(false);
  const [best, setBest] = useState<Record<string, Best> | null>(null);
  const [stations, setStations] = useState<Record<string, WeekStation>>({});
  const [saved, setSaved] = useState<Run[]>([]);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  useEffect(() => {
    let alive = true;
    const stations = Promise.all(weeksOf().map(async w => [w.id, await readStation(w.id)] as const));
    void Promise.all([readBest(), savedRuns(), stations]).then(([b, active, items]) => {
      if (!alive) return;
      setStations(Object.fromEntries(items));
      setSaved(active.active);
      setBest(b);
    });
    return () => { alive = false; };
  }, []);
  const weeks = weeksOf();
  const first = weeks[0].id;
  const expert = best ? expertUnlocked(best) : false;
  const activeExpert = saved.find(x => x.level === 'expert' && (campaign || weekOfShift(x.setup) === first))?.setup ?? null;
  const free = saved.find(x => !weekOfShift(x.setup));
  const update = async (week: string, job: () => Promise<WeekStation>) => {
    setBusy(true);
    try {
      const station = await job();
      setStations(prev => ({ ...prev, [week]: station }));
    } finally {
      setBusy(false);
    }
  };
  const askReset = (week: string) => setDialog({
    title: T.weekEnd.againAsk,
    text: T.weekEnd.againText,
    actions: [{ label: T.weekEnd.againYes, onPress: () => void update(week, async () => {
      await resetWeek(week);
      setSaved((await savedRuns()).active);
      return readStation(week);
    }) }],
  });
  return (
    <Screen
      title={T.week.title}
      lead={T.week.lead}
      testID="week"
      footer={<Button icon="back" label={T.common.back} kind="ghost" onPress={onBack} testID="week-back" />}>
      <Button icon="map" kind="ghost" label={T.town.open} onPress={() => showTown(true)} testID="town-open" />
      {townOpen ? <Town close={() => showTown(false)} /> : null}
      {weeks.map((w, i) => {
        // у первой недели — прежние метки сценария в браузере, у следующих — с именем недели
        const tag = w.id === first ? '' : `${w.id.replace(/^week\./, '')}-`;
        const open = best ? weekOpen(best, w.id) : i === 0;
        const district = T.map.districts[DB.cities[w.city].map];
        if (!campaign && i > 0) return (
          <View key={w.id} style={styles.week} testID={`week-section-${w.id}`}>
            <View>
              <Txt title style={styles.title}>{w.title}</Txt>
              {district ? <Txt dim>{district}</Txt> : null}
            </View>
            <Txt dim>{T.purchase.week}</Txt>
            <Button label={T.purchase.offer} kind="ghost" onPress={onOffer} testID={`week-${tag}purchase`} />
          </View>
        );
        const st = stations[w.id];
        const level = st?.level ?? DEFAULT_LEVEL;
        const started = Boolean(st?.done.length);
        const complete = st ? stationView(st, DB, w.id).complete : false;
        const locked = Boolean(st?.started || started || saved.some(x => weekOfShift(x.setup) === w.id));
        const rows = best ? weekRows(best, DB, w.id, level, st?.done) : [];
        // После «Неделя заново» лучшие итоги сохраняются. Полоса показывает только текущую неделю.
        const finished = new Set(st?.done);
        const next = rows.find(r => saved.some(x => x.setup === r.id && x.level === level))?.id
          ?? rows.find(r => r.open && !finished.has(r.id))?.id;
        return (
          <View key={w.id} style={styles.week} testID={`week-section-${w.id}`}>
            <View>
              <Txt title style={styles.title}>{w.title}</Txt>
              {district ? <Txt dim>{district}</Txt> : null}
            </View>
            {open && st && rows.length ? (
              <View style={styles.progress} testID={`week-${tag}progress`}>
                <Txt style={styles.progressText}>{T.week.progress(finished.size, rows.length)}</Txt>
                <View style={styles.track}>
                  {rows.map(r => (
                    <View key={r.id} style={[styles.segment, finished.has(r.id) ? styles.completed : r.id === next && styles.upcoming]} />
                  ))}
                </View>
              </View>
            ) : null}
            {!open ? <Txt dim testID={`week-${tag}locked`}>{T.week.weekLocked(weeks[i - 1].title)}</Txt> : null}
            {open && st ? <LevelPicker level={level} expert={expert} locked={locked} busy={busy} onChange={value => void update(w.id, () => chooseWeekLevel(w.id, value))} testID={`week-${tag}level`} /> : null}
            {locked && !complete ? <Button label={T.weekEnd.again} kind="ghost" disabled={busy} onPress={() => askReset(w.id)} testID={`week-${tag}reset`} /> : null}
            {complete ? <Button label={T.week.end} onPress={() => onWeekEnd(w.id)} testID={`week-end-open${tag ? `-${tag.slice(0, -1)}` : ''}`} /> : null}
            {started && !complete ? <Button label={T.week.station} kind="ghost" onPress={() => onStation(w.id)} testID={`week-station${tag ? `-${tag.slice(0, -1)}` : ''}`} /> : null}
            {rows.map(r => {
              const resume = saved.some(x => x.setup === r.id && x.level === level);
              const done = level === 'expert' && finished.has(r.id);
              return (
                <Row
                  key={r.id}
                  disabled={busy || (!resume && (!r.open || Boolean(activeExpert)))}
                  onPress={() => onPick(r.id)}
                  label={resume ? [T.level.resume, r.day, T.pult.clock(r.from), T.level.name[level]].join(' · ') : done ? [r.day, T.level.expertDone].join(' · ') : T.week.label(r.n, r.day, r.open)}
                  testID={`week-${tag}${r.n}`}
                  style={[styles.row, r.id === next && styles.next]}>
                  <View style={[styles.no, r.id === next ? styles.noNext : finished.has(r.id) ? styles.noDone : null]}>
                    <Txt style={[styles.noText, r.id === next && styles.noTextNext]}>{finished.has(r.id) ? '✓' : String(r.n)}</Txt>
                  </View>
                  <View style={styles.rowText}>
                    <Txt style={styles.head}>{r.day}</Txt>
                    <Txt style={styles.hours}>{T.week.hours(T.pult.clock(r.from), T.pult.clock(r.to))}</Txt>
                    <Txt dim style={styles.what}>{r.what}</Txt>
                    {r.best ? <Txt style={styles.best}>{T.week.best(r.best.inNorm, r.best.emergency)}</Txt> : null}
                    {resume || done || (!r.open && open) ? <Txt dim style={styles.lockedText}>{resume ? [T.level.resume, T.level.name[level]].join(' · ') : done ? T.level.expertDone : T.week.locked(r.n - 1)}</Txt> : null}
                  </View>
                </Row>
              );
            })}
          </View>
        );
      })}
      {activeExpert ? <Txt dim>{T.level.expertContinue}</Txt> : null}
      {campaign && free && free.level !== 'expert' ? (
        <Button label={[T.level.resume, T.free.day, T.pult.clock(setupOf(free.setup)!.start), T.level.name[free.level]].join(' · ')} onPress={() => onPick(free.setup, free.level)} testID="free-resume" />
      ) : null}
      {best && campaign ? <FreeCard open={freeOpen(best)} expert={expert} active={activeExpert} best={best} onPick={onPick} /> : null}
      {best && !campaign ? <Card style={styles.free} testID="week-free">
        <Txt style={styles.head}>{T.free.title}</Txt>
        <Txt dim>{T.purchase.free}</Txt>
        <Button label={T.purchase.offer} kind="ghost" onPress={onOffer} testID="free-purchase" />
      </Card> : null}
      <Dialog spec={dialog} onClose={() => setDialog(null)} />
    </Screen>
  );
}

function LevelPicker({ level, expert, locked, busy, onChange, testID }: { level: Level; expert: boolean; locked?: boolean; busy?: boolean; onChange: (level: Level) => void; testID: string }) {
  const choices: readonly Level[] = expert ? LEVELS : LEVELS.filter(value => value !== 'expert');
  const text = T.level.label(T.level.name[level]);
  return (
    <View style={styles.level}>
      <Row disabled={locked || busy} label={locked ? text : T.free.nextOption(text)} onPress={() => onChange(choices[(choices.indexOf(level) + 1) % choices.length])} style={styles.option} testID={testID}>
        <Txt style={styles.stepText}>{text}</Txt>
        {!locked ? <Txt style={styles.stepSign}>↻</Txt> : null}
      </Row>
      <Txt dim style={styles.lockedText} testID={testID + '-help'}>{T.level.explain[level]}</Txt>
      {locked || !expert ? <Txt dim style={styles.lockedText}>{locked ? T.level.weekLocked : T.level.expertLocked}</Txt> : null}
    </View>
  );
}

/** Строка выбора со «−» и «+». */
function Step({ text, onLess, onMore, testID }: { text: string; onLess: () => void; onMore: () => void; testID: string }) {
  return (
    <View style={styles.step}>
      <Txt style={styles.stepText} testID={testID}>{text}</Txt>
      <Pressable onPress={onLess} accessibilityRole="button" accessibilityLabel={T.free.less(text)} testID={`${testID}-less`} style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}>
        <Txt style={styles.stepSign}>−</Txt>
      </Pressable>
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel={T.free.more(text)} testID={`${testID}-more`} style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}>
        <Txt style={styles.stepSign}>+</Txt>
      </Pressable>
    </View>
  );
}

/** «Свободная смена» (§8 геймдизайна, В4): район, погода, время и бригады. */
function FreeCard({ open, expert, active, best, onPick }: { open: boolean; expert: boolean; active: string | null; best: Readonly<Record<string, Best>>; onPick: PickShift }) {
  const [level, setLevel] = useState(DEFAULT_LEVEL);
  const [c, setC] = useState<FreeChoice>(FREE.first);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const set = (x: Partial<FreeChoice>) => setC({ ...c, ...x });
  const hoursAt = FREE.hours.indexOf(c.hours);
  const id = freeId(c);
  const mine = best[bestKey(id, level)];
  const done = level === 'expert' && Boolean(mine);
  const district = c.district ?? FREE.districts[0];
  const districtText = T.free.district(T.map.districts[district]);
  const roadText = T.free.roads(T.free.weather[c.weather ?? 'clear']);
  return (
    <Card style={[styles.free, !open && styles.locked]} testID="week-free">
      <Txt style={styles.head}>{T.free.title}</Txt>
      <Txt dim style={styles.what}>{T.free.lead}</Txt>
      {!open ? <Txt dim style={styles.lockedText}>{T.free.locked}</Txt> : (
        <>
          <Row
            label={T.free.nextOption(districtText)}
            onPress={() => set({ district: FREE.districts[(FREE.districts.indexOf(district) + 1) % FREE.districts.length] })}
            style={styles.option} testID="free-district">
            <Txt style={styles.stepText}>{districtText}</Txt>
            <Txt style={styles.stepSign}>↻</Txt>
          </Row>
          <Row
            label={T.free.nextOption(roadText)}
            onPress={() => set({ weather: FREE.weather[(FREE.weather.indexOf(c.weather) + 1) % FREE.weather.length] })}
            style={styles.option} testID="free-weather">
            <Txt style={styles.stepText}>{roadText}</Txt>
            <Txt style={styles.stepSign}>↻</Txt>
          </Row>
          <LevelPicker level={level} onChange={setLevel} expert={expert} testID="free-level" />
          <Step text={T.free.start(T.pult.clock(c.hour * 3600))} onLess={() => set({ hour: (c.hour + 23) % 24 })} onMore={() => set({ hour: (c.hour + 1) % 24 })} testID="free-hour" />
          <Step text={T.free.hours(c.hours)} onLess={() => set({ hours: FREE.hours[clamp(hoursAt - 1, 0, FREE.hours.length - 1)] })} onMore={() => set({ hours: FREE.hours[clamp(hoursAt + 1, 0, FREE.hours.length - 1)] })} testID="free-hours" />
          <Step text={T.free.general(c.general)} onLess={() => set({ general: clamp(c.general - 1, FREE.general.min, FREE.general.max) })} onMore={() => set({ general: clamp(c.general + 1, FREE.general.min, FREE.general.max) })} testID="free-general" />
          <Step text={T.free.resus(c.resus)} onLess={() => set({ resus: clamp(c.resus - 1, FREE.resus.min, FREE.resus.max) })} onMore={() => set({ resus: clamp(c.resus + 1, FREE.resus.min, FREE.resus.max) })} testID="free-resus" />
          {mine ? <Txt style={styles.best}>{T.free.best(mine.inNorm, mine.emergency)}</Txt> : null}
          {done ? <Txt dim>{T.level.expertDone}</Txt> : null}
          {active && !weekOfShift(active) ? <Button label={T.level.resume} onPress={() => onPick(active, 'expert')} testID="free-resume" /> : (
            <Button label={T.free.go} disabled={done || Boolean(active)} onPress={() => onPick(id, level)} testID="free-go" />
          )}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  level: { gap: G.s },
  option: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  step: { flexDirection: 'row', alignItems: 'center', gap: G.s },
  stepText: { flex: 1, fontSize: S.small },
  stepButton: { width: TOUCH, height: TOUCH, borderRadius: R.button, borderWidth: 1, borderColor: UI.line, backgroundColor: UI.bg, alignItems: 'center', justifyContent: 'center' },
  stepSign: { fontSize: S.lead, lineHeight: 26 },
  title: { fontSize: S.title, lineHeight: 36, marginTop: G.m },
  week: { gap: G.m },
  progress: { gap: G.xs },
  progressText: { fontSize: S.small, lineHeight: 20, color: UI.dim },
  track: { flexDirection: 'row', gap: G.xs },
  segment: { flex: 1, height: 5, borderRadius: 2, backgroundColor: UI.line },
  completed: { backgroundColor: UI.green },
  upcoming: { backgroundColor: UI.amber },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: G.m },
  next: { borderColor: UI.amber },
  no: { width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: UI.line, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  noDone: { borderColor: UI.green, backgroundColor: 'rgba(145,226,201,0.16)' },
  noNext: { borderColor: UI.amber, backgroundColor: UI.amber },
  noText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: UI.text },
  noTextNext: { color: UI.bg },
  hours: { fontSize: S.small, lineHeight: 20, fontWeight: '600', color: UI.green },
  rowText: { flex: 1, gap: 3 },
  free: { gap: G.s },
  locked: { opacity: 0.5 },
  pressed: { backgroundColor: GLASS.pressed },
  head: { fontSize: S.body, lineHeight: 23, fontWeight: '600' },
  what: { fontSize: S.small, lineHeight: 20 },
  best: { fontSize: S.small, lineHeight: 20, color: UI.green },
  lockedText: { fontSize: 13, lineHeight: 18 },
});
