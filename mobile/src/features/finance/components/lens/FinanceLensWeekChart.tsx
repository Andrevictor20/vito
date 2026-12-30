import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../../../../context/ThemeContext';
import { hapticFeedback } from '../../../../theme/motion';
import { tabularNumbers } from '../../../../theme/tokens';
import { useReduceMotion } from '../../../../theme/useReduceMotion';
import type { FinanceTransaction } from '../../types/finance';
import { formatBRL } from '../../utils/financeHelpers';

const DAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DAY_FULL = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export interface WeekSpendDay {
  dateKey: string;
  short: string;
  full: string;
  amount: number;
  endBalance: number;
}

type WeekSpendBase = Omit<WeekSpendDay, 'endBalance'>;

type TxWithFallbackDate = FinanceTransaction & {
  date?: string;
  posted_at?: string;
  type?: string;
};

interface WeekSpendResult {
  days: WeekSpendBase[];
  isFallback: boolean;
}

function parseTxDate(tx: TxWithFallbackDate): Date | null {
  const raw = tx.occurred_at || tx.posted_at || tx.date;
  if (!raw) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
  const parsed = dateOnly ? new Date(`${raw}T12:00:00`) : new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildWeekSpend(transactions: FinanceTransaction[]): WeekSpendResult {
  const byDay = new Map<string, { amount: number; date: Date }>();
  for (const rawTx of transactions) {
    const tx = rawTx as TxWithFallbackDate;
    if (tx.exclude_from_totals || tx.is_internal_transfer) continue;
    const isDebit =
      tx.transaction_type === 'DEBIT' ||
      tx.type === 'DEBIT' ||
      tx.amount < 0;
    if (!isDebit) continue;
    const when = parseTxDate(tx);
    if (!when) continue;
    const amt = Math.abs(Number(tx.amount) || 0);
    if (amt <= 0) continue;
    const y = when.getFullYear();
    const m = String(when.getMonth() + 1).padStart(2, '0');
    const d = String(when.getDate()).padStart(2, '0');
    const key = `${y}-${m}-${d}`;
    const prev = byDay.get(key);
    if (prev) {
      prev.amount += amt;
    } else {
      byDay.set(key, { amount: amt, date: new Date(y, when.getMonth(), when.getDate()) });
    }
  }

  const today = new Date();
  const rollingDays: WeekSpendBase[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const key = `${y}-${m}-${d}`;
    const dow = date.getDay();
    rollingDays.push({
      dateKey: key,
      short: DAY_SHORT[dow],
      full: DAY_FULL[dow],
      amount: byDay.get(key)?.amount || 0,
    });
  }

  const rollingTotal = rollingDays.reduce((sum, day) => sum + day.amount, 0);
  if (rollingTotal > 0 || byDay.size === 0) {
    return { days: rollingDays, isFallback: false };
  }

  const sortedActive = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([key, entry]) => {
      const dow = entry.date.getDay();
      return {
        dateKey: key,
        short: DAY_SHORT[dow],
        full: `${DAY_FULL[dow]} (${entry.date.getDate()}/${entry.date.getMonth() + 1})`,
        amount: entry.amount,
      };
    });

  return { days: sortedActive, isFallback: true };
}

const SPRING_CONFIG = { damping: 18, stiffness: 180, mass: 0.9 };

function resolveBarColor(
  amount: number,
  avgActive: number,
  maxActive: number,
  hasVariation: boolean,
  colors: {
    surfaceContainerHighest: string;
    acc: string;
    fin: string;
    red: string;
  },
): string {
  if (amount <= 0) return colors.surfaceContainerHighest;
  if (hasVariation && (amount === maxActive || amount > avgActive * 1.25)) {
    return colors.red;
  }
  if (amount < avgActive * 0.85) return colors.acc;
  if (amount <= avgActive * 1.25) return colors.fin;
  return colors.red;
}

