import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { api } from '../../../services/api';
import { Routines2Api, RoutineContractBlock } from '../services/routinesApi';
import { BotAppInfo } from '../types/routines';

export type RoutineArchetype = 'habit' | 'monitor' | 'agent';

const ARCHETYPES: readonly { id: RoutineArchetype; label: string; icon: string }[] = [
  { id: 'habit', label: 'Hábito', icon: 'check-circle-outline' },
  { id: 'monitor', label: 'Monitor', icon: 'visibility' },
  { id: 'agent', label: 'Agente', icon: 'auto-awesome' },
];

const SCHEDULE_PRESETS: readonly string[] = [
  'Todo dia às 08:30',
  'A cada 1h',
  'A cada 6h',
  'Ao receber evento',
];

export interface RoutineCompileSheetProps {
  visible: boolean;
  initialGoal?: string;
  apps?: BotAppInfo[];
  onClose: () => void;
  onActivated?: (routineId?: string) => void;
  onFallbackToChat?: () => void;
}

function inferTitleFromGoal(goal: string): string {
  const clean = goal.trim();
  if (!clean) return 'Nova rotina';
  const words = clean.split(/\s+/).slice(0, 5).join(' ');
  const capped = words.length > 40 ? `${words.slice(0, 39)}…` : words;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

export const RoutineCompileSheet: React.FC<RoutineCompileSheetProps> = ({
  visible,
  initialGoal = '',
  apps = [],
  onClose,
  onActivated,
  onFallbackToChat,
}) => {
  const { colors } = useTheme();
  const routines2 = useMemo(() => new Routines2Api(api), []);

  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState('');
  const [goalText, setGoalText] = useState('');
  const [archetype, setArchetype] = useState<RoutineArchetype>('monitor');
  const [scheduleLabel, setScheduleLabel] = useState(SCHEDULE_PRESETS[0]);
  const [selectedApps, setSelectedApps] = useState<string[]>(['vito', 'web']);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [contract, setContract] = useState<RoutineContractBlock | null>(null);

  useEffect(() => {
    if (visible) {
      setStep(1);
      setGoalText(initialGoal.trim());
      setTitle(inferTitleFromGoal(initialGoal));
      setArchetype('monitor');
      setScheduleLabel(SCHEDULE_PRESETS[0]);
      setSelectedApps(['vito', 'web']);
      setErrorMsg(null);
      setContract(null);
    }
  }, [visible, initialGoal]);

  const availableApps = useMemo(() => {
    const base = apps.length > 0 ? apps : [];
    return base.slice(0, 6);
  }, [apps]);

  const toggleApp = (appKey: string) => {
    setSelectedApps((prev) =>
      prev.includes(appKey) ? prev.filter((k) => k !== appKey) : [...prev, appKey],
    );
  };

  const handleRunDryRun = async () => {
    const cleanGoal = goalText.trim();
    if (!cleanGoal) {
      setErrorMsg('Descreva o que você quer acompanhar ou automatizar.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    const resolvedTitle = title.trim() || inferTitleFromGoal(cleanGoal);
    try {
      const res = await routines2.compileDryRun({
        title: resolvedTitle,
        goal_text: cleanGoal,
        archetype: archetype === 'agent' ? 'agent_routine' : archetype,
        bound_toolkits: selectedApps,
        schedule_label: scheduleLabel,
        confirm_persist: false,
      });
      setTitle(resolvedTitle);
      setContract(res.contract);
      setStep(2);
    } catch {
      setErrorMsg('Não foi possível rodar o teste agora. Você pode tentar de novo ou criar no chat.');
    } finally {
      setLoading(false);
    }
  };

  const handleActivate = async () => {
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await routines2.compileDryRun({
        title: title.trim() || inferTitleFromGoal(goalText),
        goal_text: goalText.trim(),
        archetype: archetype === 'agent' ? 'agent_routine' : archetype,
        bound_toolkits: selectedApps,
        schedule_label: contract?.schedule_label || scheduleLabel,
        confirm_persist: true,
      });
      if (res.needs_clarify || !res.persisted_routine?.id) {
        setErrorMsg(
          res.contract?.clarification_ask ||
            'Não foi possível salvar a rotina agora. Tente novamente.',
        );
        return;
      }
      onActivated?.(res.persisted_routine.id);
      onClose();
    } catch {
      setErrorMsg('Falha ao ativar a rotina. Verifique sua conexão e tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={step === 1 ? 'Nova rotina' : 'Revisar e ativar'}
      subtitle={step === 1 ? 'Etapa 1 de 2 · Contrato & parâmetros' : 'Etapa 2 de 2 · Prévia real'}
    >
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {step === 1 ? (
          <View style={styles.sectionStack}>
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>TÍTULO</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Ex.: Monitorar passagens para Lisboa"
                placeholderTextColor={colors.muted}
                style={[
                  styles.input,
                  { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>OBJETIVO</Text>
              <TextInput
                value={goalText}
                onChangeText={setGoalText}
                multiline
                placeholder="Descreva o que você quer acompanhar ou automatizar..."
                placeholderTextColor={colors.muted}
                style={[
                  styles.input,
                  styles.multiline,
                  { color: colors.ink, backgroundColor: colors.surf, borderColor: colors.line },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>TIPO</Text>
              <View style={styles.chipRow}>
                {ARCHETYPES.map((a) => {
                  const active = archetype === a.id;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.ink : colors.surf,
                          borderColor: active ? colors.ink : colors.line,
                        },
                      ]}
                      onPress={() => setArchetype(a.id)}
                    >
                      <ProtoUiIcon name={a.icon} size={14} color={active ? colors.bg : colors.ink} />
                      <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>
                        {a.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.muted }]}>FREQUÊNCIA</Text>
              <View style={styles.chipRow}>
                {SCHEDULE_PRESETS.map((preset) => {
                  const active = scheduleLabel === preset;
                  return (
                    <TouchableOpacity
                      key={preset}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.ink : colors.surf,
                          borderColor: active ? colors.ink : colors.line,
                        },
                      ]}
                      onPress={() => setScheduleLabel(preset)}
                    >
                      <Text style={[styles.chipText, { color: active ? colors.bg : colors.ink }]}>
                        {preset}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {availableApps.length > 0 && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.muted }]}>APPS ENVOLVIDOS</Text>
                <View style={styles.chipRow}>
                  {availableApps.map((app) => {
                    const active = selectedApps.includes(app.app_key);
                    return (
                      <TouchableOpacity
                        key={app.app_key}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? colors.blueBg : colors.surf,
                            borderColor: active ? colors.blue : colors.line,
                          },
                        ]}
                        onPress={() => toggleApp(app.app_key)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            { color: active ? colors.blue : colors.ink },
                          ]}
                        >
                          {app.name} {app.connected ? '✓' : '·'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {errorMsg && (
              <View style={[styles.errorBox, { backgroundColor: colors.redBg, borderColor: colors.red }]}>
                <Text style={[styles.errorText, { color: colors.red }]}>{errorMsg}</Text>
                {onFallbackToChat && (
                  <TouchableOpacity
                    onPress={() => {
                      onClose();
                      onFallbackToChat();
                    }}
                  >
                    <Text style={[styles.fallbackLink, { color: colors.ink }]}>
                      Abrir criação no chat →
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            <TouchableOpacity
              style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
              onPress={handleRunDryRun}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.bg} />
              ) : (
                <Text style={[styles.primaryBtnText, { color: colors.bg }]}>
                  Testar agora (Dry-Run)
                </Text>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.sectionStack}>
            <View style={[styles.previewCard, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <Text style={[styles.label, { color: colors.muted }]}>PRÉVIA REAL (DRY-RUN)</Text>
              <Text style={[styles.previewTitle, { color: colors.ink }]}>
                {contract?.title || title}
              </Text>
              <Text style={[styles.previewMeta, { color: colors.muted }]}>
                {contract?.flow_label || 'Monitoramento contínuo'} · {contract?.schedule_label || scheduleLabel}
              </Text>
              <Text style={[styles.previewBody, { color: colors.ink }]}>
                {contract?.dry_run_summary || 'Leitura inicial preparada com sucesso.'}
              </Text>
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

            {errorMsg && (
              <View style={[styles.errorBox, { backgroundColor: colors.redBg, borderColor: colors.red }]}>
                <Text style={[styles.errorText, { color: colors.red }]}>{errorMsg}</Text>
              </View>
            )}

            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.secondaryBtn, { borderColor: colors.line }]}
                onPress={() => setStep(1)}
                disabled={loading}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Voltar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryBtn, styles.flexBtn, { backgroundColor: colors.ink }]}
                onPress={handleActivate}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={colors.bg} />
                ) : (
                  <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Ativar rotina</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 500 },
  sectionStack: { gap: 14, paddingBottom: 8 },
  field: { gap: 6 },
  label: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
  },
  multiline: { minHeight: 74, textAlignVertical: 'top' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  previewCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  previewTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  previewMeta: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
  previewBody: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19, marginTop: 2 },
  safetyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  safetyCol: { flex: 1, gap: 2 },
  safetyTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  safetyText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  errorBox: { padding: 10, borderRadius: 12, borderWidth: 1, gap: 6 },
  errorText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, lineHeight: 17 },
  fallbackLink: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  primaryBtn: { paddingVertical: 13, borderRadius: 999, alignItems: 'center' },
  flexBtn: { flex: 1 },
  primaryBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
});
