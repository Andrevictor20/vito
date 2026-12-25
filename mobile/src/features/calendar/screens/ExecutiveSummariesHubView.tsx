import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  StyleSheet,
  View,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  Share,
  BackHandler,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { StatusBar } from 'expo-status-bar';
import { SubScreenHeader, HeaderRoundButton } from '../../../components/common/Header';
import { AmbientGlassWash, LiquidSegmentedControl } from '../../../components/glass';
import { tokens } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { MOTION_CURVES, hapticFeedback } from '../../../theme/motion';
import { useReduceMotion } from '../../../theme/vitoMotion';
import { api } from '../../../services/api';
import { Event, Todo } from '../../../types';
import {
  calculateWeeklySummaries,
  WeeklySummaryItem,
} from '../utils/weeklySummaryCalculator';
import {
  calculateDailySummary,
  calculateMonthlyMetrics,
} from '../utils/summaryCalculators';
import { isAllDayEvent } from '../utils/calendarDateUtils';
import { DailySummarySection } from '../components/summaries/DailySummarySection';
import { WeeklySummarySection } from '../components/summaries/WeeklySummarySection';
import { MonthlySummarySection } from '../components/summaries/MonthlySummarySection';
import { WeeklyRaioXModal } from '../components/summaries/WeeklyRaioXModal';
import { MonthlyRaioXModal } from '../components/summaries/MonthlyRaioXModal';

interface ExecutiveSummariesHubViewProps {
  onBack: () => void;
  onOpenChatWithPrompt?: (prompt: string) => void;
}

type SummaryHorizon = 'daily' | 'weekly' | 'monthly';

const HORIZON_OPTIONS: readonly { id: SummaryHorizon; label: string }[] = [
  { id: 'daily', label: 'Diário' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'monthly', label: 'Mensal' },
];

