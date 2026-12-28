import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { PressableScale } from '../../../theme/vitoMotion';
import type { ConversationSession } from '../../../types';
import { chatHistoryDrawerStyles as styles } from './ChatHistoryDrawer.styles';
import { SwipeableConversationRow } from './SwipeableConversationRow';

export interface ConversationGroup {
  key: string;
  title: string;
  sessions: ConversationSession[];
}

interface ChatHistoryConversationListProps {
  searchQuery: string;
  filteredCount: number;
  pinnedConversations: ConversationSession[];
  unpinnedGroups: ConversationGroup[];
  activeConversationId?: string;
  canDeleteRow: boolean;
  rowSwiping: boolean;
  onSelectConversation: (id: string) => void;
  onClose: () => void;
  onTogglePin?: (id: string) => void;
  onDeleteConversation?: (id: string) => void;
  onSwipeStateChange: (swiping: boolean) => void;
}

export const ChatHistoryConversationList: React.FC<ChatHistoryConversationListProps> = ({
  searchQuery,
  filteredCount,
  pinnedConversations,
  unpinnedGroups,
  activeConversationId,
  canDeleteRow,
  rowSwiping,
  onSelectConversation,
  onClose,
  onTogglePin,
  onDeleteConversation,
  onSwipeStateChange,
}) => {
  const { colors } = useTheme();

  const handleSelect = (id: string) => {
    onSelectConversation(id);
    onClose();
  };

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
          <Text style={[styles.emptyTitle, { color: colors.ink }]}>
            {searchQuery.trim()
              ? 'Nenhuma conversa encontrada'
              : 'Você ainda não tem conversas'}
          </Text>
          <Text style={[styles.emptySub, { color: colors.muted }]}>
            {searchQuery.trim()
              ? 'Tente buscar por outro termo ou assunto.'
              : 'Suas trocas de mensagens com o Vito aparecerão listadas aqui.'}
          </Text>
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

export const ChatHistoryDrawerFooter: React.FC<ChatHistoryDrawerFooterProps> = ({
  name,
  email,
  onPressSettings,
}) => {
  const { colors } = useTheme();
  const displayName = name || email || 'Você';
  const showEmail = !!email && email !== displayName;
  const initial = displayName.trim().charAt(0).toUpperCase() || 'V';

  return (
    <View
      style={[
        footerStyles.row,
        { borderTopColor: colors.hairline },
      ]}
    >
      <View style={footerStyles.userInfo}>
        <View
          style={[
            footerStyles.avatar,
            { backgroundColor: colors.surfaceContainerLow },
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
      </View>
      <PressableScale
        onPress={onPressSettings}
        accessibilityLabel="Abrir perfil e configurações"
        accessibilityRole="button"
        style={footerStyles.settingsBtn}
      >
        <ProtoUiIcon name="tune" size={18} color={colors.muted} />
      </PressableScale>
    </View>
  );
};

const footerStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 13.5,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 14,
  },
  email: {
    fontFamily: 'Geist',
    fontSize: 12,
    marginTop: 1,
  },
  settingsBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
