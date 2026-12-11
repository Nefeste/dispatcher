// Корень: экраны переключаются состоянием, без роутера (docs/02-architecture.md, §2). При запуске — шрифты
// студии и настройки; «Меньше движения» — выбор игрока или система (ADR устава 0023, правило 6).
import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { lockWeekLevel } from './src/state/station';
import { readBest } from './src/state/progress';
import { bestKey, expertUnlocked, firstWeek, weekOfShift } from './src/state/week';
import { introNote } from './src/state/stationView';
import { cue, preloadSounds, setAmbience, setFeedback } from './src/audio/feedback';
import { mark } from './src/state/marks';
import { hideSplash, keepSplash } from './src/state/splash';
import { closeShift, resumeShift, session, setCue, setPace, setSeed, setSoftOutcome, startShift, FIRST_SHIFT, savedRun, savedShift } from './src/state/session';
import { DEFAULT_SETTINGS, lessMotionOf, type Settings } from './src/state/settings';
import { loadSettings } from './src/state/storage';
import { FONT_FILES } from './src/ui/fonts';
import { setLessMotion } from './src/ui/motion';
import { setTextSize } from './src/ui/textScale';
import { SCENE } from './src/scenes/palette';
import { Appear, MOTION } from './src/ui/anim';

type Screen = 'title' | 'week' | 'purchase' | 'weekEnd' | 'loading' | 'map' | 'call' | 'insert' | 'end' | 'callReview' | 'station' | 'desk' | 'bench' | 'settings' | 'about' | 'report';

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

export default function App() {
  // шрифты студии лежат в сборке — грузятся мгновенно; не загрузились — игра идёт системным шрифтом
  const [fontsReady, fontsError] = useFonts(FONT_FILES);
  const [screen, setScreen] = useState<Screen>('title');
  const [campaign, setCampaign] = useState(!purchaseEnabled && !previewLocked);
  const allowWeek = useCallback((id: string | null) => campaign || id === firstWeek(), [campaign]);
  const offerCampaign = useCallback(() => setScreen('purchase'), []);
  useEffect(() => {
    if (!purchaseEnabled) return;
    let alive = true;
    void loadCampaignAccess().then(open => { if (alive) setCampaign(open); });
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
    });
    return () => { alive = false; };
  }, []);
  // заставка уходит на первом кадре заглавного экрана, когда шрифты готовы (src/state/splash.ts)
  const fontsDone = fontsReady || fontsError !== null;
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
  const onLoaded = useCallback(() => {
    const load = async () => {
      const of = weekOfShift(picked);
      if (!allowWeek(of)) { resuming.current = false; offerCampaign(); return; }
      const saved = await savedRun();
      if (resuming.current || (saved?.level === 'expert' && allowWeek(weekOfShift(saved.setup)))) {
        resuming.current = false;
        departed.current = true;
        const x = saved?.setup === picked ? await resumeShift(settings.current.autopause) : null;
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
      setInsert('start');
      setScreen('insert');
    };
    void load();
  }, [picked, freeLevel, allowWeek, offerCampaign]);
  const toCall = useCallback(() => setScreen('call'), []);
  const toEnd = useCallback(() => setScreen('end'), []);

  // «Назад» на телефоне — на первый экран; с первого экрана — выход из приложения
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'title') return false;
      // разговор кончается решением (§3): «Назад» его не закрывает
      if (screen === 'call') return true;
      setScreen(screen === 'insert' ? 'map' : screen === 'callReview' ? 'end' : screen === 'station' || screen === 'weekEnd' || screen === 'purchase' ? 'week' : screen === 'report' ? reportBack : 'title');
      return true;
    });
    return () => sub.remove();
  }, [screen, reportBack]);

  // фон оперативного отдела — пока идёт смена: на пульте и в разговоре (docs/08-game-design.md, §11)
  const inShift = screen === 'map' || screen === 'call';
  useEffect(() => {
    setAmbience(inShift);
    return () => setAmbience(false);
  }, [inShift]);
  return (
    <GestureHandlerRootView style={styles.root}>
    <SafeAreaProvider>
      {/* всё — тёмная программа в ночном зале: полоса состояния телефона над ней — светлыми знаками (docs/13-art.md, §7) */}
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <View style={styles.root}>
          {fontsReady || fontsError ? (
            <ErrorBoundary key={screen} onHome={() => { crashProbe = false; setScreen('title'); }} onReport={() => { crashProbe = false; setReportFrom(screen); setScreen('report'); }}>
              {screen === 'title' ? <CrashProbe /> : null}
              {/* смена экрана — короткое проявление; с «Меньше движения» — сразу (src/ui/anim.tsx) */}
              <Appear rise={0} duration={MOTION.screen} style={styles.root}>
              {screen === 'title' ? (
                <TitleScreen
                  allowWeek={allowWeek}
                  onStart={() => setScreen('week')}
                  onResume={() => {
                    void savedShift().then(id => {
                      if (!id) return;
                      if (!allowWeek(weekOfShift(id))) { offerCampaign(); return; }
                      setPicked(id);
                      resuming.current = true;
                      setScreen('loading');
                    });
                  }}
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
                  onPick={(id, level) => {
                    mark('startTap');
                    setPicked(id);
                    setFreeLevel(level ?? DEFAULT_LEVEL);
                    setScreen('loading');
                  }}
                  onBack={() => setScreen('title')}
                  onWeekEnd={w => { setWeek(w); setScreen('weekEnd'); }}
                  onStation={w => { setWeek(w); setScreen('station'); }}
                />
              ) : null}
              {screen === 'purchase' ? <PurchaseScreen onBack={() => setScreen('week')} onOpen={() => {
                setCampaign(true);
                setScreen(current => current === 'purchase' ? 'week' : current);
              }} /> : null}
              {screen === 'weekEnd' ? <WeekEndScreen week={week} onWeek={() => setScreen('week')} /> : null}
              {screen === 'loading' ? <LoadingScreen shiftId={picked} onReady={onLoaded} hold={holdLoading} /> : null}
              {screen === 'map' ? <PultScreen onBack={() => setScreen('title')} onCall={toCall} onEnd={toEnd} /> : null}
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
                  onNext={id => {
                    mark('startTap');
                    setPicked(id);
                    setScreen('loading');
                  }}
                />
              ) : null}
              {screen === 'callReview' && reviewed ? <CallReviewScreen id={reviewed} onBack={() => setScreen('end')} /> : null}
              {screen === 'desk' ? <DeskScreen onBack={() => setScreen('title')} /> : null}
              {screen === 'bench' ? <BenchScreen quick={quickBench} onBack={() => setScreen('title')} /> : null}
              {screen === 'about' ? <AboutScreen onBack={() => setScreen('title')} onReport={() => { setReportFrom('about'); setScreen('report'); }} /> : null}
              {screen === 'report' ? <ReportScreen from={reportFrom} onBack={() => setScreen(reportBack)} /> : null}
              {screen === 'settings' && settingsOpen ? (
                <SettingsScreen settings={settingsOpen.s} system={settingsOpen.system} onChange={x => { settings.current = x; }} onReport={() => { setReportFrom('settings'); setScreen('report'); }} onBack={() => setScreen('title')} />
              ) : null}
              </Appear>
            </ErrorBoundary>
          ) : null}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: SCENE.hallTop } });
