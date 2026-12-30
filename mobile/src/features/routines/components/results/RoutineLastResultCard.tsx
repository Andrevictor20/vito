import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import type { Bot, BotStructuredResultKind } from '../../types/routines';
import { formatTimeAgoPt } from '../../utils/routineHelpers';
import { resolveRoutineLastResult } from '../../utils/routineResultExtractor';
import { RoutinePriceWidget } from './RoutinePriceWidget';
import { RoutineNewsWidget } from './RoutineNewsWidget';
import { RoutineCommuteWidget } from './RoutineCommuteWidget';
import {
  RoutineAgendaWidget,
  RoutineFinanceWidget,
  RoutineGeneralWidget,
} from './RoutineFinanceAgendaWidget';

export interface RoutineLastResultCardProps {
  bot: Bot;
  runningNow?: boolean;
  onRunNow?: () => void;
}

const KIND_META: Record<BotStructuredResultKind, { label: string; icon: ProtoUiIconName }> = {
  price: { label: 'Preços e ofertas', icon: 'shopping-bag' },
  news: { label: 'Notícias e fontes', icon: 'newspaper' },
  commute: { label: 'Mapa e saída', icon: 'place' },
  finance: { label: 'Finanças', icon: 'account-balance-wallet' },
  agenda: { label: 'Agenda', icon: 'event-note' },
  general: { label: 'Resumo da execução', icon: 'insights' },
};

export const RoutineLastResultCard: React.FC<RoutineLastResultCardProps> = ({
  bot,
  runningNow,
  onRunNow,
}) => {
  const { colors } = useTheme();
  const resolved = resolveRoutineLastResult(bot);

  if (!resolved) {
    return (
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.bg,
            borderColor: colors.line,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: 22,
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <ProtoUiIcon name="insights" size={17} color={colors.acc} />
            <Text style={[styles.title, { color: colors.ink }]}>Último resultado</Text>
          </View>
        </View>
        <Text style={[styles.emptyText, { color: colors.muted }]}>
          Execute esta rotina uma vez para ver gráficos, manchetes ou rotas diretamente aqui, sem precisar abrir o chat.
        </Text>
        {onRunNow && (
          <PressableScale onPress={onRunNow} disabled={runningNow}>
            <View
              style={[
                styles.emptyBtn,
                {
                  backgroundColor: colors.bg,
                  borderColor: colors.line,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderRadius: 16,
                },
              ]}
            >
              {runningNow ? (
                <ActivityIndicator size="small" color={colors.acc} />
              ) : (
                <ProtoUiIcon name="play-arrow" size={16} color={colors.acc} />
              )}
              <Text style={[styles.emptyBtnText, { color: colors.acc }]}>
                {runningNow ? 'Executando...' : 'Executar primeira verificação'}
              </Text>
            </View>
          </PressableScale>
        )}
      </View>
    );
  }

  const meta = KIND_META[resolved.kind] || KIND_META.general;
  const { structured, summary, verified, actionsDone, ranAt } = resolved;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.bg,
          borderColor: colors.line,
          borderWidth: StyleSheet.hairlineWidth,
          borderRadius: 22,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={[styles.kindIconBox, { backgroundColor: colors.blueBg }]}>
            <ProtoUiIcon name={meta.icon} size={15} color={colors.blue} />
          </View>
          <View style={styles.titleCol}>
            <Text style={[styles.title, { color: colors.ink }]}>Último resultado</Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              {meta.label} · {formatTimeAgoPt(ranAt)}
            </Text>
          </View>
        </View>
      </View>

      {resolved.kind === 'price' && structured.price ? (
        <RoutinePriceWidget price={structured.price} fallbackSummary={summary} />
      ) : resolved.kind === 'news' ? (
        <RoutineNewsWidget items={structured.news || []} fallbackSummary={summary} />
      ) : resolved.kind === 'commute' && structured.commute ? (
        <RoutineCommuteWidget commute={structured.commute} fallbackSummary={summary} />
      ) : resolved.kind === 'finance' && structured.finance ? (
        <RoutineFinanceWidget finance={structured.finance} fallbackSummary={summary} />
      ) : resolved.kind === 'agenda' ? (
        <RoutineAgendaWidget items={structured.agenda || []} fallbackSummary={summary} />
      ) : (
        <RoutineGeneralWidget summary={summary} verified={verified} actionsDone={actionsDone} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  kindIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    gap: 1,
  },
  title: {
    fontFamily: 'Inter_700Bold', fontSize: 15.5,
    fontWeight: '700',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular', fontSize: 12,
  },
  emptyText: {
    fontFamily: 'Inter_400Regular', fontSize: 13.5,
    lineHeight: 19,
  },
  emptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 14,
  },
  emptyBtnText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 13.5,
    fontWeight: '600',
  },
});
