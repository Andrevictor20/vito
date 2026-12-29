import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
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
      <View style={styles.lst}>
        <TouchableOpacity
          style={styles.li}
          onPress={onPressProviders}
          activeOpacity={0.7}
          accessibilityLabel="Provedores de IA"
        >
          <View style={styles.stackBox}>
            <AiProviderLogoStack providerKeys={activeKeys} borderColor={colors.bg} />
          </View>
          <View style={styles.textCol}>
            <Text style={[styles.liTitle, { color: colors.ink }]}>Provedores de IA</Text>
            <Text style={[styles.liSub, { color: colors.muted }]} numberOfLines={1}>
              {providersSummary}
            </Text>
          </View>
          <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
        </TouchableOpacity>

        <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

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
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
    marginTop: 28,
    marginBottom: 8,
    marginHorizontal: 2,
  },
  lst: {
    backgroundColor: 'transparent',
  },
  li: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 2,
    paddingVertical: 14,
    minHeight: 64,
  },
  stackBox: {
    minWidth: 40,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  liIconSlot: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1 },
  liTitle: {
    fontSize: 16,
    fontWeight: '600',
    fontFamily: tokens.typography.family.semibold,
  },
  liSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 0,
  },
});