export const ExecutiveSummariesHubView: React.FC<ExecutiveSummariesHubViewProps> = ({
  onBack,
  onOpenChatWithPrompt,
}) => {
  const { colors, isDark } = useTheme();
  const layout = useResponsiveLayout();
  const reduceMotion = useReduceMotion();

  const [horizon, setHorizon] = useState<SummaryHorizon>('daily');
  const horizonFade = useSharedValue(1);
  const firstHorizonRender = useRef(true);

  useEffect(() => {
    if (firstHorizonRender.current) {
      firstHorizonRender.current = false;
      return;
    }
    if (reduceMotion) {
      cancelAnimation(horizonFade);
      horizonFade.value = 1;
      return;
    }
    const [x1, y1, x2, y2] = MOTION_CURVES.q;
    cancelAnimation(horizonFade);
    horizonFade.value = 0;
    horizonFade.value = withTiming(1, {
      duration: 260,
      easing: Easing.bezier(x1, y1, x2, y2),
    });
    return () => cancelAnimation(horizonFade);
  }, [horizon, reduceMotion, horizonFade]);

  const horizonContentStyle = useAnimatedStyle(() => ({
    flex: 1,
    minHeight: 0,
    opacity: horizonFade.value,
    transform: [{ translateY: interpolate(horizonFade.value, [0, 1], [8, 0], Extrapolation.CLAMP) }],
  }));
  const [events, setEvents] = useState<Event[]>([]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedWeekModal, setSelectedWeekModal] = useState<WeeklySummaryItem | null>(null);
  const [showMonthlyModal, setShowMonthlyModal] = useState(false);

  useEffect(() => {
    const onBackPress = () => {
      if (selectedWeekModal) {
        setSelectedWeekModal(null);
        return true;
      }
      if (showMonthlyModal) {
        setShowMonthlyModal(false);
        return true;
      }
      onBack();
      return true;
    };

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => subscription.remove();
  }, [onBack, selectedWeekModal, showMonthlyModal]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [fetchedEvents, fetchedTodos] = await Promise.all([
        api.getEvents(),
        api.getTodos(),
      ]);
      setEvents(fetchedEvents || []);
      setTodos(fetchedTodos || []);
    } catch (err) {
      console.warn('[ExecutiveSummariesHubView] Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(true);
  }, [loadData]);

  const weeklySummaries = useMemo(() => {
    return calculateWeeklySummaries(events, todos, 4);
  }, [events, todos]);

  const dailySummary = useMemo(() => {
    return calculateDailySummary(events, todos);
  }, [events, todos]);

  const monthlyMetrics = useMemo(() => {
    return calculateMonthlyMetrics(events, todos);
  }, [events, todos]);

  const todayMetrics = dailySummary.metrics;
  const dailySynthesisText = dailySummary.synthesisText;

  const monthlyDiagnosisText = useMemo(() => {
    const rate = monthlyMetrics.completionRate;
    const work = monthlyMetrics.workRatio;
    if (rate >= 80 && work <= 65) {
      return 'Excelente cadência operacional e equilíbrio preservado. Você mantém alta resolução com espaço saudável para vida pessoal.';
    }
    if (work > 70) {
      return 'Foco muito concentrado em trabalho neste ciclo. Recomendo planejar blocos intencionais de recuperação nas próximas semanas.';
    }
    return 'Ciclo com demandas ativas. Mantenha o alinhamento semanal para priorizar o que realmente move o ponteiro.';
  }, [monthlyMetrics]);

  const monthlyTips = useMemo(() => {
    return [
      {
        category: 'Tempo',
        text: 'Proteja pelo menos um bloco de foco profundo (90min) sem interrupções por dia.',
      },
      {
        category: 'Equilíbrio',
        text: 'Mantenha a proporção entre compromissos de trabalho e bem-estar abaixo de 70/30.',
      },
      {
        category: 'Execução',
        text: 'Feche o dia revisando pendências para iniciar a manhã com clareza imediata.',
      },
    ];
  }, []);

  const handleShareHorizon = () => {
    hapticFeedback.light();
    let shareText = '';
    if (horizon === 'daily') {
      shareText = `📋 *Resumo Diário — Vito*\n${todayMetrics.freeHours}h livres · ${todayMetrics.committedHours}h em compromissos\n${todayMetrics.eventsCount} compromissos · ${todayMetrics.completedTodos}/${todayMetrics.totalTodos} tarefas\n\n${dailySynthesisText}`;
    } else if (horizon === 'weekly') {
      shareText = `📊 *Resumo Semanal — Vito*\n${weeklySummaries[0]?.period || ''}\n${weeklySummaries[0]?.hours || 0}h em compromissos · ${weeklySummaries[0]?.eventsCount || 0} eventos`;
    } else {
      shareText = `📈 *Resumo Mensal — Vito*\n${monthlyMetrics.totalHours}h em compromissos · ${monthlyMetrics.completionRate}% de eficácia\nTrabalho ${monthlyMetrics.workRatio}% / Pessoal ${monthlyMetrics.personalRatio}%`;
    }
    Share.share({ message: shareText });
  };

  const hasFreeWindow = parseFloat(todayMetrics.freeHours) >= 2;

  const horizonSubtitles: Record<SummaryHorizon, string> = {
    daily: 'Visão diária',
    weekly: 'Visão semanal',
    monthly: 'Visão mensal',
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AmbientGlassWash />

      <SubScreenHeader
        title="Resumos"
        subtitle={horizonSubtitles[horizon]}
        onPressBack={onBack}
        rightAction={
          <HeaderRoundButton
            icon="share"
            onPress={handleShareHorizon}
            accessibilityLabel="Compartilhar resumo"
            variant="default"
            size={20}
          />
        }
      />

      {/* Segmented Control Liquid Glass ("Diário", "Semanal", "Mensal") */}
      <View style={[styles.segWrapper, getCenteredContentStyle(layout)]}>
        <LiquidSegmentedControl
          options={HORIZON_OPTIONS}
          value={horizon}
          onChange={(id) => setHorizon(id as SummaryHorizon)}
          testID="resumos-segmented"
        />
      </View>

      <Animated.View style={horizonContentStyle}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.contentContainer, getCenteredContentStyle(layout)]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.ink}
            colors={[colors.ink]}
          />
        }
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="small" color={colors.ink} />
          </View>
        ) : horizon === 'daily' ? (
          <DailySummarySection
            key="sum_daily"
            metrics={dailySummary.metrics}
            hasFreeWindow={dailySummary.hasFreeWindow}
            synthesisText={dailySummary.synthesisText}
            nextEventTitle={dailySummary.nextEventTitle}
            focusBlocks={dailySummary.focusBlocks}
            timelineSegments={dailySummary.timelineSegments}
            todayFormatted={dailySummary.todayFormatted}
            onReserveFocus={() => onOpenChatWithPrompt?.('Reserve um bloco de foco de 2h para mim hoje')}
            onViewTasks={() => onOpenChatWithPrompt?.('Quais são as minhas prioridades de hoje?')}
          />
        ) : horizon === 'weekly' ? (
          <WeeklySummarySection
            key="sum_weekly"
            summaries={weeklySummaries}
            onSelectWeek={setSelectedWeekModal}
          />
        ) : (
          <MonthlySummarySection
            key="sum_monthly"
            metrics={monthlyMetrics}
            diagnosisText={monthlyDiagnosisText}
            weeks={monthlyMetrics.weeks}
            weeklySummaries={weeklySummaries}
            onOpenRaioX={() => setShowMonthlyModal(true)}
            onAlignWeek={() => onOpenChatWithPrompt?.('Vamos fazer o alinhamento semanal?')}
          />
        )}
      </ScrollView>
      </Animated.View>

      {/* Modais de Raio-X */}
      <WeeklyRaioXModal
        visible={selectedWeekModal !== null}
        selectedWeek={selectedWeekModal}
        onClose={() => setSelectedWeekModal(null)}
        allEvents={events}
        onOpenChatWithPrompt={onOpenChatWithPrompt}
      />

      <MonthlyRaioXModal
        visible={showMonthlyModal}
        onClose={() => setShowMonthlyModal(false)}
        monthlyMetrics={monthlyMetrics}
        monthlyTips={monthlyTips}
        subtitle={`${monthlyMetrics.totalHours}h reais no mês`}
        onOpenChatWithPrompt={onOpenChatWithPrompt}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    position: 'relative',
  },
  segWrapper: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: tokens.spacing.md,
    paddingBottom: 120,
  },
  loadingContainer: {
    paddingVertical: 60,
    alignItems: 'center',
  },
});
