import React from 'react';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { BaseInlineCard, type InlineCardAction } from './BaseInlineCard';

export type FutureIntegrationProvider =
  | 'google_maps'
  | 'trello'
  | 'outlook'
  | 'slack'
  | 'notion'
  | 'google_drive';

export interface IntegrationPreviewData {
  provider: FutureIntegrationProvider;
  title: string;
  subtitle: string;
  statusLabel?: string;
  metaPills?: string[];
  primaryAction?: InlineCardAction;
  secondaryAction?: InlineCardAction;
}

const PROVIDER_META: Record<
  FutureIntegrationProvider,
  { name: string; icon: ProtoUiIconName; colorKey: 'blue' | 'orange' | 'purple' | 'teal' | 'green' }
> = {
  google_maps: { name: 'GOOGLE MAPS', icon: 'location-on', colorKey: 'green' },
  trello: { name: 'TRELLO', icon: 'view-kanban', colorKey: 'blue' },
  outlook: { name: 'OUTLOOK', icon: 'mail', colorKey: 'blue' },
  slack: { name: 'SLACK', icon: 'chat', colorKey: 'purple' },
  notion: { name: 'NOTION', icon: 'description', colorKey: 'teal' },
  google_drive: { name: 'GOOGLE DRIVE', icon: 'folder', colorKey: 'orange' },
};

/**
 * Contrato unificado para cards inline de futuras integrações (protótipo FigCraft Página 04).
 */
export const IntegrationPreviewCard: React.FC<{ data: IntegrationPreviewData }> = ({ data }) => {
  const { colors } = useTheme();
  const meta = PROVIDER_META[data.provider];
  const colorMap = {
    blue: { fg: colors.blue, bg: colors.blueBg },
    orange: { fg: colors.orange, bg: colors.orangeBg },
    purple: { fg: colors.purple, bg: colors.purpleBg },
    teal: { fg: colors.teal || colors.blue, bg: colors.tealBg || colors.blueBg },
    green: { fg: colors.accents?.emerald || '#0B7A53', bg: colors.greenBg || 'rgba(11,122,83,0.12)' },
  }[meta.colorKey];

  const eyebrow = data.statusLabel ? `${meta.name} · ${data.statusLabel}` : meta.name;

  return (
    <BaseInlineCard
      icon={<ProtoUiIcon name={meta.icon} size={20} color={colorMap.fg} />}
      chipBg={colorMap.bg}
      eyebrow={eyebrow}
      eyebrowColor={colorMap.fg}
      title={data.title}
      subtitle={data.subtitle}
      metaPills={data.metaPills}
      primaryAction={data.primaryAction}
      secondaryAction={data.secondaryAction}
    />
  );
};
