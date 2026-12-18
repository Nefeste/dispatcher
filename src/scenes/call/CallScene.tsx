// Сцена «Разговор» (ADR 0009; docs/08-game-design.md, §3–§4, §10): сверху — звонящий там, откуда звонит (картинка из
// Blender с человеком Rocketbox, blender/caller.py), его последние слова — поверх; ниже — монитор с опросником
// программы: карточка вызова, вкладки групп вопросов, вопросы с ценой в игровых секундах и решение — форма вызова.
// После решения на месте вопросов — кого послать. Сцена получает вид вызова (src/state/callView.ts): правды о больном
// в ней нет (ADR 0005).
import { Appear } from '../../ui/anim';
import { Control } from '../../ui/Control';
import { Onest_400Regular } from '@expo-google-fonts/onest/400Regular';
import { Onest_500Medium } from '@expo-google-fonts/onest/500Medium';
import { Onest_600SemiBold } from '@expo-google-fonts/onest/600SemiBold';
import { Canvas, Circle, Group, Image, LinearGradient, Rect, rect, RoundedRect, Text as SkText, type SkFont, vec } from '@shopify/react-native-skia';
import { useSkiaFont, useSkiaImage } from '../../ui/skiaAssets';
import React, { useMemo, useState } from 'react';
import { ActionIcon } from '../../ui/ActionIcon';
import { Txt } from '../../ui/kit';
import { type Hint, visibleHint } from '../../state/tutorial';
import { HintBar } from '../hint';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { QuestionGroup } from '../../content/types';
import { T } from '../../i18n';
import { useTextScale } from '../../ui/textScale';
import type { CallView, CardRow } from '../../state/callView';
import { Notes } from './Notes';
import { ProgramPanel } from '../panel';
import { DESK, GLASS, KEY, SCENE, UI } from '../palette';
import { callPortrait, callLayout, fit, fitLabel, wrap } from './layout';

/** Картинки звонящих (assets/scenes/callers.json) — по имени из записи звонящего. */
const PICTURES: Record<string, number> = {
  daughter: require('../../../assets/scenes/caller-daughter.jpg'),
  man: require('../../../assets/scenes/caller-man.jpg'),
  'daughter-street': require('../../../assets/scenes/caller-daughter-street.jpg'),
  'man-street': require('../../../assets/scenes/caller-man-street.jpg'),
  // срез, С7: пожилые, молодая женщина, подросток — дома и на улице
  grandma: require('../../../assets/scenes/caller-grandma.jpg'),
  grandpa: require('../../../assets/scenes/caller-grandpa.jpg'),
  young: require('../../../assets/scenes/caller-young.jpg'),
  teen: require('../../../assets/scenes/caller-teen.jpg'),
  'grandma-street': require('../../../assets/scenes/caller-grandma-street.jpg'),
  'grandpa-street': require('../../../assets/scenes/caller-grandpa-street.jpg'),
  'young-street': require('../../../assets/scenes/caller-young-street.jpg'),
  'teen-street': require('../../../assets/scenes/caller-teen-street.jpg'),
};

export interface CallProps {
  width: number;
  height: number;
  view: CallView;
  hint: Hint | null;
  onAsk: (q: string) => void;
  onForm: (kind: 'emergency' | 'urgent' | 'none') => void;
  onSend: (crew: string) => void;
  onHold: () => void;
  onPass: () => void;
}

const tw = (f: SkFont | null, s: string) => (f ? f.getTextWidth(s) : s.length * 7);

