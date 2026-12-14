import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { LiquidSegmentedControl, VitoGlassSurface } from '../../../../components/glass';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import { PressableScale } from '../../../../theme/vitoMotion';
import { withHexAlpha } from '../../../finance/utils/financeHelpers';
import {
  AI_PROVIDER_CATALOG,
  EFFORT_OPTIONS,
  getPickerViewModel,
} from '../../../../services/ai/aiProviderCatalog';
import type { AIProviderKey, ModelProviderGroup, ReasoningEffort } from '../../../../types/aiProviders';

export { getPickerViewModel };

export interface ModelPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  scopeLabel: 'Padrão do Vito' | 'Padrão desta rotina' | 'Padrão deste bot' | 'Esta conversa';
  allowInherit: boolean;
  selectedModel: string | null | undefined;
  inheritedModel?: string | null;
  selectedEffort?: ReasoningEffort | null;
  groups: ModelProviderGroup[];
  onSelectModel: (modelValue: string | null) => void;
  onSelectEffort: (effort: ReasoningEffort) => void;
  onManageProviders: () => void;
}

export const ModelPickerSheet: React.FC<ModelPickerSheetProps> = ({
  visible,
  onClose,
  scopeLabel,
  allowInherit,
  selectedModel,
  inheritedModel,
  selectedEffort,
  groups,
  onSelectModel,
  onSelectEffort,
  onManageProviders,
}) => {
  const { colors } = useTheme();
  const vm = getPickerViewModel({ groups, selectedModel, inheritedModel, allowInherit });
  const activeEffort: ReasoningEffort = selectedEffort || 'auto';

  const [activeProviderTab, setActiveProviderTab] = useState<'all' | AIProviderKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      setActiveProviderTab('all');
    }
  }, [visible]);

  const totalModels = useMemo(
    () => vm.connectedGroups.reduce((acc, g) => acc + g.models.length, 0),
    [vm.connectedGroups]
  );

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vm.connectedGroups
      .filter((g) => activeProviderTab === 'all' || g.provider_key === activeProviderTab)
      .map((g) => ({
        ...g,
        models: q
          ? g.models.filter(
              (m) =>
                m.name.toLowerCase().includes(q) ||
                m.id.toLowerCase().includes(q) ||
                g.name.toLowerCase().includes(q)
            )
          : g.models,
      }))
      .filter((g) => g.models.length > 0);
  }, [vm.connectedGroups, activeProviderTab, searchQuery]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Modelo" subtitle={scopeLabel}>
      {totalModels > 5 && (
        <VitoGlassSurface variant="pill" borderRadius={18} style={styles.searchBox}>
          <ProtoUiIcon name="search" size={16} color={colors.muted} />
          <TextInput
            style={[styles.searchInput, { color: colors.ink }]}
            placeholder="Buscar modelo…"
            placeholderTextColor={colors.muted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!searchQuery && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={tokens.hitSlop.sm}>
              <ProtoUiIcon name="close" size={15} color={colors.muted} />
            </TouchableOpacity>
          )}
        </VitoGlassSurface>
      )}

      {vm.connectedGroups.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
          style={styles.tabsScroll}
        >
          <PressableScale onPress={() => setActiveProviderTab('all')} accessibilityRole="button">
            {activeProviderTab === 'all' ? (
              <View style={[styles.tabChip, { backgroundColor: colors.ink, borderColor: colors.ink, borderWidth: 1 }]}>
                <Text style={[styles.tabChipText, { color: colors.bg }]}>Todos ({totalModels})</Text>
              </View>
            ) : (
              <VitoGlassSurface variant="chip" borderRadius={999} style={styles.tabChip}>
                <Text style={[styles.tabChipText, { color: colors.ink }]}>Todos ({totalModels})</Text>
              </VitoGlassSurface>
            )}
          </PressableScale>
          {vm.connectedGroups.map((g) => {
            const active = activeProviderTab === g.provider_key;
            const accent = AI_PROVIDER_CATALOG[g.provider_key]?.accentColor || colors.ink;
            return (
              <PressableScale
                key={g.provider_key}
                onPress={() => setActiveProviderTab(g.provider_key)}
                accessibilityRole="button"
              >
                {active ? (
                  <View style={[styles.tabChip, { backgroundColor: colors.ink, borderColor: colors.ink, borderWidth: 1 }]}>
                    <View style={[styles.tabDot, { backgroundColor: colors.bg }]} />
                    <Text style={[styles.tabChipText, { color: colors.bg }]}>
                      {g.name} ({g.models.length})
                    </Text>
                  </View>
                ) : (
                  <VitoGlassSurface variant="chip" borderRadius={999} style={styles.tabChip}>
                    <View style={[styles.tabDot, { backgroundColor: accent }]} />
                    <Text style={[styles.tabChipText, { color: colors.ink }]}>
                      {g.name} ({g.models.length})
                    </Text>
                  </VitoGlassSurface>
                )}
              </PressableScale>
            );
          })}
        </ScrollView>
      )}

      <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {allowInherit && !searchQuery.trim() && activeProviderTab === 'all' && (
          <PressableScale
            onPress={() => {
              onSelectModel(null);
              onClose();
            }}
            accessibilityRole="button"
          >
            <VitoGlassSurface
              variant="card"
              borderRadius={16}
              style={[
                styles.inheritRow,
                !vm.hasExplicitValidSelection && { borderColor: colors.ink, borderWidth: 1.5 },
              ]}
            >
              <View style={[styles.dot, { backgroundColor: colors.ink }]} />
              <View style={styles.pickInfo}>
                <Text style={[styles.pickTitle, { color: colors.ink }]} numberOfLines={1}>
                  Padrão ({vm.inheritedResolved.model.name})
                </Text>
                <Text style={[styles.pickSub, { color: colors.muted }]} numberOfLines={1}>
                  Segue a configuração mais geral
                </Text>
              </View>
              {!vm.hasExplicitValidSelection && (
                <ProtoUiIcon name="check" size={16} color={colors.acc} />
              )}
            </VitoGlassSurface>
          </PressableScale>
        )}

        {visibleGroups.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum modelo encontrado para "{searchQuery.trim()}".
          </Text>
        ) : (
          visibleGroups.map((group) => {
            const accent = AI_PROVIDER_CATALOG[group.provider_key]?.accentColor || colors.ink;
            const isCollapsed = activeProviderTab === 'all' && !searchQuery.trim() && Boolean(collapsedGroups[group.provider_key]);
            return (
              <View key={group.provider_key} style={styles.groupWrap}>
                <TouchableOpacity
                  style={styles.groupHeader}
                  onPress={() => activeProviderTab === 'all' && toggleGroup(group.provider_key)}
                  activeOpacity={activeProviderTab === 'all' ? 0.7 : 1}
                >
                  <View style={styles.groupHeaderLeft}>
                    <View style={[styles.dot, { backgroundColor: accent }]} />
                    <Text style={[styles.groupLabel, { color: colors.muted }]}>
                      {group.name}
                    </Text>
                    <Text style={[styles.groupCount, { color: colors.muted }]}>
                      · {group.models.length}
                    </Text>
                  </View>
                  {activeProviderTab === 'all' && (
                    <ProtoUiIcon
                      name={isCollapsed ? 'chevron-right' : 'keyboard-arrow-down'}
                      size={16}
                      color={colors.muted}
                    />
                  )}
                </TouchableOpacity>

                {!isCollapsed && (
                  <VitoGlassSurface variant="card" borderRadius={20} style={styles.groupCard}>
                    {group.models.map((model, idx) => {
                      const value = `${group.provider_key}:${model.id}`;
                      const isSelected = allowInherit
                        ? vm.hasExplicitValidSelection && selectedModel === value
                        : vm.effective.value === value;
                      return (
                        <TouchableOpacity
                          key={value}
                          style={[
                            styles.compactRow,
                            idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                            isSelected && { backgroundColor: withHexAlpha(colors.ink, 0.06) },
                          ]}
                          onPress={() => {
                            onSelectModel(value);
                            onClose();
                          }}
                          activeOpacity={0.75}
                        >
                          <View style={styles.pickInfo}>
                            <Text style={[styles.pickTitle, { color: colors.ink }]} numberOfLines={1}>
                              {model.name}
                            </Text>
                            {(model.reasoning || model.supports_vision || group.provider_key === 'srv') && (
                              <View style={styles.metaRow}>
                                {group.provider_key === 'srv' && !!model.note && (
                                  <Text style={[styles.pickSub, { color: colors.muted }]} numberOfLines={1}>
                                    {model.note}
                                  </Text>
                                )}
                                {model.reasoning && (
                                  <Text style={[styles.capTag, { color: colors.muted, borderColor: colors.hairline }]}>
                                    Raciocínio
                                  </Text>
                                )}
                                {model.supports_vision && group.provider_key !== 'srv' && (
                                  <Text style={[styles.capTag, { color: colors.muted, borderColor: colors.hairline }]}>
                                    Visão
                                  </Text>
                                )}
                              </View>
                            )}
                          </View>
                          {isSelected && <ProtoUiIcon name="check" size={16} color={colors.acc} />}
                        </TouchableOpacity>
                      );
                    })}
                  </VitoGlassSurface>
                )}
              </View>
            );
          })
        )}

        {vm.showReasoningSelector && (
          <View style={styles.effortSection}>
            <Text style={[styles.groupLabel, { color: colors.muted, marginBottom: 8 }]}>Raciocínio</Text>
            <LiquidSegmentedControl
              size="sm"
              value={activeEffort}
              onChange={(val) => onSelectEffort(val as ReasoningEffort)}
              options={EFFORT_OPTIONS.map((opt) => ({ id: opt.value, label: opt.label }))}
            />
          </View>
        )}

        <PressableScale
          style={styles.footerWrap}
          onPress={() => {
            onClose();
            onManageProviders();
          }}
          accessibilityRole="button"
        >
          <VitoGlassSurface variant="pill" borderRadius={22} style={styles.footerBtn}>
            <Text style={[styles.footerBtnText, { color: colors.ink }]}>Gerenciar provedores</Text>
          </VitoGlassSurface>
        </PressableScale>
      </ScrollView>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    minHeight: 42,
    marginBottom: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 6 },
  tabsScroll: { flexGrow: 0, marginBottom: 8 },
  tabsRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tabDot: { width: 6, height: 6, borderRadius: 3 },
  tabChipText: { fontFamily: 'Geist_600SemiBold', fontSize: 12 },
  scroll: { maxHeight: 420 },
  inheritRow: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  groupWrap: { marginTop: 10 },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  groupHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupLabel: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
  },
  groupCount: { fontSize: 11.5, fontWeight: '600' },
  groupCard: {
    overflow: 'hidden',
    marginTop: 4,
  },
  compactRow: {
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  pickInfo: { flex: 1, minWidth: 0 },
  pickTitle: { fontFamily: 'Geist_500Medium', fontSize: 14 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  pickSub: { fontFamily: 'Geist', fontSize: 12 },
  capTag: {
    fontSize: 10,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  emptyText: { fontSize: 13, textAlign: 'center', paddingVertical: 20 },
  effortSection: { marginTop: 14 },
  footerWrap: { marginTop: 14, marginBottom: 4 },
  footerBtn: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBtnText: { fontSize: 14, fontWeight: '600', fontFamily: tokens.typography.family.semibold },
});
