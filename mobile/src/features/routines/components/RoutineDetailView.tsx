import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { PressableScale } from '../../../theme/vitoMotion';
import { api } from '../../../services/api';
import { navigateToAiProviders } from '../../../navigation/navigationRef';
import type { ModelProviderGroup, ReasoningEffort } from '../../../types/aiProviders';
import { formatRoutineCategoryPt } from '../utils/routineHelpers';
import { resolveRoutineArchetype } from '../utils/routinesOnda1Helpers';
import { Routines2Api } from '../services/routinesApi';
import {
  ActionPolicy,
  Bot,
  BotAppInfo,
  BotPendingApproval,
  PendingResolutionDecision,
  SkillPackage,
  UpdateBotPayload,
} from '../types/routines';
import { ModelPickerSheet } from '../../profile/components/ai/ModelPickerSheet';
import { ConfirmDeleteModal } from '../../../components/ui/ConfirmDeleteModal';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { AddActionSheet, AddSkillSheet } from './RoutineCatalogSheets';
import { BotActivityTab } from './RoutineActivityTab';
import { BotConfigTab } from './RoutineConfigTab';
import { RoutineAdjustSheet } from './RoutineAdjustSheet';
import { RoutineIconBadge } from './RoutineIconBadge';

type DetailTab = 'activity' | 'config';

