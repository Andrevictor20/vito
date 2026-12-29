import React, { useEffect } from 'react';
import { Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle, G, Line, Path, Rect, type GProps, type RectProps } from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { useMascotSkin } from '../../context/MascotSkinContext';
import { useScreenFocus } from '../../theme/screenFocusContext';
import {
  ALERT_LINES, BODY_FILL_PATHS, BODY_STROKE_PATHS, BOWTIE_WING_PATHS,
  COVER_EYES_FILL_PATHS, COVER_EYES_STROKE_PATHS, HAPPY_EYE_PATHS, HAT_BRIM_PATH,
  OOPS_EYE_PATHS, SLEEPING_EYE_PATHS, SPARKLE_CROSS_PATHS, SPARKLE_DOTS,
  THINKING_DOTS, WINK_EYE_ARC_PATH, ZZZ_PATHS,
} from './mascotGeometry';
import { MascotExtraFxSvg } from './mascotFxSvg';
import {
  MascotAnimationState,
  MascotPart,
  MascotSkin,
  normalizeMascotState,
  resolveSkin,
} from './mascotPalettes';
import { MascotSkiaCanvas } from './MascotSkiaCanvas';
import { useMascotAnimation } from './useMascotAnimation';

const AnimatedG = Animated.createAnimatedComponent(G);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

export interface MascotVectorRigProps {
  skin?: MascotSkin;
  state?: MascotAnimationState | 'success';
  size?: number;
  animated?: boolean;
  speed?: number;
  repeat?: boolean;
  darkStage?: boolean;
  isNotification?: boolean;
  reaction?: MascotPart | null;
  interactiveParts?: boolean;
  style?: StyleProp<ViewStyle>;
  onPartPress?: (part: MascotPart) => void;
}

export const MascotVectorRig: React.FC<MascotVectorRigProps> = ({
  skin,
  state = 'idle',
  size = 60,
  animated = true,
  speed = 1,
  repeat = true,
  darkStage,
  isNotification = false,
  reaction = null,
  interactiveParts = false,
  style,
  onPartPress,
}) => {
  const { isDark } = useTheme();
  const { skin: globalSkin } = useMascotSkin();
  const { active: screenActive } = useScreenFocus();
  const resolvedState = normalizeMascotState(state);
  const c = resolveSkin(skin ?? globalSkin, darkStage ?? isDark);
  const isCompact = size <= 34;

  const anim = useMascotAnimation({
    state: resolvedState,
    animated: animated && screenActive,
    speed,
    repeat,
  });

  useEffect(() => {
    if (reaction) {
      anim.triggerPartReaction(reaction);
    }
  }, [reaction, anim]);

  const handlePart = (part: MascotPart) => {
    if (interactiveParts) {
      anim.triggerPartReaction(part);
    }
    onPartPress?.(part);
  };

  const hasPartTap = Boolean(interactiveParts || onPartPress);

  if (Platform.OS !== 'web') {
    const u = size / 500;
    return (
      <View
        style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
        testID={`mascot-rig-${resolvedState}`}
      >
        <MascotSkiaCanvas
          size={size}
          resolvedState={resolvedState}
          colors={c}
          isCompact={isCompact}
          isNotification={isNotification}
          anim={anim}
        />
        {hasPartTap ? (
          <>
            <Pressable
              accessibilityLabel="Cartola do mascote"
              onPress={() => handlePart('hat')}
              style={{ position: 'absolute', left: 265 * u, top: 20 * u, width: 145 * u, height: 115 * u }}
            />
            <Pressable
              accessibilityLabel="Olhos do mascote"
              onPress={() => handlePart('eyes')}
              style={{ position: 'absolute', left: 175 * u, top: 165 * u, width: 150 * u, height: 95 * u }}
            />
            <Pressable
              accessibilityLabel="Gravata do mascote"
              onPress={() => handlePart('bowtie')}
              style={{ position: 'absolute', left: 200 * u, top: 285 * u, width: 100 * u, height: 64 * u }}
            />
          </>
        ) : null}
      </View>
    );
  }

  return (
    <MascotSvgWebRig
      anim={anim}
      colors={c}
      hasPartTap={hasPartTap}
      isCompact={isCompact}
      isNotification={isNotification}
      onPartPress={handlePart}
      resolvedState={resolvedState}
      size={size}
      style={style}
    />
  );
};

interface MascotSvgWebRigProps {
  anim: ReturnType<typeof useMascotAnimation>;
  colors: ReturnType<typeof resolveSkin>;
  hasPartTap: boolean;
  isCompact: boolean;
  isNotification: boolean;
  onPartPress: (part: MascotPart) => void;
  resolvedState: ReturnType<typeof normalizeMascotState>;
  size: number;
  style?: StyleProp<ViewStyle>;
}

