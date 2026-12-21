import React from 'react';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { IntegrationAppIcon } from '../../../profile/components/IntegrationAppIcon';
import { BaseInlineCard, type InlineCardAction } from './BaseInlineCard';

export type FutureIntegrationProvider =
  | 'google_maps'
  | 'google_calendar'
  | 'google_docs'
  | 'google_sheets'
  | 'google_meet'
  | 'google_drive'
  | 'gmail'
  | 'whatsapp'
  | 'trello'
  | 'outlook'
  | 'slack'
  | 'notion'
  | 'linear'
  | 'telegram'
  | 'github'
  | 'jira'
  | 'hubspot'
  | 'canva'
  | 'figma'
  | 'discord'
  | 'asana'
  | 'clickup'
  | 'todoist'
  | 'zoom'
  | 'miro'
  | 'airtable'
  | 'stripe'
  | 'fathom'
  | 'connected_app';

export interface IntegrationPreviewData {
  provider: FutureIntegrationProvider | (string & {});
  label?: string;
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
  google_calendar: { name: 'GOOGLE AGENDA', icon: 'calendar-today', colorKey: 'blue' },
  google_docs: { name: 'GOOGLE DOCS', icon: 'description', colorKey: 'blue' },
  google_sheets: { name: 'GOOGLE SHEETS', icon: 'table-chart', colorKey: 'green' },
  google_meet: { name: 'GOOGLE MEET', icon: 'videocam', colorKey: 'green' },
  google_drive: { name: 'GOOGLE DRIVE', icon: 'folder-open', colorKey: 'orange' },
  gmail: { name: 'GMAIL', icon: 'mail', colorKey: 'orange' },
  whatsapp: { name: 'WHATSAPP', icon: 'chat-bubble-outline', colorKey: 'green' },
  trello: { name: 'TRELLO', icon: 'view-kanban', colorKey: 'blue' },
  outlook: { name: 'OUTLOOK', icon: 'mail', colorKey: 'blue' },
  slack: { name: 'SLACK', icon: 'chat', colorKey: 'purple' },
  notion: { name: 'NOTION', icon: 'description', colorKey: 'teal' },
  linear: { name: 'LINEAR', icon: 'bolt', colorKey: 'purple' },
  telegram: { name: 'TELEGRAM', icon: 'send', colorKey: 'blue' },
  github: { name: 'GITHUB', icon: 'code', colorKey: 'purple' },
  jira: { name: 'JIRA', icon: 'view-kanban', colorKey: 'blue' },
  hubspot: { name: 'HUBSPOT', icon: 'hub', colorKey: 'orange' },
  canva: { name: 'CANVA', icon: 'palette', colorKey: 'teal' },
  figma: { name: 'FIGMA', icon: 'palette', colorKey: 'purple' },
  discord: { name: 'DISCORD', icon: 'chat', colorKey: 'purple' },
  asana: { name: 'ASANA', icon: 'check-circle', colorKey: 'orange' },
  clickup: { name: 'CLICKUP', icon: 'bolt', colorKey: 'purple' },
  todoist: { name: 'TODOIST', icon: 'check', colorKey: 'orange' },
  zoom: { name: 'ZOOM', icon: 'videocam', colorKey: 'blue' },
  miro: { name: 'MIRO', icon: 'dashboard', colorKey: 'orange' },
  airtable: { name: 'AIRTABLE', icon: 'table-chart', colorKey: 'teal' },
  stripe: { name: 'STRIPE', icon: 'credit-card', colorKey: 'purple' },
  fathom: { name: 'FATHOM', icon: 'record-voice-over', colorKey: 'teal' },
  connected_app: { name: 'INTEGRAÇÃO', icon: 'extension', colorKey: 'blue' },
};

const OFFICIAL_APP_ID_MAP: Partial<Record<FutureIntegrationProvider, string>> = {
  gmail: 'gmail',
  outlook: 'outlook',
  github: 'github',
  google_drive: 'gdrive',
  telegram: 'telegram',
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

  const officialAppId = OFFICIAL_APP_ID_MAP[key];
  const displayName = data.label ? data.label.toUpperCase() : meta.name;
  const eyebrow = data.statusLabel ? `${displayName} · ${data.statusLabel}` : displayName;

  return (
    <BaseInlineCard
      icon={
        officialAppId ? (
          <IntegrationAppIcon id={officialAppId} name={displayName} color={colorMap.fg} size={20} />
        ) : (
          <ProtoUiIcon name={meta.icon} size={20} color={colorMap.fg} />
        )
      }
      chipBg={officialAppId ? '#FFFFFF' : colorMap.bg}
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
