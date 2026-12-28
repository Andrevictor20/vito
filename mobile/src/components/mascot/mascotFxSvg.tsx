import React from 'react';
import { Platform } from 'react-native';
import Animated from 'react-native-reanimated';
import { Circle, G, Line, Path, Rect, type GProps } from 'react-native-svg';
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

const AnimatedG = Animated.createAnimatedComponent(G);

interface MascotExtraFxSvgProps {
  state: MascotAnimationState;
  colors: Required<MascotSkin>;
  sparkleProps: Partial<GProps>;
  alertProps: Partial<GProps>;
}

/**
 * FX vetoriais SVG adicionais para as 15 poses canônicas do protótipo.
 */
export const MascotExtraFxSvg: React.FC<MascotExtraFxSvgProps> = ({
  state,
  colors: c,
  sparkleProps,
  alertProps,
}) => {
  const isWeb = Platform.OS === 'web';
  if (state === 'greet') {
    return (
      <AnimatedG testID="fx-greet" animatedProps={sparkleProps} fill="none" stroke={c.stroke} strokeWidth={12} strokeLinecap="round">
        {GREET_WAVE_PATHS.map((d, idx) => (
          <Path key={idx} d={d} opacity={idx === 0 ? 0.95 : 0.55} />
        ))}
      </AnimatedG>
    );
  }
  if (state === 'voice') {
    return (
      <AnimatedG testID="fx-voice" origin={isWeb ? undefined : '250, 225'} animatedProps={sparkleProps} fill="none" stroke={c.stroke} strokeWidth={12} strokeLinecap="round">
        {VOICE_WAVE_PATHS.map((d, idx) => (
          <Path key={idx} d={d} opacity={idx % 2 === 0 ? 0.9 : 0.5} />
        ))}
      </AnimatedG>
    );
  }
  if (state === 'speak') {
    return (
      <AnimatedG testID="fx-speak" origin={isWeb ? undefined : '446, 212'} animatedProps={sparkleProps}>
        {SPEAK_WAVE_PATHS.map((d, idx) => (
          <Path key={idx} d={d} fill="none" stroke={c.stroke} strokeWidth={12} strokeLinecap="round" opacity={idx === 0 ? 0.9 : 0.55} />
        ))}
        <Circle cx={SPEAK_DOT.cx} cy={SPEAK_DOT.cy} r={SPEAK_DOT.r} fill={c.bowtie} />
      </AnimatedG>
    );
  }
  if (state === 'work') {
    return (
      <G testID="fx-work">
        {WORK_LINES.map((ln, idx) => (
          <Line
            key={idx}
            x1={ln.x1}
            y1={ln.y1}
            x2={ln.x2}
            y2={ln.y2}
            stroke={ln.accent ? c.bowtie : c.stroke}
            strokeWidth={11}
            strokeLinecap="round"
            opacity={idx === 2 ? 0.7 : 0.95}
          />
        ))}
      </G>
    );
  }
  if (state === 'doubt') {
    return (
      <AnimatedG testID="fx-doubt" origin={isWeb ? undefined : '88, 110'} animatedProps={alertProps}>
        <Path d={DOUBT_PATH} fill="none" stroke={c.stroke} strokeWidth={12} strokeLinecap="round" />
        <Circle cx={DOUBT_DOT.cx} cy={DOUBT_DOT.cy} r={DOUBT_DOT.r} fill={c.bowtie} />
      </AnimatedG>
    );
  }
  if (state === 'privacy') {
    return (
      <AnimatedG testID="fx-privacy" animatedProps={sparkleProps} opacity={0.92}>
        <Rect x={220} y={12} width={60} height={44} rx={13} fill={c.fill} stroke={c.stroke} strokeWidth={10} />
        <Path d={PRIVACY_LOCK_SHACKLE} fill="none" stroke={c.stroke} strokeWidth={10} strokeLinecap="round" />
        <Circle cx={PRIVACY_LOCK_DOT.cx} cy={PRIVACY_LOCK_DOT.cy} r={PRIVACY_LOCK_DOT.r} fill={c.bowtie} />
      </AnimatedG>
    );
  }
  if (state === 'wink') {
    return (
      <AnimatedG testID="fx-wink" origin={isWeb ? undefined : '438, 154'} animatedProps={sparkleProps}>
        <Path d={WINK_STAR_PATH} fill={c.stroke} />
      </AnimatedG>
    );
  }
  if (state === 'error') {
    return (
      <AnimatedG testID="fx-error" animatedProps={alertProps} fill="none" strokeWidth={13} strokeLinecap="round">
        <Path d={ERROR_X_PATHS[0]} stroke={c.bowtie} />
        <Path d={ERROR_X_PATHS[1]} stroke={c.stroke} strokeWidth={11} opacity={0.8} />
      </AnimatedG>
    );
  }
  if (state === 'fly') {
    return (
      <AnimatedG testID="fx-fly" animatedProps={sparkleProps}>
        {FLY_WIND_LINES.map((ln, idx) => (
          <Line
            key={idx}
            x1={ln.x1}
            y1={ln.y1}
            x2={ln.x2}
            y2={ln.y2}
            stroke={ln.accent ? c.bowtie : c.stroke}
            strokeWidth={10}
            strokeLinecap="round"
            opacity={idx === 2 ? 0.55 : 0.78}
          />
        ))}
      </AnimatedG>
    );
  }
  if (state === 'search') {
    return (
      <AnimatedG testID="fx-search" animatedProps={sparkleProps}>
        <Circle
          cx={SEARCH_GLASS_CIRCLE.cx}
          cy={SEARCH_GLASS_CIRCLE.cy}
          r={SEARCH_GLASS_CIRCLE.r}
          fill="none"
          stroke={c.stroke}
          strokeWidth={11}
        />
        <Line
          x1={SEARCH_GLASS_HANDLE.x1}
          y1={SEARCH_GLASS_HANDLE.y1}
          x2={SEARCH_GLASS_HANDLE.x2}
          y2={SEARCH_GLASS_HANDLE.y2}
          stroke={c.bowtie}
          strokeWidth={13}
          strokeLinecap="round"
        />
      </AnimatedG>
    );
  }
  return null;
};
