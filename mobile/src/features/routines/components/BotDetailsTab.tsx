import React, { useState } from 'react';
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
import { PressableScale } from '../../../theme/vitoMotion';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { ActionPolicy, Bot } from '../types/routines';
import {
  formatTimeAgoPt,
  getAvailablePoliciesForAction,
  getPolicyLabel,
} from '../utils/routineHelpers';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { RoutineLastResultCard } from './results/RoutineLastResultCard';

const RUN_STATUS_PT: Record<string, string> = {
  ok: 'Concluída',
  ok_silent: 'Sem novidades',
  pending: 'Aguardando aprovação',
  error: 'Com falha',
  partial: 'Parcial',
};

export interface BotDetailsTabProps {
  bot: Bot;
  runningNow: boolean;
  onRunNow: () => void;
  onTalkWithVito?: () => void;
  onOpenAddSkill: () => void;
  onOpenAddAction: () => void;
  onOpenModelPicker: () => void;
  onUpdateActionPolicy: (actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => void;
  onRemoveSkill: (skillKey: string) => void;
  onUpgradeSkill: (skillKey: string) => void;
  onToggleQuiet: (quiet: boolean) => void;
  onDeleteBot: () => void;
}

export const BotDetailsTab: React.FC<BotDetailsTabProps> = ({
  bot,
  runningNow,
  onRunNow,
  onTalkWithVito,
  onOpenAddSkill,
  onOpenAddAction,
  onOpenModelPicker,
  onUpdateActionPolicy,
  onRemoveSkill,
  onUpgradeSkill,
  onToggleQuiet,
  onDeleteBot,
}) => {
  const { colors } = useTheme();
  const [openActions, setOpenActions] = useState(true);
  const [openSchedule, setOpenSchedule] = useState(false);
  const [openHistory, setOpenHistory] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {/* Card contextual do último resultado */}
      <RoutineLastResultCard bot={bot} runningNow={runningNow} onRunNow={onRunNow} />

      {/* Resumo da função + Executar agora */}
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
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Função da rotina</Text>
        <Text style={[styles.goalText, { color: colors.ink }]}>{bot.goal}</Text>
        <View style={styles.heroActions}>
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
          {onTalkWithVito && (
            <PressableScale
              containerStyle={styles.heroBtnFlex}
              onPress={onTalkWithVito}
              accessibilityLabel="Conversar sobre rotina"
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
                <ProtoUiIcon name="auto-awesome" size={16} color={colors.ink} />
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>
                  Conversar sobre rotina
                </Text>
              </View>
            </PressableScale>
          )}
        </View>
      </View>

      {/* Acordeão 1: Ações e Habilidades */}
      <View
        style={[
          styles.accordion,
          {
            backgroundColor: colors.bg,
            borderColor: colors.line,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: 22,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.accHeader}
          onPress={() => setOpenActions((p) => !p)}
        >
          <Text style={[styles.accTitle, { color: colors.ink }]}>
            Ações ({(bot.actions ?? []).length}) · Habilidades ({(bot.skills ?? []).length})
          </Text>
          <View style={{ transform: [{ rotate: openActions ? '180deg' : '0deg' }] }}>
            <ProtoUiIcon name="keyboard-arrow-down" size={22} color={colors.muted} />
          </View>
        </TouchableOpacity>

        {openActions && (
          <View style={styles.accBody}>
            {(bot.skills ?? []).map((skill) => (
              <View
                key={skill.skill_key}
                style={[styles.skillRow, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}
              >
                <View style={styles.rowCol}>
                  <Text style={[styles.itemTitle, { color: colors.ink }]}>
                    {skill.name} (v{skill.version})
                  </Text>
                  {skill.upgrade_available && (
                    <TouchableOpacity
                      style={[styles.upgradeBtn, { backgroundColor: colors.acc }]}
                      onPress={() => onUpgradeSkill(skill.skill_key)}
                    >
                      <Text style={[styles.upgradeText, { color: colors.onSuccess }]}>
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
                  style={[styles.actionRow, { borderTopColor: colors.line }]}
                >
                  <View style={styles.actionHead}>
                    <Text style={[styles.itemTitle, { color: colors.ink }]}>{act.label}</Text>
                    {act.app_connected === false && (
                      <Text style={[styles.warnText, { color: colors.orange }]}>
                        Precisa conectar {act.app_name || act.app_key}
                      </Text>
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
          </View>
        )}
      </View>

      {/* Acordeão 2: Quando executar + Alterar modelo */}
      <View
        style={[
          styles.accordion,
          {
            backgroundColor: colors.bg,
            borderColor: colors.line,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: 22,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.accHeader}
          onPress={() => setOpenSchedule((p) => !p)}
        >
          <Text style={[styles.accTitle, { color: colors.ink }]}>Quando executar</Text>
          <View style={{ transform: [{ rotate: openSchedule ? '180deg' : '0deg' }] }}>
            <ProtoUiIcon name="keyboard-arrow-down" size={22} color={colors.muted} />
          </View>
        </TouchableOpacity>
        {openSchedule && (
          <View style={styles.accBody}>
            <Text style={[styles.rowSub, { color: colors.ink }]}>
              {bot.trigger_label || 'Sob demanda'}
            </Text>
            <View style={styles.switchLine}>
              <Text style={[styles.itemTitle, { color: colors.ink }]}>Só avisar se mudar</Text>
              <VitoSwitch
                value={!!bot.quiet}
                onValueChange={onToggleQuiet}
              />
            </View>
            <PressableScale
              style={[styles.modelBtn, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}
              onPress={onOpenModelPicker}
            >
              <ProtoUiIcon name="psychology" size={18} color={colors.ink} />
              <View style={styles.rowCol}>
                <Text style={[styles.itemTitle, { color: colors.ink }]}>Alterar modelo</Text>
                <Text style={[styles.rowSub, { color: colors.muted }]}>
                  {bot.model_pref || 'Segue o padrão do Vito'}
                </Text>
              </View>
              <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
            </PressableScale>
          </View>
        )}
      </View>

      {/* Acordeão 3: Histórico e regras */}
      <View
        style={[
          styles.accordion,
          {
            backgroundColor: colors.bg,
            borderColor: colors.line,
            borderWidth: StyleSheet.hairlineWidth,
            borderRadius: 22,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.accHeader}
          onPress={() => setOpenHistory((p) => !p)}
        >
          <Text style={[styles.accTitle, { color: colors.ink }]}>Histórico e regras</Text>
          <View style={{ transform: [{ rotate: openHistory ? '180deg' : '0deg' }] }}>
            <ProtoUiIcon name="keyboard-arrow-down" size={22} color={colors.muted} />
          </View>
        </TouchableOpacity>
        {openHistory && (
          <View style={styles.accBody}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>EXECUÇÕES RECENTES</Text>
            {(bot.runs ?? []).length === 0 ? (
              <Text style={[styles.rowSub, { color: colors.muted }]}>
                Nenhuma execução registrada ainda.
              </Text>
            ) : (
              (bot.runs ?? []).slice(0, 5).map((run) => (
                <View
                  key={run.id}
                  style={[styles.runBox, { backgroundColor: withHexAlpha(colors.ink, 0.04) }]}
                >
                  <Text style={[styles.itemTitle, { color: colors.ink }]}>
                    {formatTimeAgoPt(run.ran_at)} · {RUN_STATUS_PT[run.status] || run.status}
                  </Text>
                  <Text style={[styles.rowSub, { color: colors.muted }]}>{run.summary}</Text>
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
                    <Text style={[styles.runList, { color: colors.orange }]}>
                      Aguardando: {(run.pending ?? []).join('; ')}
                    </Text>
                  )}
                  {(run.cant ?? []).length > 0 && (
                    <Text style={[styles.runList, { color: colors.red }]}>
                      Não consegui verificar: {(run.cant ?? []).join('; ')}
                    </Text>
                  )}
                </View>
              ))
            )}

            {(bot.memories ?? []).length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 8 }]}>
                  MEMÓRIA DA ROTINA
                </Text>
                {(bot.memories ?? []).map((m) => (
                  <Text key={m.id} style={[styles.rowSub, { color: colors.ink }]}>
                    • {m.content}
                  </Text>
                ))}
              </>
            )}

            {(bot.rules ?? []).length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { color: colors.muted, marginTop: 8 }]}>
                  REGRAS
                </Text>
                {(bot.rules ?? []).map((r, i) => (
                  <Text key={i} style={[styles.rowSub, { color: colors.ink }]}>
                    • {r}
                  </Text>
                ))}
              </>
            )}
          </View>
        )}
      </View>

      {/* Excluir rotina */}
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
  sectionLabel: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  goalText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20 },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroBtnFlex: { flex: 1, minWidth: 140 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 999 },
  primaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
  secondaryBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, paddingHorizontal: 14 },
  secondaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13.5, fontWeight: '700' },
  rowCol: { flex: 1, gap: 2 },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  accordion: { overflow: 'hidden' },
  accHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14 },
  accTitle: { fontFamily: 'Inter_700Bold', fontSize: 15, fontWeight: '700' },
  accBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  skillRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 14, gap: 8 },
  upgradeBtn: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  upgradeText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  actionRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  actionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
  warnText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, fontWeight: '600' },
  policyRow: { flexDirection: 'row', gap: 6 },
  policyChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  policyText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  addBtnsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10, borderRadius: 999 },
  addBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
  switchLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modelBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14 },
  runBox: { padding: 11, borderRadius: 14, gap: 4 },
  runList: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, borderRadius: 999, marginTop: 6 },
  deleteBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
});
