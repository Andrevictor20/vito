import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { tokens } from '../../theme/tokens';
import { PressableScale, useReduceMotion } from '../../theme/vitoMotion';
import { useTheme } from '../../context/ThemeContext';
import { getSoftShadow } from '../../theme/surfaces';
import { useResponsiveLayout } from '../../utils/device/responsiveLayout';

export type HeaderRoundButtonVariant = 'default' | 'primary';

export interface HeaderRoundButtonProps {
  icon: string;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: HeaderRoundButtonVariant;
  size?: number;
  testID?: string;
  disabled?: boolean;
  badgeCount?: number;
  grouped?: boolean;
}

/**
 * Botão de ícone do header: variante `default` é flat (40×40, sem fundo nem borda).
 */
export const HeaderRoundButton: React.FC<HeaderRoundButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  variant = 'default',
  size = 20,
  testID,
  disabled = false,
  badgeCount = 0,
  grouped = false,
}) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const ringAnim = useSharedValue(0);
  const isPri = variant === 'primary';

  useEffect(() => {
    cancelAnimation(ringAnim);
    ringAnim.value = 0;
    if (badgeCount <= 0 || reduceMotion) {
      return;
    }
    ringAnim.value = withRepeat(
      withSequence(
        withTiming(1, {
          duration: 1680,
          easing: Easing.out(Easing.ease),
        }),
        withDelay(720, withTiming(0, { duration: 0 })),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(ringAnim);
  }, [badgeCount, reduceMotion, ringAnim]);

  const ringAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ringAnim.value, [0, 0.7, 1], [0.55, 0, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(ringAnim.value, [0, 1], [1, 2.1], Extrapolation.CLAMP) },
    ],
  }));

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      hitSlop={tokens.hitSlop.sm}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      testID={testID}
      style={[
        controlStyles.roundBtn,
        grouped ? controlStyles.roundBtnGrouped : null,
        isPri
          ? {
              backgroundColor: colors.ink,
              borderWidth: grouped ? 0 : StyleSheet.hairlineWidth,
              borderColor: colors.ink,
              ...getSoftShadow(isDark, 'pill'),
            }
          : null,
        disabled && controlStyles.btnDisabled,
      ]}
    >
      <ProtoUiIcon name={icon} size={size} color={isPri ? colors.bg : colors.ink} />
      {badgeCount > 0 && (
        <>
          {!reduceMotion && (
            <Animated.View
              pointerEvents="none"
              style={[
                controlStyles.bellBadgeRing,
                { backgroundColor: colors.red },
                ringAnimatedStyle,
              ]}
            />
          )}
          <View
            style={[
              controlStyles.bellBadge,
              { backgroundColor: colors.red, borderColor: colors.bg },
            ]}
          />
        </>
      )}
    </PressableScale>
  );
};

export interface HeaderIconButtonProps {
  icon: string;
  onPress: () => void;
  accessibilityLabel: string;
  size?: number;
}

export const HeaderIconButton: React.FC<HeaderIconButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 20,
}) => (
  <HeaderRoundButton
    icon={icon}
    onPress={onPress}
    accessibilityLabel={accessibilityLabel}
    size={size}
    variant="default"
  />
);

export interface HeaderPillProps {
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: 'solid' | 'ghost';
  icon?: string;
}

export const HeaderPill: React.FC<HeaderPillProps> = ({
  label,
  onPress,
  accessibilityLabel,
  variant = 'solid',
  icon,
}) => {
  const { colors, isDark } = useTheme();
  const ghost = variant === 'ghost';
  const pillInner = (
    <>
      {icon ? (
        <ProtoUiIcon name={icon} size={16} color={ghost ? colors.ink : colors.bg} />
      ) : null}
      <Text
        style={[controlStyles.pillText, { color: ghost ? colors.ink : colors.bg }]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </>
  );

  return (
    <PressableScale
      style={ghost ? undefined : [controlStyles.pill, { backgroundColor: colors.ink }]}
      onPress={onPress}
      hitSlop={tokens.hitSlop.md}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
    >
      {ghost ? (
        <View
          style={[
            controlStyles.pill,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: colors.line,
            },
          ]}
        >
          {pillInner}
        </View>
      ) : (
        pillInner
      )}
    </PressableScale>
  );
};

export interface SubScreenHeaderProps {
  title: string;
  subtitle?: string;
  onPressBack: () => void;
  rightAction?: React.ReactNode;
  showDivider?: boolean;
}

/**
 * Header fixo translúcido (.sbar) para sub-telas v5 (Booking, Perfil, Notificações, etc.).
 * Quando `!showDivider`, mantém o topo contínuo com o fundo sem faixa retangular.
 */
export const SubScreenHeader: React.FC<SubScreenHeaderProps> = ({
  title,
  subtitle,
  onPressBack,
  rightAction,
  showDivider = false,
}) => {
  const { colors, isDark } = useTheme();
  const layout = useResponsiveLayout();
  const responsiveRow = {
    paddingHorizontal: layout.gutter,
    width: '100%' as const,
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center' as const,
  };
  const headerContent = (
    <>
      <HeaderRoundButton
        icon="arrow-back"
        onPress={onPressBack}
        accessibilityLabel="Voltar"
        size={20}
      />
      <View style={controlStyles.sbarTitleCol}>
        <Text
          style={[
            controlStyles.sbarTitle,
            layout.isCompact && { fontFamily: 'Inter_400Regular', fontSize: 22, lineHeight: 26 },
            { color: colors.ink },
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text style={[controlStyles.subtitle, { color: colors.muted }]} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {rightAction ? <View style={controlStyles.acts}>{rightAction}</View> : null}
    </>
  );

  if (!showDivider) {
    return (
      <View accessibilityRole="header" style={[controlStyles.sbarWrapper, responsiveRow]}>
        {headerContent}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="header"
      style={[
        controlStyles.sbarWrapper,
        responsiveRow,
        {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.line,
        },
      ]}
    >
      {headerContent}
    </View>
  );
};

const controlStyles = StyleSheet.create({
  sbarWrapper: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 4,
  },
  sbarTitleCol: { flex: 1, minWidth: 0 },
  sbarTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 26,
    lineHeight: 30,
    letterSpacing: -0.78,
    fontWeight: '500',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 19,
    marginTop: 4,
    fontWeight: '400',
  },
  acts: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  roundBtnGrouped: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  bellBadgeRing: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
  bellBadge: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 2,
  },
  btnDisabled: { opacity: 0.4 },
  roundBtnInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    height: 42,
    paddingHorizontal: 16,
    gap: 6,
    flexShrink: 0,
  },
  pillText: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
});
