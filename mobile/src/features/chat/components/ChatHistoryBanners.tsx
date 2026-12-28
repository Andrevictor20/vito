import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { PressableScale } from '../../../theme/vitoMotion';
import { chatHistoryDrawerStyles as styles } from './ChatHistoryDrawer.styles';

interface ChatHistoryBannersProps {
  onClose: () => void;
  onOpenArtifacts?: () => void;
  showPending: boolean;
  pendingCount?: number;
  onRetrySync?: () => void;
  showCleanupBanner: boolean;
  emptyOrErrorCount: number;
  onCleanEmptyConversations: () => void;
  onDismissCleanup: () => void;
}

export const ChatHistoryBanners: React.FC<ChatHistoryBannersProps> = ({
  onClose,
  onOpenArtifacts,
  showPending,
  pendingCount,
  onRetrySync,
  showCleanupBanner,
  emptyOrErrorCount,
  onCleanEmptyConversations,
  onDismissCleanup,
}) => {
  const { colors } = useTheme();

  return (
    <>
      {onOpenArtifacts && (
        <PressableScale
          onPress={() => {
            onClose();
            onOpenArtifacts();
          }}
          accessibilityLabel="Abrir Colaborações"
          accessibilityRole="button"
        >
          <View
            style={[
              styles.artifactsBtn,
              {
                backgroundColor: colors.surfaceContainerLow,
                borderColor: colors.line,
                borderWidth: StyleSheet.hairlineWidth,
              },
            ]}
          >
            <ProtoUiIcon name="auto-awesome" size={18} color={colors.ink} />
            <View style={styles.artifactsTextCol}>
              <Text style={[styles.artifactsTitle, { color: colors.ink }]}>Colaborações</Text>
              <Text style={[styles.artifactsSub, { color: colors.muted }]} numberOfLines={1}>
                Rede, negociações e artefatos
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </View>
        </PressableScale>
      )}

      {showPending && (
        <View
          style={[
            styles.suggestionCard,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.line,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <View style={styles.suggestionBody}>
            <Text style={[styles.suggestionText, { color: colors.ink }]}>
              Sincronização pendente ({pendingCount})
            </Text>
            {onRetrySync && (
              <View style={styles.suggestionActions}>
                <PressableScale
                  style={[
                    styles.suggestionBtnPrimary,
                    { backgroundColor: colors.ink, borderColor: colors.ink },
                  ]}
                  onPress={onRetrySync}
                  accessibilityRole="button"
                  accessibilityLabel="Reenviar sincronização pendente"
                >
                  <Text style={[styles.suggestionBtnPrimaryText, { color: colors.bg }]}>
                    Reenviar
                  </Text>
                </PressableScale>
              </View>
            )}
          </View>
        </View>
      )}

      {showCleanupBanner && (
        <View
          style={[
            styles.suggestionCard,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.line,
              borderWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <View style={[styles.vitoBadge, { backgroundColor: colors.ink }]}>
            <Text style={[styles.vitoBadgeText, { color: colors.bg }]}>v</Text>
          </View>
          <View style={styles.suggestionBody}>
            <Text style={[styles.suggestionText, { color: colors.ink }]}>
              <Text style={styles.suggestionBold}>
                {emptyOrErrorCount}{' '}
                {emptyOrErrorCount === 1
                  ? 'conversa vazia ou com erro.'
                  : 'conversas vazias ou com erro.'}
              </Text>{' '}
              Quer que eu limpe?
            </Text>
            <View style={styles.suggestionActions}>
              <PressableScale
                style={[
                  styles.suggestionBtnPrimary,
                  { backgroundColor: colors.ink, borderColor: colors.ink },
                ]}
                onPress={onCleanEmptyConversations}
                accessibilityRole="button"
                accessibilityLabel="Limpar conversas vazias"
              >
                <Text style={[styles.suggestionBtnPrimaryText, { color: colors.bg }]}>
                  Limpar
                </Text>
              </PressableScale>
              <PressableScale
                style={[styles.suggestionBtnSecondary, { borderColor: colors.line }]}
                onPress={onDismissCleanup}
                accessibilityRole="button"
                accessibilityLabel="Agora não"
              >
                <Text style={[styles.suggestionBtnSecondaryText, { color: colors.ink }]}>
                  Agora não
                </Text>
              </PressableScale>
            </View>
          </View>
        </View>
      )}
    </>
  );
};
