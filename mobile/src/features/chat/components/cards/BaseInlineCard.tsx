import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { PressableScale } from '../../../../theme/vitoMotion';

export interface InlineCardAction {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}

export interface BaseInlineCardProps {
  icon: React.ReactNode;
  chipBg: string;
  eyebrow?: string;
  eyebrowColor?: string;
  title: string;
  titleLines?: number;
  subtitle: string;
  metaPills?: string[];
  leadingControl?: React.ReactNode;
  dimmed?: boolean;
  secondaryAction?: InlineCardAction;
  primaryAction?: InlineCardAction;
  hideActions?: boolean;
}

/** Shell compartilhado pelos cards inline de ação no chat (v5 polido com hairline, status e rodapé integrado). */
export const BaseInlineCard: React.FC<BaseInlineCardProps> = ({
  icon,
  chipBg,
  eyebrow,
  eyebrowColor,
  title,
  titleLines = 2,
  subtitle,
  metaPills,
  leadingControl,
  dimmed = false,
  secondaryAction,
  primaryAction,
  hideActions = false,
}) => {
  const { colors } = useTheme();
  const hasActions = !hideActions && (secondaryAction || primaryAction);

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surf, borderColor: colors.hairline || colors.line },
          dimmed && { opacity: 0.55 },
        ]}
      >
        {!!eyebrow && (
          <View style={styles.eyebrowRow}>
            <View style={[styles.eyebrowDot, { backgroundColor: eyebrowColor || colors.accents?.emerald || colors.ink }]} />
            <Text style={[styles.eyebrowText, { color: eyebrowColor || colors.muted }]} numberOfLines={1}>
              {eyebrow}
            </Text>
          </View>
        )}

        <View style={styles.bodyRow}>
          {leadingControl || <View style={[styles.chip, { backgroundColor: chipBg }]}>{icon}</View>}
          <View style={styles.titleCol}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={titleLines}>
              {title}
            </Text>
            {!!subtitle && (
              <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={2}>
                {subtitle}
              </Text>
            )}
            {metaPills && metaPills.length > 0 && (
              <View style={styles.pillsRow}>
                {metaPills.map((pill, idx) => (
                  <View
                    key={`${pill}-${idx}`}
                    style={[
                      styles.pill,
                      { backgroundColor: colors.bg, borderColor: colors.hairline || colors.line },
                    ]}
                  >
                    <Text style={[styles.pillText, { color: colors.muted }]} numberOfLines={1}>
                      {pill}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>

        {hasActions && (
          <View style={[styles.actionsRow, { borderTopColor: colors.hairline || colors.line }]}>
            {secondaryAction && (
              <PressableScale
                style={[
                  styles.btnOutline,
                  { backgroundColor: colors.bg, borderColor: colors.hairline || colors.line },
                ]}
                onPress={secondaryAction.onPress}
                accessibilityRole="button"
                accessibilityLabel={secondaryAction.accessibilityLabel}
              >
                <Text style={[styles.btnOutlineText, { color: colors.ink }]}>
                  {secondaryAction.label}
                </Text>
              </PressableScale>
            )}
            {primaryAction && (
              <PressableScale
                style={[styles.btnFill, { backgroundColor: colors.ink }]}
                onPress={primaryAction.onPress}
                accessibilityRole="button"
                accessibilityLabel={primaryAction.accessibilityLabel}
              >
                <Text style={[styles.btnFillText, { color: colors.bg }]}>
                  {primaryAction.label}
                </Text>
              </PressableScale>
            )}
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 8,
    width: '100%',
  },
  card: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 2,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrowText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 10.5,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  bodyRow: {
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chip: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  title: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14.5,
    fontWeight: '500',
    lineHeight: 19,
  },
  subtitle: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    lineHeight: 17,
    marginTop: 2,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  btnOutline: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnOutlineText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  btnFill: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFillText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
});