export function CallScene({ width: W, height: H, view, hint, onAsk, onForm, onSend, onHold, onPass }: CallProps) {
  // размер текста (§12 геймдизайна; срез, С8б): шрифты — по ступени, касания и строки карточки — выше
  const s = useTextScale();
  const L = useMemo(() => callLayout(W, H, s), [W, H, s]);
  const [group, setGroup] = useState<QuestionGroup>('vital');
  const picture = useSkiaImage(view.picture ? (PICTURES[view.picture] ?? null) : null);
  const big = useSkiaFont(Onest_500Medium, 16 * s);
  const mid = useSkiaFont(Onest_500Medium, 13 * s);
  const small = useSkiaFont(Onest_400Regular, 12 * s);
  const bold = useSkiaFont(Onest_600SemiBold, 14 * s);
  const title = useSkiaFont(Onest_500Medium, 30 * s);
  const hasPicture = Boolean(view.picture && PICTURES[view.picture]);
  const { clip, pic, whoX, compact } = callPortrait(L.picture, hasPicture ? s : 1);
  const meWidth = compact ? W - whoX - 12 : W * 0.72;
  const bubbleMax = W - 24 - 28;
  // вызов вернулся из поликлиники: говорит её врач (срез, С5)
  const said = view.clinic ? T.call.clinic[view.clinic] : view.dialed ? T.call.dialAnswer : view.said;
  // строка диспетчера над словами звонящего — как по телефону: «Скорая, слушаю», перезвон, заданный вопрос
  const meText = view.me.kind === 'asked' ? view.me.text : view.me.kind === 'dial' ? T.call.me.dial : T.call.me.answer;
  const lines = wrap(T.call.quote(said), bubbleMax, x => tw(big, x), 3);
  const bubbleW = Math.min(W - 24, Math.max(...lines.map(l => tw(big, l))) + 28);
  const bubbleH = lines.length * 20 * s + 16;
  const bubbleY = L.picture.h - bubbleH - 14;
  const whoWord = view.clinic ? T.call.clinicWho : `${view.who.charAt(0).toUpperCase()}${view.who.slice(1)}`;
  const who = `${whoWord}${view.repeat && !view.clinic ? ` · ${T.call.repeat}` : ''}`;

  // карточка: повод — всегда, дальше — последние ответы, сколько помещается
  const streetOnly = view.address?.approxNode !== undefined && !view.address.landmark;
  const placeHint = view.addressPending ? T.call.hintAddress : view.address?.uncertain ? T.call.hintHouse : streetOnly ? T.call.hintStreet : null;
  const address = view.address ? [T.call.address(view.address), view.district].filter(Boolean).join(' · ') : view.addressPending ? T.call.addressUnknown : null;
  const addr: CardRow[] = address ? [{ label: T.call.addressLabel, value: address }] : [];
  const decided = view.form === 'emergency' || view.form === 'urgent';
  // «Ещё спросить» (игра владельца 22.11.2026): форма названа, бригаду не послали — можно вернуться к вопросам и
  // назвать форму снова; разговор новый — снова окно бригад; перезвонили ждущему — сначала вопросы
  const [asking, setAsking] = useState(view.dialed);
  const passSub = T.crews.passSub(...view.clinicMin);
  const passText = view.passThreat ? T.crews.passThreat + '. ' + passSub :
    view.passQuestion ? T.crews.passCheck(view.passQuestion.label) + ' ' + passSub : passSub;
  const crewsOpen = decided && !asking;
  const advice = visibleHint(hint, crewsOpen, view.options.length, view.pass);
  const grid = L.questions[0];
  const short = L.rows < 2;
  const choiceTop = short ? L.fields.y : Math.max(L.fields.y + L.fieldStep, L.choice.y - 48 * s);
  const hintBottom = crewsOpen ? choiceTop : L.tabs.y;
  // На коротком экране подсказка движется вместе со списком. Реплики остаются видны.
  const hintTop = hintBottom - 72 * s;
  const inline = hintTop < L.fields.y + 2 * L.fieldStep;
  const rowsShown = Math.max(0, Math.min(L.rows, Math.floor(((advice && !inline ? hintTop : hintBottom) - L.fields.y) / L.fieldStep)));
  const rest = Math.max(0, rowsShown - 1 - addr.length);
  const rows = [view.rows[0], ...addr, ...(rest ? view.rows.slice(1).slice(-rest) : [])].slice(0, rowsShown);
  const brief = advice && advice in T.shortHint ? T.shortHint[advice as keyof typeof T.shortHint] : null;
  const help = inline && brief && advice ? (
    <View style={styles.guide} testID="hint" accessible accessibilityLabel={T.tutorial[advice]}>
      <ActionIcon name="info" color={UI.amber} size={15} />
      <Txt style={styles.tip}>{brief}</Txt>
    </View>
  ) : advice ? <HintBar text={T.tutorial[advice]} /> : null;
  // что сейчас под пальцем — вопрос, вкладка или форма: рисуется нажатым (премиум-отделка); касание — с откликом
  const [down, setDown] = useState<string | null>(null);
  const hold = (id: string) => ({ onPressIn: () => setDown(id), onPressOut: () => setDown(x => (x === id ? null : x)) });
  const qs = view.groups.find(g => g.id === group)?.questions ?? [];
  // вкладки: ширина — по длине слова
  const tabNames = view.groups.map(g => T.call.tabs[g.id]);
  const tabText = tabNames.map(n => Math.max(40, tw(small, n) + 10));
  const tabWidth = L.screen.w - 6;
  const k = (tabWidth - 2 * (tabNames.length - 1)) / tabText.reduce((a, b) => a + b, 0);
  const tabRects = tabText.reduce<{ x: number; w: number }[]>((acc, w) => {
    const x = acc.length ? acc[acc.length - 1].x + acc[acc.length - 1].w + 2 : L.screen.x + 3;
    return [...acc, { x, w: w * k }];
  }, []);

  return (
    <View style={{ width: W, height: H }} testID="call">
      {/* слова разговора нарисованы Skia — для чтения с экрана они же подписью над картинкой */}
      <View
        style={{ position: 'absolute', left: 0, top: L.picture.y, width: W, height: L.picture.h }}
        pointerEvents="none"
        accessible
        accessibilityLabel={`${meText}. ${who}: ${said}`}
        testID="call-said"
      />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Canvas style={StyleSheet.absoluteFill}>
          <Rect x={0} y={0} width={W} height={H} color={SCENE.hallTop} />
          {/* звонящий: картинка по ширине, лицо — в верхней трети; кого ещё не нарисовали — тёмная сцена */}
          {/* картинка — от верха кадра, лишнее срезается снизу: голова звонящего видна и в низком окне */}
          {hasPicture && picture ? (
            <Group clip={rect(clip.x, clip.y, clip.w, clip.h)}>
              <Image image={picture} x={pic.x} y={pic.y} width={pic.w} height={pic.h} fit="fill" />
              {compact ? (
                <Group>
                  <Rect x={0} y={0} width={clip.w} height={clip.h}>
                    <LinearGradient start={vec(clip.w * 0.74, 0)} end={vec(clip.w, 0)} colors={['rgba(7,26,28,0)', SCENE.hallTop]} />
                  </Rect>
                  <Rect x={0} y={0} width={clip.w} height={clip.h}>
                    <LinearGradient start={vec(0, clip.h * 0.76)} end={vec(0, clip.h)} colors={['rgba(7,26,28,0)', SCENE.hallTop]} />
                  </Rect>
                </Group>
              ) : null}
            </Group>
          ) : null}
          {!hasPicture ? (
            <Group>
              <Rect x={0} y={0} width={W} height={L.picture.h}>
                <LinearGradient start={vec(0, 0)} end={vec(0, L.picture.h)} colors={[SCENE.hallBottom, SCENE.hallTop]} />
              </Rect>
              {title ? <SkText x={W / 2 - tw(title, whoWord) / 2} y={L.picture.h * 0.42} text={whoWord} font={title} color={UI.dim} /> : null}
            </Group>
          ) : null}
          <Rect x={0} y={L.picture.y + L.picture.h * 0.45} width={W} height={L.picture.h * 0.55 + 2}>
            <LinearGradient start={vec(0, L.picture.y + L.picture.h * 0.45)} end={vec(0, L.picture.y + L.picture.h)} colors={['rgba(8,31,33,0)', 'rgba(8,31,33,0.92)']} />
          </Rect>
          {/* что сказал диспетчер — справа, тёмной строкой; что сказал звонящий — ниже, светлой */}
          {small ? (() => {
            // длинный вопрос — в две строки, не обрезая (игра владельца 22.11.2026: текст не помещается)
            const meLines = wrap(meText, meWidth - 24, x => tw(small, x), 2);
            const w = Math.min(meWidth, Math.max(...meLines.map(l => tw(small, l))) + 24);
            const h = meLines.length * 17 * s + 8;
            const y = 6;
            return (
              <Group>
                <RoundedRect x={W - 12 - w} y={y} width={w} height={h} r={9} color={GLASS.window} />
                <RoundedRect x={W - 12 - w} y={y} width={w} height={h} r={9} color={GLASS.edge} style="stroke" strokeWidth={1} />
                {meLines.map((l, i) => (
                  <SkText key={i} x={W - 12 - w + 12} y={y + 4 + (i + 1) * 17 * s - 4 * s} text={l} font={small} color={UI.text} />
                ))}
              </Group>
            );
          })() : null}
          {/* что сказал звонящий */}
          {mid ? (() => {
            const name = fit(who, W - whoX - 36, x => tw(mid, x));
            const ink = view.repeat ? UI.amber : UI.green;
            return (
              <Group>
                <RoundedRect x={whoX - 4} y={bubbleY - 17 * s - 7} width={tw(mid, name) + 33} height={17 * s + 4} r={6} color={GLASS.window} />
                {[4, 9, 14, 7, 4].map((h, i) => (
                  <RoundedRect key={i} x={whoX + 2 + i * 3} y={bubbleY - 8.5 * s - 5 - h / 2} width={2} height={h} r={1} color={ink} />
                ))}
                <SkText x={whoX + 22} y={bubbleY - 4 * s - 5} text={name} font={mid} color={ink} />
              </Group>
            );
          })() : null}
          <RoundedRect x={12} y={bubbleY} width={bubbleW} height={bubbleH} r={10} color={UI.text} opacity={0.98} />
          {big ? lines.map((l, i) => <SkText key={i} x={26} y={bubbleY + 8 + 14 * s + i * 20 * s} text={l} font={big} color={UI.bg} />) : null}

          {/* монитор с опросником */}
          <RoundedRect x={L.monitor.x} y={L.monitor.y} width={L.monitor.w} height={L.monitor.h} r={12} color={SCENE.bezel} />
          <Rect x={L.screen.x} y={L.screen.y} width={L.screen.w} height={L.screen.h} color={UI.bg} />
          <Rect x={L.screen.x} y={L.screen.y} width={L.screen.w} height={L.tabs.y - L.screen.y} color={DESK.bg} />
          {rows.map((r, i) => {
            const y = L.fields.y + 15 * s + i * L.fieldStep;
            const label = r.label || T.call.reason;
            return (
              <Group key={`${label}${i}`}>
                {small ? <SkText x={L.screen.x + 12} y={y} text={fit(label, 68 * s, x => tw(small, x))} font={small} color={UI.dim} /> : null}
                {mid ? <SkText x={L.screen.x + 12 + 74 * s} y={y} text={fit(r.value, L.screen.w - 24 - 74 * s, x => tw(mid, x))} font={mid} color={r.heard === 'unsure' ? UI.dim : UI.text} /> : null}
                <Rect x={L.screen.x + 12} y={y + 6} width={L.screen.w - 24} height={1} color={UI.line} />
              </Group>
            );
          })}
          {!crewsOpen ? (
            <Group>
              {/* вкладки групп вопросов */}
              {view.groups.map((g, i) => {
                const on = g.id === group;
                const r = tabRects[i];
                return (
                  <Group key={g.id}>
                    <RoundedRect x={r.x} y={L.tabs.y + 5} width={r.w} height={L.tabs.h - 10} r={6} color={down === g.id ? UI.line : on ? KEY.secondary.backgroundColor : UI.bg} />
                    {on ? <RoundedRect x={r.x + 4} y={L.tabs.y + L.tabs.h - 7} width={r.w - 8} height={2} r={1} color={UI.green} /> : null}
                    {small ? <Label font={small} variants={[tabNames[i]]} cx={r.x + r.w / 2} y={L.tabs.y + L.tabs.h / 2 + 4 * s} max={r.w - 4} color={on ? UI.green : UI.text} /> : null}
                    {/* в группе есть вопрос, который может решить форму (docs/specs/2026-11-call-flow.md, §5) */}
                    {(g.questions.some(q => q.hint) || (g.id === 'place' && placeHint)) ? <Circle cx={r.x + r.w - 7} cy={L.tabs.y + 7} r={3 * s} color={UI.amber} /> : null}
                  </Group>
                );
              })}
            </Group>
          ) : null}
          {/* решение: форма вызова — цвет и буква; выбранная — с обводкой */}
          {T.call.forms.map(([letter, name, kind], i) => {
            const r = L.forms[i];
            const face = kind === 'emergency' ? KEY.primary : kind === 'urgent' ? KEY.urgent : KEY.secondary;
            const chosen = view.form === kind;
            return (
              <Group key={kind}>
                <RoundedRect x={r.x} y={r.y} width={r.w} height={r.h} r={7} color={face.borderBottomColor} />
                <RoundedRect x={r.x} y={r.y} width={r.w} height={r.h - 3} r={7} color={face.backgroundColor} />
                <RoundedRect x={r.x + 0.5} y={r.y + 0.5} width={r.w - 1} height={r.h - 4} r={7} color={face.borderColor} style="stroke" strokeWidth={1} />
                <Rect x={r.x + 6} y={r.y} width={r.w - 12} height={1} color={face.borderTopColor} />
                {down === `form-${kind}` ? <RoundedRect x={r.x} y={r.y} width={r.w} height={r.h} r={7} color="rgba(8,31,33,0.28)" /> : null}
                {chosen ? <RoundedRect x={r.x - 2} y={r.y - 2} width={r.w + 4} height={r.h + 4} r={9} color={UI.text} style="stroke" strokeWidth={2} /> : null}
                {bold ? <Label font={bold} variants={[`${letter}  ${name}`, name]} full cx={r.x + r.w / 2} y={r.y + r.h / 2 + 5 * s} max={r.w - 8} color={UI.text} /> : null}
              </Group>
            );
          })}
        </Canvas>
      </View>

      <Notes view={view} layout={L} />
      {!crewsOpen
        ? view.groups.map((g, i) => (
            <Control
              key={g.id}
              style={[styles.abs, { left: tabRects[i].x, top: L.tabs.y, width: tabRects[i].w, height: L.tabs.h }]}
              {...hold(g.id)}
              feedback={g.id === group ? false : 'step'} onPress={() => setGroup(g.id)}
              accessibilityRole="tab"
              aria-selected={g.id === group}
              accessibilityLabel={T.call.tabLabel(T.call.tabs[g.id]) + (g.id === 'place' && placeHint ? `. ${placeHint}` : '')}
              testID={`call-tab-${g.id}`}
            />
          ))
        : null}
      {!crewsOpen ? (
        <ScrollView key={group} testID="questions" style={[styles.abs, { left: grid.x, top: grid.y, width: L.tabs.w, height: L.forms[0].y - grid.y - 6 }]}
          contentContainerStyle={styles.questions} persistentScrollbar>
          {inline ? help : null}
          {qs.map(q => (
            <Control key={q.id} onPress={() => { onAsk(q.id); }}
              accessibilityRole="button" accessibilityLabel={T.call.questionLabel(q.text, q.cost) + (q.asked ? '. ' + T.call.asked : '') + (q.hint ? `. ${T.call.hint}` : '')}
              testID={`call-q-${q.id}`}
              style={({ pressed }) => [styles.question, short && styles.shortQuestion, { width: short || qs.length === 1 || s > 1.15 || grid.w < 144 ? L.tabs.w : grid.w,
                minHeight: grid.h }, q.asked && styles.asked, pressed && styles.pressed]}>
              <Txt style={[styles.questionText, short && styles.shortText, q.asked && styles.muted]}>{q.text}</Txt>
              <View style={styles.price}>
                <ActionIcon name="clock" color={UI.amber} size={13} />
                <Txt style={styles.seconds}>{T.call.cost(q.cost)}</Txt>
                {q.hint ? <View style={styles.dot} /> : null}
                {q.asked ? <Appear duration={125} rise={3}><ActionIcon name="check" color={UI.green} size={16} /></Appear> : null}
              </View>
            </Control>
          ))}
        </ScrollView>
      ) : null}
      {!inline && help ? (
        <View pointerEvents="none" style={[styles.abs, { left: L.screen.x + 6, width: L.screen.w - 12, top: hintTop, height: hintBottom - hintTop, justifyContent: 'center' }]}>
          {help}
        </View>
      ) : null}
      {crewsOpen ? (
        <View style={[styles.abs, { left: L.choice.x, top: choiceTop, width: L.choice.w, height: L.choice.h + L.choice.y - choiceTop }]}>
          <ProgramPanel
            testID="call-crews"
            hint={inline ? help : null}
            title={short ? T.crews.shortHead : T.crews.head(view.no, view.options.length)}
            tight={short}
            compact
            empty={view.addressPending ? T.refusal.noAddress : T.crews.none}
            rows={[
              // врач поликлиники на дом — первой строкой и с объяснением: что это и чем кончится (игра владельца 22.11.2026)
              ...(view.pass ? [{
                key: 'pass',
                text: T.crews.pass,
                sub: passText,
                label: `${T.crews.pass}. ${passText}`,
                onPress: onPass,
                testID: 'call-pass',
              }] : []),
              ...view.options.map((o, i) => ({
                key: o.crew,
                icon: 'van' as const,
                text: short ? T.crews.compact(o.no, o.kind, o.minutes) : T.crews.row(o.no, o.kind, o.minutes),
                mark: o.redirect ? T.crews.redirect : undefined,
                label: T.crews.label(o.no, o.kind, o.minutes, o.redirect),
                feedback: false as const, onPress: () => onSend(o.crew),
                testID: `call-crew-${i}`,
              })),
            ]}
            note={view.address?.uncertain ? T.call.hintHouse : view.passClosed ? T.crews.passClosed(view.clinicHours[0], view.clinicHours[1]) : streetOnly ? T.call.hintStreet : undefined}
            actions={[
              { label: short ? T.crews.questions : T.crews.more, onPress: () => {
                if (view.passQuestion) setGroup(view.passQuestion.group);
                setAsking(true);
              }, testID: 'call-more' },
              { label: short ? T.crews.wait : T.crews.hold, onPress: onHold, testID: 'call-hold' },
            ]}
          />
        </View>
      ) : null}
      {T.call.forms.map(([, name, kind], i) => (
        <Control
          key={kind}
          style={[styles.abs, { left: L.forms[i].x, top: L.forms[i].y, width: L.forms[i].w, height: L.forms[i].h }]}
          onPress={() => { setAsking(false); onForm(kind); }}
          {...hold(`form-${kind}`)}
          accessibilityRole="button"
          accessibilityLabel={T.call.formLabel(name)}
          aria-selected={view.form === kind}
          testID={`call-form-${kind}`}
        />
      ))}
    </View>
  );
}

