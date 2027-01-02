import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, BackHandler, Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { MOTION_CURVES } from '../../../theme/motion';
import { useBots } from '../hooks/useRoutines';
import { usePendingItems } from '../../tasks/hooks/usePendingItems';
import { chatPromptBus, tabNavigationBus } from '../../../services/dataSync';
import { StaggerItem, useReduceMotion } from '../../../theme/vitoMotion';
import { useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import {
  Bot,
  BotPendingApproval,
  BotTemplate,
  PendingResolutionDecision,
  SkillPackage,
} from '../types/routines';
import { getBotsHeaderSubtitle } from '../utils/routineHelpers';
import { BotsCatalogTab } from '../components/RoutinesCatalogTab';
import {
  NewBotChoiceSheet,
  SkillDetailSheet,
  SkillPickBotSheet,
} from '../components/RoutineCatalogSheets';
import { BotDetailView } from '../components/RoutineDetailView';
import { BotsMyTab } from '../components/RoutinesMyTab';
import { TemplateSheet } from '../components/TemplateSheet';

type BotsTab = 'my_bots' | 'catalog';

export interface BotsScreenProps {
  onSubViewChange?: (inSubView: boolean) => void;
  onSubtitleChange?: (subtitle: string) => void;
  createRequestId?: number;
}

export const BotsScreen: React.FC<BotsScreenProps> = ({
  onSubViewChange,
  onSubtitleChange,
  createRequestId,
}) => {
  const { colors } = useTheme();
  const { user } = useAuth();
  const reduceMotion = useReduceMotion();
  const layout = useResponsiveLayout();
  const tabFade = useSharedValue(1);
  const firstTabRender = useRef(true);
  const {
    bots,
    templates,
    skills,
    apps,
    loading,
    refreshing,
    error,
    isOfflineCache,
    syncStatus,
    syncWarning,
    onRefresh,
    retry,
    createBot,
    updateBot,
    toggleBot,
    deleteBot,
    runBot,
    loadBotDetails,
    resolvePending,
    updateActionPolicy,
    addAction,
    addSkill,
    removeSkill,
    upgradeSkill,
    habitTick,
    adjustRoutine,
  } = useBots(user?.id);

  const [activeTab, setActiveTab] = useState<BotsTab>('my_bots');

  useEffect(() => {
    if (firstTabRender.current) {
      firstTabRender.current = false;
      return;
    }
    if (reduceMotion) {
      cancelAnimation(tabFade);
      tabFade.value = 1;
      return;
    }
    const [x1, y1, x2, y2] = MOTION_CURVES.q;
    cancelAnimation(tabFade);
    tabFade.value = Platform.OS === 'android' ? 0.88 : 0;
    tabFade.value = withTiming(1, {
      duration: Platform.OS === 'android' ? 160 : 240,
      easing: Easing.bezier(x1, y1, x2, y2),
    });
    return () => cancelAnimation(tabFade);
  }, [activeTab, reduceMotion, tabFade]);

  const tabContentStyle = useAnimatedStyle(() => ({
    flex: 1,
    opacity: tabFade.value,
    transform: [{ translateY: interpolate(tabFade.value, [0, 1], [8, 0], Extrapolation.CLAMP) }],
  }));
  const [selectedBotId, setSelectedBotId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [runningBotId, setRunningBotId] = useState<string | null>(null);

  const [showNewBotChoice, setShowNewBotChoice] = useState(false);

  const [selectedTemplate, setSelectedTemplate] = useState<BotTemplate | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<SkillPackage | null>(null);
  const [pickBotSkill, setPickBotSkill] = useState<SkillPackage | null>(null);
  const pendingStore = usePendingItems();
  const activePendingItems = useMemo(
    () => pendingStore.items.filter((item) => item.status !== 'done'),
    [pendingStore.items]
  );

  const selectedBot = useMemo(
    () => bots.find((b) => b.id === selectedBotId) ?? null,
    [bots, selectedBotId]
  );

  useEffect(() => {
    onSubViewChange?.(!!selectedBot);
  }, [selectedBot, onSubViewChange]);

  useEffect(() => {
    onSubtitleChange?.(getBotsHeaderSubtitle(bots));
  }, [bots, onSubtitleChange]);

  const firstCreateRender = useRef(true);
  useEffect(() => {
    if (firstCreateRender.current) {
      firstCreateRender.current = false;
      return;
    }
    if ((createRequestId ?? 0) > 0) {
      setShowNewBotChoice(true);
    }
  }, [createRequestId]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedBot) {
        setSelectedBotId(null);
        return true;
      }
      if (activeTab === 'catalog') {
        setActiveTab('my_bots');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectedBot, activeTab]);

  const handleResolvePending = useCallback(
    async (
      botId: string,
      pending: BotPendingApproval,
      decision: PendingResolutionDecision
    ) => {
      setResolvingId(pending.confirmation_id);
      try {
        await resolvePending(botId, pending.confirmation_id, decision, pending.always_ask);
      } catch (err) {
        Alert.alert(
          'Não permitido',
          err instanceof Error ? err.message : 'Não foi possível resolver esta aprovação.'
        );
      } finally {
        setResolvingId(null);
      }
    },
    [resolvePending]
  );

  const handleAskVito = useCallback((prompt?: string) => {
    if (prompt) {
      chatPromptBus.askAssistant(prompt);
    } else {
      tabNavigationBus.notify('chat');
    }
  }, []);

  if (selectedBot) {
    return (
      <BotDetailView
        bot={selectedBot}
        skills={skills}
        apps={apps}
        onBack={() => setSelectedBotId(null)}
        onToggle={async (b) => {
          await toggleBot(b);
        }}
        onUpdateBot={async (id, payload) => {
          await updateBot(id, payload);
        }}
        onDeleteBot={deleteBot}
        onRunNow={async (id) => {
          await runBot(id);
        }}
        onTalkWithVito={(routine) => {
          chatPromptBus.askAssistant(
            `Estou com o contexto da rotina "${routine.title}" carregado. O que você gostaria de consultar, executar ou ajustar?`,
            'routine',
            'triggers',
            routine.id
          );
        }}
        onRefreshBot={loadBotDetails}
        onResolvePending={handleResolvePending}
        onUpdateActionPolicy={(botId, actionKey, policy, alwaysAsk) => {
          updateActionPolicy(botId, actionKey, policy, alwaysAsk).catch((err) => {
            Alert.alert('Ação protegida', err instanceof Error ? err.message : 'Operação recusada.');
          });
        }}
        onAddAction={(botId, actionKey, policy, alwaysAsk) => {
          addAction(botId, actionKey, policy, alwaysAsk).catch((err) => {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao adicionar ação.');
          });
        }}
        onAddSkill={(botId, skillKey) => {
          addSkill(botId, skillKey).catch((err) => {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao adicionar habilidade.');
          });
        }}
        onRemoveSkill={(botId, skillKey) => {
          removeSkill(botId, skillKey).catch((err) => {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao remover habilidade.');
          });
        }}
        onUpgradeSkill={(botId, skillKey) => {
          upgradeSkill(botId, skillKey).catch((err) => {
            Alert.alert('Erro', err instanceof Error ? err.message : 'Falha ao atualizar habilidade.');
          });
        }}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      {/* Segmento 2 abas: Minhas rotinas | Catálogo (VitoOrgControl DS v6) */}
      <StaggerItem index={0} style={styles.segmentContainer}>
        <VitoOrgControl<BotsTab>
          variant="segmented"
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              key: 'my_bots',
              label: 'Minhas rotinas',
              badge: bots.length > 0 ? bots.length : undefined,
            },
            { key: 'catalog', label: 'Catálogo' },
          ]}
        />
      </StaggerItem>

      <StaggerItem index={1} style={[{ flex: 1, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }]}>
      <Animated.View style={tabContentStyle}>
        {activeTab === 'my_bots' ? (
          <BotsMyTab
            bots={bots}
            pendingItems={activePendingItems}
            loading={loading}
            refreshing={refreshing}
            error={error}
            isOfflineCache={isOfflineCache}
            syncStatus={syncStatus}
            syncWarning={syncWarning}
            onRefresh={onRefresh}
            onRetry={retry}
            onOpenBot={(b: Bot) => {
              setSelectedBotId(b.id);
              void loadBotDetails(b.id);
            }}
            onToggleBot={(b: Bot) => {
              toggleBot(b).catch(() => {
                Alert.alert('Erro', 'Não foi possível alterar o status da rotina.');
              });
            }}
            onRunBot={async (b: Bot) => {
              if (runningBotId) return;
              setRunningBotId(b.id);
              try {
                await runBot(b.id);
              } catch (err) {
                Alert.alert(
                  'Não foi possível executar',
                  err instanceof Error ? err.message : 'Tente novamente em instantes.',
                );
              } finally {
                setRunningBotId(null);
              }
            }}
            onResolvePending={handleResolvePending}
            onAdjustPending={async (botId, message) => {
              try {
                await adjustRoutine(botId, message);
              } catch {
                Alert.alert('Erro', 'Não foi possível enviar o ajuste agora.');
              }
            }}
            onHabitTick={(botId, action, delta) => {
              void habitTick(botId, action, delta);
            }}
            onResolvePendingItemWithVito={(item) =>
              handleAskVito(
                `Me ajude a resolver esta pendência: "${item.title}"${item.description ? ` (${item.description})` : ''}.`,
              )
            }
            onDismissPendingItem={(item) => void pendingStore.remove(item.id)}
            onAskVitoChip={(prompt) => handleAskVito(prompt)}
            onOpenCatalog={() => setActiveTab('catalog')}
            onCreateRoutineFromScratch={() =>
              handleAskVito('Quero criar uma nova rotina personalizada. Me ajude a definir o objetivo e quando ela deve rodar.')
            }
            resolvingId={resolvingId}
            runningBotId={runningBotId}
          />
        ) : (
          <BotsCatalogTab
            templates={templates}
            skills={skills}
            apps={apps}
            onSelectTemplate={(tpl) => setSelectedTemplate(tpl)}
            onSelectSkill={(sk) => setSelectedSkill(sk)}
            onCreateRoutineFromScratch={() =>
              handleAskVito('Quero criar uma nova rotina personalizada. Me ajude a definir o objetivo e quando ela deve rodar.')
            }
            onRoutineCompiled={async (routineId) => {
              await onRefresh();
              setActiveTab('my_bots');
              if (routineId) {
                setSelectedBotId(routineId);
                void loadBotDetails(routineId);
              }
            }}
          />
        )}
      </Animated.View>
      </StaggerItem>

      <NewBotChoiceSheet
        visible={showNewBotChoice}
        onClose={() => setShowNewBotChoice(false)}
        onChooseCatalog={() => setActiveTab('catalog')}
        onChooseAskVito={() =>
          handleAskVito('Quero criar uma nova rotina personalizada. Me ajude a definir o objetivo e a frequência.')
        }
      />

      <TemplateSheet
        visible={!!selectedTemplate}
        template={selectedTemplate}
        apps={apps}
        skills={skills}
        onClose={() => setSelectedTemplate(null)}
        onActivate={async (tpl, options) => {
          const created = await createBot({
            template_key: tpl.key,
            goal: options?.goal,
          });
          if (options?.quietOnlyOnChange) {
            await updateBot(created.id, { quiet: true, quiet_only_on_change: true }).catch(() => {});
          }
          setActiveTab('my_bots');
          setSelectedBotId(created.id);
        }}
      />

      <SkillDetailSheet
        visible={!!selectedSkill}
        skill={selectedSkill}
        onClose={() => setSelectedSkill(null)}
        onApplyToBot={(sk) => setPickBotSkill(sk)}
      />

      <SkillPickBotSheet
        visible={!!pickBotSkill}
        skill={pickBotSkill}
        bots={bots}
        onClose={() => setPickBotSkill(null)}
        onPickBot={(botId, skillKey) => {
          addSkill(botId, skillKey).catch(() => {
            Alert.alert('Erro', 'Não foi possível aplicar a habilidade nesta rotina.');
          });
          setActiveTab('my_bots');
          setSelectedBotId(botId);
          void loadBotDetails(botId);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  segmentContainer: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 8,
  },
});

export const RoutinesScreen = BotsScreen;
