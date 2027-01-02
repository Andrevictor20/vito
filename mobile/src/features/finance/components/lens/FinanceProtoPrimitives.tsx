import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { LinearGradient } from 'expo-linear-gradient';
import { VitoMascot } from '../../../../components/common/VitoMascot';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../../theme/motion';
import { tabularNumbers } from '../../../../theme/tokens';
import type { FinanceAccount } from '../../types/finance';
import { getCardVisualTheme } from '../../utils/bankBrands';
import { FinanceBankBadge } from '../shared/FinanceSemanticIcons';
import { fmtMoneyNum, formatPctWidth, getCardLast4 } from '../../utils/financeProtoFormat';

export interface FinanceSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  accessibilityLabel: string;
}

/**
 * FinanceSlider — port UI-thread da `.fin-range` do protótipo (height 48px, trilha M3 e thumb `colors.ink`).
 */
export const FinanceSlider: React.FC<FinanceSliderProps> = ({
  value,
  min,
  max,
  step = 50,
  onChange,
  accessibilityLabel,
}) => {
  const { colors } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const lastCommitted = useSharedValue(value);

  const clamped = Math.min(max, Math.max(min, value));
  const range = Math.max(1, max - min);
  const pct = (clamped - min) / range;

  const commitValue = (x: number) => {
    if (trackWidth <= 0) return;
    const rawRatio = Math.min(1, Math.max(0, x / trackWidth));
    const rawVal = min + rawRatio * range;
    const stepped = Math.round(rawVal / step) * step;
    const bounded = Math.min(max, Math.max(min, stepped));
    if (bounded !== clamped) {
      hapticFeedback.selection();
      onChange(bounded);
    }
  };

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-3, 3])
      .onStart((e) => {
        if (trackWidth <= 0) return;
        const ratio = Math.min(1, Math.max(0, e.x / trackWidth));
        const next = Math.min(max, Math.max(min, Math.round((min + ratio * range) / step) * step));
        lastCommitted.value = next;
        scheduleOnRN(onChange, next);
      })
      .onUpdate((e) => {
        if (trackWidth <= 0) return;
        const ratio = Math.min(1, Math.max(0, e.x / trackWidth));
        const next = Math.min(max, Math.max(min, Math.round((min + ratio * range) / step) * step));
        if (next === lastCommitted.value) return;
        lastCommitted.value = next;
        scheduleOnRN(onChange, next);
      });
    const tap = Gesture.Tap().onEnd((e, success) => {
      if (!success) return;
      scheduleOnRN(commitValue, e.x);
    });
    return Gesture.Race(pan, tap);
  }, [trackWidth, min, max, range, step, onChange, lastCommitted, clamped]);

  const thumbLeft = trackWidth > 0 ? Math.max(0, Math.min(trackWidth - 20, pct * (trackWidth - 20))) : 0;

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={styles.sliderTouch}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && w !== trackWidth) setTrackWidth(w);
        }}
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min, max, now: clamped }}
      >
        <View style={[styles.sliderTrack, { backgroundColor: colors.surfaceContainerHighest }]}>
          <View
            style={[
              styles.sliderFill,
              { width: `${Math.round(pct * 100)}%`, backgroundColor: colors.ink },
            ]}
          />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.sliderThumb,
            {
              backgroundColor: colors.ink,
              left: thumbLeft,
              borderColor: colors.bg,
            },
          ]}
        />
      </View>
    </GestureDetector>
  );
};