const AnimatedSpendBar: React.FC<{
  targetHeight: number;
  index: number;
  color: string;
  selected: boolean;
  dimmed: boolean;
  reduceMotion: boolean;
}> = ({ targetHeight, index, color, selected, dimmed, reduceMotion }) => {
  const height = useSharedValue(reduceMotion ? targetHeight : 0);

  useEffect(() => {
    if (reduceMotion) {
      height.value = targetHeight;
      return;
    }
    height.value = withDelay(index * 45, withSpring(targetHeight, SPRING_CONFIG));
  }, [height, index, reduceMotion, targetHeight]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: Math.max(0, height.value),
    transform: [{ scaleY: selected ? 1.05 : 1 }],
  }));

  return (
    <View style={styles.barSlot}>
      <Animated.View
        style={[
          styles.bar,
          animatedStyle,
          {
            backgroundColor: color,
            opacity: dimmed ? 0.32 : 1,
          },
        ]}
      />
    </View>
  );
};

export const FinanceLensWeekScrubChart: React.FC<{
  transactions: FinanceTransaction[];
  isPrivacyHidden: boolean;
  freeBalance?: number;
  onSelectDay?: (day: WeekSpendDay | null) => void;
}> = ({ transactions, isPrivacyHidden, freeBalance = 0, onSelectDay }) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const { days: rawDays, isFallback } = useMemo(() => buildWeekSpend(transactions), [transactions]);
  const days = useMemo<WeekSpendDay[]>(() => {
    const out: WeekSpendDay[] = new Array(rawDays.length);
    let running = freeBalance;
    for (let i = rawDays.length - 1; i >= 0; i -= 1) {
      out[i] = { ...rawDays[i], endBalance: isFallback ? 0 : running };
      running += rawDays[i].amount;
    }
    return out;
  }, [rawDays, freeBalance, isFallback]);
  const barCount = Math.max(1, days.length);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [barWidth, setBarWidth] = useState(0);
  const lastScrubIdx = useSharedValue(-1);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!onSelectDay) return;
    onSelectDay(selectedIdx >= 0 && selectedIdx < days.length ? days[selectedIdx] : null);
  }, [selectedIdx, days, onSelectDay]);

  const commitIdx = useCallback((idx: number) => {
    if (resetTimer.current) {
      clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
    setSelectedIdx((prev) => {
      if (prev === idx) return prev;
      hapticFeedback.selection();
      return idx;
    });
  }, []);

  const scheduleReset = useCallback(() => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => {
      resetTimer.current = null;
      setSelectedIdx(-1);
    }, 1200);
  }, []);

  const scrubGesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .failOffsetY([-14, 14])
      .onStart((e) => {
        if (barWidth <= 0) return;
        const idx = Math.max(0, Math.min(barCount - 1, Math.floor((e.x / barWidth) * barCount)));
        lastScrubIdx.value = idx;
        scheduleOnRN(commitIdx, idx);
      })
      .onUpdate((e) => {
        if (barWidth <= 0) return;
        const idx = Math.max(0, Math.min(barCount - 1, Math.floor((e.x / barWidth) * barCount)));
        if (idx === lastScrubIdx.value) return;
        lastScrubIdx.value = idx;
        scheduleOnRN(commitIdx, idx);
      })
      .onFinalize(() => {
        lastScrubIdx.value = -1;
        scheduleOnRN(scheduleReset);
      });
    const tap = Gesture.Tap()
      .maxDuration(260)
      .onEnd((e, success) => {
        if (!success || barWidth <= 0) return;
        const idx = Math.max(0, Math.min(barCount - 1, Math.floor((e.x / barWidth) * barCount)));
        scheduleOnRN(commitIdx, idx);
        scheduleOnRN(scheduleReset);
      });
    return Gesture.Race(pan, tap);
  }, [barCount, barWidth, commitIdx, lastScrubIdx, scheduleReset]);

  const selected = selectedIdx >= 0 && selectedIdx < days.length ? days[selectedIdx] : null;
  const weekTotal = days.reduce((sum, d) => sum + d.amount, 0);
  const activeAmounts = days.map((d) => d.amount).filter((v) => v > 0);
  const maxActive = activeAmounts.length > 0 ? Math.max(...activeAmounts) : 0;
  const minActive = activeAmounts.length > 0 ? Math.min(...activeAmounts) : 0;
  const avgActive =
    activeAmounts.length > 0
      ? activeAmounts.reduce((sum, v) => sum + v, 0) / activeAmounts.length
      : 0;
  const hasVariation = maxActive > minActive;
  const maxAmount = Math.max(maxActive, 1);
  const headerLabel = selected
    ? `Gastos de ${selected.full}`
    : isFallback
      ? 'Gastos recentes'
      : 'Gastos da semana';
  const fallbackRangeLabel = useMemo(() => {
    if (!isFallback || days.length === 0) return '';
    const fmtShort = (key: string) => {
      const [, m, d] = key.split('-');
      return d && m ? `${d}/${m}` : key;
    };
    const first = fmtShort(days[0].dateKey);
    const last = fmtShort(days[days.length - 1].dateKey);
    return first === last ? first : `${first} a ${last}`;
  }, [isFallback, days]);
  const headerAmount = selected ? selected.amount : weekTotal;
  const headerValue = isPrivacyHidden ? 'R$ ••••' : formatBRL(headerAmount, 0);

  return (
    <View style={styles.scrub}>
      <View style={styles.scrubHead}>
        <Text style={[styles.scrubLabel, { color: colors.muted }]}>{headerLabel}</Text>
        <Text style={[styles.scrubValue, tabularNumbers, { color: colors.ink }]}>{headerValue}</Text>
      </View>
      {isFallback ? (
        <Text style={[styles.fallbackNote, { color: colors.muted }]}>
          {`Sem gastos nos últimos 7 dias · exibindo ${fallbackRangeLabel || 'últimos dias com movimento'}`}
        </Text>
      ) : null}
      <GestureDetector gesture={scrubGesture}>
        <View
          style={styles.scrubBars}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0 && w !== barWidth) setBarWidth(w);
          }}
          accessibilityRole="adjustable"
          accessibilityLabel="Gastos por dia da semana. Arraste sobre as barras para ver o dia."
        >
          {days.map((day, idx) => {
            const ratio = day.amount > 0 ? Math.sqrt(day.amount / maxAmount) : 0;
            const targetHeight =
              day.amount > 0 ? Math.max(12, Math.round(ratio * 58)) : 3;
            const active = selectedIdx === idx;
            const dimmed = selectedIdx >= 0 && !active;
            const barColor = active
              ? colors.ink
              : resolveBarColor(day.amount, avgActive, maxActive, hasVariation, colors);
            return (
              <AnimatedSpendBar
                key={day.dateKey}
                targetHeight={targetHeight}
                index={idx}
                color={barColor}
                selected={active}
                dimmed={dimmed}
                reduceMotion={reduceMotion}
              />
            );
          })}
        </View>
      </GestureDetector>
      <View style={styles.daysRow}>
        {days.map((day, idx) => {
          const [, mm, dd] = day.dateKey.split('-');
          const dateTag = isFallback && dd && mm ? `${dd}/${mm}` : null;
          return (
            <View key={`${day.dateKey}_label`} style={styles.dayLabelCol}>
              <Text
                style={[
                  styles.dayLabel,
                  { color: selectedIdx === idx ? colors.ink : colors.muted },
                ]}
              >
                {day.short}
              </Text>
              {dateTag ? (
                <Text style={[styles.dayDateTag, { color: colors.muted }]}>{dateTag}</Text>
              ) : null}
            </View>
          );
        })}
      </View>
      <Text style={[styles.scrubHint, { color: colors.muted }]}>
        Arraste sobre as barras para ver o dia
      </Text>
    </View>
  );
};


const styles = StyleSheet.create({
  scrub: { marginTop: 18 },
  scrubHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },
  scrubLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  scrubValue: { fontFamily: 'Inter_700Bold', fontSize: 16, fontWeight: '700' },
  scrubBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, height: 68 },
  barSlot: { flex: 1, height: 68, justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  daysRow: { flexDirection: 'row', gap: 7, marginTop: 8 },
  dayLabelCol: { flex: 1, alignItems: 'center' },
  dayLabel: { textAlign: 'center', fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  dayDateTag: { textAlign: 'center', fontFamily: 'Inter_400Regular', fontSize: 10, marginTop: 1 },
  scrubHint: { fontFamily: 'Inter_500Medium', fontSize: 12, marginTop: 8, fontWeight: '500' },
  fallbackNote: { fontFamily: 'Inter_400Regular', fontSize: 11.5, marginTop: -4, marginBottom: 8 },
});
