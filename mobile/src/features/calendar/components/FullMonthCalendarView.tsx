import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  BackHandler,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressableScale } from '../../../theme/vitoMotion';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { tokens, MD3Shapes } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { MonthBlock } from './MonthBlock';
import { CalendarDensitySlider } from './CalendarDensitySlider';
import { SelectedDayInspector } from './SelectedDayInspector';
import { generateMonthRange } from '../utils/monthCalendarUtils';
import type { Event } from '../../../types';

interface FullMonthCalendarViewProps {
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onBack: () => void;
  events: Event[];
  dayEvents: Event[];
  eventDates: Set<string>;
  totalTodos: number;
  completedTodos: number;
  onEditEvent?: (ev: Event) => void;
  onDeleteEvent?: (id: string) => void;
  onCreateEvent?: () => void;
}

export const FullMonthCalendarView: React.FC<FullMonthCalendarViewProps> = ({
  selectedDate,
  onSelectDate,
  onBack,
  events,
  dayEvents,
  totalTodos,
  completedTodos,
  onEditEvent,
  onDeleteEvent,
  onCreateEvent,
}) => {
  const { colors } = useTheme();
  const today = useMemo(() => new Date(), []);
  const todayMonthId = useMemo(
    () => `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`,
    [today],
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [inspectingDay, setInspectingDay] = useState<boolean>(false);
  const [visibleMonthTitle, setVisibleMonthTitle] = useState<string>('');
  const scrollViewRef = useRef<ScrollView>(null);
  const monthOffsets = useRef<{ [key: string]: number }>({});
  const hasInitialScrolled = useRef<boolean>(false);

  // Gera intervalo contínuo de meses centrado na data selecionada (3 anteriores e 11 futuros)
  const months = useMemo(() => {
    return generateMonthRange(selectedDate, 3, 11);
  }, [selectedDate]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (inspectingDay) {
        setInspectingDay(false);
        return true;
      }
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack, inspectingDay]);

  const scrollToMonth = (targetDate: Date, animated = true) => {
    const targetId = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}`;
    const targetY = monthOffsets.current[targetId];
    if (targetY !== undefined && scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: Math.max(0, targetY - 4), animated });
    }
  };

  const handleGoToday = () => {
    const now = new Date();
    onSelectDate(now);
    scrollToMonth(now, true);
  };

  const currentMonthTitle = useMemo(() => {
    if (visibleMonthTitle) return visibleMonthTitle;
    const mName = selectedDate.toLocaleDateString('pt-BR', { month: 'long' });
    const capitalized = mName.charAt(0).toUpperCase() + mName.slice(1);
    return `${capitalized} ${selectedDate.getFullYear()}`;
  }, [selectedDate, visibleMonthTitle]);

  const handleScroll = (offsetY: number) => {
    const threshold = offsetY + 60;
    let activeTitle = '';
    let bestY = -Infinity;
    for (const m of months) {
      const my = monthOffsets.current[m.id];
      if (my !== undefined && my <= threshold && my > bestY) {
        bestY = my;
        activeTitle = m.title.charAt(0).toUpperCase() + m.title.slice(1);
      }
    }
    if (activeTitle && activeTitle !== visibleMonthTitle) {
      setVisibleMonthTitle(activeTitle);
    }
  };

  const weekdayNames = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.bg }]} edges={['top', 'bottom']}>
      {/* Header Calendário Infinito */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <PressableScale
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Voltar para a agenda"
          >
            <View
              style={[
                styles.backButton,
                { backgroundColor: colors.surf, borderColor: colors.hairline },
              ]}
            >
              <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
            </View>
          </PressableScale>
          <Text style={[styles.headerTitle, { color: colors.ink }]}>
            {currentMonthTitle}
          </Text>
        </View>

        <View style={styles.headerRight}>
          <PressableScale
            onPress={handleGoToday}
            accessibilityRole="button"
            accessibilityLabel="Ir para hoje"
          >
            <View
              style={[
                styles.todayButton,
                { backgroundColor: colors.surf, borderColor: colors.hairline },
              ]}
            >
              <Text style={[styles.todayButtonText, { color: colors.ink }]}>
                Hoje
              </Text>
            </View>
          </PressableScale>

          {onCreateEvent && (
            <PressableScale
              style={[styles.addBtn, { backgroundColor: colors.ink }]}
              onPress={onCreateEvent}
              accessibilityRole="button"
              accessibilityLabel="Novo evento"
            >
              <ProtoUiIcon name="add" size={20} color={colors.bg} />
            </PressableScale>
          )}
        </View>
      </View>

      {/* Barra Fixa dos Dias da Semana */}
      <View
        style={[
          styles.weekdayHeader,
          {
            borderBottomColor: colors.hairline,
            backgroundColor: withHexAlpha(colors.ink, 0.03),
          },
        ]}
      >
        {weekdayNames.map((name, index) => (
          <View key={index} style={styles.weekdayCol}>
            <Text
              style={[
                styles.weekdayText,
                { color: index === 0 || index === 6 ? colors.muted : colors.ink },
              ]}
            >
              {name}
            </Text>
          </View>
        ))}
      </View>

      {/* Rolagem Contínua Vertical de Meses */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => handleScroll(e.nativeEvent.contentOffset.y)}
      >
        {months.map((m) => (
          <View
            key={m.id}
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              monthOffsets.current[m.id] = y;
              if (!hasInitialScrolled.current && m.id === todayMonthId) {
                hasInitialScrolled.current = true;
                requestAnimationFrame(() => {
                  scrollViewRef.current?.scrollTo({ y: Math.max(0, y - 4), animated: false });
                });
              }
            }}
          >
            <MonthBlock
              monthData={m}
              events={events}
              selectedDate={selectedDate}
              todayDate={today}
              isExpanded={isExpanded}
              onSelectDay={(date) => {
                onSelectDate(date);
                setInspectingDay(true);
              }}
            />
          </View>
        ))}
      </ScrollView>

      {/* Painel inferior de inspeção rápida do dia selecionado */}
      {inspectingDay && (
        <View
          style={[
            styles.inspectorSheet,
            { backgroundColor: colors.surf, borderTopColor: colors.hairline },
          ]}
        >
          <View style={styles.inspectorHeaderBar}>
            <View style={[styles.inspectorHandle, { backgroundColor: colors.line }]} />
            <TouchableOpacity
              onPress={() => setInspectingDay(false)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Fechar detalhes do dia"
            >
              <ProtoUiIcon name="close" size={18} color={colors.muted} />
            </TouchableOpacity>
          </View>
          <SelectedDayInspector
            selectedDate={selectedDate}
            selectedDayEvents={dayEvents}
            totalTodos={totalTodos}
            completedTodos={completedTodos}
            onBack={onBack}
            onEditEvent={onEditEvent}
            onDeleteEvent={onDeleteEvent}
            onCreateEvent={onCreateEvent}
          />
        </View>
      )}

      {/* Slider Vertical Flutuante de Densidade (Zoom) */}
      <CalendarDensitySlider
        isExpanded={isExpanded}
        onToggleExpanded={() => setIsExpanded((prev) => !prev)}
        onSetExpanded={setIsExpanded}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: tokens.spacing.md,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: tokens.spacing.sm,
  },
  backButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 18,
    fontWeight: '500',
    letterSpacing: -0.36,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  todayButton: {
    height: 34,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayButtonText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13,
    fontWeight: '600',
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayHeader: {
    flexDirection: 'row',
    height: 32,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  weekdayCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayText: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 140,
  },
  inspectorSheet: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 96,
    maxHeight: '48%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inspectorHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  inspectorHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    marginLeft: 'auto',
    marginRight: 'auto',
  },
});
