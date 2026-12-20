import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { VitoGlassSurface } from '../../../components/glass';
import { getFloatingSurfaceShadow } from '../../../theme/surfaces';
import { IntegrationAppIcon } from '../../profile/components/IntegrationAppIcon';
import type { ConnectorMentionItem } from '../utils/chatConnectorMention';

export interface ChatConnectorPopoverProps {
  items: ConnectorMentionItem[];
  trigger: '@' | '/';
  onSelect: (connector: ConnectorMentionItem) => void;
  onManageIntegrations?: () => void;
}

export const ChatConnectorPopover: React.FC<ChatConnectorPopoverProps> = ({
  items,
  trigger,
  onSelect,
  onManageIntegrations,
}) => {
  const { colors, isDark } = useTheme();

  return (
    <VitoGlassSurface
      variant="sheet"
      borderRadius={20}
      style={[styles.container, getFloatingSurfaceShadow(isDark)]}
    >
      <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
        <ProtoUiIcon name="extension" size={14} color={colors.muted} />
        <Text style={[styles.headerText, { color: colors.muted }]}>
          Conectores ({trigger})
        </Text>
      </View>

      <ScrollView
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>
            Nenhum conector encontrado.
          </Text>
        ) : (
          items.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.row}
              onPress={() => onSelect(item)}
              activeOpacity={0.7}
            >
              <IntegrationAppIcon
                id={item.id}
                name={item.name}
                logo={item.logo}
                color={item.color || colors.acc}
                size={18}
              />
              <View style={styles.textWrap}>
                <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
                  {item.name}
                </Text>
                {!item.connected && (
                  <Text style={[styles.badge, { color: colors.muted }]}>
                    Não conectado
                  </Text>
                )}
              </View>
              <Text style={[styles.slug, { color: colors.muted }]}>@{item.slug}</Text>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>

      {onManageIntegrations && (
        <TouchableOpacity
          style={[styles.footer, { borderTopColor: colors.hairline }]}
          onPress={onManageIntegrations}
          activeOpacity={0.7}
        >
          <ProtoUiIcon name="tune" size={14} color={colors.muted} />
          <Text style={[styles.footerText, { color: colors.muted }]}>
            Gerenciar integrações...
          </Text>
        </TouchableOpacity>
      )}
    </VitoGlassSurface>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    marginBottom: 8,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 11.5,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  list: {
    maxHeight: 190,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14,
    flexShrink: 1,
  },
  badge: {
    fontSize: 11,
  },
  slug: {
    fontSize: 11.5,
  },
  empty: {
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
  },
});
