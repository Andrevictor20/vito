import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { PressableScale } from '../../../theme/vitoMotion';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import type { ActionPolicy, Bot } from '../types/routines';
import { getAvailablePoliciesForAction, getPolicyLabel } from '../utils/routineHelpers';

export interface BotConfigCapabilitiesCardProps {
  bot: Bot;
  onOpenAddSkill: () => void;
  onOpenAddAction: () => void;
  onUpdateActionPolicy: (actionKey: string, policy: ActionPolicy, alwaysAsk?: boolean) => void;
  onRemoveSkill: (skillKey: string) => void;
  onUpgradeSkill: (skillKey: string) => void;
}

export const BotConfigCapabilitiesCard: React.FC<BotConfigCapabilitiesCardProps> = ({
  bot,
  onOpenAddSkill,
  onOpenAddAction,
  onUpdateActionPolicy,
  onRemoveSkill,
  onUpgradeSkill,
}) => {
  const { colors } = useTheme();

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
    </View>
  );
};

const styles = StyleSheet.create({
  card: { padding: 14, gap: 10 },
  sectionLabel: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  rowCol: { flex: 1, gap: 2 },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  itemTitle: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
  skillRow: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 14, gap: 8 },
  upgradeBtn: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  upgradeText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  actionRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  actionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  connectBadge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  connectBadgeText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  policyRow: { flexDirection: 'row', gap: 6 },
  policyChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999 },
  policyText: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700' },
  addBtnsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10, borderRadius: 999 },
  addBtnText: { fontFamily: 'Inter_700Bold', fontSize: 13, fontWeight: '700' },
});