export const FinancePluggyBanner: React.FC<{
  syncText: string;
  isSyncing?: boolean;
  onSync: () => void;
}> = ({ syncText, isSyncing = false, onSync }) => {
  const { colors } = useTheme();
  const spin = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(spin);
    if (isSyncing) {
      spin.value = 0;
      spin.value = withRepeat(withTiming(360, { duration: 800, easing: Easing.linear }), -1, false);
    } else {
      spin.value = 0;
    }
  }, [isSyncing, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  return (
    <View style={[styles.finSrc, { borderTopColor: colors.hairline, borderBottomColor: colors.hairline }]}>
      <ProtoUiIcon name="verified-user" size={20} color={colors.acc} />
      <View style={styles.flexOne}>
        <Text style={[styles.finSrcTitle, { color: colors.ink }]}>Pluggy · Open Finance</Text>
        <Text style={[styles.finSrcSub, { color: colors.muted }]}>{`Só leitura · ${syncText}`}</Text>
      </View>
      <Pressable
        onPress={onSync}
        disabled={isSyncing}
        accessibilityRole="button"
        accessibilityLabel="Sincronizar agora via Pluggy"
        style={({ pressed }) => [
          styles.syncBtn,
          { backgroundColor: colors.surfaceContainer, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Animated.View style={spinStyle}>
          <ProtoUiIcon name="refresh" size={18} color={colors.ink} />
        </Animated.View>
        <Text style={[styles.syncBtnText, { color: colors.ink }]}>
          {isSyncing ? 'Sincronizando…' : 'Sincronizar'}
        </Text>
      </Pressable>
    </View>
  );
};

export const FinanceOriginNote: React.FC<{
  title?: string;
  text: string;
  tone?: 'neutral' | 'warn';
}> = ({
  title = 'Via Pluggy · Open Finance, somente leitura.',
  text,
  tone = 'neutral',
}) => {
  const { colors } = useTheme();
  return (
    <View style={[styles.originNote, { backgroundColor: colors.surfaceContainer }]}>
      <ProtoUiIcon
        name={tone === 'warn' ? 'warning-amber' : 'verified-user'}
        size={20}
        color={tone === 'warn' ? colors.fin : colors.acc}
      />
      <Text style={[styles.originText, { color: colors.muted }]}>
        <Text style={[styles.originBold, { color: colors.ink }]}>{title} </Text>
        {text}
      </Text>
    </View>
  );
};

export const FinanceSheetKV: React.FC<{
  label: string;
  value: string;
  valueColor?: string;
  isFirst?: boolean;
}> = ({ label, value, valueColor, isFirst = false }) => {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.kvRow,
        !isFirst && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
      ]}
    >
      <Text style={[styles.kvLabel, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.kvValue, tabularNumbers, { color: valueColor || colors.ink }]}>{value}</Text>
    </View>
  );
};

export const FinanceStatusPill: React.FC<{
  label: string;
  tone: 'green' | 'amber' | 'red' | 'neutral';
}> = ({ label, tone }) => {
  const { colors } = useTheme();
  const color =
    tone === 'green' ? colors.acc
    : tone === 'amber' ? colors.fin
    : tone === 'red' ? colors.red
    : colors.muted;
  return (
    <View style={styles.pillRow}>
      <View style={[styles.pillDot, { backgroundColor: color }]} />
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </View>
  );
};