export interface BotDetailViewProps {
  bot: Bot;
  skills: SkillPackage[];
  apps: BotAppInfo[];
  onBack: () => void;
  onToggle: (bot: Bot) => Promise<void>;
  onUpdateBot: (id: string, payload: UpdateBotPayload) => Promise<void>;
  onDeleteBot: (id: string) => Promise<void>;
  onRunNow: (id: string) => Promise<void>;
  onTalkWithVito?: (bot: Bot) => void;
  onRefreshBot?: (id: string) => Promise<Bot | null | void>;
  onResolvePending?: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  onUpdateActionPolicy: (
    botId: string,
    actionKey: string,
    policy: ActionPolicy,
    alwaysAsk?: boolean
  ) => void;
  onAddAction: (botId: string, actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => void;
  onAddSkill: (botId: string, skillKey: string) => void;
  onRemoveSkill: (botId: string, skillKey: string) => void;
  onUpgradeSkill: (botId: string, skillKey: string) => void;
}

export const BotDetailView: React.FC<BotDetailViewProps> = ({
  bot,
  skills,
  apps,
  onBack,
  onToggle,
  onUpdateBot,
  onResolvePending,
  onDeleteBot,
  onRunNow,
  onTalkWithVito,
  onRefreshBot,
  onUpdateActionPolicy,
  onAddAction,
  onAddSkill,
  onRemoveSkill,
  onUpgradeSkill,
}) => {
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState<DetailTab>('activity');
  const [showAdjustSheet, setShowAdjustSheet] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [showAddAction, setShowAddAction] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [modelGroups, setModelGroups] = useState<ModelProviderGroup[]>([]);
  const [inheritedModel, setInheritedModel] = useState<string>('srv:auto');

  useEffect(() => {
    if (!showModelPicker) return;
    Promise.all([
      api.aiProviders.listSelectableModels().catch(() => []),
      api.aiProviders.getPreferences().catch(() => ({ default_model: 'srv:auto', default_effort: 'auto' })),
    ]).then(([groups, prefs]) => {
      setModelGroups(groups);
      setInheritedModel(prefs.default_model || 'srv:auto');
    });
  }, [showModelPicker]);

  const handleRunNow = async () => {
    if (runningNow) return;
    setRunningNow(true);
    try {
      await onRunNow(bot.id);
    } finally {
      setRunningNow(false);
    }
  };

  const isActive = bot.status === 'active';
  const archetype = resolveRoutineArchetype(bot);
  const archetypeLabel =
    archetype === 'habit'
      ? 'Hábito'
      : archetype === 'monitor'
        ? 'Monitor'
        : 'Agente';
  const honestStateLabel =
    !isActive
      ? 'Pausada'
      : bot.last_outcome === 'needs_auth'
        ? 'Precisa conectar'
        : bot.last_outcome === 'stale_data'
          ? 'Desatualizada'
          : bot.last_outcome === 'deferred_busy'
            ? 'Adiada (reunião)'
            : 'Ativa';

  const handleQuickAdjust = async (message: string) => {
    try {
      await new Routines2Api(api).sendAdjustment(bot.id, message);
      await onRefreshBot?.(bot.id);
    } catch {
      Alert.alert('Ajuste', 'Não foi possível aplicar este ajuste agora.');
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {/* Cabeçalho */}
      <View style={styles.header}>
        <PressableScale
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <View
            style={[
              styles.backBtn,
              {
                borderRadius: 21,
                backgroundColor: colors.bg,
                borderColor: colors.line,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
          </View>
        </PressableScale>
        <RoutineIconBadge
          size={52}
          icon={bot.icon}
          color={bot.color}
          category={bot.category}
        />
        <View style={styles.headerCol}>
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {bot.title}
          </Text>
          <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={1}>
            {formatRoutineCategoryPt(bot.category)} · {archetypeLabel} · {honestStateLabel}
          </Text>
        </View>
        <VitoSwitch
          value={isActive}
          onValueChange={() => onToggle(bot)}
        />
      </View>

      <View style={styles.segWrap}>
        <VitoOrgControl
          variant="segmented"
          value={activeTab}
          onChange={(key) => setActiveTab(key as DetailTab)}
          options={[
            { key: 'activity', label: 'Visão geral' },
            { key: 'config', label: 'Configurar' },
          ]}
        />
      </View>

      {activeTab === 'activity' ? (
        <BotActivityTab
          bot={bot}
          runningNow={runningNow}
          onRunNow={handleRunNow}
          onOpenChat={() => setShowAdjustSheet(true)}
          onResolvePending={onResolvePending}
        />
      ) : (
        <BotConfigTab
          bot={bot}
          onUpdateBot={(payload) => onUpdateBot(bot.id, payload)}
          onQuickAdjust={handleQuickAdjust}
          onOpenAddSkill={() => setShowAddSkill(true)}
          onOpenAddAction={() => setShowAddAction(true)}
          onOpenModelPicker={() => setShowModelPicker(true)}
          onUpdateActionPolicy={(actionKey, policy, alwaysAsk) =>
            onUpdateActionPolicy(bot.id, actionKey, policy, alwaysAsk)
          }
          onRemoveSkill={(skillKey) => onRemoveSkill(bot.id, skillKey)}
          onUpgradeSkill={(skillKey) => onUpgradeSkill(bot.id, skillKey)}
          onDeleteBot={() => setShowDeleteConfirm(true)}
          onTeachMemoryInChat={() => setShowAdjustSheet(true)}
        />
      )}

      <PressableScale
        onPress={() => setShowAdjustSheet(true)}
        accessibilityRole="button"
      >
        <View
          style={[
            styles.adjustBar,
            {
              backgroundColor: colors.bg,
              borderColor: colors.line,
            },
          ]}
        >
          <Text style={[styles.adjustPlaceholder, { color: colors.muted }]}>
            Pedir ajuste nesta rotina...
          </Text>
          <View style={[styles.adjustMicBadge, { backgroundColor: colors.ink }]}>
            <ProtoUiIcon name="mic" size={16} color={colors.bg} />
          </View>
        </View>
      </PressableScale>

      <RoutineAdjustSheet
        client={api}
        visible={showAdjustSheet}
        routineId={bot.id}
        chips={['Só dias úteis', 'Das 8h às 22h', 'Adiar em reunião', 'Pausar até segunda', 'Alarme crítico']}
        onClose={() => setShowAdjustSheet(false)}
        onApplied={() => {
          void onRefreshBot?.(bot.id);
        }}
      />

      <AddSkillSheet
        visible={showAddSkill}
        skills={skills}
        existingSkillKeys={(bot.skills ?? []).map((s) => s.skill_key)}
        onClose={() => setShowAddSkill(false)}
        onAddSkill={(skillKey) => onAddSkill(bot.id, skillKey)}
      />

      <AddActionSheet
        visible={showAddAction}
        apps={apps}
        existingActionKeys={(bot.actions ?? []).map((a) => a.action_key)}
        onClose={() => setShowAddAction(false)}
        onAddAction={(actionKey, policy, alwaysAsk) =>
          onAddAction(bot.id, actionKey, policy, alwaysAsk)
        }
      />

      <ModelPickerSheet
        visible={showModelPicker}
        onClose={() => setShowModelPicker(false)}
        scopeLabel="Padrão desta rotina"
        allowInherit={true}
        selectedModel={bot.model_pref}
        inheritedModel={inheritedModel}
        selectedEffort={(bot.effort_pref as ReasoningEffort) || 'auto'}
        groups={modelGroups}
        onSelectModel={(modelVal) => {
          api.aiProviders
            .updateBotModel(bot.id, {
              model_pref: modelVal ?? '',
              effort_pref: (bot.effort_pref as ReasoningEffort) || 'auto',
            })
            .then(() => onRefreshBot?.(bot.id))
            .catch(() => {
              Alert.alert('Erro', 'Não foi possível salvar o modelo da rotina.');
            });
        }}
        onSelectEffort={(effort) => {
          api.aiProviders
            .updateBotModel(bot.id, {
              model_pref: bot.model_pref || '',
              effort_pref: effort,
            })
            .then(() => onRefreshBot?.(bot.id))
            .catch(() => {
              Alert.alert('Erro', 'Não foi possível salvar o nível de raciocínio.');
            });
        }}
        onManageProviders={() => {
          setShowModelPicker(false);
          navigateToAiProviders();
        }}
      />

      <ConfirmDeleteModal
        visible={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={async () => {
          setShowDeleteConfirm(false);
          await onDeleteBot(bot.id);
          onBack();
        }}
        title="Excluir rotina?"
        message={`A rotina "${bot.title}" e suas regras serão removidas permanentemente.`}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 12,
  },
  backBtn: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCol: { flex: 1, gap: 1 },
  title: {
    fontFamily: 'Inter_500Medium',
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '500',
    letterSpacing: -0.42,
  },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
  segWrap: { paddingHorizontal: 20, paddingVertical: 8 },
  adjustBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  adjustPlaceholder: { fontFamily: 'Inter_400Regular', fontSize: 14 },
  adjustMicBadge: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});

export const RoutineDetailView = BotDetailView;
