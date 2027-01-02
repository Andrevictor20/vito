import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import { api } from '../../../services/api';
import { Routines2Api } from '../services/routinesApi';
import { BotAppInfo, BotTemplate, SkillPackage } from '../types/routines';
import {
  buildGoalWithSetupAnswers,
  getSkillDisplayName,
} from '../utils/routineHelpers';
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
  const routines2 = useMemo(() => new Routines2Api(api), []);
  const [activating, setActivating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [dryRunSummary, setDryRunSummary] = useState<string | null>(null);
  const [dryRunError, setDryRunError] = useState<string | null>(null);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [quietOnlyOnChange, setQuietOnlyOnChange] = useState(false);

  useEffect(() => {
    if (visible && template) {
      setAnswers({});
      setQuietOnlyOnChange(false);
      setDryRunSummary(null);
      setDryRunError(null);
      setActivateError(null);
    }
  }, [visible, template]);

  if (!template) return null;

  const templateActions = template.actions ?? ['notify'];
  const setupQuestions = (template.setup_questions ?? [])
    .filter((q) => q.trim().length > 0)
    .slice(0, 2);
  const requiredApps = (apps ?? []).filter((app) => {
    const appActions = Array.isArray(app?.actions) ? app.actions : [];
    return appActions.some((a) => templateActions.includes(a.action_key));
  });
  const missingApps = requiredApps.filter((app) => !app?.connected);

  const handleDryRun = async () => {
    if (testing) return;
    setTesting(true);
    setDryRunError(null);
    try {
      const enrichedGoal = buildGoalWithSetupAnswers(template.goal, setupQuestions, answers);
      const res = await routines2.compileDryRun({
        title: template.name,
        goal_text: enrichedGoal,
        bound_toolkits: requiredApps.map((a) => a.app_key),
        schedule_label: template.default_triggers?.[0]?.label,
        confirm_persist: false,
      });
      setDryRunSummary(res.contract?.dry_run_summary || 'Prévia concluída com sucesso.');
    } catch {
      setDryRunError('Não foi possível gerar a prévia agora. Você ainda pode ativar direto.');
    } finally {
      setTesting(false);
    }
  };

  const handleActivate = async () => {
    if (activating) return;
    setActivating(true);
    setActivateError(null);
    try {
      const enrichedGoal = buildGoalWithSetupAnswers(template.goal, setupQuestions, answers);
      await onActivate(template, {
        goal: enrichedGoal !== template.goal ? enrichedGoal : undefined,
        quietOnlyOnChange,
        setupAnswers: answers,
      });
      onClose();
    } catch (err) {
      setActivateError(
        err instanceof Error
          ? err.message
          : 'Não foi possível ativar a rotina agora. Verifique sua conexão e tente novamente.',
      );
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

        {requiredApps.length > 0 && (
          <>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>APPS REQUERIDOS</Text>
            <View style={styles.tagsRow}>
              {requiredApps.map((app) => {
                const connected = Boolean(app.connected);
                return (
                  <TouchableOpacity
                    key={app.app_key}
                    disabled={connected}
                    onPress={() => {
                      onClose();
                      navigateToIntegrations();
                    }}
                    style={[
                      styles.tag,
                      {
                        backgroundColor: connected ? colors.greenBg : colors.orangeBg,
                        borderColor: connected ? colors.acc : colors.orange,
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text style={[styles.tagText, { color: connected ? colors.acc : colors.orange }]}>
                      {app.name} {connected ? '✓' : '⚠ Conectar'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}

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

        <View style={[styles.safetyBox, { backgroundColor: colors.greenBg, borderColor: colors.acc }]}>
          <ProtoUiIcon name="verified-user" size={16} color={colors.acc} />
          <View style={styles.safetyCol}>
            <Text style={[styles.safetyTitle, { color: colors.ink }]}>Contrato de Segurança</Text>
            <Text style={[styles.safetyText, { color: colors.muted }]}>
              Leitura automática · Ações externas só com sua aprovação
            </Text>
          </View>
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

        {dryRunSummary && (
          <View style={[styles.dryRunBox, { backgroundColor: colors.blueBg, borderColor: colors.blue }]}>
            <Text style={[styles.sectionLabel, { color: colors.blue }]}>PRÉVIA DO TESTE</Text>
            <Text style={[styles.dryRunText, { color: colors.ink }]}>{dryRunSummary}</Text>
          </View>
        )}
        {dryRunError && (
          <Text style={[styles.dryRunError, { color: colors.orange }]}>{dryRunError}</Text>
        )}
        {activateError && (
          <View style={[styles.activateErrorBox, { backgroundColor: colors.redBg, borderColor: colors.red }]}>
            <Text style={[styles.activateErrorText, { color: colors.red }]}>{activateError}</Text>
          </View>
        )}
        <View style={styles.footerRow}>
          <TouchableOpacity
            style={[styles.testBtn, { borderColor: colors.line }]}
            onPress={handleDryRun}
            disabled={testing || activating}
          >
            {testing ? (
              <ActivityIndicator size="small" color={colors.ink} />
            ) : (
              <Text style={[styles.testBtnText, { color: colors.ink }]}>Testar antes</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.activateBtn, styles.flexActivate, { backgroundColor: colors.ink }]}
            onPress={handleActivate}
            disabled={activating}
          >
            <Text style={[styles.activateBtnText, { color: colors.bg }]}>
              {activating ? 'Ativando...' : 'Ativar rotina'}
            </Text>
          </TouchableOpacity>
        </View>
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
  safetyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  safetyCol: { flex: 1, gap: 2 },
  safetyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  safetyText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  dryRunBox: { borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  dryRunText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  dryRunError: { fontFamily: 'Inter_500Medium', fontSize: 12, marginBottom: 10 },
  activateErrorBox: { borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 10 },
  activateErrorText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 17 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  testBtn: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  testBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5, fontWeight: '600' },
  flexActivate: { flex: 1, marginBottom: 0 },
});
