import React from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { IntegrationAppIcon } from '../../../profile/components/IntegrationAppIcon';
import { useTheme } from '../../../../context/ThemeContext';
import { ChatCardPayload } from '../../../../types';
import { BaseInlineCard } from './BaseInlineCard';

interface WorkspaceResourceCardProps {
  card: ChatCardPayload;
}

function isSafeExternalURL(raw?: string): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function isSafeImageSrc(raw?: string): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('data:image/');
}

export const WorkspaceResourceCard: React.FC<WorkspaceResourceCardProps> = ({ card }) => {
  const { colors } = useTheme();
  const isSheets = card.type === 'gsheets';
  const isImage = card.type === 'image';
  const targetUrl = card.action_value;

  const iconName = isImage ? 'image' : isSheets ? 'grid-on' : 'description';
  const accentColor = isImage ? colors.purple : isSheets ? '#0f9d58' : '#2b7fd4';
  const eyebrow = isImage ? 'IMAGEM BYOK' : isSheets ? 'GOOGLE SHEETS' : 'GOOGLE DOCS';

  return (
    <View style={styles.container}>
      {isImage && isSafeImageSrc(targetUrl) && (
        <Image source={{ uri: targetUrl }} style={styles.preview} resizeMode="cover" />
      )}
      <BaseInlineCard
        icon={
          isImage ? (
            <ProtoUiIcon name={iconName} size={20} color={accentColor} />
          ) : (
            <IntegrationAppIcon id="gdrive" name={eyebrow} color={accentColor} size={20} />
          )
        }
        chipBg={isImage ? colors.bg : '#FFFFFF'}
        eyebrow={eyebrow}
        eyebrowColor={accentColor}
        title={card.title || eyebrow}
        subtitle={card.subtitle || 'Abrir recurso gerado pelo Vito'}
        primaryAction={
          isSafeExternalURL(targetUrl)
            ? {
                label: card.action_label || 'Abrir',
                accessibilityLabel: card.action_label || 'Abrir recurso',
                onPress: () => {
                  void Linking.openURL(targetUrl);
                },
              }
            : undefined
        }
        hideActions={!isSafeExternalURL(targetUrl)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 8 },
  preview: {
    width: '100%',
    height: 180,
    borderRadius: 16,
  },
});
