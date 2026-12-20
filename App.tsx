// Корень: экраны переключаются состоянием, без роутера (docs/02-architecture.md, §2). При запуске — шрифты
// студии и настройки; «Меньше движения» — выбор игрока или система (ADR устава 0023, правило 6).
import React, { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AboutScreen } from './src/screens/AboutScreen';
import { ReportScreen } from './src/screens/ReportScreen';
import { installCrashHandlers } from './src/state/crashlog';
import { ErrorBoundary } from './src/ui/ErrorBoundary';
import { CallScreen } from './src/screens/CallScreen';
import { CallReviewScreen } from './src/screens/CallReviewScreen';
import { LoadingScreen } from './src/screens/LoadingScreen';
import { PurchaseScreen } from './src/screens/PurchaseScreen';
import { loadCampaignAccess, purchaseEnabled } from './src/money';
import { WeekScreen } from './src/screens/WeekScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { PultScreen } from './src/screens/PultScreen';
import { BenchScreen } from './src/screens/BenchScreen';
import { DeskScreen } from './src/screens/DeskScreen';
import { type InsertKind, InsertScreen } from './src/screens/InsertScreen';
import { TitleScreen } from './src/screens/TitleScreen';
import { WeekEndScreen } from './src/screens/WeekEndScreen';
import { StationScreen } from './src/screens/StationScreen';
import { DEFAULT_LEVEL, type Level } from './src/content/types';
import { NO_LINEUP } from './src/engine/shift';
import { lineupOf } from './src/engine/station';
import { lockWeekLevel, readStation } from './src/state/station';
import { readBest } from './src/state/progress';
import { bestKey, expertUnlocked, firstWeek, weekOfShift } from './src/state/week';
import { introNote } from './src/state/stationView';
import { useSoundtrack } from './src/audio/soundtrack';
import { cue, preloadSounds, setFeedback } from './src/audio/feedback';
import { mark } from './src/state/marks';
import { hideSplash, keepSplash } from './src/state/splash';
import { closeShift, resumeShift, session, setCue, setPace, setSeed, setSoftOutcome, startShift, FIRST_SHIFT, savedRuns, enterRun, leaveShift, prepareSaves, flushed, type Run } from './src/state/session';
import { DEFAULT_SETTINGS, lessMotionOf, type Settings } from './src/state/settings';
import { T } from './src/i18n';
import { Dialog, type DialogSpec } from './src/ui/dialog';
import { setupOf } from './src/state/free';
import { loadSettings, retryStorage, storageBlocked, watchStorage } from './src/state/storage';
import { FONT_FILES } from './src/ui/fonts';
import { setLessMotion } from './src/ui/motion';
import { setTextSize } from './src/ui/textScale';
import { SCENE } from './src/scenes/palette';
import { ScreenEntry } from './src/ui/anim';
import { navigate, type Screen } from './src/ui/screenMotion';

keepSplash();
// журнал сбоев (путь к 1.0, В1): ловушки — до первого экрана
installCrashHandlers();
setCue(cue);
// сценарий в браузере ускоряет часы смены: ?pace=50, задаёт зерно смены: ?seed=7, и «Замер» — короткий: ?bench=quick
// (только веб-сборка; на телефоне адресной строки нет)
const query = Platform.OS === 'web' && typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
if (query) setPace(Number(query.get('pace') ?? 1));
if (query?.get('seed')) setSeed(Number(query.get('seed')));
const previewLocked = query?.get('campaign') === 'locked';
const quickBench = query?.get('bench') === 'quick';
// сценарий снимает экран загрузки: ?loading=hold — он ждёт касания, когда всё загружено (в браузере шаги идут одним куском)
const holdLoading = query?.get('loading') === 'hold';
// граница ошибок в сценарии: ?crash=1 — заглавный экран падает при рисовании, пока с экрана сбоя не ушли (путь к 1.0,
// В1); падает каждый раз, а не один: упавшее рисование React повторяет само, прежде чем отдать ошибку границе
let crashProbe = query?.get('crash') === '1';
function CrashProbe(): null {
  if (crashProbe) throw new Error('error boundary probe');
  return null;
}

function runName(run: Run) {
  const x = setupOf(run.setup)!;
  return T.save.name(x.week?.day ?? T.free.day, T.pult.clock(x.start), T.level.name[run.level]);
}

