import React, { useState } from 'react';
import {
  LayoutAnimation,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { tokens } from '../../theme/tokens';
import { PressableScale } from '../../theme/vitoMotion';
import { useTheme } from '../../context/ThemeContext';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useResponsiveLayout } from '../../utils/device/responsiveLayout';
import type { MainTabType } from '../../utils/navigation/pagerNavigation';
import { HeaderSearchBar } from './HeaderSearchBar';
import { headerStyles as styles } from './Header.styles';
import {
  HeaderPill,
  SubScreenHeader,
  type HeaderIconButtonProps,
  type HeaderPillProps,
  type HeaderRoundButtonProps,
  type HeaderRoundButtonVariant,
  type SubScreenHeaderProps,
} from './HeaderControls';

export {
  HeaderPill,
  SubScreenHeader,
  type HeaderIconButtonProps,
  type HeaderPillProps,
  type HeaderRoundButtonProps,
  type HeaderRoundButtonVariant,
  type SubScreenHeaderProps,
};

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const TAB_TITLES: Record<MainTabType, { title: string; subtitle: string }> = {
  chat: { title: 'Conversas', subtitle: '' },
  calendar: { title: 'Planos', subtitle: '' },
  tasks: { title: 'Tarefas', subtitle: '' },
  finance: { title: 'Finanças', subtitle: '' },
  triggers: { title: 'Rotinas', subtitle: 'O que o Vito acompanha e faz por você' },
  booking: { title: 'Agendamentos', subtitle: 'Links e votações de horário' },
  profile: { title: 'Perfil', subtitle: 'Conta, autonomia e integrações' },
};

const flatStyles = StyleSheet.create({
  action: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 1,
    right: 1,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.4,
  },
});

interface FlatActionButtonProps {
  icon: string;
  onPress: () => void;
  accessibilityLabel: string;
  size?: number;
  badgeCount?: number;
  testID?: string;
  disabled?: boolean;
}

const FlatActionButton: React.FC<FlatActionButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 20,
  badgeCount = 0,
  testID,
  disabled = false,
}) => {
  const { colors } = useTheme();
  const hasBadge = badgeCount > 0;
  const badgeText = badgeCount > 99 ? '99+' : String(badgeCount);
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      hitSlop={tokens.hitSlop.sm}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      testID={testID}
      style={disabled ? [flatStyles.action, flatStyles.disabled] : flatStyles.action}
    >
      <ProtoUiIcon name={icon} size={size} color={colors.ink} />
      {hasBadge ? (
        <View
          pointerEvents="none"
          accessible={false}
          style={[flatStyles.badge, { backgroundColor: colors.red, borderColor: colors.bg }]}
        >
          <Text style={[flatStyles.badgeText, { color: colors.onError }]} numberOfLines={1}>
            {badgeText}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
};

export const HeaderRoundButton: React.FC<HeaderRoundButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 20,
  testID,
  disabled = false,
  badgeCount = 0,
}) => (
  <FlatActionButton
    icon={icon}
    onPress={onPress}
    accessibilityLabel={accessibilityLabel}
    size={size}
    badgeCount={badgeCount}
    testID={testID}
    disabled={disabled}
  />
);

