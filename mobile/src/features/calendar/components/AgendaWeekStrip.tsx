import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoOrgControl } from '../../../components/ui';
import { MOTION_CURVES, hapticFeedback } from '../../../theme/motion';
import { useTheme } from '../../../context/ThemeContext';
import { useReduceMotion } from '../../../theme/vitoMotion';
import type { PlansWeekDay } from '../../../services/plansApi';
import { Event } from '../../../types';
import { agendaWeekStripStyles as styles } from './AgendaWeekStrip.styles';

export interface AgendaWeekStripProps {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onExpandCalendar: () => void;
  eventDates?: Set<string>;
  events?: Event[];
  weekStrip?: PlansWeekDay[];
}

const DN = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MN = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/**
 * Faixa de navegação semanal e mensal da Agenda fiel a vito-telas.html:
 * - Cabeçalho .mh com Mês e Ano em Montserrat 800, botões < e > e toggle "Semana" / "Mês".
 * - Faixa semanal .week com círculos de 36x36px.
 * - Dia selecionado preenchido em azul (.day.on b).
 * - Dia de hoje com contorno azul (.day.today b).
 * - Dots coloridos (.dots) indicando categorias de compromissos.
 */
export const AgendaWeekStrip: React.FC<AgendaWeekStripProps> = ({
  selectedDate,
  onSelectDate,
  onExpandCalendar,
  eventDates = new Set(),
  events = [],
  weekStrip = [],
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [isMonthView, setIsMonthView] = useState(false);
  const today = useMemo(() => new Date(), []);
  const dayPopScale = useSharedValue(1);
  const selectedKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth()}-${selectedDate.getDate()}`;
  const prevSelectedKeyRef = useRef(selectedKey);

  useEffect(() => {
    if (prevSelectedKeyRef.current === selectedKey) return;
    prevSelectedKeyRef.current = selectedKey;
    cancelAnimation(dayPopScale);
    if (reduceMotion) {
      dayPopScale.value = 1;
      return;
    }
    dayPopScale.value = 0.7;
    const easeQ = Easing.bezier(...MOTION_CURVES.q);
    dayPopScale.value = withSequence(
      withTiming(1.12, { duration: 270, easing: easeQ }),
      withTiming(1, { duration: 180, easing: easeQ }),
    );
  }, [selectedKey, reduceMotion, dayPopScale]);

  const dayPopAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dayPopScale.value }],
  }));

  const isSameDay = (d1: Date, d2: Date) =>
    d1.getDate() === d2.getDate() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getFullYear() === d2.getFullYear();

  const toDateKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  // Título e ano no cabeçalho
  const monthName = MN[selectedDate.getMonth()];
  const capitalizedMonth = monthName.charAt(0).toUpperCase() + monthName.slice(1);
  const yearStr = selectedDate.getFullYear().toString();

  // Dias da semana corrente (Domingo a Sábado)
  const weekDays = useMemo(() => {
    const current = new Date(selectedDate);
    const dayOfWeek = current.getDay();
    const startOfWeek = new Date(current);
    startOfWeek.setDate(current.getDate() - dayOfWeek);

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      return d;
    });
  }, [selectedDate]);

  // Grade do mês completo (até 42 células)
  const monthGridDays = useMemo(() => {
    if (!isMonthView) return [];
    const firstDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const startOffset = -firstDay.getDay();
    const startDate = new Date(firstDay);
    startDate.setDate(firstDay.getDate() + startOffset);

    const days: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      if (i >= 35 && d.getMonth() !== selectedDate.getMonth()) {
        break;
      }
      days.push(d);
    }
    return days;
  }, [selectedDate, isMonthView]);

  // Navegação de passo (< e >)
  const handleStep = (step: number) => {
    void hapticFeedback.selection();
    if (isMonthView) {
      const nextMonth = new Date(selectedDate.getFullYear(), selectedDate.getMonth() + step, 1);
      onSelectDate(nextMonth);
    } else {
      const nextWeek = new Date(selectedDate);
      nextWeek.setDate(selectedDate.getDate() + step * 7);
      onSelectDate(nextWeek);
    }
  };

  const weekMap = useMemo(() => {
    const map = new Map<string, PlansWeekDay>();
    weekStrip.forEach((w) => map.set(w.date, w));
    return map;
  }, [weekStrip]);

  // Resolução de cores dos dots de eventos e tarefas para cada dia
  const getDayDots = (d: Date): string[] => {
    const key = toDateKey(d);
    if (isSameDay(d, today)) return [colors.blue];
    const ws = weekMap.get(key);
    if (ws && (ws.event_count > 0 || ws.task_count > 0 || ws.has_holiday)) {
      return [colors.fin];
    }
    if (events.length > 0) {
      const hasEv = events.some((ev) => {
        try {
          return isSameDay(new Date(ev.start_at), d);
        } catch {
          return false;
        }
      });
      if (hasEv) return [colors.fin];
    }
    if (eventDates.has(key)) return [colors.fin];
    return [];
  };

  return (
    <View style={styles.container}>
      <View style={styles.mh}>
        <View style={styles.mhLeft}>
          <TouchableOpacity
            style={styles.mhTitleContainer}
            onPress={onExpandCalendar}
            activeOpacity={0.7}
            accessibilityLabel="Abrir calendário completo"
            accessibilityRole="button"
          >
            <Text style={[styles.mhTitle, { color: colors.ink }]}>
              {capitalizedMonth}
              <Text style={[styles.mhYear, { color: colors.muted }]}> {yearStr}</Text>
            </Text>
          </TouchableOpacity>

          <View style={styles.navGroup}>
            <TouchableOpacity
              style={styles.navArrowBtn}
              onPress={() => handleStep(-1)}
              activeOpacity={0.7}
              accessibilityLabel={isMonthView ? 'Mês anterior' : 'Semana anterior'}
              accessibilityRole="button"
            >
              <ProtoUiIcon name="chevron-left" size={16} color={colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.navArrowBtn}
              onPress={() => handleStep(1)}
              activeOpacity={0.7}
              accessibilityLabel={isMonthView ? 'Próximo mês' : 'Próxima semana'}
              accessibilityRole="button"
            >
              <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
            </TouchableOpacity>
          </View>
        </View>

        <VitoOrgControl<'week' | 'month'>
          variant="segmented"
          options={[
            { key: 'week', label: 'Semana' },
            { key: 'month', label: 'Mês' },
          ]}
          value={isMonthView ? 'month' : 'week'}
          onChange={(next) => setIsMonthView(next === 'month')}
        />
      </View>

      {!isMonthView ? (
        <View style={styles.weekRow}>
          {weekDays.map((d, idx) => {
            const isSelected = isSameDay(d, selectedDate);
            const dots = getDayDots(d);

            return (
              <TouchableOpacity
                key={idx}
                style={{ flex: 1 }}
                onPress={() => {
                  void hapticFeedback.selection();
                  onSelectDate(d);
                }}
                activeOpacity={0.75}
                accessibilityLabel={`${DN[d.getDay()]}, dia ${d.getDate()}`}
                accessibilityRole="button"
              >
                <Animated.View
                  style={[
                    styles.dayBtn,
                    isSelected && { backgroundColor: colors.primaryContainer },
                    isSelected && dayPopAnimatedStyle,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayLabel,
                      { color: isSelected ? colors.onPrimaryContainer : colors.muted },
                    ]}
                  >
                    {DN[d.getDay()]}
                  </Text>
                  <Text
                    style={[
                      styles.dayNumber,
                      { color: isSelected ? colors.onPrimaryContainer : colors.ink },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                  <View style={styles.dotsRow}>
                    <View
                      style={[
                        styles.dot,
                        { backgroundColor: dots[0] ?? 'transparent' },
                      ]}
                    />
                  </View>
                </Animated.View>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.monthGridContainer}>
          <View style={styles.gridWeekdayHeader}>
            {DN.map((weekday, idx) => (
              <View key={idx} style={styles.gridWeekdayCol}>
                <Text style={[styles.dayLabel, { color: colors.muted }]}>{weekday}</Text>
              </View>
            ))}
          </View>
          <View style={styles.gridBody}>
            {monthGridDays.map((d, idx) => {
              const isSelected = isSameDay(d, selectedDate);
              const isToday = isSameDay(d, today);
              const isDim = d.getMonth() !== selectedDate.getMonth();
              const dots = getDayDots(d);

              return (
                <TouchableOpacity
                  key={idx}
                  style={styles.gridDayCol}
                  onPress={() => {
                    void hapticFeedback.selection();
                    onSelectDate(d);
                  }}
                  activeOpacity={0.75}
                  accessibilityLabel={`${d.getDate()} de ${MN[d.getMonth()]}`}
                  accessibilityRole="button"
                >
                  <Animated.View
                    style={[
                      styles.monthDayCircle,
                      isSelected && { backgroundColor: colors.primary },
                      !isSelected && isToday && { borderWidth: 1.5, borderColor: colors.primary },
                      isSelected && dayPopAnimatedStyle,
                    ]}
                  >
                    <Text
                      style={[
                        styles.monthDayNumber,
                        {
                          color: isSelected
                            ? colors.onPrimary
                            : isDim
                              ? colors.muted
                              : colors.ink,
                          opacity: isDim && !isSelected ? 0.42 : 1,
                        },
                      ]}
                    >
                      {d.getDate()}
                    </Text>
                  </Animated.View>
                  <View
                    style={[
                      styles.monthDot,
                      { backgroundColor: dots[0] ?? 'transparent' },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
};
