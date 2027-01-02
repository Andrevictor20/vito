import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DeviceEventEmitter,
  Image,
  type LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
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
import { useAuth } from '../../context/AuthContext';
import { useMascotSkin } from '../../context/MascotSkinContext';
import { useTheme } from '../../context/ThemeContext';
import { api } from '../../services/api';
import {
  loadProfileAvatarOverride,
  resolveEffectiveAvatarUrl,
} from '../../features/profile/services/profileAvatarStorage';
import { MOTION_CURVES, PRESS_SCALE, hapticFeedback, springs } from '../../theme/motion';
import { getSoftShadow } from '../../theme/surfaces';
import { useReduceMotion } from '../../theme/vitoMotion';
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

const DockSvgIcon: React.FC<{ id: DockTabType; color: string; size: number }> = ({ id, color, size }) => {
  switch (id) {
    case 'calendar':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5zM3 10h18M8 3v4M16 3v4" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'finance':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v10a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2z" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={16.5} cy={14} r={1.3} fill={color} />
        </Svg>
      );
    case 'triggers':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M3 3v5h5" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M12 7v5l4 2" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'profile':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={2} />
          <Path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" stroke={color} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    default:
      return null;
  }
};

const DOCK_SPRING = springs.dockPill;
const ICON_SPRING = { damping: 24, stiffness: 460, mass: 1, energyThreshold: 6e-9 };
const DOCK_PRESS_EASING = Easing.bezier(MOTION_CURVES.std[0], MOTION_CURVES.std[1], MOTION_CURVES.std[2], MOTION_CURVES.std[3]);

