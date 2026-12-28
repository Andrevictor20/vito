import React, { useCallback, useEffect, useRef } from 'react';
import {
  type LayoutChangeEvent,
  Platform,
  Pressable,
  Text,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  type SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { MascotVectorRig } from '../mascot/MascotVectorRig';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { getFloatingSurfaceShadow } from '../../theme/surfaces';
import { MOTION_CURVES, MOTION_DURATIONS, PRESS_SCALE, hapticFeedback } from '../../theme/motion';
import { v5Radii } from '../../theme/tokens';
import { useReduceMotion } from '../../theme/vitoMotion';
import { ScrollEdgeFade, VitoGlassSurface } from '../glass';
import { useResponsiveLayout } from '../../utils/device/responsiveLayout';
import type { MainTabType } from '../../utils/navigation/pagerNavigation';
import { floatingTabBarStyles as styles } from './FloatingTabBar.styles';
import { useDockIndicator } from './useDockIndicator';

export type DockTabType = 'chat' | 'calendar' | 'triggers' | 'finance' | 'profile';

export const DOCK_TABS: readonly {
  id: DockTabType;
  label: string;
  accessibilityLabel: string;
}[] = [
  { id: 'chat', label: 'Vito', accessibilityLabel: 'Chat com o Vito' },
  { id: 'calendar', label: 'Planos', accessibilityLabel: 'Aba Planos' },
  { id: 'triggers', label: 'Rotinas', accessibilityLabel: 'Aba Rotinas' },
  { id: 'finance', label: 'Finanças', accessibilityLabel: 'Aba Finanças' },
  { id: 'profile', label: 'Você', accessibilityLabel: 'Aba Você' },
] as const;

const CAPSULE_TABS = DOCK_TABS.filter((tab) => tab.id !== 'chat');

interface FloatingTabBarProps {
  activeTab: MainTabType;
  onSelectTab: (tab: MainTabType) => void;
  pagerProgress?: SharedValue<number>;
  visible?: boolean;
}

const DockSvgIcon: React.FC<{ id: DockTabType; color: string }> = ({ id, color }) => {
  switch (id) {
    case 'chat':
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path
            d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8l-5 4V6a2 2 0 0 1 1-2z"
            stroke={color}
            strokeWidth={2.1}
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      );
    case 'calendar':
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path
            d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v11h14V9z"
            fill={color}
          />
        </Svg>
      );
    case 'finance':
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path
            d="M3 7a2 2 0 0 1 2-2h12v3M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx={16.5} cy={14} r={1.2} fill={color} />
        </Svg>
      );
    case 'triggers':
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path
            d="M11 2.5L13.2 8.2L19 10.5L13.2 12.8L11 18.5L8.8 12.8L3 10.5L8.8 8.2L11 2.5Z"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M19 15.5L20 18L22.5 19L20 20L19 22.5L18 20L15.5 19L18 18L19 15.5Z"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      );
    case 'profile':
      return (
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={8} r={3.6} stroke={color} strokeWidth={2.1} />
          <Path
            d="M5 19.5c0-3.2 3.1-5.5 7-5.5s7 2.3 7 5.5"
            stroke={color}
            strokeWidth={2.1}
            strokeLinecap="round"
          />
        </Svg>
      );
  }
};

const DOCK_SPRING = { damping: 21, stiffness: 250, mass: 1 };
const ICON_SPRING = { damping: 12, stiffness: 320, mass: 1 };

