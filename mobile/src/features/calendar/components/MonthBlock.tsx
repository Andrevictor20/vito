import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { MonthCalendarData, MonthDayCell } from '../utils/monthCalendarUtils';
import type { Event } from '../../../types';

function getEventAccentColor(ev: Event, colors: ReturnType<typeof useTheme>['colors']): {
  bar: string;
  bg: string;
  text: string;
} {
  const hay = `${ev.category || ''} ${ev.title || ''}`.toLowerCase();
  if (hay.includes('finan') || hay.includes('boleto') || hay.includes('pagar') || hay.includes('fatura')) {
    return { bar: colors.accents?.emerald || '#0B7A53', bg: colors.greenBg || 'rgba(11,122,83,0.12)', text: colors.ink };
  }
  if (hay.includes('saúde') || hay.includes('saude') || hay.includes('médic') || hay.includes('medic') || hay.includes('treino') || hay.includes('academia')) {
    return { bar: colors.orange || '#EA580C', bg: colors.orangeBg || 'rgba(234,88,12,0.12)', text: colors.ink };
  }
  if (hay.includes('pessoal') || hay.includes('família') || hay.includes('familia') || hay.includes('anivers')) {
    return { bar: colors.purple || '#7C3AED', bg: colors.purpleBg || 'rgba(124,58,237,0.12)', text: colors.ink };
  }
  if (hay.includes('urgent') || hay.includes('prazo') || hay.includes('entrega')) {
    return { bar: colors.red || '#DC2626', bg: colors.redBg || 'rgba(220,38,38,0.12)', text: colors.ink };
  }
  return { bar: colors.blue || '#2563EB', bg: colors.blueBg || 'rgba(37,99,235,0.12)', text: colors.ink };
}

interface MonthBlockProps {
  monthData: MonthCalendarData;
  events: Event[];
  selectedDate: Date;
  todayDate: Date;
  isExpanded: boolean;
  onSelectDay: (date: Date) => void;
}