export const PayCardVisual: React.FC<{
  card: FinanceAccount;
  isPrivacyHidden: boolean;
  onPress?: () => void;
}> = ({ card, isPrivacyHidden, onPress }) => {
  const bill = Math.abs(card.balance || 0);
  const limit = card.credit_limit ?? 0;
  const pct = limit > 0 ? Math.min(100, Math.round((bill / limit) * 100)) : 0;
  const last4 = getCardLast4(card);
  const closingText = card.closing_day ? `fecha dia ${card.closing_day}` : 'fatura aberta';
  const dueText = card.due_day ? `dia ${card.due_day}` : '—';
  const cardTheme = getCardVisualTheme(card.institution_name, card.name);
  const barColor = pct >= 100 ? '#ff5468' : pct >= 80 ? '#F5B04C' : cardTheme.barFillColor;

  const content = (
    <View style={[styles.payCard, { borderColor: cardTheme.borderColor }]}>
      <LinearGradient
        colors={cardTheme.bgColors}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={cardTheme.glowColors}
        start={{ x: 1, y: 0 }}
        end={{ x: 0.25, y: 0.85 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.pcTop}>
        <View style={styles.pcBrandRow}>
          <FinanceBankBadge institutionName={card.institution_name || cardTheme.bankName} size={30} rounded />
          <View style={styles.flexOne}>
            <Text style={styles.pcBank} numberOfLines={1}>
              {card.institution_name || cardTheme.bankName}
            </Text>
            <Text style={styles.pcSub} numberOfLines={1}>
              {`${card.name} · via Pluggy`}
            </Text>
          </View>
        </View>
        <VitoMascot size={36} state="idle" />
      </View>

      <View style={styles.pcChip}>
        <View style={styles.pcChipLine} />
      </View>

      <Text style={styles.pcLabel}>{`Fatura atual · ${closingText}`}</Text>
      <Text style={[styles.pcValue, tabularNumbers]} numberOfLines={1}>
        {fmtMoneyNum(bill, isPrivacyHidden)}
      </Text>

      <View style={[styles.pcPbar, { backgroundColor: cardTheme.barTrackColor }]}>
        <View style={[styles.pcPbarFill, { width: formatPctWidth(pct), backgroundColor: barColor }]} />
      </View>

      <View style={styles.pcFoot}>
        <Text style={[styles.pcFootNum, tabularNumbers]}>{`•••• ${last4}`}</Text>
        {limit > 0 ? (
          <Text style={[styles.pcFootText, tabularNumbers]}>
            <Text style={styles.pcFootBold}>{`${pct}%`}</Text> do limite
          </Text>
        ) : null}
        <Text style={[styles.pcFootText, tabularNumbers]}>
          vence <Text style={styles.pcFootBold}>{dueText}</Text>
        </Text>
      </View>
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${card.name}, final ${last4}. Fatura ${fmtMoneyNum(bill, isPrivacyHidden)}. Toque para ver detalhes.`}
    >
      {content}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  flexOne: { flex: 1, minWidth: 0 },
  sliderTouch: { height: 48, justifyContent: 'center', position: 'relative' },
  sliderTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  sliderFill: { height: 6, borderRadius: 999 },
  sliderThumb: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    top: 14,
  },
  finSrc: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  finSrcTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  finSrcSub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  syncBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  originNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 11,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  originText: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 13.5, lineHeight: 20, fontWeight: '500' },
  originBold: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 13,
    paddingHorizontal: 2,
  },
  kvLabel: { flex: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  kvValue: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600', textAlign: 'right' },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  payCard: {
    borderRadius: 20,
    padding: 18,
    backgroundColor: '#14161C',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    position: 'relative',
    overflow: 'hidden',
  },
  pcTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  pcBrandRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pcBank: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
  pcSub: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', color: 'rgba(255,255,255,0.78)', marginTop: 1 },
  pcChip: {
    width: 34,
    height: 25,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.55)',
    marginTop: 14,
    marginBottom: 10,
    justifyContent: 'center',
  },
  pcChipLine: { height: 1.4, backgroundColor: 'rgba(255,255,255,0.40)' },
  pcLabel: { fontFamily: 'Inter_500Medium', fontSize: 13, fontWeight: '500', color: 'rgba(255,255,255,0.78)' },
  pcValue: {
    fontFamily: 'Inter_500Medium',
    fontSize: 32,
    lineHeight: 37,
    fontWeight: '500',
    letterSpacing: -0.6,
    color: '#FFFFFF',
    marginTop: 2,
  },
  pcPbar: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.20)',
    overflow: 'hidden',
    marginTop: 10,
  },
  pcPbarFill: { height: 6, borderRadius: 999 },
  pcFoot: { flexDirection: 'row', alignItems: 'baseline', gap: 14, flexWrap: 'wrap', marginTop: 12 },
  pcFootNum: { fontFamily: 'Inter_500Medium', fontSize: 13, color: 'rgba(255,255,255,0.82)', letterSpacing: 1.1 },
  pcFootText: { fontFamily: 'Inter_500Medium', fontSize: 13, color: 'rgba(255,255,255,0.82)' },
  pcFootBold: { fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: '#FFFFFF' },
});
