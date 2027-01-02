import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../../theme/motion';
import { tabularNumbers, v5Radii } from '../../../../theme/tokens';
import type { UpcomingDueItem, VitoProactiveAlert } from '../../utils/financeInsightsEngine';
import { fmtMoneyNum } from '../../utils/financeProtoFormat';

export interface FinanceVitoAlertsStripProps {
  alerts: VitoProactiveAlert[];
  upcomingItems: UpcomingDueItem[];
  isPrivacyHidden: boolean;
  onAlertAction: (alert: VitoProactiveAlert) => void;
  onDismissAlert: (id: string) => void;
  onPressUpcoming?: (item: UpcomingDueItem) => void;
}

/**
 * FinanceVitoAlertsStrip — faixa horizontal "O Vito reparou" (alertas proativos
 * com ação direta e botão dispensar) + cards compactos de próximos vencimentos.
 */
export const FinanceVitoAlertsStrip: React.FC<FinanceVitoAlertsStripProps> = ({
  alerts,
  upcomingItems,
  isPrivacyHidden,
  onAlertAction,
  onDismissAlert,
  onPressUpcoming,
}) => {
  const { colors } = useTheme();

  if (alerts.length === 0 && upcomingItems.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {alerts.length > 0 ? (
        <View style={styles.group}>
          <Text style={[styles.sectionLabel, { color: colors.muted }]}>O Vito reparou</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {alerts.map((alert) => {
              const dotColor =
                alert.kind === 'stale_bank'
                  ? colors.fin
                  : alert.kind === 'price_increase' || alert.kind === 'invoice_anomaly'
                    ? colors.red
                    : colors.blue;
              return (
                <View
                  key={alert.id}
                  style={[styles.pill, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline }]}
                >
                  <Pressable
                    onPress={() => {
                      hapticFeedback.selection();
                      onAlertAction(alert);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${alert.text}. ${alert.actionLabel}`}
                    style={({ pressed }) => [styles.pillMain, { opacity: pressed ? 0.72 : 1 }]}
                  >
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                    <Text style={[styles.pillText, { color: colors.ink }]} numberOfLines={1}>
                      {alert.text}
                    </Text>
                    <Text style={[styles.pillAction, { color: colors.acc }]}>{`${alert.actionLabel} ›`}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticFeedback.light();
                      onDismissAlert(alert.id);
                    }}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel={`Dispensar aviso ${alert.text}`}
                    style={({ pressed }) => [
                      styles.pillClose,
                      { borderLeftColor: colors.hairline, opacity: pressed ? 0.55 : 1 },
                    ]}
                  >
                    <ProtoUiIcon name="close" size={14} color={colors.muted} />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {upcomingItems.length > 0 ? (
        <View style={styles.group}>
          <Text style={[styles.sectionLabel, { color: colors.muted }]}>Próximos vencimentos</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.hScroll}
          >
            {upcomingItems.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  hapticFeedback.selection();
                  onPressUpcoming?.(item);
                }}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dueCard,
                  {
                    backgroundColor: colors.surfaceContainer,
                    borderColor: colors.hairline,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text style={[styles.dueMeta, { color: colors.muted }]} numberOfLines={1}>
                  {`${item.day} ${item.monthShort} · ${item.name}`}
                </Text>
                <Text style={[styles.dueValue, tabularNumbers, { color: colors.ink }]} numberOfLines={1}>
                  {fmtMoneyNum(item.amount, isPrivacyHidden)}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  group: { gap: 8 },
  sectionLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  hScroll: { gap: 8, paddingHorizontal: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: v5Radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 42,
    overflow: 'hidden',
  },
  pillMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 12,
    paddingRight: 10,
    minHeight: 42,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    fontWeight: '500',
    maxWidth: 210,
  },
  pillAction: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12.5,
    fontWeight: '600',
  },
  pillClose: {
    width: 36,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  dueCard: {
    minWidth: 134,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 3,
  },
  dueMeta: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
  },
  dueValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    fontWeight: '600',
  },
});
