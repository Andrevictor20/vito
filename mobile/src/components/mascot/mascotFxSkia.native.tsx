import React from 'react';
import { Circle, Group, Line, Path, RoundedRect, Skia, type AnimatedProp, type SkPath, type Transforms3d, vec } from '@shopify/react-native-skia';
import type { MascotAnimValues } from './mascotAnimationBuilders';
import {
  DOUBT_DOT,
  DOUBT_PATH,
  ERROR_X_PATHS,
  FLY_WIND_LINES,
  GREET_WAVE_PATHS,
  PRIVACY_LOCK_DOT,
  PRIVACY_LOCK_SHACKLE,
  SEARCH_GLASS_CIRCLE,
  SEARCH_GLASS_HANDLE,
  SPEAK_DOT,
  SPEAK_WAVE_PATHS,
  VOICE_WAVE_PATHS,
  WINK_STAR_PATH,
  WORK_LINES,
} from './mascotGeometry';
import type { MascotAnimationState, MascotSkin } from './mascotPalettes';

function compile(d: string): SkPath {
  return Skia.Path.MakeFromSVGString(d) ?? Skia.Path.Make();
}

const SK_GREET = GREET_WAVE_PATHS.map(compile);
const SK_VOICE = VOICE_WAVE_PATHS.map(compile);
const SK_SPEAK = SPEAK_WAVE_PATHS.map(compile);
const SK_DOUBT = compile(DOUBT_PATH);
const SK_PRIV_SHACKLE = compile(PRIVACY_LOCK_SHACKLE);
const SK_WINK_STAR = compile(WINK_STAR_PATH);
const SK_ERROR_X = ERROR_X_PATHS.map(compile);

interface MascotExtraFxSkiaProps {
  state: MascotAnimationState;
  colors: Required<MascotSkin>;
  anim: MascotAnimValues;
  sparkleTransform: AnimatedProp<Transforms3d | undefined>;
  alertTransform: AnimatedProp<Transforms3d | undefined>;
}

/**
 * FX vetoriais Skia adicionais para as 15 poses canônicas do protótipo (Android/iOS).
 */
export const MascotExtraFxSkia: React.FC<MascotExtraFxSkiaProps> = ({
  state,
  colors: c,
  anim,
  sparkleTransform,
  alertTransform,
}) => {
  if (state === 'greet') {
    return (
      <Group opacity={anim.fxSparkleOpacity}>
        {SK_GREET.map((p, idx) => (
          <Path key={idx} path={p} color={c.stroke} style="stroke" strokeWidth={12} strokeCap="round" opacity={idx === 0 ? 0.95 : 0.55} />
        ))}
      </Group>
    );
  }
  if (state === 'voice') {
    return (
      <Group origin={vec(250, 225)} transform={sparkleTransform} opacity={anim.fxSparkleOpacity}>
        {SK_VOICE.map((p, idx) => (
          <Path key={idx} path={p} color={c.stroke} style="stroke" strokeWidth={12} strokeCap="round" opacity={idx % 2 === 0 ? 0.9 : 0.5} />
        ))}
      </Group>
    );
  }
  if (state === 'speak') {
    return (
      <Group origin={vec(446, 212)} transform={sparkleTransform} opacity={anim.fxSparkleOpacity}>
        {SK_SPEAK.map((p, idx) => (
          <Path key={idx} path={p} color={c.stroke} style="stroke" strokeWidth={12} strokeCap="round" opacity={idx === 0 ? 0.9 : 0.55} />
        ))}
        <Circle cx={SPEAK_DOT.cx} cy={SPEAK_DOT.cy} r={SPEAK_DOT.r} color={c.bowtie} />
      </Group>
    );
  }
  if (state === 'work') {
    return (
      <Group>
        {WORK_LINES.map((ln, idx) => (
          <Line
            key={idx}
            p1={vec(ln.x1, ln.y1)}
            p2={vec(ln.x2, ln.y2)}
            color={ln.accent ? c.bowtie : c.stroke}
            strokeWidth={11}
            strokeCap="round"
            opacity={idx === 2 ? 0.7 : 0.95}
          />
        ))}
      </Group>
    );
  }
  if (state === 'doubt') {
    return (
      <Group origin={vec(88, 110)} transform={alertTransform} opacity={anim.fxAlertOpacity}>
        <Path path={SK_DOUBT} color={c.stroke} style="stroke" strokeWidth={12} strokeCap="round" />
        <Circle cx={DOUBT_DOT.cx} cy={DOUBT_DOT.cy} r={DOUBT_DOT.r} color={c.bowtie} />
      </Group>
    );
  }
  if (state === 'privacy') {
    return (
      <Group transform={sparkleTransform} opacity={0.92}>
        <RoundedRect x={220} y={12} width={60} height={44} r={13} color={c.fill} />
        <RoundedRect x={220} y={12} width={60} height={44} r={13} color={c.stroke} style="stroke" strokeWidth={10} />
        <Path path={SK_PRIV_SHACKLE} color={c.stroke} style="stroke" strokeWidth={10} strokeCap="round" />
        <Circle cx={PRIVACY_LOCK_DOT.cx} cy={PRIVACY_LOCK_DOT.cy} r={PRIVACY_LOCK_DOT.r} color={c.bowtie} />
      </Group>
    );
  }
  if (state === 'wink') {
    return (
      <Group origin={vec(438, 154)} transform={sparkleTransform} opacity={anim.fxSparkleOpacity}>
        <Path path={SK_WINK_STAR} color={c.stroke} style="fill" />
      </Group>
    );
  }
  if (state === 'error') {
    return (
      <Group opacity={anim.fxAlertOpacity}>
        <Path path={SK_ERROR_X[0]} color={c.bowtie} style="stroke" strokeWidth={13} strokeCap="round" />
        <Path path={SK_ERROR_X[1]} color={c.stroke} style="stroke" strokeWidth={11} strokeCap="round" opacity={0.8} />
      </Group>
    );
  }
  if (state === 'fly') {
    return (
      <Group opacity={anim.fxSparkleOpacity}>
        {FLY_WIND_LINES.map((ln, idx) => (
          <Line
            key={idx}
            p1={vec(ln.x1, ln.y1)}
            p2={vec(ln.x2, ln.y2)}
            color={ln.accent ? c.bowtie : c.stroke}
            strokeWidth={10}
            strokeCap="round"
            opacity={idx === 2 ? 0.55 : 0.78}
          />
        ))}
      </Group>
    );
  }
  if (state === 'search') {
    return (
      <Group transform={sparkleTransform} opacity={anim.fxSparkleOpacity}>
        <Circle
          cx={SEARCH_GLASS_CIRCLE.cx}
          cy={SEARCH_GLASS_CIRCLE.cy}
          r={SEARCH_GLASS_CIRCLE.r}
          color={c.stroke}
          style="stroke"
          strokeWidth={11}
        />
        <Line
          p1={vec(SEARCH_GLASS_HANDLE.x1, SEARCH_GLASS_HANDLE.y1)}
          p2={vec(SEARCH_GLASS_HANDLE.x2, SEARCH_GLASS_HANDLE.y2)}
          color={c.bowtie}
          strokeWidth={13}
          strokeCap="round"
        />
      </Group>
    );
  }
  return null;
};
