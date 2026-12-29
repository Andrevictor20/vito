import {
  Easing,
  type EasingFunction,
  type EasingFunctionFactory,
  type SharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { MASCOT_TRACKS, type ProtoMascotState } from './mascotTracks.generated';
import { MascotAnimationState } from './mascotPalettes';

function getProtoDuration(state: ProtoMascotState, part: string, fallbackMs: number): number {
  const track = MASCOT_TRACKS[state]?.find((tr) => tr.part === part);
  return track && track.durationMs > 0 ? track.durationMs : fallbackMs;
}

export interface MascotAnimValues {
  wholeX: SharedValue<number>;
  wholeY: SharedValue<number>;
  wholeRotate: SharedValue<number>;
  hatX: SharedValue<number>;
  hatY: SharedValue<number>;
  hatRotate: SharedValue<number>;
  eyesX: SharedValue<number>;
  eyesY: SharedValue<number>;
  eyeLeftScaleY: SharedValue<number>;
  eyeRightScaleY: SharedValue<number>;
  eyeLeftScale: SharedValue<number>;
  eyeRightScale: SharedValue<number>;
  bowtieX: SharedValue<number>;
  bowtieY: SharedValue<number>;
  bowtieRotate: SharedValue<number>;
  bowtieScale: SharedValue<number>;
  fxSparkleOpacity: SharedValue<number>;
  fxSparkleY: SharedValue<number>;
  fxSparkleScale: SharedValue<number>;
  fxAlertOpacity: SharedValue<number>;
  fxAlertScale: SharedValue<number>;
  fxDot1Opacity: SharedValue<number>;
  fxDot2Opacity: SharedValue<number>;
  fxDot3Opacity: SharedValue<number>;
  fxDot1Y: SharedValue<number>;
  fxDot2Y: SharedValue<number>;
  fxDot3Y: SharedValue<number>;
  fxZ1Opacity: SharedValue<number>;
  fxZ2Opacity: SharedValue<number>;
  fxZ3Opacity: SharedValue<number>;
  fxZ1X: SharedValue<number>;
  fxZ2X: SharedValue<number>;
  fxZ3X: SharedValue<number>;
  fxZ1Y: SharedValue<number>;
  fxZ2Y: SharedValue<number>;
  fxZ3Y: SharedValue<number>;
}

type MascotEasing = EasingFunction | EasingFunctionFactory;

const sinEase: MascotEasing = Easing.inOut(Easing.sin);
const blinkEase: MascotEasing = Easing.inOut(Easing.quad);
const stdEase: MascotEasing = Easing.bezier(0.4, 0, 0.2, 1);
const tipEase: MascotEasing = Easing.bezier(0.34, 1.45, 0.64, 1);

const tm = (toValue: number, duration: number, easing: MascotEasing = stdEase) =>
  withTiming(toValue, { duration: Math.max(0, Math.round(duration)), easing });

const loop = (anim: number) => withRepeat(anim, -1, false);

function startBlinkLoop(
  v: MascotAnimValues,
  periodMs: number,
  d: (ms: number) => number
): void {
  const buildEye = () =>
    loop(
      withSequence(
        withDelay(d(periodMs * 0.44), tm(0.06, d(115), blinkEase)),
        tm(1, d(135), blinkEase),
        withDelay(d(periodMs * 0.25), tm(0.06, d(115), blinkEase)),
        tm(1, d(135), blinkEase),
        withDelay(d(periodMs * 0.16), tm(1, 0, blinkEase))
      )
    );
  v.eyeLeftScaleY.value = buildEye();
  v.eyeRightScaleY.value = buildEye();
}

function startTrack(
  sv: SharedValue<number>,
  steps: Array<[number, number, MascotEasing?, number?]>,
  repeat = true
): void {
  const anims = steps.map(([to, dur, ease, delay]) => {
    const base = tm(to, dur, ease ?? stdEase);
    return delay && delay > 0 ? withDelay(delay, base) : base;
  });
  const seq = anims.length === 1 ? anims[0] : withSequence(...anims);
  sv.value = repeat ? loop(seq) : seq;
}

/** Inicia todas as trilhas de estado 100% na UI thread (Reanimated 4). */
export function startStateAnimations(
  state: MascotAnimationState,
  v: MascotAnimValues,
  speed: number,
  repeat = true
): void {
  const d = (ms: number) => Math.max(0, Math.round(ms / Math.max(0.25, speed)));

  if (state === 'blink' || state === 'interactive') {
    const blinkPeriod = getProtoDuration('blink', 'eye-l', 3600);
    startBlinkLoop(v, state === 'blink' ? blinkPeriod : 4200, d);
    return;
  }

  if (state === 'idle') {
    const half = Math.round(getProtoDuration('idle', 'whole', 2600) / 2);
    startTrack(v.wholeY, [[-9, d(half), sinEase], [0, d(half), sinEase]]);
    startTrack(v.hatX, [[1, d(half + 100), sinEase], [0, d(half - 100), sinEase]]);
    startTrack(v.hatY, [[-3.5, d(half + 100), sinEase], [0, d(half - 100), sinEase]]);
    startTrack(v.hatRotate, [[1.6, d(half + 100), sinEase], [0, d(half - 100), sinEase]]);
    startTrack(v.eyesY, [[-2, d(half), sinEase], [0, d(half), sinEase]]);
    startTrack(v.bowtieY, [[-1.5, d(half + 50), sinEase], [0, d(half - 50), sinEase]]);
    startTrack(v.bowtieScale, [[1.025, d(half + 50), sinEase], [1, d(half - 50), sinEase]]);
    startBlinkLoop(v, 3600, d);
    return;
  }

  if (state === 'gentleman') {
    const startDelay = d(repeat ? 480 : 120);
    const hold = d(repeat ? 380 : 240);
    const tail = d(repeat ? 640 : 140);
    startTrack(v.wholeY, [[4, d(380), stdEase, startDelay], [0, d(480), stdEase, hold], [0, tail]], repeat);
    startTrack(v.wholeRotate, [[2.5, d(380), stdEase, startDelay], [0, d(480), stdEase, hold], [0, tail]], repeat);
    startTrack(v.eyesX, [[2, d(380), stdEase, startDelay], [0, d(480), stdEase, hold], [0, tail]], repeat);
    startTrack(v.eyesY, [[3, d(380), stdEase, startDelay], [0, d(480), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatX, [[12, d(440), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatY, [[-26, d(440), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatRotate, [[16, d(440), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.eyeLeftScaleY, [
      [0.08, d(115), blinkEase, startDelay + d(120)],
      [1, d(135), blinkEase],
      [1, hold + d(280) + tail],
    ], repeat);
    startTrack(v.eyeRightScaleY, [
      [0.08, d(115), blinkEase, startDelay + d(120)],
      [1, d(135), blinkEase],
      [1, hold + d(280) + tail],
    ], repeat);
    startTrack(v.bowtieRotate, [
      [-6, d(200), stdEase, startDelay],
      [6, d(200)],
      [-3, d(200)],
      [0, d(200)],
      [0, tail],
    ], repeat);
    return;
  }

  if (state === 'greet') {
    const startDelay = d(repeat ? 380 : 100);
    const hold = d(repeat ? 500 : 260);
    const tail = d(repeat ? 420 : 100);
    startTrack(v.wholeY, [[-14, d(420), sinEase, startDelay], [0, d(480), sinEase, hold], [0, tail]], repeat);
    startTrack(v.wholeRotate, [[-5, d(420), stdEase, startDelay], [2, d(420), stdEase], [0, d(380), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatX, [[10, d(460), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatY, [[-30, d(460), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.hatRotate, [[-18, d(460), tipEase, startDelay], [0, d(520), stdEase, hold], [0, tail]], repeat);
    startTrack(v.bowtieScale, [[1.1, d(420), stdEase, startDelay], [1, d(420), stdEase, hold], [1, tail]], repeat);
    startTrack(v.fxSparkleOpacity, [[0.95, d(380), sinEase, startDelay], [0.45, d(380), sinEase], [0, d(300)]], repeat);
    return;
  }

  if (state === 'voice') {
    startTrack(v.wholeY, [[-18, d(280), sinEase], [0, d(280), sinEase], [-10, d(220), sinEase], [0, d(220), sinEase]]);
    startTrack(v.hatY, [[-22, d(280), sinEase], [0, d(280), sinEase], [-12, d(220), sinEase], [0, d(220), sinEase]]);
    startTrack(v.hatRotate, [[-5, d(340), sinEase], [5, d(340), sinEase]]);
    startTrack(v.bowtieScale, [[1.16, d(280), sinEase], [1, d(280), sinEase]]);
    startTrack(v.fxSparkleOpacity, [[1, d(240), sinEase], [0.35, d(240), sinEase]]);
    startTrack(v.fxSparkleScale, [[1.08, d(240), sinEase], [0.92, d(240), sinEase]]);
    startBlinkLoop(v, 3800, d);
    return;
  }

  if (state === 'speak') {
    startTrack(v.wholeY, [[-12, d(220), sinEase], [0, d(220), sinEase], [-8, d(200), sinEase], [0, d(200), sinEase]]);
    startTrack(v.wholeRotate, [[-4, d(360), sinEase], [4, d(360), sinEase]]);
    startTrack(v.hatY, [[-10, d(220), sinEase], [0, d(220), sinEase]]);
    startTrack(v.hatRotate, [[-5, d(320), sinEase], [5, d(320), sinEase]]);
    startTrack(v.bowtieScale, [[1.2, d(200), sinEase], [1, d(200), sinEase]]);
    startTrack(v.bowtieRotate, [[-6, d(220), sinEase], [6, d(220), sinEase]]);
    startTrack(v.fxSparkleOpacity, [[0.95, d(200), sinEase], [0.35, d(200), sinEase]]);
    startBlinkLoop(v, 3200, d);
    return;
  }

  if (state === 'work') {
    startTrack(v.wholeY, [[-6, d(140), sinEase], [4, d(140), sinEase]]);
    startTrack(v.wholeRotate, [[3.5, d(280), sinEase], [1.5, d(280), sinEase]]);
    startTrack(v.eyesX, [[-14, d(360), stdEase], [14, d(360), stdEase]]);
    startTrack(v.eyesY, [[6, d(360), stdEase], [6, d(360), stdEase]]);
    startTrack(v.eyeLeftScaleY, [[0.88, d(180), stdEase], [0.94, d(180), stdEase]]);
    startTrack(v.eyeRightScaleY, [[0.88, d(180), stdEase], [0.94, d(180), stdEase]]);
    startTrack(v.hatY, [[-7, d(140), sinEase], [0, d(140), sinEase]]);
    startTrack(v.hatRotate, [[5, d(160), sinEase], [1, d(160), sinEase]]);
    startTrack(v.fxDot1Opacity, [[1, d(240), sinEase], [0.3, d(240), sinEase]]);
    startTrack(v.fxDot2Opacity, [[0.3, d(240), sinEase], [1, d(240), sinEase]]);
    startTrack(v.fxDot3Opacity, [[1, d(240), sinEase], [0.3, d(240), sinEase]]);
    return;
  }

  if (state === 'wink') {
    const startDelay = d(repeat ? 420 : 80);
    const hold = d(repeat ? 520 : 280);
    startTrack(v.wholeY, [[-8, d(260), sinEase, startDelay], [0, d(300), sinEase, hold]], repeat);
    startTrack(v.wholeRotate, [[-5, d(260), stdEase, startDelay], [0, d(300), stdEase, hold]], repeat);
    startTrack(v.hatY, [[-16, d(260), tipEase, startDelay], [0, d(320), stdEase, hold]], repeat);
    startTrack(v.hatRotate, [[-12, d(260), tipEase, startDelay], [0, d(320), stdEase, hold]], repeat);
    startTrack(v.bowtieScale, [[1.12, d(260), stdEase, startDelay], [1, d(280), stdEase, hold]], repeat);
    startTrack(v.fxSparkleOpacity, [[1, d(260), stdEase, startDelay], [0, d(320), stdEase, hold]], repeat);
    startTrack(v.fxSparkleScale, [[1.08, d(260), tipEase, startDelay], [0.85, d(320), stdEase, hold]], repeat);
    return;
  }

  if (state === 'doubt') {
    startTrack(v.wholeRotate, [[-12, d(650), sinEase], [-9, d(650), sinEase]]);
    startTrack(v.wholeY, [[-6, d(650), sinEase], [0, d(650), sinEase]]);
    startTrack(v.eyesX, [[-8, d(650), stdEase], [-4, d(650), stdEase]]);
    startTrack(v.eyesY, [[-6, d(650), stdEase], [-4, d(650), stdEase]]);
    startTrack(v.eyeLeftScaleY, [[0.78, d(650), stdEase], [0.84, d(650), stdEase]]);
    startTrack(v.eyeRightScaleY, [[1.08, d(650), stdEase], [1.04, d(650), stdEase]]);
    startTrack(v.hatX, [[-12, d(650), sinEase], [-9, d(650), sinEase]]);
    startTrack(v.hatRotate, [[-12, d(650), sinEase], [-8, d(650), sinEase]]);
    startTrack(v.fxAlertOpacity, [[1, d(600), sinEase], [0.65, d(600), sinEase]]);
    return;
  }

  if (state === 'privacy') {
    startTrack(v.wholeY, [[6, d(1100), sinEase], [2, d(1100), sinEase]]);
    startTrack(v.wholeRotate, [[1.8, d(1100), sinEase], [-1.8, d(1100), sinEase]]);
    startTrack(v.hatY, [[-4, d(1100), sinEase], [-1, d(1100), sinEase]]);
    startTrack(v.hatRotate, [[-5, d(1100), sinEase], [-3, d(1100), sinEase]]);
    startTrack(v.fxSparkleY, [[-5, d(1000), sinEase], [3, d(1000), sinEase]]);
    return;
  }

  if (state === 'error') {
    startTrack(v.wholeX, [[-14, d(75), stdEase], [14, d(75), stdEase], [-10, d(75), stdEase], [10, d(75), stdEase], [0, d(180), stdEase], [0, d(900)]], repeat);
    startTrack(v.wholeY, [[12, d(180), stdEase], [12, d(1200)]], repeat);
    startTrack(v.wholeRotate, [[-5, d(120), stdEase], [3, d(120), stdEase], [-3, d(120), stdEase], [-4, d(1000)]], repeat);
    startTrack(v.hatX, [[18, d(240), tipEase], [16, d(1120)]], repeat);
    startTrack(v.hatY, [[-8, d(240), tipEase], [-6, d(1120)]], repeat);
    startTrack(v.hatRotate, [[26, d(240), tipEase], [22, d(1120)]], repeat);
    startTrack(v.fxAlertOpacity, [[1, d(180), stdEase], [0.7, d(600), stdEase], [1, d(580), stdEase]], repeat);
    return;
  }

  if (state === 'fly') {
    startTrack(v.wholeY, [[-34, d(460), sinEase], [-14, d(460), sinEase]]);
    startTrack(v.wholeRotate, [[14, d(460), sinEase], [10, d(460), sinEase]]);
    startTrack(v.eyesX, [[14, d(460), stdEase], [12, d(460), stdEase]]);
    startTrack(v.eyesY, [[-6, d(460), stdEase], [-4, d(460), stdEase]]);
    startTrack(v.hatX, [[-16, d(460), sinEase], [-12, d(460), sinEase]]);
    startTrack(v.hatY, [[-20, d(460), sinEase], [-6, d(460), sinEase]]);
    startTrack(v.hatRotate, [[-16, d(460), sinEase], [-12, d(460), sinEase]]);
    startTrack(v.fxSparkleOpacity, [[0.9, d(300), sinEase], [0.35, d(300), sinEase]]);
    return;
  }

  if (state === 'search') {
    startTrack(v.wholeRotate, [[-6, d(900), sinEase], [6, d(900), sinEase]]);
    startTrack(v.wholeY, [[4, d(900), sinEase], [0, d(900), sinEase]]);
    startTrack(v.eyesX, [[-20, d(900), sinEase], [20, d(900), sinEase]]);
    startTrack(v.eyesY, [[4, d(900), sinEase], [4, d(900), sinEase]]);
    startTrack(v.eyeLeftScaleY, [[0.82, d(900), stdEase], [0.82, d(900), stdEase]]);
    startTrack(v.eyeRightScaleY, [[0.82, d(900), stdEase], [0.82, d(900), stdEase]]);
    startTrack(v.hatX, [[-10, d(900), sinEase], [-6, d(900), sinEase]]);
    startTrack(v.hatY, [[14, d(900), sinEase], [12, d(900), sinEase]]);
    startTrack(v.hatRotate, [[-8, d(900), sinEase], [-5, d(900), sinEase]]);
    startTrack(v.fxSparkleY, [[-8, d(900), sinEase], [8, d(900), sinEase]]);
    startTrack(v.fxSparkleOpacity, [[1, d(450), sinEase], [0.8, d(450), sinEase]]);
    return;
  }

  if (state === 'happy' || state === 'celebrate') {
    startTrack(v.wholeY, [[-18, d(500), sinEase], [0, d(500), sinEase], [-18, d(500), sinEase], [0, d(500), sinEase]]);
    startTrack(v.wholeRotate, [[-1.5, d(500), sinEase], [0, d(500), sinEase], [1.5, d(500), sinEase], [0, d(500), sinEase]]);
    startTrack(v.hatX, [[-2, d(500), sinEase], [0, d(500), sinEase], [2, d(500), sinEase], [0, d(500), sinEase]]);
    startTrack(v.hatY, [[-9, d(500), sinEase], [0, d(500), sinEase], [-9, d(500), sinEase], [0, d(500), sinEase]]);
    startTrack(v.hatRotate, [[-4, d(500), sinEase], [0, d(500), sinEase], [5, d(500), sinEase], [0, d(500), sinEase]]);
    startTrack(v.bowtieRotate, [[180, d(800)], [360, d(700), stdEase, d(200)], [0, 0, stdEase, d(300)]]);
    startTrack(v.bowtieScale, [[1.08, d(500)], [1, d(500), stdEase, d(500)], [1, d(500)]]);
    startTrack(v.fxSparkleOpacity, [[1, d(450)], [0, d(450), stdEase, d(1100)]]);
    startTrack(v.fxSparkleY, [[-4, d(500)], [4, d(450), stdEase, d(1050)]]);
    startTrack(v.fxSparkleScale, [[1, d(500)], [0.85, d(500), stdEase, d(1000)]]);
    return;
  }

  if (state === 'thinking' || state === 'think') {
    const startDelay = d(400);
    const hold = d(1500);
    startTrack(v.wholeY, [[-5, d(650), sinEase, startDelay], [0, d(850), sinEase, hold]]);
    startTrack(v.wholeRotate, [[-1.8, d(650), sinEase, startDelay], [0, d(850), sinEase, hold]]);
    startTrack(v.eyesX, [[11, d(650), stdEase, startDelay], [0, d(850), stdEase, hold]]);
    startTrack(v.eyesY, [[-12, d(650), stdEase, startDelay], [0, d(850), stdEase, hold]]);
    startTrack(v.bowtieX, [[4, d(650), stdEase, startDelay], [0, d(850), stdEase, hold]]);
    startTrack(v.bowtieY, [[-3, d(650), stdEase, startDelay], [0, d(850), stdEase, hold]]);
    startTrack(v.eyeLeftScaleY, [[0.72, d(650), stdEase, startDelay], [1, d(850), stdEase, hold]]);
    startTrack(v.hatRotate, [[-3.5, d(650), sinEase, startDelay], [0, d(850), sinEase, hold]]);
    startTrack(v.hatX, [[-2, d(650), sinEase, startDelay], [0, d(850), sinEase, hold]]);
    startTrack(v.hatY, [[-3, d(650), sinEase, startDelay], [0, d(850), sinEase, hold]]);

    const startDot = (op: SharedValue<number>, y: SharedValue<number>, delayMs: number) => {
      startTrack(op, [[1, d(650), sinEase, d(delayMs)], [0.25, d(650), sinEase]]);
      startTrack(y, [[-4, d(650), sinEase, d(delayMs)], [3, d(650), sinEase]]);
    };
    startDot(v.fxDot1Opacity, v.fxDot1Y, 0);
    startDot(v.fxDot2Opacity, v.fxDot2Y, 250);
    startDot(v.fxDot3Opacity, v.fxDot3Y, 500);
    return;
  }

  if (state === 'curious') {
    const startDelay = d(450);
    const hold = d(700);
    startTrack(v.wholeRotate, [[-2.2, d(500), stdEase, startDelay], [2.2, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.wholeX, [[-4, d(500), stdEase, startDelay], [4, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.eyesX, [[-18, d(500), stdEase, startDelay], [18, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.eyesY, [[-2, d(500), stdEase, startDelay], [-2, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.bowtieX, [[-7, d(500), stdEase, startDelay], [7, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.hatX, [[5, d(500), stdEase, startDelay], [-5, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.hatRotate, [[-2.5, d(500), stdEase, startDelay], [2.5, d(550), stdEase, hold], [0, d(500), stdEase, hold]]);
    startTrack(v.eyeLeftScaleY, [[1.06, d(500), stdEase, startDelay], [0.65, d(550), stdEase, hold], [1, d(500), stdEase, hold]]);
    startTrack(v.eyeRightScaleY, [[0.65, d(500), stdEase, startDelay], [1.06, d(550), stdEase, hold], [1, d(500), stdEase, hold]]);
    return;
  }

  if (state === 'surprised' || state === 'alert') {
    const pre = d(600);
    const hold = d(450);
    startTrack(v.wholeY, [[5, d(150), stdEase, d(450)], [-14, d(260)], [0, d(550), stdEase, hold]]);
    startTrack(v.hatX, [[6, d(260), stdEase, pre], [0, d(550), stdEase, hold]]);
    startTrack(v.hatY, [[-28, d(260), stdEase, pre], [0, d(550), stdEase, hold]]);
    startTrack(v.hatRotate, [[-8, d(260), stdEase, pre], [0, d(550), stdEase, hold]]);
    startTrack(v.eyeLeftScale, [[1.16, d(220), stdEase, pre], [1, d(500), stdEase, hold + d(40)]]);
    startTrack(v.eyeRightScale, [[1.16, d(220), stdEase, pre], [1, d(500), stdEase, hold + d(40)]]);
    startTrack(v.bowtieScale, [[1.18, d(220), stdEase, pre], [1, d(500), stdEase, hold + d(40)]]);
    startTrack(v.bowtieRotate, [[-6, d(140), stdEase, pre], [6, d(140)], [0, d(140)], [0, d(840)]]);
    startTrack(v.fxAlertOpacity, [[1, d(200), stdEase, pre], [0, d(350), stdEase, hold + d(60)]]);
    startTrack(v.fxAlertScale, [[1, d(200), stdEase, pre], [0.8, d(350), stdEase, hold + d(60)]]);
    return;
  }

  if (state === 'sleeping' || state === 'sleep') {
    startTrack(v.wholeY, [[-4, d(2000), sinEase], [3, d(2000), sinEase]]);
    startTrack(v.hatX, [[-6, d(2000), sinEase], [-8, d(2000), sinEase]]);
    startTrack(v.hatY, [[2, d(2000), sinEase], [6, d(2000), sinEase]]);
    startTrack(v.hatRotate, [[-6.5, d(2000), sinEase], [-9, d(2000), sinEase]]);
    startTrack(v.eyesY, [[-2, d(2000), sinEase], [3, d(2000), sinEase]]);

    const startZ = (op: SharedValue<number>, x: SharedValue<number>, y: SharedValue<number>, delayMs: number) => {
      startTrack(op, [[1, d(800), stdEase, d(delayMs)], [0, d(1200)]]);
      startTrack(x, [[9, d(1000), stdEase, d(delayMs)], [18, d(1200)], [0, 0]]);
      startTrack(y, [[-12, d(1000), stdEase, d(delayMs)], [-28, d(1200)], [8, 0]]);
    };
    startZ(v.fxZ1Opacity, v.fxZ1X, v.fxZ1Y, 0);
    startZ(v.fxZ2Opacity, v.fxZ2X, v.fxZ2Y, 1000);
    startZ(v.fxZ3Opacity, v.fxZ3X, v.fxZ3Y, 2000);
    return;
  }

  if (state === 'dance') {
    const dur = d(450);
    startTrack(v.wholeX, [[0, dur, sinEase], [7, dur, sinEase], [0, dur, sinEase], [-7, dur, sinEase]]);
    startTrack(v.wholeY, [[-10, dur, sinEase], [0, dur, sinEase], [-10, dur, sinEase], [0, dur, sinEase]]);
    startTrack(v.wholeRotate, [[0, dur, sinEase], [2.5, dur, sinEase], [0, dur, sinEase], [-2.5, dur, sinEase]]);
    startTrack(v.eyesX, [[0, dur, sinEase], [6, dur, sinEase], [0, dur, sinEase], [-6, dur, sinEase]]);
    startTrack(v.eyesY, [[-3, dur, sinEase], [0, dur, sinEase], [-3, dur, sinEase], [0, dur, sinEase]]);
    startTrack(v.hatY, [[-6, dur, sinEase], [0, dur, sinEase], [-6, dur, sinEase], [0, dur, sinEase]]);
    startTrack(v.hatRotate, [[2, dur, sinEase], [3, dur, sinEase], [-2, dur, sinEase], [-3, dur, sinEase]]);
    startTrack(v.bowtieX, [[3, dur, sinEase], [-3, dur, sinEase]]);
    startTrack(v.bowtieRotate, [[6, dur, sinEase], [-6, dur, sinEase]]);
    startTrack(v.bowtieScale, [[1.04, dur, sinEase], [1, dur, sinEase]]);
    startBlinkLoop(v, 3600, d);
  }
}
