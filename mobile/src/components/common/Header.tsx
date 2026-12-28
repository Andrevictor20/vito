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
import { getFloatingSurfaceShadow } from '../../theme/surfaces';
import { PressableScale } from '../../theme/vitoMotion';
import { useTheme } from '../../context/ThemeContext';
import { GlassActionGroup, VitoGlassSurface } from '../glass';
import { useResponsiveLayout } from '../../utils/device/responsiveLayout';
import type { MainTabType } from '../../utils/navigation/pagerNavigation';
import { HeaderSearchBar } from './HeaderSearchBar';
import { headerStyles as styles } from './Header.styles';
import {
  HeaderIconButton,
  HeaderPill,
  HeaderRoundButton,
  SubScreenHeader,
  type HeaderIconButtonProps,
  type HeaderPillProps,
  type HeaderRoundButtonProps,
  type HeaderRoundButtonVariant,
  type SubScreenHeaderProps,
} from './HeaderControls';

export {
  HeaderIconButton,
  HeaderPill,
  HeaderRoundButton,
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

export interface HeaderProps {
  title?: string;
  subtitle?: string;
  showDivider?: boolean;
  contextualActions?: React.ReactNode;
  onPressTitle?: () => void;
  activeTab?: MainTabType;
  onPressNewChat?: () => void;
  onPressCollaborations?: () => void;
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
  onPressProfile,
  profileInitials = 'AV',
  onPressBooking,
  hideTitle = false,
  align = 'left',
  onPressNewChat,
  onPressCollaborations,
  showSearchButton,
  searchOpen,
  onToggleSearch,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  onPressFilter,
  hasActiveFilters = false,
}) => {
  const { colors, isDark } = useTheme();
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
          layout.isCompact && { fontSize: 27, lineHeight: 30, letterSpacing: -0.8 },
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
            <HeaderRoundButton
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
            <HeaderRoundButton
              icon="search"
              onPress={handleToggleSearch}
              accessibilityLabel={isSearching ? 'Fechar busca' : 'Buscar'}
              variant={isSearching ? 'primary' : 'default'}
              size={20}
            />
          )}

          {isChat && onPressNotifications && (onPressCollaborations || onPressNewChat) ? (
            <GlassActionGroup>
              <HeaderRoundButton
                grouped
                icon="notifications-none"
                onPress={onPressNotifications}
                accessibilityLabel="Notificações"
                variant="default"
                size={20}
                badgeCount={unreadNotificationsCount}
                testID="c-notifs"
              />
              <HeaderRoundButton
                grouped
                icon="groups"
                onPress={onPressCollaborations ?? onPressNewChat ?? (() => undefined)}
                accessibilityLabel="Colaborações"
                variant="default"
                size={20}
                testID="c-collab"
              />
            </GlassActionGroup>
          ) : (
            <>
              {isChat && onPressNotifications && (
                <HeaderRoundButton
                  icon="notifications-none"
                  onPress={onPressNotifications}
                  accessibilityLabel="Notificações"
                  variant="default"
                  size={20}
                  badgeCount={unreadNotificationsCount}
                  testID="c-notifs"
                />
              )}

              {isChat && onPressNewChat ? (
                <HeaderRoundButton
                  icon="groups"
                  onPress={onPressNewChat}
                  accessibilityLabel="Colaborações"
                  variant="default"
                  size={20}
                  testID="c-new"
                />
              ) : null}
            </>
          )}

          {isChat && onPressProfile && (
            <PressableScale
              onPress={onPressProfile}
              hitSlop={tokens.hitSlop.sm}
              accessibilityLabel="Perfil e configurações"
              accessibilityRole="button"
              testID="go-perfil"
              style={[
                styles.avatarBtn,
                getFloatingSurfaceShadow(isDark),
                {
                  backgroundColor: colors.ink,
                  borderColor: colors.line,
                },
              ]}
            >
              <Text style={[styles.avatarBtnText, { color: colors.bg }]} numberOfLines={1}>
                {profileInitials}
              </Text>
            </PressableScale>
          )}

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
    <VitoGlassSurface
      variant="header"
      borderRadius={0}
      showBorder={false}
      showSpecularRim
      opaqueFallback={false}
      accessibilityRole="header"
      style={[
        styles.headerWrapper,
        { paddingHorizontal: 0 },
        {
          borderBottomColor: colors.glassStroke,
          borderBottomWidth: StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={responsiveHeaderPad}>{headerBody}</View>
    </VitoGlassSurface>
  );
};

export const TopAppBar = Header;