const DockTabButton: React.FC<{
  tab: (typeof DOCK_TABS)[number];
  isActive: boolean;
  onSelect: (tab: DockTabType) => void;
  tabHeight: number;
  iconSize: number;
  labelFontSize: number;
  bg: string;
  muted: string;
  line: string;
  avatarUrl?: string | null;
  onAvatarError?: () => void;
  reduceMotion: boolean;
}> = React.memo(({ tab, isActive, onSelect, tabHeight, iconSize, labelFontSize, bg, muted, line, avatarUrl, onAvatarError, reduceMotion }) => {
  const expand = useSharedValue(isActive ? 1 : 0);
  const iconScale = useSharedValue(1);
  const iconTranslateY = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const prevActive = useRef(isActive);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(expand);
      cancelAnimation(iconScale);
      cancelAnimation(iconTranslateY);
      expand.value = isActive ? 1 : 0;
      iconScale.value = 1;
      iconTranslateY.value = 0;
      prevActive.current = isActive;
      return;
    }

    cancelAnimation(expand);
    expand.value = withSpring(isActive ? 1 : 0, DOCK_SPRING);

    if (isActive && !prevActive.current) {
      cancelAnimation(iconScale);
      cancelAnimation(iconTranslateY);
      iconScale.value = withSequence(
        withTiming(0.9, { duration: 65, easing: Easing.out(Easing.quad) }),
        withSpring(1, ICON_SPRING),
      );
      iconTranslateY.value = withSequence(
        withTiming(-2, { duration: 75, easing: Easing.out(Easing.quad) }),
        withSpring(0, ICON_SPRING),
      );
    }
    prevActive.current = isActive;
  }, [isActive, reduceMotion, expand, iconScale, iconTranslateY]);

  const outerFlexStyle = useAnimatedStyle(() => ({
    flexGrow: interpolate(expand.value, [0, 1], [1, 2.2], Extrapolation.CLAMP),
  }));

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: iconTranslateY.value }, { scale: iconScale.value }],
  }));

  const labelStyle = useAnimatedStyle(() => ({
    maxWidth: interpolate(expand.value, [0, 1], [0, 88], Extrapolation.CLAMP),
    marginLeft: interpolate(expand.value, [0, 1], [0, 7], Extrapolation.CLAMP),
    opacity: interpolate(expand.value, [0, 0.25, 1], [0, 0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(expand.value, [0, 1], [-4, 0], Extrapolation.CLAMP) },
    ],
    overflow: 'hidden',
  }));

  const renderIcon = (color: string) =>
    tab.id === 'profile' && avatarUrl ? (
      <Image
        source={{ uri: avatarUrl }}
        onError={onAvatarError}
        style={{
          width: iconSize,
          height: iconSize,
          borderRadius: iconSize / 2,
          borderWidth: isActive ? 1.5 : StyleSheet.hairlineWidth,
          borderColor: isActive ? bg : line,
        }}
      />
    ) : (
      <DockSvgIcon id={tab.id} color={color} size={iconSize} />
    );

  return (
    <Animated.View style={[styles.tabOuter, outerFlexStyle]}>
      <Pressable
        onPress={() => onSelect(tab.id)}
        onPressIn={() => {
          if (reduceMotion) return;
          cancelAnimation(pressScale);
          pressScale.value = withTiming(PRESS_SCALE, { duration: 70, easing: DOCK_PRESS_EASING });
        }}
        onPressOut={() => {
          if (reduceMotion) return;
          cancelAnimation(pressScale);
          pressScale.value = withSpring(1, ICON_SPRING);
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        accessibilityLabel={tab.accessibilityLabel}
        style={styles.tabPressable}
      >
        <Animated.View style={[styles.tabButton, { height: tabHeight }, pressStyle]}>
          <Animated.View style={[{ flexShrink: 0, minWidth: iconSize, alignItems: 'center' }, iconStyle]}>
            {renderIcon(isActive ? bg : muted)}
          </Animated.View>
          <Animated.View style={labelStyle}>
            <Text style={[styles.tabLabel, { color: bg, fontSize: labelFontSize }]} numberOfLines={1}>{tab.label}</Text>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

export const FloatingTabBar: React.FC<FloatingTabBarProps> = ({
  activeTab,
  onSelectTab,
  pagerProgress,
  visible = true,
}) => {
  const { colors, isDark } = useTheme();
  const { skin } = useMascotSkin();
  const { user } = useAuth();
  const reduceMotion = useReduceMotion();
  const insets = useSafeAreaInsets();
  const layout = useResponsiveLayout();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  const isCompact = layout.isCompact;
  const dockH = isCompact ? 60 : 64;
  const tabH = isCompact ? 48 : 52;
  const iconSize = isCompact ? 20 : 24;
  const labelFontSize = isCompact ? 13 : 14;
  const fabCollapsedW = isCompact ? 60 : 64;
  const fabExpandedW = isCompact ? 104 : 112;
  const mascotSize = isCompact ? 37 : 40;
  const isChatActive = activeTab === 'chat';

  const userWithAvatar = user as (typeof user & { avatar_url?: string | null; picture?: string | null }) | null;
  const googleAvatar = userWithAvatar?.avatar_url ?? userWithAvatar?.picture ?? null;
  const syncAvatar = useCallback(async () => {
    const override = await loadProfileAvatarOverride(user?.id);
    const resolved = resolveEffectiveAvatarUrl(
      googleAvatar,
      override.customUri,
      override.hideGoogle,
      api.getBaseUrl()
    );
    setAvatarError(false);
    setAvatarUrl(resolved);
  }, [googleAvatar, user?.id]);

  useEffect(() => {
    void syncAvatar();
    const sub = DeviceEventEmitter.addListener('vito:avatar-updated', () => void syncAvatar());
    return () => sub.remove();
  }, [syncAvatar]);

  const slide = useSharedValue(visible ? 1 : 0);
  const fade = useSharedValue(visible ? 1 : 0);
  const chatExpand = useSharedValue(isChatActive ? 1 : 0);
  const chatPressScale = useSharedValue(1);
  const chatMascotScale = useSharedValue(1);
  const prevChatActiveRef = useRef(isChatActive);

  const { handleMeasurePill, indicatorStyle } = useDockIndicator(CAPSULE_TABS, activeTab, pagerProgress, reduceMotion);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(chatExpand);
      cancelAnimation(chatMascotScale);
      chatExpand.value = isChatActive ? 1 : 0;
      chatMascotScale.value = 1;
      prevChatActiveRef.current = isChatActive;
      return;
    }
    cancelAnimation(chatExpand);
    chatExpand.value = withSpring(isChatActive ? 1 : 0, DOCK_SPRING);
    if (isChatActive && !prevChatActiveRef.current) {
      cancelAnimation(chatMascotScale);
      chatMascotScale.value = withSequence(
        withTiming(0.9, { duration: 70, easing: Easing.out(Easing.quad) }),
        withSpring(1, ICON_SPRING),
      );
    }
    prevChatActiveRef.current = isChatActive;
  }, [isChatActive, reduceMotion, chatExpand, chatMascotScale]);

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

  const chatFabAnimStyle = useAnimatedStyle(() => ({
    width: interpolate(chatExpand.value, [0, 1], [fabCollapsedW, fabExpandedW], Extrapolation.CLAMP),
    transform: [{ scale: chatPressScale.value }],
  }));

  const chatMascotStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(chatExpand.value, [0, 1], [1, 0.875], Extrapolation.CLAMP) * chatMascotScale.value },
    ],
  }));

  const chatLabelStyle = useAnimatedStyle(() => ({
    maxWidth: interpolate(chatExpand.value, [0, 1], [0, 64], Extrapolation.CLAMP),
    marginLeft: interpolate(chatExpand.value, [0, 1], [0, 7], Extrapolation.CLAMP),
    opacity: interpolate(chatExpand.value, [0, 0.25, 1], [0, 0, 1], Extrapolation.CLAMP),
    transform: [
      { translateX: interpolate(chatExpand.value, [0, 1], [-4, 0], Extrapolation.CLAMP) },
    ],
    overflow: 'hidden',
  }));

  const handlePillLayout = useCallback(
    (e: LayoutChangeEvent) => {
      handleMeasurePill(e.nativeEvent.layout.width);
    },
    [handleMeasurePill],
  );

  const handleAvatarError = useCallback(() => setAvatarError(true), []);

  const handleTabPress = useCallback((tab: DockTabType) => {
    if (tab !== activeTab) {
      hapticFeedback.selection();
    }
    onSelectTab(tab);
  }, [activeTab, onSelectTab]);

  const stdEase = Easing.bezier(MOTION_CURVES.std[0], MOTION_CURVES.std[1], MOTION_CURVES.std[2], MOTION_CURVES.std[3]);
  const dockSurfaceBg =
    colors.glassTintDock ?? (isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(244, 244, 245, 0.94)');

  return (
    <Animated.View
      style={[
        styles.dockContainer,
        {
          paddingHorizontal: isCompact ? 12 : 16,
          paddingTop: 18,
          paddingBottom: Math.max(insets.bottom, 8) + 6,
        },
        dockStyle,
      ]}
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    >
      <View
        style={[
          styles.dockRow,
          {
            gap: isCompact ? 8 : 10,
            maxWidth: layout.isTablet ? 480 : undefined,
          },
        ]}
      >
        <View
          onLayout={handlePillLayout}
          accessibilityRole="tablist"
          style={[
            styles.dockPill,
            getSoftShadow(isDark, 'floating'),
            {
              height: dockH,
              backgroundColor: dockSurfaceBg,
              borderColor: colors.hairline,
            },
          ]}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.slidingIndicator,
              getSoftShadow(isDark, 'pill'),
              {
                height: tabH,
                backgroundColor: colors.ink,
              },
              indicatorStyle,
            ]}
          />
          {CAPSULE_TABS.map((tab) => (
            <DockTabButton
              key={tab.id}
              tab={tab}
              isActive={activeTab === tab.id}
              onSelect={handleTabPress}
              tabHeight={tabH}
              iconSize={iconSize}
              labelFontSize={labelFontSize}
              bg={colors.onPrimary}
              muted={colors.muted}
              line={colors.line}
              avatarUrl={tab.id === 'profile' && !avatarError ? avatarUrl : null}
              onAvatarError={tab.id === 'profile' ? handleAvatarError : undefined}
              reduceMotion={reduceMotion}
            />
          ))}
        </View>

        <Pressable
          onPress={() => handleTabPress('chat')}
          onPressIn={() => {
            if (reduceMotion) return;
            cancelAnimation(chatPressScale);
            chatPressScale.value = withTiming(0.94, { duration: 85, easing: DOCK_PRESS_EASING });
          }}
          onPressOut={() => {
            if (reduceMotion) return;
            cancelAnimation(chatPressScale);
            chatPressScale.value = withSpring(1, ICON_SPRING);
          }}
          accessibilityRole="tab"
          accessibilityState={{ selected: isChatActive }}
          accessibilityLabel="Chat com o Vito"
        >
          <Animated.View
            style={[
              styles.chatFab,
              getSoftShadow(isDark, 'floating'),
              {
                height: dockH,
                backgroundColor: dockSurfaceBg,
                borderColor: colors.hairline,
              },
              chatFabAnimStyle,
            ]}
          >
            <Animated.View style={chatMascotStyle}>
              <MascotVectorRig
                size={mascotSize}
                skin={skin}
                animated={!isChatActive}
              />
            </Animated.View>
            <Animated.View style={chatLabelStyle}>
              <Text
                style={[
                  styles.tabLabel,
                  { color: colors.ink, fontFamily: 'Outfit_600SemiBold', fontSize: 14 },
                ]}
                numberOfLines={1}
              >
                Vito
              </Text>
            </Animated.View>
          </Animated.View>
        </Pressable>
      </View>
    </Animated.View>
  );
};