const MascotSvgWebRig: React.FC<MascotSvgWebRigProps> = ({
  anim,
  colors: c,
  hasPartTap,
  isCompact,
  isNotification,
  onPartPress: handlePart,
  resolvedState,
  size,
  style,
}) => {
  const isWeb = Platform.OS === 'web';
  const wholeProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(${anim.wholeX.value.toFixed(1)}, ${anim.wholeY.value.toFixed(1)}) rotate(${anim.wholeRotate.value.toFixed(1)} 250 280)` } as Partial<GProps>)
      : { x: anim.wholeX.value, y: anim.wholeY.value, rotation: anim.wholeRotate.value }
  );

  const bowtieProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(${(anim.bowtieX.value + 250).toFixed(1)}, ${(anim.bowtieY.value + 316).toFixed(1)}) rotate(${anim.bowtieRotate.value.toFixed(1)}) scale(${anim.bowtieScale.value.toFixed(3)}) translate(-250, -316)` } as Partial<GProps>)
      : { x: anim.bowtieX.value, y: anim.bowtieY.value, rotation: anim.bowtieRotate.value, scale: anim.bowtieScale.value }
  );

  const eyesProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(${anim.eyesX.value.toFixed(1)}, ${anim.eyesY.value.toFixed(1)})` } as Partial<GProps>)
      : { x: anim.eyesX.value, y: anim.eyesY.value }
  );

  const eyeLeftGroupProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(209, 211.5) scale(${anim.eyeLeftScale.value.toFixed(3)}) translate(-209, -211.5)` } as Partial<GProps>)
      : { scale: anim.eyeLeftScale.value }
  );

  const eyeRightGroupProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(291, 211.5) scale(${anim.eyeRightScale.value.toFixed(3)}) translate(-291, -211.5)` } as Partial<GProps>)
      : { scale: anim.eyeRightScale.value }
  );

  const eyeLeftRectProps = useAnimatedProps<Partial<RectProps>>(() => ({
    y: interpolate(anim.eyeLeftScaleY.value, [0.06, 1], [209.25, 176], Extrapolation.CLAMP),
    height: interpolate(anim.eyeLeftScaleY.value, [0.06, 1], [4.5, 71], Extrapolation.CLAMP),
  }));

  const eyeRightRectProps = useAnimatedProps<Partial<RectProps>>(() => ({
    y: interpolate(anim.eyeRightScaleY.value, [0.06, 1], [209.25, 176], Extrapolation.CLAMP),
    height: interpolate(anim.eyeRightScaleY.value, [0.06, 1], [4.5, 71], Extrapolation.CLAMP),
  }));

  const hatProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(${(anim.hatX.value + 332).toFixed(1)}, ${(anim.hatY.value + 104).toFixed(1)}) rotate(${anim.hatRotate.value.toFixed(1)}) translate(-332, -104)` } as Partial<GProps>)
      : { x: anim.hatX.value, y: anim.hatY.value, rotation: anim.hatRotate.value }
  );

  const sparkleProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(250, ${(180 + anim.fxSparkleY.value).toFixed(1)}) scale(${anim.fxSparkleScale.value.toFixed(3)}) translate(-250, -180)`, opacity: anim.fxSparkleOpacity.value } as Partial<GProps>)
      : { y: anim.fxSparkleY.value, scale: anim.fxSparkleScale.value, opacity: anim.fxSparkleOpacity.value }
  );

  const alertProps = useAnimatedProps<Partial<GProps>>(() =>
    isWeb
      ? ({ transform: `translate(120, 90) scale(${anim.fxAlertScale.value.toFixed(3)}) translate(-120, -90)`, opacity: anim.fxAlertOpacity.value } as Partial<GProps>)
      : { scale: anim.fxAlertScale.value, opacity: anim.fxAlertOpacity.value }
  );

  const dot1Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(0, ${anim.fxDot1Y.value.toFixed(1)})`, opacity: anim.fxDot1Opacity.value } as Partial<GProps>) : { y: anim.fxDot1Y.value, opacity: anim.fxDot1Opacity.value }
  );
  const dot2Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(0, ${anim.fxDot2Y.value.toFixed(1)})`, opacity: anim.fxDot2Opacity.value } as Partial<GProps>) : { y: anim.fxDot2Y.value, opacity: anim.fxDot2Opacity.value }
  );
  const dot3Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(0, ${anim.fxDot3Y.value.toFixed(1)})`, opacity: anim.fxDot3Opacity.value } as Partial<GProps>) : { y: anim.fxDot3Y.value, opacity: anim.fxDot3Opacity.value }
  );

  const z1Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(${anim.fxZ1X.value.toFixed(1)}, ${anim.fxZ1Y.value.toFixed(1)})`, opacity: anim.fxZ1Opacity.value } as Partial<GProps>) : { x: anim.fxZ1X.value, y: anim.fxZ1Y.value, opacity: anim.fxZ1Opacity.value }
  );
  const z2Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(${anim.fxZ2X.value.toFixed(1)}, ${anim.fxZ2Y.value.toFixed(1)})`, opacity: anim.fxZ2Opacity.value } as Partial<GProps>) : { x: anim.fxZ2X.value, y: anim.fxZ2Y.value, opacity: anim.fxZ2Opacity.value }
  );
  const z3Props = useAnimatedProps<Partial<GProps>>(() =>
    isWeb ? ({ transform: `translate(${anim.fxZ3X.value.toFixed(1)}, ${anim.fxZ3Y.value.toFixed(1)})`, opacity: anim.fxZ3Opacity.value } as Partial<GProps>) : { x: anim.fxZ3X.value, y: anim.fxZ3Y.value, opacity: anim.fxZ3Opacity.value }
  );

  const showHappyEyes = resolvedState === 'happy' || resolvedState === 'celebrate' || resolvedState === 'greet';
  const showSleepingEyes = resolvedState === 'sleeping' || resolvedState === 'sleep' || resolvedState === 'privacy';
  const showWinkEyes = resolvedState === 'wink';
  const showOopsEyes = resolvedState === 'error';
  const showDefaultEyes = !showHappyEyes && !showSleepingEyes && !showWinkEyes && !showOopsEyes;

  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      testID={`mascot-rig-${resolvedState}`}
    >
      <Svg width={size} height={size} viewBox="0 0 500 500">
        <AnimatedG testID="rig-whole" origin={isWeb ? undefined : '250, 280'} animatedProps={wholeProps}>
          {!isCompact && (
            <MascotExtraFxSvg state={resolvedState} colors={c} sparkleProps={sparkleProps} alertProps={alertProps} />
          )}
          {!isCompact && (resolvedState === 'happy' || resolvedState === 'celebrate') && (
            <AnimatedG
              testID="fx-sparkles"
              origin={isWeb ? undefined : '250, 180'}
              animatedProps={sparkleProps}
              stroke={c.bowtie}
              strokeWidth={10}
              strokeLinecap="round"
              fill="none"
            >
              {SPARKLE_CROSS_PATHS.map((d, idx) => (
                <Path key={idx} d={d} />
              ))}
              {SPARKLE_DOTS.map((pt, idx) => (
                <Circle key={idx} cx={pt.cx} cy={pt.cy} r={pt.r} fill={c.bowtie} stroke="none" />
              ))}
            </AnimatedG>
          )}

          {!isCompact && (resolvedState === 'surprised' || resolvedState === 'alert') && (
            <AnimatedG
              testID="fx-alert"
              origin={isWeb ? undefined : '120, 90'}
              animatedProps={alertProps}
              stroke={c.bowtie}
              strokeWidth={12}
              strokeLinecap="round"
            >
              {ALERT_LINES.map((ln, idx) => (
                <Line key={idx} x1={ln.x1} y1={ln.y1} x2={ln.x2} y2={ln.y2} />
              ))}
            </AnimatedG>
          )}

          {!isCompact && (resolvedState === 'thinking' || resolvedState === 'think') && (
            <G testID="fx-thinking" fill={c.fill} stroke={c.stroke} strokeWidth={10}>
              <AnimatedG origin={isWeb ? undefined : '404, 148'} animatedProps={dot1Props}>
                <Circle cx={THINKING_DOTS[0].cx} cy={THINKING_DOTS[0].cy} r={THINKING_DOTS[0].r} />
              </AnimatedG>
              <AnimatedG origin={isWeb ? undefined : '432, 112'} animatedProps={dot2Props}>
                <Circle cx={THINKING_DOTS[1].cx} cy={THINKING_DOTS[1].cy} r={THINKING_DOTS[1].r} />
              </AnimatedG>
              <AnimatedG origin={isWeb ? undefined : '456, 66'} animatedProps={dot3Props}>
                <Circle cx={THINKING_DOTS[2].cx} cy={THINKING_DOTS[2].cy} r={THINKING_DOTS[2].r} />
              </AnimatedG>
            </G>
          )}

          {!isCompact && (resolvedState === 'sleeping' || resolvedState === 'sleep') && (
            <G
              testID="fx-zzz"
              fill="none"
              stroke={c.stroke}
              strokeWidth={10}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <AnimatedG origin={isWeb ? undefined : '400, 165'} animatedProps={z1Props}>
                <Path d={ZZZ_PATHS[0].d} />
              </AnimatedG>
              <AnimatedG origin={isWeb ? undefined : '428, 132'} animatedProps={z2Props}>
                <Path d={ZZZ_PATHS[1].d} />
              </AnimatedG>
              <AnimatedG origin={isWeb ? undefined : '454, 99'} animatedProps={z3Props}>
                <Path d={ZZZ_PATHS[2].d} />
              </AnimatedG>
            </G>
          )}

          <G testID="rig-body">
            {BODY_FILL_PATHS.map((d, idx) => (
              <Path key={`bf-${idx}`} d={d} fill={c.fill} stroke="none" />
            ))}
            {BODY_STROKE_PATHS.map((d, idx) => (
              <Path
                key={`bs-${idx}`}
                d={d}
                fill="none"
                stroke={c.stroke}
                strokeWidth={16.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </G>

          <AnimatedG
            testID="rig-bowtie"
            origin={isWeb ? undefined : '250, 316'}
            animatedProps={bowtieProps}
            {...(hasPartTap ? (isWeb ? ({ onClick: () => handlePart('bowtie') } as object) : { onPress: () => handlePart('bowtie') }) : {})}
          >
            {BOWTIE_WING_PATHS.map((d, idx) => (
              <Path key={`bw-${idx}`} d={d} fill={c.bowtie} />
            ))}
            <Rect x={239} y={304} width={22} height={24} rx={7} fill={c.bowtie} />
          </AnimatedG>

          <AnimatedG
            testID="rig-eyes-group"
            origin={isWeb ? undefined : '250, 211.5'}
            animatedProps={eyesProps}
            {...(hasPartTap ? (isWeb ? ({ onClick: () => handlePart('eyes') } as object) : { onPress: () => handlePart('eyes') }) : {})}
          >
            {showDefaultEyes && (
              <G testID="eyes-default">
                <AnimatedG testID="rig-eye-left" origin={isWeb ? undefined : '209, 211.5'} animatedProps={eyeLeftGroupProps}>
                  <AnimatedRect x={195} width={28} rx={14} fill={c.eyes} animatedProps={eyeLeftRectProps} />
                </AnimatedG>
                <AnimatedG testID="rig-eye-right" origin={isWeb ? undefined : '291, 211.5'} animatedProps={eyeRightGroupProps}>
                  <AnimatedRect x={277} width={28} rx={14} fill={c.eyes} animatedProps={eyeRightRectProps} />
                </AnimatedG>
              </G>
            )}

            {showHappyEyes && (
              <G testID="eyes-happy" fill="none" stroke={c.eyes} strokeWidth={18} strokeLinecap="round">
                {HAPPY_EYE_PATHS.map((d, idx) => (
                  <Path key={idx} d={d} />
                ))}
              </G>
            )}

            {showSleepingEyes && (
              <G testID="eyes-sleeping" fill="none" stroke={c.eyes} strokeWidth={16} strokeLinecap="round">
                {SLEEPING_EYE_PATHS.map((d, idx) => (
                  <Path key={idx} d={d} />
                ))}
              </G>
            )}

            {showWinkEyes && (
              <G testID="eyes-wink">
                <Rect x={195} y={177} width={28} height={69} rx={14} fill={c.eyes} />
                <Path d={WINK_EYE_ARC_PATH} fill="none" stroke={c.eyes} strokeWidth={18} strokeLinecap="round" />
              </G>
            )}

            {showOopsEyes && (
              <G testID="eyes-oops" fill="none" stroke={c.eyes} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round">
                {OOPS_EYE_PATHS.map((d, idx) => (
                  <Path key={idx} d={d} />
                ))}
              </G>
            )}
          </AnimatedG>

          {resolvedState === 'privacy' && (
            <G testID="rig-cover-eyes">
              {COVER_EYES_FILL_PATHS.map((d, idx) => (
                <Path key={`cf-${idx}`} d={d} fill={c.fill} stroke="none" />
              ))}
              {COVER_EYES_STROKE_PATHS.map((d, idx) => (
                <Path
                  key={`cs-${idx}`}
                  d={d}
                  fill="none"
                  stroke={c.stroke}
                  strokeWidth={16.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </G>
          )}

          <AnimatedG
            testID="rig-hat"
            origin={isWeb ? undefined : '332, 104'}
            animatedProps={hatProps}
            {...(hasPartTap ? (isWeb ? ({ onClick: () => handlePart('hat') } as object) : { onPress: () => handlePart('hat') }) : {})}
          >
            <G transform="translate(332, 92) rotate(27.5)">
              {isNotification ? (
                <Rect x={-32} y={-12} width={64} height={14} rx={3} fill={c.band} />
              ) : (
                <>
                  <Rect x={-42} y={-64} width={84} height={66} rx={22} fill={c.hat} stroke={c.hat} strokeWidth={8} />
                  <Rect x={-33} y={-18} width={66} height={14} rx={2} fill={c.band} />
                  <Path d={HAT_BRIM_PATH} fill="none" stroke={c.hat} strokeWidth={15} strokeLinecap="round" />
                </>
              )}
            </G>
          </AnimatedG>
        </AnimatedG>
      </Svg>
    </View>
  );
};
