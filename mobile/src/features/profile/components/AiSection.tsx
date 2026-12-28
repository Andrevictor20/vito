import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens, v6Radii } from '../../../theme/tokens';
import type { AIProviderKey, UserAIProvider } from '../../../types/aiProviders';
import { summarizeOwnProviders } from '../../../services/ai/aiProviderCatalog';
import { AiProviderLogoStack } from './ai/AiProviderLogo';

export interface AiSectionProps {
  providers: UserAIProvider[];
  defaultModelName: string;
  onPressProviders: () => void;
  onPressDefaultModel: () => void;
}

export const AiSection: React.FC<AiSectionProps> = ({
  providers,
  defaultModelName,
  onPressProviders,
  onPressDefaultModel,
}) => {
  const { colors } = useTheme();
  const activeKeys: AIProviderKey[] = (providers || [])
    .filter((p) => p.status === 'ok')
    .map((p) => p.provider_key);
  const providersSummary = summarizeOwnProviders(providers);

  return (
    <>
      <Text style={[styles.lbl, { color: colors.muted }]}>Inteligência artificial</Text>
      <View style={[styles.lst, { backgroundColor: colors.surfaceContainerLow }]}>
        <TouchableOpacity
          style={styles.li}
          onPress={onPressProviders}
          activeOpacity={0.7}
          accessibilityLabel="Provedores de IA"
        >
          <View style={styles.stackBox}>
            <AiProviderLogoStack providerKeys={activeKeys} borderColor={colors.surfaceContainerLow} />
          </View>
          <View style={styles.textCol}>
            <Text style={[styles.liTitle, { color: colors.ink }]}>Provedores de IA</Text>
            <Text style={[styles.liSub, { color: colors.muted }]} numberOfLines={1}>
              {providersSummary}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: colors.line }]} />

        <TouchableOpacity
          style={styles.li}
          onPress={onPressDefaultModel}
          activeOpacity={0.7}
          accessibilityLabel="Modelo padrão"
        >
          <View style={styles.liIconSlot}>
            <ProtoUiIcon name="memory" size={19} color={colors.muted} />
          </View>
          <View style={styles.textCol}>
            <Text style={[styles.liTitle, { color: colors.ink }]}>Modelo padrão</Text>
            <Text style={[styles.liSub, { color: colors.muted }]} numberOfLines={1}>
              {defaultModelName || 'Vito Auto'}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  lbl: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
    letterSpacing: 0.1,
    marginTop: 26,
    marginBottom: 8,
    marginHorizontal: 4,
  },
  lst: {
    borderRadius: v6Radii.lg,
    overflow: 'hidden',
  },
  li: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    minHeight: 56,
  },
  stackBox: {
    minWidth: 24,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  liIconSlot: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1 },
  liTitle: {
    fontSize: 15,
    fontWeight: '500',
    fontFamily: tokens.typography.family.medium,
  },
  liSub: {
    fontFamily: 'Geist',
    fontSize: 13,
    marginTop: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 54,
  },
});
