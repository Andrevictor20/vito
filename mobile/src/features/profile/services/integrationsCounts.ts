import type { IntegrationProviderSpec } from '../../../types';
import type { ComposioCatalogResponse } from '../screens/defaultVaultProviders';

export interface ConnectorSummaryItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  connected: boolean;
  logo?: string;
  icon?: string;
  color?: string;
  accountCount?: number;
}

export interface ComputeIntegrationsInput {
  calConnected: boolean;
  waConnected: boolean;
  vaultProviders: IntegrationProviderSpec[];
  composioCatalog: ComposioCatalogResponse;
}

export interface ComputedIntegrationsCounts {
  totalConnected: number;
  totalAvailable: number;
  totalCount: number;
  connectors: ConnectorSummaryItem[];
  connectedItems: ConnectorSummaryItem[];
}

/**
 * Única fonte de verdade (pura, sem deps nativas) para contagem de integrações
 * entre Perfil, Tela de Integrações e Chat.
 */
export function computeIntegrationsCounts({
  calConnected,
  waConnected,
  vaultProviders,
  composioCatalog,
}: ComputeIntegrationsInput): ComputedIntegrationsCounts {
  const hasComposioGCal =
    Boolean(composioCatalog.configured) &&
    Array.isArray(composioCatalog.items) &&
    composioCatalog.items.some((ci) => ci.slug === 'googlecalendar');
  const connectors: ConnectorSummaryItem[] = [
    ...(hasComposioGCal
      ? []
      : [
          {
            id: 'gcal',
            slug: 'google_calendar',
            name: 'Google Agenda',
            category: 'Essenciais',
            description: 'Eventos e horários livres',
            connected: Boolean(calConnected),
            icon: 'calendar-today',
            color: '#0a7cff',
          },
        ]),
    {
      id: 'wa',
      slug: 'whatsapp',
      name: 'WhatsApp',
      category: 'Essenciais',
      description: 'Mensagens e avisos',
      connected: Boolean(waConnected),
      icon: 'chat-bubble-outline',
      color: '#0aa55c',
    },
    ...vaultProviders
      .filter((vp) => vp.provider_key !== 'mcp_custom')
      .map(
        (vp): ConnectorSummaryItem => ({
          id: vp.provider_key,
          slug: vp.provider_key,
          name: vp.display_name,
          category: 'Essenciais',
          description: vp.description,
          connected: Boolean(vp.connected),
          icon: 'extension',
          color: '#2563eb',
        })
      ),
    ...(composioCatalog.configured && Array.isArray(composioCatalog.items)
      ? composioCatalog.items.map(
          (ci): ConnectorSummaryItem => ({
            id: `composio_${ci.slug}`,
            slug: ci.slug,
            name: ci.display_name,
            category: ci.category,
            description: ci.description,
            connected: Boolean(ci.connected),
            logo: ci.logo,
            icon: 'extension',
            color: '#2563eb',
            accountCount: ci.account_count || (ci.accounts?.length ?? 0),
          })
        )
      : []),
  ];

  const connectedItems = connectors.filter((item) => item.connected);
  const totalCount = connectors.length;
  const totalConnected = connectedItems.length;
  const totalAvailable = Math.max(0, totalCount - totalConnected);

  return {
    totalConnected,
    totalAvailable,
    totalCount,
    connectors,
    connectedItems,
  };
}
