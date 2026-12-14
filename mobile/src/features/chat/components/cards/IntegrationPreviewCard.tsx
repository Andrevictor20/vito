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
  | 'google_drive'
  | 'linear'
  | 'telegram'
  | 'connected_app';

export interface IntegrationPreviewData {
  provider: FutureIntegrationProvider | (string & {});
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
  google_maps: { name: 'GOOGLE MAPS', icon: 'place', colorKey: 'green' },
  trello: { name: 'TRELLO', icon: 'view-kanban', colorKey: 'blue' },
  outlook: { name: 'OUTLOOK', icon: 'mail', colorKey: 'blue' },
  slack: { name: 'SLACK', icon: 'chat', colorKey: 'purple' },
  notion: { name: 'NOTION', icon: 'description', colorKey: 'teal' },
  google_drive: { name: 'GOOGLE DRIVE', icon: 'folder-open', colorKey: 'orange' },
  linear: { name: 'LINEAR', icon: 'bolt', colorKey: 'purple' },
  telegram: { name: 'TELEGRAM', icon: 'send', colorKey: 'blue' },
  connected_app: { name: 'INTEGRAÇÃO', icon: 'extension', colorKey: 'blue' },
};

/**
 * Contrato unificado para cards inline de integrações e ações em apps conectados.
 */
export const IntegrationPreviewCard: React.FC<{ data: IntegrationPreviewData }> = ({ data }) => {
  const { colors } = useTheme();
  const key = (data.provider in PROVIDER_META
    ? data.provider
    : 'connected_app') as FutureIntegrationProvider;
  const meta = PROVIDER_META[key];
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
