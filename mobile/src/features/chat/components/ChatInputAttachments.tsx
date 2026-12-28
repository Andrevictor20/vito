import React from 'react';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import { CloseSvgIcon, ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import type { ConnectorMentionItem } from '../utils/chatConnectorMention';
import { IntegrationAppIcon } from '../../profile/components/IntegrationAppIcon';
import { chatInputDockStyles as styles } from './ChatInputDock.styles';

interface ChatInputAttachmentsProps {
  selectedImageUri?: string | null;
  onClearImage?: () => void;
  selectedFile?: { name: string; mime?: string } | null;
  onClearFile?: () => void;
  activeConnectors: ConnectorMentionItem[];
  onRemoveConnector?: (connectorId: string) => void;
}

export const ChatInputAttachments: React.FC<ChatInputAttachmentsProps> = ({
  selectedImageUri,
  onClearImage,
  selectedFile,
  onClearFile,
  activeConnectors,
  onRemoveConnector,
}) => {
  const { colors } = useTheme();

  if (!selectedImageUri && !selectedFile && activeConnectors.length === 0) {
    return null;
  }

  return (
    <View style={styles.previewRow}>
      {selectedImageUri && (
        <View style={styles.imagePreviewContainer}>
          <Image source={{ uri: selectedImageUri }} style={styles.previewImage} />
          <TouchableOpacity
            style={[styles.removeImageButton, { backgroundColor: colors.ink }]}
            onPress={onClearImage}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Remover foto anexada"
          >
            <CloseSvgIcon size={13} color={colors.bg} />
          </TouchableOpacity>
        </View>
      )}
      {selectedFile && (
        <View
          style={[
            styles.filePill,
            { backgroundColor: colors.surf, borderColor: colors.line },
          ]}
        >
          <ProtoUiIcon name="description" size={16} color={colors.acc} />
          <Text style={[styles.filePillText, { color: colors.ink }]} numberOfLines={1}>
            {selectedFile.name}
          </Text>
          <TouchableOpacity
            onPress={onClearFile}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel="Remover arquivo anexado"
          >
            <CloseSvgIcon size={13} color={colors.muted} />
          </TouchableOpacity>
        </View>
      )}
      {activeConnectors.map((c) => (
        <View
          key={c.id}
          style={[
            styles.connectorChip,
            { backgroundColor: colors.glassTintChip, borderColor: colors.glassStroke },
          ]}
        >
          <IntegrationAppIcon
            id={c.id}
            name={c.name}
            logo={c.logo}
            color={c.color || colors.acc}
            size={14}
          />
          <Text style={[styles.filePillText, { color: colors.ink }]} numberOfLines={1}>
            @{c.name}
          </Text>
          <TouchableOpacity
            onPress={() => onRemoveConnector?.(c.id)}
            hitSlop={tokens.hitSlop.sm}
            accessibilityLabel={`Remover ${c.name}`}
          >
            <CloseSvgIcon size={12} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};
