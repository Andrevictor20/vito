import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';
import { api } from '../../../services/api';
import { MemoriesApi } from '../services/memoriesApi';
import { ResetMemoriesSheet } from '../components/ResetMemoriesSheet';
import {
  AutonomousActionItem,
  MemoryOverviewItem,
  MemoryOverviewResponse,
  plano05Api,
} from '../../../services/plano05Api';

type ViewTab = 'learned' | 'actions';

const EMPTY_OVERVIEW: MemoryOverviewResponse = {
  routing: [],
  finance: [],
  feed: [],
  people: [],
  total_count: 0,
  generated_at: '',
};

const ACTION_TYPE_LABEL: Record<string, string> = {
  event_created: 'Agenda',
  task_archived: 'Tarefa',
  routine_updated: 'Rotina',
  finance_rule_applied: 'Finanças',
  loop_closed: 'Radar',
};

/**
 * Tela "Memória do Vito" (Plano 05 — OTA-safe):
 * Mostra em português claro tudo o que o Vito aprendeu (roteamento, finanças, feed e pessoas)
 * com ações imediatas [Editar], [Esquecer] e [Reativar], além da aba "O que o Vito fez por você".
 */
export const VitoMemoryScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();

  const [tab, setTab] = useState<ViewTab>('learned');
  const [overview, setOverview] = useState<MemoryOverviewResponse>(EMPTY_OVERVIEW);
  const [actions, setActions] = useState<AutonomousActionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<MemoryOverviewItem | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetError, setResetError] = useState('');

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 2600);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, act] = await Promise.all([
        plano05Api.getMemoryOverview(),
        plano05Api.listAutonomousActions(50),
      ]);
      setOverview(ov || EMPTY_OVERVIEW);
      setActions(act?.items || []);
    } catch {
      showToast('Não consegui carregar agora.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleForget = async (item: MemoryOverviewItem) => {
    hapticFeedback.light();
    try {
      await plano05Api.deleteMemoryItem(item.source, item.id);
      showToast('Regra esquecida com efeito imediato.');
      await loadData();
    } catch {
      showToast('Não foi possível remover agora.');
    }
  };

  const handleReactivate = async (item: MemoryOverviewItem) => {
    hapticFeedback.light();
    try {
      await plano05Api.updateMemoryItem('feed', item.id, { muted: false });
      showToast('Tema reativado no seu Feed.');
      await loadData();
    } catch {
      showToast('Não foi possível reativar agora.');
    }
  };

  const handleSaveEdit = async () => {
    if (!editing || !editValue.trim()) return;
    setSaving(true);
    try {
      const val = editValue.trim();
      const patch =
        editing.source === 'finance'
          ? { category_pt: val }
          : editing.source === 'person'
          ? { tone_profile: val }
          : { value: val };
      await plano05Api.updateMemoryItem(editing.source, editing.id, patch);
      setEditing(null);
      setEditValue('');
      showToast('Preferência atualizada.');
      await loadData();
    } catch {
      showToast('Falha ao salvar alteração.');
    } finally {
      setSaving(false);
    }
  };

  const handleUndoAction = async (act: AutonomousActionItem) => {
    hapticFeedback.medium();
    try {
      const res = await plano05Api.undoAction(act.id);
      showToast(res.message || 'Ação desfeita.');
      await loadData();
    } catch {
      showToast('Não foi possível desfazer essa ação.');
    }
  };

  const handleResetMemories = async (confirmation: string, includeLearnedRules: boolean) => {
    setResetLoading(true);
    setResetError('');
    try {
      await new MemoriesApi(api).resetAllMemories(confirmation, { includeLearnedRules });
      setResetOpen(false);
      showToast(
        includeLearnedRules
          ? 'Memórias e regras aprendidas resetadas.'
          : 'Memórias resetadas.',
      );
      await loadData();
    } catch {
      setResetError('Não foi possível resetar agora. Tente novamente.');
    } finally {
      setResetLoading(false);
    }
  };

  const renderSection = (title: string, items: MemoryOverviewItem[]) => {
    if (!items.length) return null;
    return (
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>{title}</Text>
        <View style={styles.card}>
          {items.map((item, idx) => (
            <View
              key={`${item.source}-${item.id}`}
              style={[
                styles.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
            >
              <View style={styles.rowBody}>
                <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={2}>
                  {item.label}
                </Text>
                <Text style={[styles.rowValue, { color: colors.muted }]} numberOfLines={1}>
                  {item.value}
                  {item.subtitle ? ` · ${item.subtitle}` : ''}
                </Text>
              </View>
              <View style={styles.rowActions}>
                {item.can_reactivate ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Reativar ${item.label}`}
                    style={[styles.chipBtn, { borderColor: colors.hairline }]}
                    onPress={() => handleReactivate(item)}
                  >
                    <Text style={[styles.chipText, { color: colors.ink }]}>Reativar</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Editar ${item.label}`}
                      style={[styles.chipBtn, { borderColor: colors.hairline }]}
                      onPress={() => {
                        setEditing(item);
                        setEditValue(item.value);
                      }}
                    >
                      <Text style={[styles.chipText, { color: colors.ink }]}>Editar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Esquecer ${item.label}`}
                      style={[styles.chipBtn, { borderColor: colors.hairline }]}
                      onPress={() => handleForget(item)}
                    >
                      <Text style={[styles.chipText, { color: colors.muted }]}>Esquecer</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Regras e histórico"
        onPressBack={() => navigation.goBack()}
        rightAction={
          <HeaderRoundButton
            icon="refresh"
            onPress={loadData}
            accessibilityLabel="Atualizar memória"
            size={20}
          />
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout)]}
        showsVerticalScrollIndicator={false}
      >
        <VitoOrgControl<ViewTab>
          variant="underline"
          options={[
            { key: 'learned', label: 'Aprendizados' },
            { key: 'actions', label: 'Feito por você' },
          ]}
          value={tab}
          onChange={setTab}
        />

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={colors.ink} />
          </View>
        ) : tab === 'learned' ? (
          overview.total_count === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                Nada salvo por aqui ainda
              </Text>
              <Text style={[styles.emptySub, { color: colors.muted }]}>
                Conforme você usa o Vito, regras de tarefas, finanças, feed e pessoas aparecem aqui para editar ou esquecer a qualquer momento.
              </Text>
            </View>
          ) : (
            <>
              {renderSection('Roteamento & Tarefas', overview.routing)}
              {renderSection('Regras Financeiras', overview.finance)}
              {renderSection('Preferências do Feed', overview.feed)}
              {renderSection('Pessoas & Tom', overview.people)}
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Resetar memórias"
                onPress={() => {
                  setResetError('');
                  setResetOpen(true);
                }}
                style={[styles.resetBtn, { borderColor: colors.hairline }]}
                activeOpacity={0.75}
              >
                <Text style={[styles.resetBtnText, { color: colors.danger }]}>Resetar memórias</Text>
              </TouchableOpacity>
            </>
          )
        ) : actions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={[styles.emptyTitle, { color: colors.ink }]}>
              Nenhuma ação automática registrada
            </Text>
            <Text style={[styles.emptySub, { color: colors.muted }]}>
              Tudo o que o Vito executar automaticamente aparecerá aqui com opção de desfazer.
            </Text>
          </View>
        ) : (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.muted }]}>
              O que o Vito fez por você
            </Text>
            <View style={styles.card}>
              {actions.map((act, idx) => (
                <View
                  key={act.id}
                  style={[
                    styles.row,
                    idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                  ]}
                >
                  <View style={styles.rowBody}>
                    <Text style={[styles.rowTitle, { color: colors.ink }]}>
                      {act.title}
                    </Text>
                    <Text style={[styles.rowValue, { color: colors.muted }]} numberOfLines={2}>
                      {ACTION_TYPE_LABEL[act.action_type] || 'Ação'} · {act.summary}
                    </Text>
                  </View>
                  {act.undone_at ? (
                    <Text style={[styles.undoneBadge, { color: colors.muted }]}>Desfeita</Text>
                  ) : act.undo_supported ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel={`Desfazer ${act.title}`}
                      style={[styles.chipBtn, { borderColor: colors.hairline }]}
                      onPress={() => handleUndoAction(act)}
                    >
                      <Text style={[styles.chipText, { color: colors.ink }]}>Desfazer</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {toast ? (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      ) : null}

      <VitoSheet
        visible={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Editar preferência"
      >
        <Text style={[styles.sheetLabel, { color: colors.muted }]}>
          {editing?.label}
        </Text>
        <TextInput
          value={editValue}
          onChangeText={setEditValue}
          placeholder="Novo valor"
          placeholderTextColor={colors.muted}
          style={[
            styles.input,
            { color: colors.ink, borderColor: colors.hairline },
          ]}
        />
        <TouchableOpacity
          disabled={saving}
          onPress={handleSaveEdit}
          style={[styles.saveBtn, { backgroundColor: colors.ink }]}
        >
          <Text style={[styles.saveBtnText, { color: colors.bg }]}>
            {saving ? 'Salvando...' : 'Salvar alteração'}
          </Text>
        </TouchableOpacity>
      </VitoSheet>

      <ResetMemoriesSheet
        visible={resetOpen}
        defaultIncludeLearnedRules={true}
        onClose={() => {
          setResetOpen(false);
          setResetError('');
        }}
        onConfirm={handleResetMemories}
        loading={resetLoading}
        error={resetError}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 12, gap: 16, paddingBottom: 96 },
  centerBox: { paddingVertical: 48, alignItems: 'center' },
  section: { gap: 8 },
  sectionTitle: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500', letterSpacing: 0.1, paddingHorizontal: 4 },
  card: { backgroundColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 0, paddingVertical: 14, gap: 12 },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: 'Inter_500Medium', fontSize: 14.5, fontWeight: '500' },
  rowValue: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: v6Radii.pill, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  undoneBadge: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  emptyCard: { paddingHorizontal: 0, paddingVertical: 16, gap: 6 },
  emptyTitle: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500' },
  emptySub: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  toast: { position: 'absolute', bottom: 28, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: v6Radii.pill },
  toastText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  sheetLabel: { fontFamily: 'Inter_400Regular', fontSize: 13, marginBottom: 8 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: v6Radii.md, paddingHorizontal: 12, paddingVertical: 10, fontFamily: 'Inter_400Regular', fontSize: 15, marginBottom: 14 },
  saveBtn: { borderRadius: v6Radii.pill, paddingVertical: 12, alignItems: 'center' },
  saveBtnText: { fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500' },
  resetBtn: { marginTop: 12, height: 44, borderRadius: v6Radii.pill, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  resetBtnText: { fontFamily: 'Inter_500Medium', fontSize: 13.5, fontWeight: '500' },
});
