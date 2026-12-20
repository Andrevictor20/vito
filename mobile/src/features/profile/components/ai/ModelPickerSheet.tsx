import React, { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import { withHexAlpha } from '../../../finance/utils/financeHelpers';
import {
  AI_PROVIDER_CATALOG,
  EFFORT_OPTIONS,
  getPickerViewModel,
} from '../../../../services/ai/aiProviderCatalog';
import type { AIProviderKey, ModelProviderGroup, ReasoningEffort } from '../../../../types/aiProviders';
import { AiProviderLogo } from './AiProviderLogo';
import { modelPickerStyles as styles } from './ModelPickerSheet.styles';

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

const EFFORT_LABELS: Record<ReasoningEffort, string> = {
  auto: 'Auto',
  low: 'Baixo',
  med: 'Médio',
  high: 'Alto',
};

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
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const isWide = width >= 520;
  const vm = getPickerViewModel({ groups, selectedModel, inheritedModel, allowInherit });
  const activeEffort: ReasoningEffort = selectedEffort || 'auto';

  const [activeProviderTab, setActiveProviderTab] = useState<'all' | AIProviderKey>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (visible) {
      setSearchQuery('');
      setActiveProviderTab('all');
    }
  }, [visible]);

  const flatModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const out: Array<{ group: ModelProviderGroup; model: ModelProviderGroup['models'][number]; value: string }> = [];
    for (const g of vm.connectedGroups) {
      if (activeProviderTab !== 'all' && g.provider_key !== activeProviderTab) continue;
      for (const m of g.models) {
        if (q && !m.name.toLowerCase().includes(q) && !m.id.toLowerCase().includes(q) && !g.name.toLowerCase().includes(q)) {
          continue;
        }
        out.push({ group: g, model: m, value: `${g.provider_key}:${m.id}` });
      }
    }
    return out;
  }, [vm.connectedGroups, activeProviderTab, searchQuery]);

  const panelBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)';
  const selectedRowBg = withHexAlpha(colors.ink, isDark ? 0.1 : 0.06);

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Modelo" subtitle={scopeLabel}>
      <View style={[styles.shell, { borderColor: colors.hairline, backgroundColor: panelBg }]}>
        <View style={[styles.rail, { borderRightColor: colors.hairline }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.railContent}>
            <TouchableOpacity
              style={styles.railBtn}
              onPress={() => setActiveProviderTab('all')}
              accessibilityRole="button"
              accessibilityLabel="Todos os provedores"
              activeOpacity={0.7}
            >
              {activeProviderTab === 'all' && <View style={[styles.railActiveBar, { backgroundColor: colors.acc }]} />}
              <View style={[styles.railIconBox, activeProviderTab === 'all' && { backgroundColor: selectedRowBg }]}>
                <ProtoUiIcon name="star" size={18} color={activeProviderTab === 'all' ? colors.ink : colors.muted} />
              </View>
            </TouchableOpacity>

            {vm.connectedGroups.map((g) => {
              const active = activeProviderTab === g.provider_key;
              return (
                <TouchableOpacity
                  key={g.provider_key}
                  style={styles.railBtn}
                  onPress={() => setActiveProviderTab(g.provider_key)}
                  accessibilityRole="button"
                  accessibilityLabel={`Provedor ${g.name}`}
                  activeOpacity={0.7}
                >
                  {active && (
                    <View
                      style={[
                        styles.railActiveBar,
                        { backgroundColor: AI_PROVIDER_CATALOG[g.provider_key]?.accentColor || colors.acc },
                      ]}
                    />
                  )}
                  <View style={[styles.railIconBox, active && { backgroundColor: selectedRowBg }]}>
                    <AiProviderLogo providerKey={g.provider_key} size={24} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            style={[styles.railAddBtn, { borderTopColor: colors.hairline }]}
            onPress={() => { onClose(); onManageProviders(); }}
            accessibilityRole="button"
            accessibilityLabel="Gerenciar provedores"
            activeOpacity={0.7}
          >
            <ProtoUiIcon name="add" size={20} color={colors.muted} />
          </TouchableOpacity>
        </View>

        <View style={[styles.mainArea, isWide && styles.mainAreaWide]}>
          <View style={styles.listPane}>
            <View style={[styles.searchRow, { borderBottomColor: colors.hairline }]}>
              <ProtoUiIcon name="search" size={16} color={colors.muted} />
              <TextInput
                style={[styles.searchInput, { color: colors.ink }]}
                placeholder="Pesquisar modelos..."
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
            </View>

            <ScrollView style={styles.modelList} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {allowInherit && !searchQuery.trim() && activeProviderTab === 'all' && (
                <TouchableOpacity
                  style={[styles.modelRow, !vm.hasExplicitValidSelection && { backgroundColor: selectedRowBg }]}
                  onPress={() => { onSelectModel(null); onClose(); }}
                  activeOpacity={0.75}
                >
                  <View style={styles.rowLogo}>
                    <ProtoUiIcon name="auto-awesome" size={17} color={colors.acc} />
                  </View>
                  <View style={styles.rowTextWrap}>
                    <Text style={[styles.modelTitle, { color: colors.ink }]} numberOfLines={1}>
                      Padrão ({vm.inheritedResolved.model.name})
                    </Text>
                    <Text style={[styles.modelSub, { color: colors.muted }]} numberOfLines={1}>
                      Segue a configuração geral
                    </Text>
                  </View>
                  {!vm.hasExplicitValidSelection && <ProtoUiIcon name="check" size={16} color={colors.ink} />}
                </TouchableOpacity>
              )}

              {flatModels.length === 0 ? (
                <Text style={[styles.emptyText, { color: colors.muted }]}>
                  Nenhum modelo encontrado para "{searchQuery.trim()}".
                </Text>
              ) : (
                flatModels.map(({ group, model, value }) => {
                  const isSelected = allowInherit
                    ? vm.hasExplicitValidSelection && selectedModel === value
                    : vm.effective.value === value;
                  return (
                    <TouchableOpacity
                      key={value}
                      style={[styles.modelRow, isSelected && { backgroundColor: selectedRowBg }]}
                      onPress={() => { onSelectModel(value); onClose(); }}
                      activeOpacity={0.75}
                    >
                      <View style={styles.rowLogo}>
                        <AiProviderLogo providerKey={group.provider_key} size={20} />
                      </View>
                      <View style={styles.rowTextWrap}>
                        <Text style={[styles.modelTitle, { color: colors.ink }]} numberOfLines={1}>
                          {model.name}
                        </Text>
                        {activeProviderTab === 'all' && group.provider_key !== 'srv' && (
                          <Text style={[styles.modelSub, { color: colors.muted }]} numberOfLines={1}>{group.name}</Text>
                        )}
                        {group.provider_key === 'srv' && !!model.note && (
                          <Text style={[styles.modelSub, { color: colors.muted }]} numberOfLines={1}>{model.note}</Text>
                        )}
                      </View>
                      {model.reasoning && <ProtoUiIcon name="psychology" size={14} color={colors.muted} />}
                      {isSelected && <ProtoUiIcon name="check" size={16} color={colors.ink} />}
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          </View>

          {vm.showReasoningSelector && (
            <View
              style={[
                styles.thinkingPane,
                isWide
                  ? { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.hairline }
                  : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
            >
              <View style={styles.thinkingHeader}>
                <Text style={[styles.thinkingTitle, { color: colors.muted }]}>Thinking Level</Text>
                <Text style={[styles.thinkingModel, { color: colors.muted }]} numberOfLines={1}>
                  {vm.effective.model.name}
                </Text>
              </View>
              <View style={isWide ? styles.effortCol : styles.effortRow}>
                {EFFORT_OPTIONS.map((opt) => {
                  const active = activeEffort === opt.value;
                  return (
                    <TouchableOpacity
                      key={opt.value}
                      style={[isWide ? styles.effortItemCol : styles.effortItemRow, active && { backgroundColor: selectedRowBg }]}
                      onPress={() => onSelectEffort(opt.value)}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.effortText, { color: active ? colors.ink : colors.muted }, active && styles.effortTextActive]}>
                        {EFFORT_LABELS[opt.value] || opt.label}
                      </Text>
                      {active && isWide && <ProtoUiIcon name="check" size={15} color={colors.ink} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
        </View>
      </View>

      <TouchableOpacity style={styles.footerLink} onPress={() => { onClose(); onManageProviders(); }} activeOpacity={0.7}>
        <ProtoUiIcon name="tune" size={15} color={colors.muted} />
        <Text style={[styles.footerLinkText, { color: colors.muted }]}>Gerenciar provedores</Text>
        <ProtoUiIcon name="chevron-right" size={15} color={colors.muted} />
      </TouchableOpacity>
    </VitoSheet>
  );
};