export const MonthBlock: React.FC<MonthBlockProps> = ({
  monthData,
  events,
  selectedDate,
  todayDate,
  isExpanded,
  onSelectDay,
}) => {
  const { colors, isDark } = useTheme();

  const isSameDay = (d1: Date, d2: Date) =>
    d1.getDate() === d2.getDate() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getFullYear() === d2.getFullYear();

  // Mapear eventos por dateKey para lookup instantâneo O(1)
  const eventsByDate = React.useMemo(() => {
    const map = new Map<string, Event[]>();
    events.forEach((ev) => {
      try {
        const d = new Date(ev.start_at);
        if (!Number.isNaN(d.getTime())) {
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const arr = map.get(key) || [];
          arr.push(ev);
          map.set(key, arr);
        }
      } catch {}
    });
    return map;
  }, [events]);

  const capitalizedTitle =
    monthData.title.charAt(0).toUpperCase() + monthData.title.slice(1);

  return (
    <View style={styles.monthContainer}>
      {/* Título do Mês */}
      <Text style={[styles.monthSectionTitle, { color: colors.ink }]}>
        {capitalizedTitle}
      </Text>

      {/* Grade de 7 Colunas */}
      <View style={styles.daysGrid}>
        {monthData.grid.map((cell: MonthDayCell, idx: number) => {
          if (!cell.isCurrentMonth) {
            return (
              <View
                key={`empty-${idx}`}
                style={[
                  styles.dayCellContainer,
                  isExpanded ? styles.cellContainerExpanded : styles.cellContainerCompact,
                ]}
              />
            );
          }

          const isSelected = isSameDay(cell.date, selectedDate);
          const isToday = isSameDay(cell.date, todayDate);
          const dayEvents = eventsByDate.get(cell.dateKey) || [];

          return (
            <TouchableOpacity
              key={cell.dateKey}
              style={[
                styles.dayCellContainer,
                { borderBottomColor: colors.hairline || colors.line },
                isExpanded ? styles.cellContainerExpanded : styles.cellContainerCompact,
                isSelected && { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)' },
              ]}
              onPress={() => onSelectDay(cell.date)}
              activeOpacity={0.7}
              accessibilityLabel={`${cell.dayNumber} de ${capitalizedTitle}`}
              accessibilityRole="button"
            >
              {/* Círculo do Número do Dia */}
              <View
                style={[
                  styles.dayBadge,
                  isToday && {
                    backgroundColor: colors.ink,
                  },
                  isSelected && !isToday && {
                    borderWidth: 1.5,
                    borderColor: colors.ink,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.dayNumberText,
                    {
                      color: isToday
                        ? colors.bg
                        : cell.date.getDay() === 0 || cell.date.getDay() === 6
                        ? colors.muted
                        : colors.ink,
                      fontWeight: isToday || isSelected ? '700' : '500',
                    },
                  ]}
                >
                  {cell.dayNumber}
                </Text>
              </View>

              {/* Indicadores de Eventos: Expandido (Cards semânticos + badge +N) ou Compacto (Dots limpos) */}
              {dayEvents.length > 0 && (
                <View style={styles.eventsWrapper}>
                  {isExpanded ? (
                    <>
                      {dayEvents.slice(0, 2).map((ev) => {
                        const isAllDay = !ev.end_at || ev.start_at.includes('T00:00:00');
                        const timeStr = isAllDay
                          ? 'Dia todo'
                          : new Date(ev.start_at).toLocaleTimeString('pt-BR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            });
                        const accent = getEventAccentColor(ev, colors);

                        return (
                          <View
                            key={ev.id}
                            style={[
                              styles.eventCard,
                              {
                                backgroundColor: accent.bg,
                                borderLeftColor: accent.bar,
                              },
                            ]}
                          >
                            <Text
                              style={[styles.eventTitle, { color: accent.text }]}
                              numberOfLines={1}
                            >
                              {ev.title}
                            </Text>
                            <Text
                              style={[styles.eventTime, { color: colors.muted }]}
                              numberOfLines={1}
                            >
                              {timeStr}
                            </Text>
                          </View>
                        );
                      })}
                      {dayEvents.length > 2 && (
                        <Text style={[styles.moreBadgeText, { color: colors.muted }]}>
                          +{dayEvents.length - 2}
                        </Text>
                      )}
                    </>
                  ) : (
                    <View style={styles.dotsRow}>
                      {dayEvents.slice(0, 3).map((ev) => {
                        const accent = getEventAccentColor(ev, colors);
                        return (
                          <View
                            key={ev.id}
                            style={[styles.eventDot, { backgroundColor: accent.bar }]}
                          />
                        );
                      })}
                      {dayEvents.length > 3 && (
                        <Text style={[styles.dotPlus, { color: colors.muted }]}>+</Text>
                      )}
                    </View>
                  )}
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  monthContainer: {
    marginBottom: tokens.spacing.lg,
    paddingHorizontal: 6,
  },
  monthSectionTitle: {
    fontFamily: 'Inter_800ExtraBold', fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: tokens.spacing.md,
    marginTop: tokens.spacing.sm,
    paddingHorizontal: 8,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellContainer: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  cellContainerCompact: {
    minHeight: 52,
    justifyContent: 'flex-start',
  },
  cellContainerExpanded: {
    minHeight: 88,
    justifyContent: 'flex-start',
  },
  dayBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  dayNumberText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  eventsWrapper: {
    width: '100%',
    alignItems: 'center',
    gap: 3,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    marginTop: 4,
  },
  eventDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dotPlus: {
    fontFamily: 'Inter_700Bold', fontSize: 9,
    fontWeight: '700',
    marginLeft: 1,
  },
  moreBadgeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 9,
    fontVariant: ['tabular-nums'],
    alignSelf: 'flex-start',
    paddingLeft: 4,
  },
  eventCard: {
    width: '96%',
    borderRadius: 5,
    borderLeftWidth: 2.5,
    paddingHorizontal: 4,
    paddingVertical: 2.5,
  },
  eventTitle: {
    fontFamily: 'Inter_700Bold', fontSize: 9.5,
    fontWeight: '700',
    lineHeight: 12,
  },
  eventTime: {
    fontFamily: 'Inter_500Medium', fontSize: 8.5,
    fontWeight: '500',
    marginTop: 1,
  },
});