/** Подпись кнопки Skia по середине `cx`: длинный вариант, если помещается, иначе короткий, иначе уменьшенный
 *  (`fitLabel`) — текст никогда не выходит за кнопку (игра владельца 22.11.2026). */
function Label({ font, variants, cx, y, max, color, full }: { full?: boolean; font: SkFont; variants: readonly string[]; cx: number; y: number; max: number; color: string }) {
  const last = variants[variants.length - 1];
  const { text, scale } = full && tw(font, last) > max
    ? { text: last, scale: max / tw(font, last) }
    : fitLabel(variants, max, x => tw(font, x));
  return (
    <Group origin={vec(cx, y)} transform={[{ scale }]}>
      <SkText x={cx - tw(font, text) / 2} y={y} text={text} font={font} color={color} />
    </Group>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  guide: { width: '100%', flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 5, paddingVertical: 3 },
  tip: { flex: 1, color: UI.amber, fontSize: 13, lineHeight: 17, fontWeight: '500' },
  questions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  shortQuestion: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, paddingVertical: 4, gap: 4 },
  question: { ...KEY.secondary, borderWidth: 1, borderBottomWidth: 3, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, gap: 5, justifyContent: 'space-between' },
  asked: { backgroundColor: DESK.bg, borderTopColor: UI.line },
  muted: { color: UI.dim },
  pressed: { backgroundColor: GLASS.pressed, borderTopColor: UI.bg },
  shortText: { flex: 1, fontSize: 13, lineHeight: 17 },
  questionText: { color: UI.text, fontWeight: '500', fontSize: 14, lineHeight: 19 },
  price: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  seconds: { fontSize: 13, fontVariant: ['tabular-nums'], fontWeight: '500', lineHeight: 17, color: UI.amber, marginRight: 'auto' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: UI.amber },
});
