import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import { BotAppInfo, BotTemplate, SkillPackage } from '../types/bots';
import {
  buildGoalWithSetupAnswers,
  getSkillDisplayName,
} from '../utils/botsHelpers';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { RoutineIconBadge } from './RoutineIconBadge';

export interface TemplateActivationOptions {
  goal?: string;
  quietOnlyOnChange?: boolean;
  setupAnswers?: Record<number, string>;
}

export interface TemplateSheetProps {
  visible: boolean;
  template: BotTemplate | null;
  apps: BotAppInfo[];
  skills?: SkillPackage[];
  onClose: () => void;
  onActivate: (template: BotTemplate, options?: TemplateActivationOptions) => Promise<void>;
}

export const TemplateSheet: React.FC<TemplateSheetProps> = ({
  visible,
  template,
  apps,
  skills = [],
  onClose,
  onActivate,
}) => {
  const { colors } = useTheme();
  const [activating, setActivating] = useState(false);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [quietOnlyOnChange, setQuietOnlyOnChange] = useState(false);

  useEffect(() => {
    if (visible && template) {
      setAnswers({});
      setQuietOnlyOnChange(false);
    }
  }, [visible, template]);

  if (!template) return null;

  const templateActions = template.actions ?? ['notify'];
  const setupQuestions = (template.setup_questions ?? []).filter((q) => q.trim().length > 0);
  const missingApps = (apps ?? []).filter((app) => {
    if (app?.connected) return false;
    const appActions = Array.isArray(app?.actions) ? app.actions : [];
    return appActions.some((a) => templateActions.includes(a.action_key));
  });

  const handleActivate = async () => {
    if (activating) return;
    setActivating(true);
    try {
      const enrichedGoal = buildGoalWithSetupAnswers(template.goal, setupQuestions, answers);
      await onActivate(template, {
        goal: enrichedGoal !== template.goal ? enrichedGoal : undefined,
        quietOnlyOnChange,
        setupAnswers: answers,
      });
      onClose();
    } finally {
      setActivating(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={template.name}
      subtitle={template.category}
    >
      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={[styles.previewRow, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <RoutineIconBadge
            size={48}
            icon={template.icon}
            color={template.color}
            category={template.category}
          />
          <View style={styles.previewCol}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>FUNÇÃO</Text>
            <Text style={[styles.goalText, { color: colors.ink }]}>{template.goal}</Text>
          </View>
        </View>

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>HABILIDADES INCLUÍDAS</Text>
        <View style={styles.tagsRow}>
          {(template.skills ?? []).map((sk) => (
            <View key={sk} style={[styles.tag, { backgroundColor: colors.surf }]}>
              <Text style={[styles.tagText, { color: colors.ink }]}>
                {getSkillDisplayName(sk, skills)}
              </Text>
            </View>
          ))}
        </View>

        {setupQuestions.length > 0 && (
          <View style={styles.setupBlock}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              CONFIGURAÇÃO RÁPIDA (OPCIONAL)
            </Text>
            {setupQuestions.map((question, idx) => (
              <View key={idx} style={styles.questionField}>
                <Text style={[styles.questionLabel, { color: colors.ink }]}>{question}</Text>
                <TextInput
                  value={answers[idx] ?? ''}
                  onChangeText={(text) => setAnswers((prev) => ({ ...prev, [idx]: text }))}
                  placeholder="Responder agora ou ajustar depois no chat"
                  placeholderTextColor={colors.muted}
                  style={[
                    styles.questionInput,
                    {
                      color: colors.ink,
                      backgroundColor: colors.surf,
                      borderColor: colors.line,
                    },
                  ]}
                />
              </View>
            ))}
          </View>
        )}

        <Text style={[styles.sectionLabel, { color: colors.muted }]}>COMO AVISAR</Text>
        <View style={styles.deliveryRow}>
          <TouchableOpacity
            style={[
              styles.deliveryChip,
              {
                backgroundColor: !quietOnlyOnChange ? colors.ink : colors.surf,
                borderColor: !quietOnlyOnChange ? colors.ink : colors.line,
              },
            ]}
            onPress={() => setQuietOnlyOnChange(false)}
          >
            <Text
              style={[
                styles.deliveryText,
                { color: !quietOnlyOnChange ? colors.bg : colors.ink },
              ]}
            >
              No app + Push
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.deliveryChip,
              {
                backgroundColor: quietOnlyOnChange ? colors.ink : colors.surf,
                borderColor: quietOnlyOnChange ? colors.ink : colors.line,
              },
            ]}
            onPress={() => setQuietOnlyOnChange(true)}
          >
            <Text
              style={[
                styles.deliveryText,
                { color: quietOnlyOnChange ? colors.bg : colors.ink },
              ]}
            >
              Só quando mudar
            </Text>
          </TouchableOpacity>
        </View>

        {missingApps.length > 0 && (
          <View
            style={[
              styles.warnBox,
              { backgroundColor: colors.orangeBg, borderColor: colors.orange },
            ]}
          >
            <ProtoUiIcon name="info-outline" size={16} color={colors.orange} />
            <View style={styles.warnCol}>
              <Text style={[styles.warnText, { color: colors.ink }]}>
                Dá para ativar agora. As ações de {missingApps.map((a) => a.name).join(' e ')} ficam
                travadas até você conectar o app.
              </Text>
              <TouchableOpacity
                style={[styles.connectBtn, { borderColor: colors.orange }]}
                onPress={() => {
                  onClose();
                  navigateToIntegrations();
                }}
              >
                <Text style={[styles.connectBtnText, { color: colors.orange }]}>
                  Conectar agora
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <TouchableOpacity
          style={[styles.activateBtn, { backgroundColor: colors.ink }]}
          onPress={handleActivate}
          disabled={activating}
        >
          <Text style={[styles.activateBtnText, { color: colors.bg }]}>
            {activating ? 'Ativando...' : 'Ativar rotina'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 480 },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 14,
  },
  previewCol: { flex: 1, gap: 4 },
  sectionLabel: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', letterSpacing: 0.7, marginBottom: 6 },
  goalText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  presetsRow: { gap: 8, marginBottom: 10 },
  presetDot: {
    padding: 6,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  customizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    marginBottom: 14,
  },
  customizeText: { fontFamily: 'Inter_700Bold', fontSize: 12, fontWeight: '700' },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  tagText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  setupBlock: { marginBottom: 14, gap: 8 },
  questionField: { gap: 4 },
  questionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  questionInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontFamily: 'Inter_400Regular', fontSize: 13.5,
  },
  deliveryRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  deliveryChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  deliveryText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  warnCol: { flex: 1, gap: 8 },
  warnText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  connectBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  connectBtnText: { fontFamily: 'Inter_700Bold', fontSize: 12, fontWeight: '700' },
  activateBtn: {
    paddingVertical: 13,
    borderRadius: 999,
    alignItems: 'center',
    marginBottom: 6,
  },
  activateBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
});