export const HeaderIconButton: React.FC<HeaderIconButtonProps> = ({
  icon,
  onPress,
  accessibilityLabel,
  size = 20,
}) => (
  <HeaderRoundButton
    icon={icon}
    onPress={onPress}
    accessibilityLabel={accessibilityLabel}
    size={size}
  />
);

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  showDivider?: boolean;
  contextualActions?: React.ReactNode;
  onPressTitle?: () => void;
  activeTab?: MainTabType;
  onPressNewChat?: () => void;
  onPressCollaborations?: () => void;
  onPressArtifacts?: () => void;
  onPressMenu?: () => void;
  onPressNotifications?: () => void;
  unreadNotificationsCount?: number;
  onPressProfile?: () => void;
  profileInitials?: string;
  onPressBooking?: () => void;
  hideTitle?: boolean;
  align?: 'left' | 'center';
  showSearchButton?: boolean;
  searchOpen?: boolean;
  onToggleSearch?: () => void;
  searchQuery?: string;
  onSearchChange?: (text: string) => void;
  searchPlaceholder?: string;
  onPressFilter?: () => void;
  hasActiveFilters?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  subtitle,
  showDivider = false,
  contextualActions,
  onPressTitle,
  activeTab,
  onPressMenu,
  onPressNotifications,
  unreadNotificationsCount = 0,
  onPressBooking,
  hideTitle = false,
  align = 'left',
  onPressNewChat,
  onPressCollaborations,
  onPressArtifacts,
  showSearchButton,
  searchOpen,
  onToggleSearch,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  onPressFilter,
  hasActiveFilters = false,
}) => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const [internalSearchOpen, setInternalSearchOpen] = useState(false);
  const [internalQuery, setInternalQuery] = useState('');

  const isSearchControlled = searchOpen !== undefined;
  const isSearching = isSearchControlled ? searchOpen : internalSearchOpen;

  const handleToggleSearch = () => {
    if (Platform.OS !== 'android') {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    }
    if (onToggleSearch) {
      onToggleSearch();
    } else {
      setInternalSearchOpen((prev) => !prev);
    }
  };

  const handleQueryChange = (text: string) => {
    if (onSearchChange) {
      onSearchChange(text);
    } else {
      setInternalQuery(text);
    }
  };

  const currentQuery = searchQuery !== undefined ? searchQuery : internalQuery;
  const resolved = activeTab ? TAB_TITLES[activeTab] : undefined;
  const isChat = activeTab === 'chat';
  const isCalendar = activeTab === 'calendar';

  const displayTitle = hideTitle ? null : (title ?? resolved?.title ?? 'Planos');
  const displaySubtitle: string | null = hideTitle
    ? null
    : (subtitle ?? resolved?.subtitle ?? null) || null;
  const centered = align === 'center';
  const hasLeft = !!onPressMenu;

  const shouldRenderSearchButton =
    showSearchButton !== undefined
      ? showSearchButton
      : !!onSearchChange || !!onPressFilter;

  const titleBlock = displayTitle ? (
    <View style={styles.titleContainer}>
      <Text
        style={[
          styles.h1Title,
          layout.isCompact && { fontFamily: 'Inter_400Regular', fontSize: 27, lineHeight: 30, letterSpacing: -0.8 },
          centered && styles.titleCenter,
          { color: colors.ink },
        ]}
        numberOfLines={1}
      >
        {displayTitle}
      </Text>
      {displaySubtitle ? (
        <Text
          style={[
            styles.subtitle,
            centered && styles.subtitleCenter,
            { color: colors.muted },
          ]}
          numberOfLines={2}
        >
          {displaySubtitle}
        </Text>
      ) : null}
    </View>
  ) : null;

  const headerBody = (
    <>
      <View style={[styles.head, centered && styles.headCentered]}>
        {hasLeft ? (
          <View style={styles.leftSlot}>
            <FlatActionButton
              icon="menu"
              onPress={onPressMenu}
              accessibilityLabel="Conversas"
              size={22}
              testID="c-menu"
            />
          </View>
        ) : null}

        {isChat ? (
          <View style={styles.flexEmpty} />
        ) : displayTitle ? (
          <View style={[styles.titleSlot, centered && styles.titleSlotCenter]}>
            {onPressTitle ? (
              <TouchableOpacity
                onPress={onPressTitle}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                {titleBlock}
              </TouchableOpacity>
            ) : (
              titleBlock
            )}
          </View>
        ) : (
          <View style={styles.flexEmpty} />
        )}

        <View style={styles.acts}>
          {shouldRenderSearchButton && (
            <FlatActionButton
              icon="search"
              onPress={handleToggleSearch}
              accessibilityLabel={isSearching ? 'Fechar busca' : 'Buscar'}
              size={20}
            />
          )}

          {isChat && onPressNotifications ? (
            <FlatActionButton
              icon="notifications-none"
              onPress={onPressNotifications}
              accessibilityLabel="Notificações"
              size={20}
              badgeCount={unreadNotificationsCount}
              testID="c-notifs"
            />
          ) : null}

          {isChat && onPressArtifacts ? (
            <FlatActionButton
              icon="artifacts"
              onPress={onPressArtifacts}
              accessibilityLabel="Artefatos"
              size={20}
              testID="c-artifacts"
            />
          ) : null}

          {isChat && onPressNewChat ? (
            <FlatActionButton
              icon="add"
              onPress={onPressNewChat}
              accessibilityLabel="Nova conversa"
              size={20}
              testID="c-new"
            />
          ) : null}

          {onPressCollaborations ? (
            <FlatActionButton
              icon="groups"
              onPress={onPressCollaborations}
              accessibilityLabel="Colaborações"
              size={20}
              testID={isChat ? 'c-collab' : 'planos-collab'}
            />
          ) : null}

          {contextualActions}
        </View>
      </View>

      {isSearching && (
        <HeaderSearchBar
          query={currentQuery}
          onChangeText={handleQueryChange}
          placeholder={searchPlaceholder}
          onPressFilter={onPressFilter}
          hasActiveFilters={hasActiveFilters}
        />
      )}
    </>
  );

  const responsiveHeaderPad = {
    paddingHorizontal: layout.gutter,
    width: '100%' as const,
    maxWidth: layout.contentMaxWidth,
    alignSelf: 'center' as const,
  };

  if (!showDivider) {
    return (
      <View accessibilityRole="header" style={[styles.headerWrapper, responsiveHeaderPad]}>
        {headerBody}
      </View>
    );
  }

  return (
    <View
      accessibilityRole="header"
      style={[
        styles.headerWrapper,
        { paddingHorizontal: 0 },
        {
          borderBottomColor: colors.line,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={responsiveHeaderPad}>{headerBody}</View>
    </View>
  );
};

export const TopAppBar = Header;
