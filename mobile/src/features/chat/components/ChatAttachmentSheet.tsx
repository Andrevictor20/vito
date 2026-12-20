import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import type { ConnectorMentionItem } from '../utils/chatConnectorMention';
import { attachMenuStyles as styles } from './ChatAttachmentSheet.styles';

export type ChatAttachmentOption = 'camera' | 'gallery' | 'file' | 'connectors' | 'integrations';

interface ChatAttachmentSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectOption: (option: ChatAttachmentOption) => void;
  connectors?: ConnectorMentionItem[];
  onSelectConnector?: (connector: ConnectorMentionItem) => void;
}

const PRIMARY_OPTIONS: ReadonlyArray<{
  id: ChatAttachmentOption;
  icon: ProtoUiIconName;
  title: string;
}> = [
  { id: 'camera', icon: 'photo-camera', title: 'Câmera' },
  { id: 'gallery', icon: 'photo-library', title: 'Fotos' },
  { id: 'file', icon: 'description', title: 'Arquivos' },
];

const SECONDARY_OPTIONS: ReadonlyArray<{
  id: ChatAttachmentOption;
  icon: ProtoUiIconName;
  title: string;
}> = [
  { id: 'connectors', icon: 'extension', title: 'Conectores' },
  { id: 'integrations', icon: 'more-horiz', title: 'Mais' },
];

/**
 * Menu popover estilo Claude acima do botão `+` do chat:
 * Câmera, Fotos, Arquivos | Conectores (sub-menu) e Mais (Integrações).
 */
export const ChatAttachmentSheet: React.FC<ChatAttachmentSheetProps> = ({
  visible,
  onClose,
  onSelectOption,
  connectors = [],
  onSelectConnector,
}) => {
  const { colors, isDark } = useTheme();
  const [showConnectors, setShowConnectors] = useState(false);

  useEffect(() => {
    if (visible) setShowConnectors(false);
  }, [visible]);

  if (!visible) return null;

  const connectedList = connectors.filter((c) => c.connected);
  const surfaceBg = isDark ? '#242426' : '#FFFFFF';

  const handlePressOption = (id: ChatAttachmentOption) => {
    hapticFeedback.light();
    if (id === 'connectors') {
      setShowConnectors(true);
      return;
    }
    onClose();
    onSelectOption(id);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Fechar menu de anexos"
        />

        <View
          style={[
            styles.popover,
            { backgroundColor: surfaceBg, borderColor: colors.hairline },
          ]}
        >
          {showConnectors ? (
            <>
              <TouchableOpacity
                style={[styles.subHeader, { borderBottomColor: colors.hairline }]}
                onPress={() => setShowConnectors(false)}
                activeOpacity={0.7}
              >
                <ProtoUiIcon name="arrow-back" size={16} color={colors.muted} />
                <Text style={[styles.subTitle, { color: colors.ink }]}>Conectores</Text>
              </TouchableOpacity>
              <ScrollView style={styles.connectorsList} showsVerticalScrollIndicator={false}>
                {connectedList.length === 0 ? (
                  <Text style={[styles.emptyConnectors, { color: colors.muted }]}>
                    Nenhum conector ativo ainda.
                  </Text>
                ) : (
                  connectedList.map((c) => (
                    <TouchableOpacity
                      key={c.id}
                      style={styles.row}
                      onPress={() => {
                        hapticFeedback.selection();
                        onClose();
                        onSelectConnector?.(c);
                      }}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.dot,
                          { backgroundColor: colors.accents?.emerald || '#10b981' },
                        ]}
                      />
                      <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                        {c.name}
                      </Text>
                      <Text style={[styles.rowMeta, { color: colors.muted }]}>@{c.slug}</Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
              <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  hapticFeedback.light();
                  onClose();
                  onSelectOption('integrations');
                }}
                activeOpacity={0.7}
              >
                <ProtoUiIcon name="tune" size={18} color={colors.muted} />
                <Text style={[styles.rowLabel, { color: colors.muted }]}>Gerenciar integrações</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              {PRIMARY_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  style={styles.row}
                  onPress={() => handlePressOption(opt.id)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={opt.title}
                >
                  <ProtoUiIcon name={opt.icon} size={20} color={colors.ink} />
                  <Text style={[styles.rowLabel, { color: colors.ink }]}>{opt.title}</Text>
                </TouchableOpacity>
              ))}
              <View style={[styles.divider, { backgroundColor: colors.hairline }]} />
              {SECONDARY_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  style={styles.row}
                  onPress={() => handlePressOption(opt.id)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={opt.title}
                >
                  <ProtoUiIcon name={opt.icon} size={20} color={colors.ink} />
                  <Text style={[styles.rowLabel, { color: colors.ink }]}>{opt.title}</Text>
                  {opt.id === 'connectors' && connectedList.length > 0 && (
                    <Text style={[styles.rowMeta, { color: colors.muted }]}>
                      {connectedList.length}
                    </Text>
                  )}
                </TouchableOpacity>
              ))}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};