const DockTabButton: React.FC<{
  tab: (typeof DOCK_TABS)[number];
  isActive: boolean;
  onPress: () => void;
  onMeasure: (id: DockTabType, x: number, width: number) => void;
  bg: string;
  ink: string;
  muted: string;
  reduceMotion: boolean;
}> = ({ tab, isActive, onPress, onMeasure, bg, ink, muted, reduceMotion }) => {
  const expand = useSharedValue(isActive ? 1 : 0);
  const iconScale = useSharedValue(1);
  const iconRotate = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const prevActive = useRef(isActive);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(expand);
      cancelAnimation(iconScale);
      cancelAnimation(iconRotate);
      expand.value = isActive ? 1 : 0;
      iconScale.value = 1;
      iconRotate.value = 0;
      prevActive.current = isActive;
      return;
    }

    expand.value =
      Platform.OS === 'android'
        ? withTiming(isActive ? 1 : 0, {
            duration: 170,
            easing: Easing.out(Easing.cubic),
          })
        : withSpring(isActive ? 1 : 0, DOCK_SPRING);

    if (isActive && !prevActive.current && Platform.OS !== 'android') {
      iconScale.value = withSequence(
        withTiming(0.82, { duration: 75, easing: Easing.out(Easing.quad) }),
        withSpring(1, ICON_SPRING),
      );
      iconRotate.value = withSequence(
        withTiming(-11, { duration: 75, easing: Easing.out(Easing.quad) }),
        withSpring(0, ICON_SPRING),
      );
    }
    prevActive.current = isActive;
  }, [isActive, reduceMotion, expand, iconScale, iconRotate]);

  const handleLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { x, width } = e.nativeEvent.layout;
      onMeasure(tab.id, x, width);
    },
    [onMeasure, tab.id],
  );

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const buttonStyle = useAnimatedStyle(() => {
    if (Platform.OS === 'android') {
      return { paddingHorizontal: isActive ? 14 : 11 };
    }
    return {
      paddingHorizontal: interpolate(expand.value, [0, 1], [12, 16], Extrapolation.CLAMP),
    };
  }, [isActive]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }, { rotate: `${iconRotate.value}deg` }],
  }));

  const labelStyle = useAnimatedStyle(() => {
    if (Platform.OS === 'android') {
      return isActive
        ? { marginLeft: 7, opacity: 1 }
        : { width: 0, opacity: 0, overflow: 'hidden' };
    }
    return {
      maxWidth: interpolate(expand.value, [0, 1], [0, 88], Extrapolation.CLAMP),
      marginLeft: interpolate(expand.value, [0, 1], [0, 8], Extrapolation.CLAMP),
      opacity: interpolate(expand.value, [0, 0.28, 1], [0, 0, 1], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(expand.value, [0, 1], [-6, 0], Extrapolation.CLAMP) },
      ],
      overflow: 'hidden',
    };
  }, [isActive]);

  const stdEase = Easing.bezier(
    MOTION_CURVES.std[0],
    MOTION_CURVES.std[1],
    MOTION_CURVES.std[2],
    MOTION_CURVES.std[3]
  );

  if (Platform.OS === 'android') {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={tab.accessibilityLabel}
        style={[
          styles.tabButton,
          {
            paddingHorizontal: isActive ? 16 : 12,
            backgroundColor: isActive ? ink : 'transparent',
          },
        ]}
      >
        <DockSvgIcon id={tab.id} color={isActive ? bg : muted} />
        {isActive ? (
          <Text style={[styles.tabLabel, { color: bg, marginLeft: 7 }]} numberOfLines={1}>
            {tab.label}
          </Text>
        ) : null}
      </Pressable>
    );
  }

  return (
    <Pressable
      onLayout={handleLayout}
      onPress={onPress}
      onPressIn={() => {
        if (reduceMotion) return;
        pressScale.value = withTiming(PRESS_SCALE, {
          duration: MOTION_DURATIONS.press,
          easing: stdEase,
        });
      }}
      onPressOut={() => {
        if (reduceMotion) return;
        pressScale.value = withSpring(1, ICON_SPRING);
      }}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      accessibilityLabel={tab.accessibilityLabel}
    >
      <Animated.View style={pressStyle}>
        <Animated.View style={[styles.tabButton, buttonStyle]}>
          <Animated.View style={iconStyle}>
            <DockSvgIcon id={tab.id} color={isActive ? bg : muted} />
          </Animated.View>

          <Animated.View style={labelStyle}>
            <Text style={[styles.tabLabel, { color: bg }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
};

export const FloatingTabBar: React.FC<FloatingTabBarProps> = ({
  activeTab,
  onSelectTab,
  pagerProgress,
  visible = true,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const layout = useResponsiveLayout();

  // `.dock` (L984–985): entra com transform 420ms ease-q + opacity 280ms ease-std;
  // sai com transform 280ms ease-in + opacity 200ms ease-in. Nunca desmonta.
  const slide = useSharedValue(visible ? 1 : 0);
  const fade = useSharedValue(visible ? 1 : 0);

  // Pílula deslizante dos 4 destinos da cápsula (Dock 4+1 DS v6)
  const { handleMeasureTab, indicatorStyle } = useDockIndicator(
    CAPSULE_TABS,
    activeTab,
    pagerProgress,
    reduceMotion,
  );

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(slide);
      cancelAnimation(fade);
      slide.value = visible ? 1 : 0;
      fade.value = visible ? 1 : 0;
      return;
    }

    const slideCurve = visible ? MOTION_CURVES.q : MOTION_CURVES.in;
    const fadeCurve = visible ? MOTION_CURVES.std : MOTION_CURVES.in;

    slide.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 420 : 280,
      easing: Easing.bezier(slideCurve[0], slideCurve[1], slideCurve[2], slideCurve[3]),
    });
    fade.value = withTiming(visible ? 1 : 0, {
      duration: visible ? 280 : 200,
      easing: Easing.bezier(fadeCurve[0], fadeCurve[1], fadeCurve[2], fadeCurve[3]),
    });
  }, [visible, reduceMotion, slide, fade]);

  const dockStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      {
        translateY: interpolate(slide.value, [0, 1], [28, 0], Extrapolation.CLAMP),
      },
    ],
  }));

  const handleTabPress = (tab: DockTabType) => {
    if (tab !== activeTab) {
      hapticFeedback.selection();
    }
    onSelectTab(tab);
  };

  return (
    <Animated.View
      style={[
        styles.dockContainer,
        { paddingTop: 18, paddingBottom: (insets.bottom || 8) + 8 },
        dockStyle,
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <ScrollEdgeFade edge="bottom" size={64} maxOpacity={0.35} />

      <Animated.View style={styles.dockRow}>
        <VitoGlassSurface
          variant="dock"
          borderRadius={v5Radii.dock}
          accessibilityRole="tablist"
          style={[
            styles.dockPill,
            { maxWidth: layout.dockMaxWidth - 68, paddingHorizontal: layout.isCompact ? 5 : 7, gap: layout.isCompact ? 2 : 4 },
            getFloatingSurfaceShadow(isDark),
            Platform.OS === 'android'
              ? { elevation: isDark ? 4 : 3 }
              : {
                  shadowOffset: { width: 0, height: isDark ? 12 : 10 },
                  shadowOpacity: isDark ? 0.55 : 0.12,
                  shadowRadius: isDark ? 34 : 30,
                },
          ]}
        >
          {Platform.OS !== 'android' && activeTab !== 'chat' ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingIndicator,
                {
                  backgroundColor: colors.ink,
                  borderTopWidth: 1,
                  borderTopColor: colors.glassRimTop,
                },
                indicatorStyle,
              ]}
            />
          ) : null}
          {CAPSULE_TABS.map((tab) => (
            <DockTabButton
              key={tab.id}
              tab={tab}
              isActive={activeTab === tab.id}
              onPress={() => handleTabPress(tab.id)}
              onMeasure={handleMeasureTab}
              bg={colors.bg}
              ink={colors.ink}
              muted={colors.muted}
              reduceMotion={reduceMotion}
            />
          ))}
        </VitoGlassSurface>

        <Pressable
          onPress={() => handleTabPress('chat')}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === 'chat' }}
          accessibilityLabel="Chat com o Vito"
          style={({ pressed }) => [
            styles.chatFab,
            getFloatingSurfaceShadow(isDark),
            {
              backgroundColor: activeTab === 'chat' ? colors.ink : colors.surfaceContainerHigh,
              borderColor: activeTab === 'chat' ? colors.ink : colors.line,
              transform: [{ scale: pressed ? 0.92 : 1 }],
              elevation: isDark ? 5 : 4,
            },
          ]}
        >
          <MascotVectorRig
            size={36}
            animated={activeTab !== 'chat'}
            darkStage={activeTab === 'chat' ? !isDark : isDark}
          />
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
};
