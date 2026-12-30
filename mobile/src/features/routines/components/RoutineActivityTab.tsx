import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { PressableScale } from '../../../theme/vitoMotion';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { Routines2Api, RoutineRun } from '../services/routinesApi';
import { Bot } from '../types/routines';
import { formatTimeAgoPt } from '../utils/routineHelpers';
import { RoutineLastResultCard } from './results/RoutineLastResultCard';

const RUN_STATUS_PT: Record<string, string> = {
  ok: 'Concluída',
  alert_sent: 'Concluída',
  ok_silent: 'Sem novidades',
  no_change: 'Sem novidades',
  deferred_busy: 'Adiada (em reunião)',
  skipped_window: 'Fora da janela',
  stale_data: 'Fonte desatualizada',
  needs_auth: 'Precisa conectar app',
  partial_error: 'Parcial com erro',
  partial: 'Parcial com erro',
  budget_capped: 'Limite diário',
  approval_requested: 'Aguardando aprovação',
  pending: 'Aguardando aprovação',
  baseline_created: 'Base criada',
  failed: 'Com falha',
  error: 'Com falha',
};

export interface BotActivityTabProps {
  bot: Bot;
  runningNow: boolean;
  onRunNow: () => void;
  onOpenChat: () => void;
  onResolvePending?: (
    botId: string,
    pending: NonNullable<Bot['pending']>[number],
    decision: 'allow_once' | 'deny' | 'always_allow',
  ) => void | Promise<void>;
  externalRuns?: RoutineRun[];
}

/**
 * Aba Visão geral com transparência em 3 camadas:
 * 1) Manchete do resultado (RoutineLastResultCard)
 * 2) O que foi verificado / ações feitas / o que falhou
 * 3) Histórico técnico expansível sob demanda
 */
