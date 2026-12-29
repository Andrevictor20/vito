import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { PressableScale } from '../../../theme/vitoMotion';
import type { ConversationSession } from '../../../types';
import type { ChatDrawerFilter } from '../utils/chatHistoryGrouping';
import { chatHistoryDrawerStyles as styles } from './ChatHistoryDrawer.styles';
import { SwipeableConversationRow } from './SwipeableConversationRow';

export interface ConversationGroup {
  key: string;
  title: string;
  sessions: ConversationSession[];
}

interface ChatHistoryConversationListProps {
  searchQuery: string;
  filter: ChatDrawerFilter;
  filteredCount: number;
  pinnedConversations: ConversationSession[];
  unpinnedGroups: ConversationGroup[];
  activeConversationId?: string;
  canDeleteRow: boolean;
  rowSwiping: boolean;
  onSelectConversation: (id: string) => void;
  onClose: () => void;
  onTogglePin?: (id: string) => void;
  onToggleArchive?: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onSwipeStateChange: (swiping: boolean) => void;
}

export const ChatHistoryConversationList: React.FC<ChatHistoryConversationListProps> = ({
  searchQuery,
  filter,
  filteredCount,
  pinnedConversations,
  unpinnedGroups,
  activeConversationId,
  canDeleteRow,
  rowSwiping,
  onSelectConversation,
  onClose,
  onTogglePin,
  onToggleArchive,
  onDeleteConversation,
  onSwipeStateChange,
}) => {
  const { colors } = useTheme();

  const handleSelect = (id: string) => {
    onSelectConversation(id);
    onClose();
  };

  const emptyTitle = searchQuery.trim()
    ? 'Nenhuma conversa encontrada'
    : filter === 'pinned'
      ? 'Nenhuma conversa fixada'
      : filter === 'archived'
        ? 'Nenhuma conversa arquivada'
        : 'Você ainda não tem conversas';

  const emptySub = searchQuery.trim()
    ? 'Tente buscar por outro termo ou filtro.'
    : filter === 'pinned'
      ? 'Fixe conversas importantes no menu de ações.'
      : filter === 'archived'
        ? 'Conversas arquivadas ficam guardadas aqui.'
        : 'Suas trocas de mensagens com o Vito aparecerão listadas aqui.';

  return (
    <ScrollView
      style={styles.listScroll}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      scrollEnabled={!rowSwiping}
    >
      {filteredCount === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>{emptyTitle}</Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>{emptySub}</Text>
        </View>
      ) : (
        <>
          {pinnedConversations.length > 0 && (
            <View>
              <Text
                style={[
                  styles.groupHeader,
                  { color: colors.muted, textTransform: 'none', letterSpacing: 0 },
                ]}
                accessibilityRole="header"
              >
                Fixadas
              </Text>
              {pinnedConversations.map((conv) => (
                <View
                  key={conv.id}
                  style={
                    activeConversationId === conv.id
                      ? { backgroundColor: colors.surfaceContainerLow, borderRadius: 12 }
                      : undefined
                  }
                >
                  <SwipeableConversationRow
                    conversation={conv}
                    canDelete={canDeleteRow}
                    onSelect={handleSelect}
                    onTogglePin={onTogglePin}
                    onToggleArchive={onToggleArchive}
                    onDelete={onDeleteConversation}
                    onSwipeStateChange={onSwipeStateChange}
                  />
                </View>
              ))}
            </View>
          )}

          {unpinnedGroups.map((group) => (
            <View key={group.key}>
              <Text
                style={[
                  styles.groupHeader,
                  { color: colors.muted, textTransform: 'none', letterSpacing: 0 },
                ]}
                accessibilityRole="header"
              >
                {group.title}
              </Text>
              {group.sessions.map((conv) => (
                <View
                  key={conv.id}
                  style={
                    activeConversationId === conv.id
                      ? { backgroundColor: colors.surfaceContainerLow, borderRadius: 12 }
                      : undefined
                  }
                >
                  <SwipeableConversationRow
                    conversation={conv}
                    canDelete={canDeleteRow}
                    onSelect={handleSelect}
                    onTogglePin={onTogglePin}
                    onToggleArchive={onToggleArchive}
                    onDelete={onDeleteConversation}
                    onSwipeStateChange={onSwipeStateChange}
                  />
                </View>
              ))}
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
};

interface ChatHistoryDrawerFooterProps {
  name?: string | null;
  email?: string | null;
  onPressSettings: () => void;
}

function getInitials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) || 'V').toUpperCase();
}

export const ChatHistoryDrawerFooter: React.FC<ChatHistoryDrawerFooterProps> = ({
  name,
  email,
  onPressSettings,
}) => {
  const { colors } = useTheme();
  const displayName = name || email || 'Você';
  const showEmail = !!email && email !== displayName;
  const initial = getInitials(displayName);

  return (
    <View style={[footerStyles.wrap, { borderTopColor: colors.hairline }]}>
      <PressableScale
        onPress={onPressSettings}
        accessibilityLabel="Seu perfil e configurações"
        accessibilityRole="button"
        style={footerStyles.row}
      >
        <View
          style={[
            footerStyles.avatar,
            { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.line },
          ]}
        >
          <Text style={[footerStyles.avatarText, { color: colors.ink }]}>
            {initial}
          </Text>
        </View>
        <View style={footerStyles.textCol}>
          <Text numberOfLines={1} style={[footerStyles.name, { color: colors.ink }]}>
            {displayName}
          </Text>
          {showEmail ? (
            <Text numberOfLines={1} style={[footerStyles.email, { color: colors.muted }]}>
              {email}
            </Text>
          ) : null}
        </View>
        <ProtoUiIcon name="tune" size={19} color={colors.muted} />
      </PressableScale>
    </View>
  );
};

const footerStyles = StyleSheet.create({
  wrap: {
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 16,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
  },
  email: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    marginTop: 1,
  },
});
