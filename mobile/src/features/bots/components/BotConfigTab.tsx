import React, { useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { PressableScale } from '../../../theme/vitoMotion';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import {
  ActionPolicy,
  Bot,
  BotTriggerRule,
  UpdateBotPayload,
} from '../types/bots';
import {
  getAvailablePoliciesForAction,
  getPolicyLabel,
} from '../utils/botsHelpers';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';

const SCHEDULE_PRESETS: readonly BotTriggerRule[] = [
  { kind: 'schedule', label: 'Todo dia de manhã', cron: '0 8 * * *' },
  { kind: 'schedule', label: 'Todo dia às 09:00', cron: '0 9 * * *' },
  { kind: 'schedule', label: 'Todo dia à noite', cron: '0 20 * * *' },
  { kind: 'schedule', label: 'A cada hora', cron: '0 * * * *' },
  { kind: 'condition', label: 'Sob demanda' },
];

export interface BotConfigTabProps {
  bot: Bot;
  onUpdateBot: (payload: UpdateBotPayload) => Promise<void>;
  onOpenAddSkill: () => void;
  onOpenAddAction: () => void;
  onOpenModelPicker: () => void;
  onUpdateActionPolicy: (actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => void;
  onRemoveSkill: (skillKey: string) => void;
  onUpgradeSkill: (skillKey: string) => void;
  onDeleteBot: () => void;
  onTeachMemoryInChat: (prompt: string) => void;
}

export const BotConfigTab: React.FC<BotConfigTabProps> = ({
  bot,
  onUpdateBot,
  onOpenAddSkill,
  onOpenAddAction,
  onOpenModelPicker,
  onUpdateActionPolicy,
  onRemoveSkill,
  onUpgradeSkill,
  onDeleteBot,
  onTeachMemoryInChat,
}) => {
  const { colors } = useTheme();
  const [goalDraft, setGoalDraft] = useState(bot.goal || '');
  const [savingGoal, setSavingGoal] = useState(false);
  const [customTime, setCustomTime] = useState('');

  useEffect(() => {
    setGoalDraft(bot.goal || '');
  }, [bot.id, bot.goal]);

  const currentTriggerLabel = (bot.trigger_label || 'Sob demanda').trim();
  const matchesPreset = SCHEDULE_PRESETS.some((p) => p.label === currentTriggerLabel);

  const handleApplyCustomTime = () => {
    const match = customTime.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return;
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return;
    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    void onUpdateBot({
      triggers: [
        {
          kind: 'schedule',
          label: `Todo dia às ${hh}:${mm}`,
          cron: `${minute} ${hour} * * *`,
        },
      ],
    });
    setCustomTime('');
  };

  const goalDirty = goalDraft.trim() !== (bot.goal || '').trim();

  const handleSaveGoal = async () => {
    if (!goalDirty || savingGoal) return;
    setSavingGoal(true);
    try {
      await onUpdateBot({ goal: goalDraft.trim() });
    } finally {
      setSavingGoal(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* Objetivo */}
      <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>OBJETIVO DA ROTINA</Text>
        <TextInput
          value={goalDraft}
          onChangeText={setGoalDraft}
          multiline
          placeholder="Descreva o que esta rotina deve acompanhar"
          placeholderTextColor={colors.muted}
          style={[
            styles.goalInput,
            {
              color: colors.ink,
              backgroundColor: withHexAlpha(colors.ink, 0.04),
              borderColor: colors.hairline,
            },
          ]}
        />
        {goalDirty && (
          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: colors.ink }]}
            onPress={() => void handleSaveGoal()}
            disabled={savingGoal}
          >
            <Text style={[styles.saveBtnText, { color: colors.bg }]}>
              {savingGoal ? 'Salvando...' : 'Salvar objetivo'}
            </Text>
          </TouchableOpacity>
        )}
      </VitoGlassSurface>

      {/* Quando executar e canal */}
      <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>QUANDO EXECUTAR</Text>
        <View style={styles.presetRow}>
          {!matchesPreset && (
            <View style={[styles.presetChip, { backgroundColor: colors.ink }]}>
              <Text style={[styles.presetChipText, { color: colors.bg }]}>
                {currentTriggerLabel}
              </Text>
            </View>
          )}
          {SCHEDULE_PRESETS.map((preset) => {
            const active = currentTriggerLabel === preset.label;
            return (
              <TouchableOpacity
                key={preset.label}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? colors.ink : withHexAlpha(colors.ink, 0.06),
                  },
                ]}
                onPress={() => void onUpdateBot({ triggers: [preset] })}
              >
                <Text
                  style={[
                    styles.presetChipText,
                    { color: active ? colors.bg : colors.ink },
                  ]}
                >
                  {preset.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.customTimeRow}>
          <TextInput
            value={customTime}
            onChangeText={setCustomTime}
            placeholder="Horário livre (ex.: 08:30)"
            placeholderTextColor={colors.muted}
            keyboardType="numbers-and-punctuation"
            maxLength={5}
            style={[
              styles.customTimeInput,
              {
                color: colors.ink,
                backgroundColor: withHexAlpha(colors.ink, 0.04),
                borderColor: colors.hairline,
              },
            ]}
          />
          <TouchableOpacity
            style={[
              styles.applyTimeBtn,
              {
                backgroundColor: /^\d{1,2}:\d{2}$/.test(customTime.trim())
                  ? colors.ink
                  : withHexAlpha(colors.ink, 0.1),
              },
            ]}
            disabled={!/^\d{1,2}:\d{2}$/.test(customTime.trim())}
            onPress={handleApplyCustomTime}
          >
            <Text
              style={[
                styles.applyTimeText,
                {
                  color: /^\d{1,2}:\d{2}$/.test(customTime.trim())
                    ? colors.bg
                    : colors.muted,
                },
              ]}
            >
              Aplicar
            </Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.switchLine, { borderTopColor: colors.hairline }]}>
          <View style={styles.rowCol}>
            <Text style={[styles.itemTitle, { color: colors.ink }]}>Só avisar se mudar</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>
              Evita pushes repetidos quando não há novidade
            </Text>
          </View>
          <VitoSwitch
            value={!!bot.quiet}
            onValueChange={(quiet) => void onUpdateBot({ quiet })}
          />
        </View>
      </VitoGlassSurface>

      {/* Habilidades e Ações */}
      <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>
          HABILIDADES ({(bot.skills ?? []).length}) E INTEGRAÇÕES ({(bot.actions ?? []).length})
        </Text>

        {(bot.skills ?? []).map((skill) => (
          <View
            key={skill.skill_key}
            style={[styles.skillRow, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}
          >
            <View style={styles.rowCol}>
              <Text style={[styles.itemTitle, { color: colors.ink }]}>
                {skill.name} (v{skill.version})
              </Text>
              {skill.description ? (
                <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={2}>
                  {skill.description}
                </Text>
              ) : null}
              {skill.upgrade_available && (
                <TouchableOpacity
                  style={[styles.upgradeBtn, { backgroundColor: colors.acc }]}
                  onPress={() => onUpgradeSkill(skill.skill_key)}
                >
                  <Text style={styles.upgradeText}>
                    Atualizar para v{skill.upgrade_available.new_version}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity onPress={() => onRemoveSkill(skill.skill_key)}>
              <ProtoUiIcon name="close" size={18} color={colors.muted} />
            </TouchableOpacity>
          </View>
        ))}

        {(bot.actions ?? []).map((act) => {
          const policies = getAvailablePoliciesForAction(act.action_key, act.always_ask);
          return (
            <View
              key={act.action_key}
              style={[styles.actionRow, { borderTopColor: colors.hairline }]}
            >
              <View style={styles.actionHead}>
                <Text style={[styles.itemTitle, { color: colors.ink }]}>{act.label}</Text>
                {act.app_connected === false && (
                  <TouchableOpacity
                    style={[styles.connectBadge, { borderColor: colors.orange }]}
                    onPress={navigateToIntegrations}
                  >
                    <Text style={[styles.connectBadgeText, { color: colors.orange }]}>
                      Conectar {act.app_name || act.app_key}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.policyRow}>
                {policies.map((pol) => {
                  const selected = act.policy === pol;
                  return (
                    <PressableScale
                      key={pol}
                      style={[
                        styles.policyChip,
                        {
                          backgroundColor: selected ? colors.ink : withHexAlpha(colors.ink, 0.06),
                        },
                      ]}
                      onPress={() => onUpdateActionPolicy(act.action_key, pol, act.always_ask)}
                    >
                      <Text
                        style={[
                          styles.policyText,
                          { color: selected ? colors.bg : colors.muted },
                        ]}
                      >
                        {getPolicyLabel(pol)}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          );
        })}

        <View style={styles.addBtnsRow}>
          <PressableScale
            containerStyle={{ flex: 1 }}
            style={[styles.addBtn, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}
            onPress={onOpenAddSkill}
          >
            <ProtoUiIcon name="add" size={16} color={colors.ink} />
            <Text style={[styles.addBtnText, { color: colors.ink }]}>Habilidade</Text>
          </PressableScale>
          <PressableScale
            containerStyle={{ flex: 1 }}
            style={[styles.addBtn, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}
            onPress={onOpenAddAction}
          >
            <ProtoUiIcon name="add" size={16} color={colors.ink} />
            <Text style={[styles.addBtnText, { color: colors.ink }]}>Ação</Text>
          </PressableScale>
        </View>
      </VitoGlassSurface>

      {/* Memória e Regras */}
      <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>MEMÓRIA E REGRAS</Text>
        {(bot.memories ?? []).length === 0 && (bot.rules ?? []).length === 0 ? (
          <Text style={[styles.rowSub, { color: colors.muted }]}>
            Nenhuma memória ou regra registrada ainda.
          </Text>
        ) : (
          <>
            {(bot.memories ?? []).map((m) => (
              <Text key={m.id} style={[styles.memoryLine, { color: colors.ink }]}>
                • {m.content}
              </Text>
            ))}
            {(bot.rules ?? []).map((r, idx) => (
              <Text key={`rule-${idx}`} style={[styles.memoryLine, { color: colors.muted }]}>
                Regra: {r}
              </Text>
            ))}
          </>
        )}
        <TouchableOpacity
          style={[styles.teachBtn, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}
          onPress={() => onTeachMemoryInChat('Quero que você lembre desta preferência nesta rotina: ')}
        >
          <ProtoUiIcon name="auto-awesome" size={15} color={colors.ink} />
          <Text style={[styles.teachBtnText, { color: colors.ink }]}>Ensinar preferência no chat</Text>
        </TouchableOpacity>
      </VitoGlassSurface>

      {/* Modelo */}
      <VitoGlassSurface variant="card" borderRadius={22} style={styles.card}>
        <PressableScale style={styles.modelBtn} onPress={onOpenModelPicker}>
          <ProtoUiIcon name="psychology" size={18} color={colors.ink} />
          <View style={styles.rowCol}>
            <Text style={[styles.itemTitle, { color: colors.ink }]}>Modelo de IA</Text>
            <Text style={[styles.rowSub, { color: colors.muted }]}>
              {bot.model_pref || 'Segue o padrão do Vito'}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </PressableScale>
      </VitoGlassSurface>

      {/* Excluir */}
      <PressableScale
        style={[styles.deleteBtn, { backgroundColor: colors.redBg }]}
        onPress={onDeleteBot}
      >
        <ProtoUiIcon name="delete-outline" size={18} color={colors.red} />
        <Text style={[styles.deleteBtnText, { color: colors.red }]}>Excluir rotina</Text>
      </PressableScale>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: { padding: 16, paddingBottom: 110, gap: 12 },
  card: { padding: 14, gap: 10 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  goalInput: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    fontSize: 13.5,
    lineHeight: 19,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  saveBtn: {
    alignSelf: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  saveBtnText: { fontSize: 12.5, fontWeight: '700' },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  presetChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  presetChipText: { fontSize: 12, fontWeight: '600' },
  customTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customTimeInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  applyTimeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  applyTimeText: { fontSize: 12.5, fontWeight: '700' },
  switchLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  rowCol: { flex: 1, gap: 2 },
  rowSub: { fontSize: 12, lineHeight: 17 },
  itemTitle: { fontSize: 13, fontWeight: '700' },
  skillRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 14, gap: 8 },
  upgradeBtn: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  upgradeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  actionRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  actionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  connectBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  connectBadgeText: { fontSize: 11, fontWeight: '700' },
  policyRow: { flexDirection: 'row', gap: 6 },
  policyChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  policyText: { fontSize: 11, fontWeight: '700' },
  addBtnsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10, borderRadius: 999 },
  addBtnText: { fontSize: 13, fontWeight: '700' },
  memoryLine: { fontSize: 13, lineHeight: 18 },
  teachBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 999 },
  teachBtnText: { fontSize: 12.5, fontWeight: '600' },
  modelBtn: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, borderRadius: 999, marginTop: 4 },
  deleteBtnText: { fontSize: 14, fontWeight: '700' },
});