export const BotActivityTab: React.FC<BotActivityTabProps> = ({
  bot,
  runningNow,
  onRunNow,
  onOpenChat,
  onResolvePending,
  externalRuns,
}) => {
  const { colors } = useTheme();
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [overviewRuns, setOverviewRuns] = useState<RoutineRun[]>([]);

  useEffect(() => {
    if (externalRuns || (bot.runs ?? []).length > 0 || !bot.id) {
      setOverviewRuns([]);
      return;
    }
    let active = true;
    void new Routines2Api(api)
      .fetchOverview(bot.id)
      .then((res) => {
        if (active && Array.isArray(res?.runs)) {
          setOverviewRuns(res.runs);
        }
      })
      .catch(() => {
        // Fallback silencioso caso endpoint overview não exista para o bot legado
      });
    return () => {
      active = false;
    };
  }, [bot.id, bot.runs, externalRuns]);

  const legacyRuns = bot.runs ?? [];
  const runs =
    legacyRuns.length > 0
      ? legacyRuns
      : (externalRuns ?? overviewRuns).map((r) => ({
          id: r.id,
          bot_id: r.routine_id,
          status: r.outcome as string,
          ran_at: r.ran_at,
          summary: r.summary,
          verified: [] as string[],
          actions_done: [] as string[],
          pending: [] as string[],
          cant: [] as string[],
        }));
  const hasAnyResult = runs.length > 0 || !!bot.last_structured || !!bot.last_run_at;
  const lastAtMs = bot.last_run_at ? new Date(bot.last_run_at).getTime() : 0;
  const staleHours =
    bot.status === 'active' && lastAtMs > 0
      ? Math.floor((Date.now() - lastAtMs) / (1000 * 60 * 60))
      : 0;
  const isStale = staleHours >= 48;

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {isStale && (
        <View style={[styles.staleBanner, { backgroundColor: colors.accents.amberContainer }]}>
          <ProtoUiIcon name="info-outline" size={16} color={colors.accents.amberText} />
          <Text style={[styles.staleBannerText, { color: colors.accents.amberText }]}>
            Sem dados novos há {Math.floor(staleHours / 24)}d. Toque em "Executar agora" para atualizar.
          </Text>
        </View>
      )}
      {/* Camada 1: Manchete visual do último resultado */}
      <RoutineLastResultCard bot={bot} runningNow={runningNow} onRunNow={onRunNow} />

      {/* Ações rápidas (evita botão duplicado no estado vazio) */}
      <View style={styles.heroActions}>
        {hasAnyResult && (
          <PressableScale
            containerStyle={styles.heroBtnFlex}
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
            onPress={onRunNow}
            disabled={runningNow}
          >
            {runningNow ? (
              <ActivityIndicator size="small" color={colors.bg} />
            ) : (
              <ProtoUiIcon name="play-arrow" size={18} color={colors.bg} />
            )}
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
              {runningNow ? 'Executando...' : 'Executar agora'}
            </Text>
          </PressableScale>
        )}

        <PressableScale
          containerStyle={styles.heroBtnFlex}
          onPress={onOpenChat}
          accessibilityLabel="Ajustar rotina"
        >
          <View
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: colors.bg,
                borderColor: colors.line,
                borderWidth: StyleSheet.hairlineWidth,
                borderRadius: 999,
              },
            ]}
          >
            <ProtoUiIcon name="edit" size={16} color={colors.ink} />
            <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>
              Ajustar rotina
            </Text>
          </View>
        </PressableScale>
      </View>

      {/* Camadas 2 e 3: Timeline de execuções */}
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
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>
          ATIVIDADE RECENTE ({runs.length})
        </Text>

        {runs.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhuma execução registrada ainda. Toque em "Executar agora" para testar.
          </Text>
        ) : (
          runs.slice(0, 8).map((run) => {
            const expanded = expandedRunId === run.id;
            const hasDetails =
              (run.verified ?? []).length > 0 ||
              (run.actions_done ?? []).length > 0 ||
              (run.pending ?? []).length > 0 ||
              (run.cant ?? []).length > 0;

            return (
              <TouchableOpacity
                key={run.id}
                activeOpacity={0.85}
                style={[styles.runBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}
                onPress={() => setExpandedRunId(expanded ? null : run.id)}
              >
                <View style={styles.runHead}>
                  <Text style={[styles.runStatus, { color: colors.ink }]}>
                    {RUN_STATUS_PT[run.status] || run.status} · {formatTimeAgoPt(run.ran_at)}
                  </Text>
                  {hasDetails && (
                    <ProtoUiIcon
                      name={expanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
                      size={18}
                      color={colors.muted}
                    />
                  )}
                </View>

                <Text style={[styles.runSummary, { color: colors.muted }]} numberOfLines={expanded ? undefined : 2}>
                  {run.summary}
                </Text>

                {/* Camada 2 & 3 expandidas sob demanda */}
                {expanded && hasDetails && (
                  <View style={[styles.detailsBox, { borderTopColor: colors.hairline }]}>
                    {(run.verified ?? []).length > 0 && (
                      <Text style={[styles.runList, { color: colors.acc }]}>
                        Verificado: {(run.verified ?? []).join('; ')}
                      </Text>
                    )}
                    {(run.actions_done ?? []).length > 0 && (
                      <Text style={[styles.runList, { color: colors.blue }]}>
                        Ações feitas: {(run.actions_done ?? []).join('; ')}
                      </Text>
                    )}
                    {(run.pending ?? []).length > 0 && (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.runList, { color: colors.orange }]}>
                          Aguardando: {(run.pending ?? []).join('; ')}
                        </Text>
                        {onResolvePending && (bot.pending ?? []).length > 0 && (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            <TouchableOpacity
                              activeOpacity={0.85}
                              onPress={() => onResolvePending(bot.id, bot.pending![0], 'allow_once')}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                                backgroundColor: colors.acc,
                              }}
                            >
                              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Aprovar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              activeOpacity={0.85}
                              onPress={() => onResolvePending(bot.id, bot.pending![0], 'deny')}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                                backgroundColor: withHexAlpha(colors.red, 0.14),
                              }}
                            >
                              <Text style={{ color: colors.red, fontSize: 12, fontWeight: '700' }}>Recusar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              activeOpacity={0.85}
                              onPress={() => onResolvePending(bot.id, bot.pending![0], 'always_allow')}
                              style={{
                                paddingHorizontal: 12,
                                paddingVertical: 7,
                                borderRadius: 999,
                                backgroundColor: withHexAlpha(colors.ink, 0.08),
                              }}
                            >
                              <Text style={{ color: colors.ink, fontSize: 12, fontWeight: '700' }}>Sempre permitir</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    )}
                    {(run.cant ?? []).length > 0 && (
                      <Text style={[styles.runList, { color: colors.red }]}>
                        Não consegui verificar: {(run.cant ?? []).join('; ')}
                      </Text>
                    )}
                  </View>
                )}
              </TouchableOpacity>
            );
          })
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 110, gap: 12 },
  staleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  staleBannerText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 12.5, lineHeight: 17 },
  heroActions: { flexDirection: 'row', gap: 8 },
  heroBtnFlex: { flex: 1 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  primaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  secondaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700' },
  card: { padding: 14, gap: 10 },
  sectionLabel: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  emptyText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  runBox: { padding: 12, borderRadius: 14, gap: 5 },
  runHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  runStatus: { fontFamily: 'Inter_700Bold', fontSize: 12.5, fontWeight: '700' },
  runSummary: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  detailsBox: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  runList: { fontFamily: 'Inter_400Regular', fontSize: 11.5, lineHeight: 16 },
});

export const RoutineActivityTab = BotActivityTab;