export default function App() {
  // шрифты студии лежат в сборке — грузятся мгновенно; не загрузились — игра идёт системным шрифтом
  const [fontsReady, fontsError] = useFonts(FONT_FILES);
  const [{ screen, entry }, setScreen] = useReducer(navigate, { screen: 'title', entry: 'still' });
  const [ready, setReady] = useState(false);
  const [settingsReady, setSettingsReady] = useState(false);
  const blocked = useSyncExternalStore(watchStorage, storageBlocked);
  const [dialog, setDialog] = useState<DialogSpec | null>(null);
  const [campaign, setCampaign] = useState(!purchaseEnabled && !previewLocked);
  const allowWeek = useCallback((id: string | null) => campaign || id === firstWeek(), [campaign]);
  const offerCampaign = useCallback(() => setScreen('purchase'), []);
  useEffect(() => {
    let alive = true;
    void Promise.all([prepareSaves(), loadCampaignAccess()]).then(([, open]) => {
      if (alive) { setCampaign(open && !previewLocked); setReady(true); }
    });
    return () => { alive = false; };
  }, []);
  // какой вызов открыт в разборе
  const [reviewed, setReviewed] = useState<string | null>(null);
  // видеовставки — по одному разу за смену (docs/08-game-design.md, §9): «начало смены» после загрузки новой смены,
  // «бригада выезжает» после первого решения
  const departed = useRef(false);
  const [insert, setInsert] = useState<InsertKind>('depart');
  const settings = useRef<Settings>({ ...DEFAULT_SETTINGS });
  // «Меньше движения» системы — для настроек: не выбрано игроком — как в телефоне
  const systemMotion = useRef(false);
  // что показать в настройках: снимок на момент открытия
  const [settingsOpen, setSettingsOpen] = useState<{ s: Settings; system: boolean } | null>(null);
  // откуда открыли «Сообщить об ошибке» — туда же «Назад» (с экрана сбоя — на заглавный), и это строка отчёта
  const [reportFrom, setReportFrom] = useState<Screen>('about');
  const reportBack: Screen = reportFrom === 'settings' || reportFrom === 'about' ? reportFrom : 'title';

  useEffect(() => {
    let alive = true;
    void Promise.all([loadSettings(), AccessibilityInfo.isReduceMotionEnabled().catch(() => false)]).then(([s, system]) => {
      if (!alive) return;
      settings.current = s;
      systemMotion.current = system;
      setLessMotion(lessMotionOf(s, system));
      setTextSize(s.textSize);
      setFeedback(s);
      setSoftOutcome(s.softOutcome);
      preloadSounds();
      setSettingsReady(true);
    });
    return () => { alive = false; };
  }, []);
  // заставка уходит на первом кадре заглавного экрана, когда шрифты готовы (src/state/splash.ts)
  const fontsDone = fontsReady || fontsError !== null;
  useSoundtrack(ready && settingsReady && fontsDone && !blocked ? screen : 'loading');
  useEffect(() => {
    if (!fontsDone) return;
    const id = requestAnimationFrame(hideSplash);
    return () => cancelAnimationFrame(id);
  }, [fontsDone]);
  const toMap = useCallback(() => setScreen('map'), []);
  // загрузка кончилась: продолжить сохранённую смену или начать новую
  const resuming = useRef(false);
  // какую смену недели грузить (выбор смены или сохранённая)
  const [picked, setPicked] = useState(FIRST_SHIFT);
  const [freeLevel, setFreeLevel] = useState<Level>(DEFAULT_LEVEL);
  // какая неделя на станции и в итоге недели (путь к 1.0, В2а): у каждой недели своя станция
  const [week, setWeek] = useState(firstWeek());
  const entering = useRef(false);
  const begin = (target: Run, resume: boolean) => {
    mark('startTap');
    setPicked(target.setup);
    setFreeLevel(target.level);
    resuming.current = resume;
    setScreen('loading');
  };
  const requestShift = async (id?: string, selected: Level = DEFAULT_LEVEL) => {
    if (entering.current) return;
    entering.current = true;
    try {
      const runs = await savedRuns();
      if (!id) {
        const choices = runs.active.filter(r => allowWeek(weekOfShift(r.setup)));
        if (!choices.length) { offerCampaign(); return; }
        if (choices.length === 1) { begin(choices[0], true); return; }
        setDialog({ context: 'save', title: T.save.choose, actions: choices.map(r => ({ label: runName(r), onPress: () => begin(r, true) })) });
        return;
      }
      const of = weekOfShift(id);
      const level = of ? (await readStation(of)).level ?? DEFAULT_LEVEL : selected;
      const target = { setup: id, level };
      const plan = enterRun(runs, target, campaign);
      if (plan.kind === 'offer') { offerCampaign(); return; }
      if (plan.kind === 'unknown') {
        setDialog({ context: 'save', title: T.save.unknown, text: T.save.preserved, actions: [], cancel: T.common.back });
        return;
      }
      if (plan.kind === 'replace' || plan.kind === 'expert') {
        const { saved } = plan;
        const locked = plan.kind === 'expert';
        setDialog({
          context: 'save',
          title: locked ? T.level.expertContinue : T.save.replace,
          text: locked ? runName(saved) : T.save.warn(runName(saved)),
          actions: [
            { label: T.level.resume, onPress: () => begin(saved, true) },
            ...(!locked ? [{ label: T.save.another, kind: 'ghost' as const, onPress: () => begin(target, false) }] : []),
          ],
        });
        return;
      }
      begin(target, plan.kind === 'resume');
    } finally {
      entering.current = false;
    }
  };
  const loading = useRef(false);
  const onLoaded = useCallback(() => {
    if (loading.current) return;
    loading.current = true;
    const load = async () => {
      const of = weekOfShift(picked);
      if (!allowWeek(of)) { resuming.current = false; offerCampaign(); return; }
      if (resuming.current) {
        resuming.current = false;
        departed.current = true;
        const x = await resumeShift(settings.current.autopause, { setup: picked, level: freeLevel }).catch(() => null);
        if (!x) setDialog({ context: 'save', title: T.save.unknown, text: T.save.preserved, actions: [], cancel: T.common.back });
        setScreen(x ? 'map' : 'title');
        return;
      }
      const station = of ? await lockWeekLevel(of) : null;
      const level = station ? station.level ?? DEFAULT_LEVEL : freeLevel;
      if (level === 'expert') {
        const best = await readBest();
        const played = station ? station.done.includes(picked) : Boolean(best[bestKey(picked, level)]);
        if (played || !expertUnlocked(best)) { setScreen('week'); return; }
      }
      departed.current = false;
      mark('loaded');
      startShift(picked, undefined, settings.current.autopause, station ? lineupOf(station) : NO_LINEUP, station ? introNote(station, picked) : null, level);
      await flushed();
      setInsert('start');
      setScreen('insert');
    };
    void load().finally(() => { loading.current = false; });
  }, [picked, freeLevel, allowWeek, offerCampaign]);
  const toCall = useCallback(() => setScreen('call'), []);
  const toEnd = useCallback(() => setScreen('end'), []);
  const leave = useCallback(() => {
    void leaveShift().then(() => setScreen('title'));
  }, []);

  // «Назад» на телефоне — на первый экран; с первого экрана — выход из приложения
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (blocked || entering.current || screen === 'loading') return true;
      if (screen === 'title') return false;
      if (screen === 'map' || screen === 'end') { leave(); return true; }
      // разговор кончается решением (§3): «Назад» его не закрывает
      if (screen === 'call') return true;
      setScreen(screen === 'insert' ? 'map' : screen === 'callReview' ? 'end' : screen === 'station' || screen === 'weekEnd' || screen === 'purchase' ? 'week' : screen === 'report' ? reportBack : 'title');
      return true;
    });
    return () => sub.remove();
  }, [screen, reportBack, blocked, leave]);

  return (
    <GestureHandlerRootView style={styles.root}>
    <SafeAreaProvider>
      {/* всё — тёмная программа в ночном зале: полоса состояния телефона над ней — светлыми знаками (docs/13-art.md, §7) */}
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <View style={styles.root}>
          <Dialog spec={blocked ? { context: 'save', title: T.save.blocked, text: T.save.error, actions: [], cancel: T.save.retry } : dialog}
            onClose={() => blocked ? retryStorage() : setDialog(null)} />
          {ready && settingsReady && fontsDone ? (
            <ErrorBoundary key={screen} onHome={() => { crashProbe = false; setScreen('title'); }} onReport={() => { crashProbe = false; setReportFrom(screen); setScreen('report'); }}>
              {screen === 'title' ? <CrashProbe /> : null}
              {/* Ключ выше меняет только один экран. У старого не остаётся таймеров и обработчиков. */}
              <ScreenEntry entry={entry} style={styles.root}>
              {screen === 'title' ? (
                <TitleScreen
                  allowWeek={allowWeek}
                  onStart={() => setScreen('week')}
                  onResume={() => void requestShift()}
                  onStation={w => { setWeek(w); setScreen('station'); }}
                  onDesk={() => setScreen('desk')}
                  onBench={() => setScreen('bench')}
                  onSettings={() => {
                    setSettingsOpen({ s: settings.current, system: systemMotion.current });
                    setScreen('settings');
                  }}
                  onAbout={() => setScreen('about')}
                />
              ) : null}
              {screen === 'week' ? (
                <WeekScreen
                  campaign={campaign}
                  onOffer={offerCampaign}
                  onPick={(id, level) => void requestShift(id, level)}
                  onBack={() => setScreen('title')}
                  onWeekEnd={w => { setWeek(w); setScreen('weekEnd'); }}
                  onStation={w => { setWeek(w); setScreen('station'); }}
                />
              ) : null}
              {screen === 'purchase' ? <PurchaseScreen onBack={() => setScreen('week')} onOpen={eligible => {
                setCampaign(true);
                if (!eligible) setDialog({ title: T.purchase.title, text: T.purchase.restored, actions: [], cancel: T.common.back });
                setScreen(current => current === 'purchase' ? 'week' : current);
              }} /> : null}
              {screen === 'weekEnd' ? <WeekEndScreen week={week} onWeek={() => setScreen('week')} /> : null}
              {screen === 'loading' ? <LoadingScreen shiftId={picked} onReady={onLoaded} hold={holdLoading} /> : null}
              {screen === 'map' ? <PultScreen onBack={leave} onCall={toCall} onEnd={toEnd} /> : null}
              {screen === 'call' ? (
                <CallScreen
                  onDone={toMap}
                  onSent={() => {
                    // первый выезд смены — видеовставка
                    if (departed.current) setScreen('map');
                    else {
                      setInsert('depart');
                      setScreen('insert');
                    }
                    departed.current = true;
                  }}
                />
              ) : null}
              {screen === 'insert' ? (
                <InsertScreen
                  kind={insert}
                  onDone={() => {
                    // «Замер»: пульт после вставки «начало смены» — конец загрузки смены
                    if (insert === 'start') mark('insertDone');
                    toMap();
                  }}
                />
              ) : null}
              {screen === 'end' ? (
                <ReviewScreen
                  onCall={id => { setReviewed(id); setScreen('callReview'); }}
                  onAgain={() => {
                    setFreeLevel(session()?.ctx.setup.level ?? DEFAULT_LEVEL);
                    closeShift();
                    setScreen('loading');
                  }}
                  onHome={() => {
                    const of = session()?.ctx.setup.week?.of ?? null;
                    closeShift();
                    if (of) setWeek(of);
                    setScreen(of ? 'station' : 'week');
                  }}
                />
              ) : null}
              {screen === 'station' ? (
                <StationScreen
                  week={week}
                  onWeek={() => setScreen('week')}
                  onWeekEnd={() => setScreen('weekEnd')}
                  onNext={id => void requestShift(id)}
                />
              ) : null}
              {screen === 'callReview' && reviewed ? <CallReviewScreen id={reviewed} onBack={() => setScreen('end')} /> : null}
              {screen === 'desk' ? <DeskScreen onBack={() => setScreen('title')} /> : null}
              {screen === 'bench' ? <BenchScreen quick={quickBench} onBack={() => setScreen('title')} /> : null}
              {screen === 'about' ? <AboutScreen onBack={() => setScreen('title')} onReport={() => { setReportFrom('about'); setScreen('report'); }} /> : null}
              {screen === 'report' ? <ReportScreen from={reportFrom} onBack={() => setScreen(reportBack)} /> : null}
              {screen === 'settings' && settingsOpen ? (
                <SettingsScreen settings={settingsOpen.s} system={settingsOpen.system} onChange={x => { settings.current = x; setSettingsOpen({ ...settingsOpen, s: x }); }} onReport={() => { setReportFrom('settings'); setScreen('report'); }} onBack={() => setScreen('title')} />
              ) : null}
              </ScreenEntry>
            </ErrorBoundary>
          ) : null}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: SCENE.hallTop } });
