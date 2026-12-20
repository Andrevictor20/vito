import type { IntegrationProviderSpec } from '../../../types';

export interface ComposioAccountSummary {
  id: string;
  alias?: string;
  email?: string;
  account_label?: string;
  status: string;
}

export interface ComposioCatalogItem {
  slug: string;
  display_name: string;
  category: string;
  description: string;
  auth_config_id: string;
  auth_type: string;
  logo?: string;
  connected: boolean;
  connected_account_id?: string;
  account_count?: number;
  accounts?: ComposioAccountSummary[];
}

export interface ComposioCatalogResponse {
  configured: boolean;
  categories: string[];
  items: ComposioCatalogItem[];
}

export const COMPOSIO_REPLACED_VAULT_KEYS = new Set([
  'google_maps',
  'notion',
  'linear',
  'slack',
  'trello',
  'microsoft',
]);

export function filterVaultProvidersForUI(
  providers: IntegrationProviderSpec[],
  composioConfigured: boolean
): IntegrationProviderSpec[] {
  return providers.filter((p) => {
    if (p.provider_key === 'google_maps') return false;
    if (composioConfigured && COMPOSIO_REPLACED_VAULT_KEYS.has(p.provider_key)) return false;
    return true;
  });
}

export const DEFAULT_VAULT_PROVIDERS: IntegrationProviderSpec[] = [
  {
    provider_key: 'telegram',
    display_name: 'Telegram',
    category: 'Mensagens',
    description: 'Mensagens de texto e áudios de forma oficial e segura.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'bot_token', label: 'Bot Token (@BotFather)', type: 'password', required: true, placeholder: '123456:ABC-DEF...', secret: true },
    ],
    instructions: [
      'Abra o @BotFather no Telegram, envie /newbot e copie o token gerado.',
      'Cole o token abaixo e clique em Conectar (o webhook será ativado automaticamente).',
      'Toque em "Abrir bot no Telegram" e pressione Começar para vincular sua conta.',
    ],
  },
  {
    provider_key: 'notion',
    display_name: 'Notion',
    category: 'Projetos',
    description: 'Páginas, bases de conhecimento e atas de reunião.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_token', label: 'Chave da integração privada', type: 'password', required: true, placeholder: 'secret_...', secret: true },
    ],
  },
  {
    provider_key: 'linear',
    display_name: 'Linear',
    category: 'Projetos',
    description: 'Tarefas e projetos integrados automaticamente.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_key', label: 'Chave de acesso Linear', type: 'password', required: true, placeholder: 'lin_api_...', secret: true },
      { key: 'default_team_id', label: 'Código da equipe (opcional)', type: 'text', required: false, placeholder: 'ENG' },
    ],
  },
  {
    provider_key: 'slack',
    display_name: 'Slack',
    category: 'Mensagens',
    description: 'Menções e mensagens da equipe em tempo real.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'bot_token', label: 'Token do bot (OAuth)', type: 'password', required: true, placeholder: 'xoxb-...', secret: true },
      { key: 'app_token', label: 'Token do aplicativo', type: 'password', required: false, placeholder: 'xapp-...', secret: true },
    ],
  },
  {
    provider_key: 'microsoft',
    display_name: 'Microsoft 365 (Outlook)',
    category: 'Agenda',
    description: 'Calendário corporativo e e-mails integrados.',
    auth_method: 'oauth2',
    available: true,
    connected: false,
  },
  {
    provider_key: 'trello',
    display_name: 'Trello',
    category: 'Projetos',
    description: 'Quadros, listas e cartões organizados.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_key', label: 'Chave de acesso Trello', type: 'password', required: true, secret: true },
      { key: 'api_token', label: 'Token do Trello', type: 'password', required: true, secret: true },
    ],
  },
  {
    provider_key: 'mcp_custom',
    display_name: 'Servidor MCP Remoto',
    category: 'Projetos',
    description: 'Conecte qualquer servidor MCP compatível via HTTPS.',
    auth_method: 'mcp_remote',
    available: true,
    connected: false,
    fields: [
      { key: 'display_name', label: 'Nome de exibição', type: 'text', required: true, placeholder: 'Ex.: GitHub MCP' },
      { key: 'url', label: 'URL do servidor MCP', type: 'url', required: true, placeholder: 'https://mcp.exemplo.com/mcp' },
      { key: 'auth_header', label: 'Authorization Header (opcional)', type: 'password', required: false, secret: true },
    ],
  },
];

export function mergeVaultProviders(live: IntegrationProviderSpec[] | null | undefined): IntegrationProviderSpec[] {
  if (!Array.isArray(live) || live.length === 0) {
    return DEFAULT_VAULT_PROVIDERS;
  }
  const byKey = new Map(live.map((p) => [p.provider_key, p]));
  const merged = DEFAULT_VAULT_PROVIDERS.map((def) => byKey.get(def.provider_key) ?? def);
  for (const p of live) {
    if (!DEFAULT_VAULT_PROVIDERS.some((d) => d.provider_key === p.provider_key)) {
      merged.push(p);
    }
  }
  return merged;
}
