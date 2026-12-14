import type { IntegrationProviderSpec } from '../../../types';

export const DEFAULT_VAULT_PROVIDERS: IntegrationProviderSpec[] = [
  {
    provider_key: 'telegram',
    display_name: 'Telegram',
    category: 'Mensagens',
    description: 'Bot oficial para texto e notas de voz sem risco de bloqueio.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'bot_token', label: 'Bot Token (@BotFather)', type: 'password', required: true, placeholder: '123456:ABC-DEF...', secret: true },
      { key: 'owner_chat_id', label: 'Seu Chat ID', type: 'text', required: true, placeholder: 'Ex.: 987654321' },
      { key: 'webhook_secret', label: 'Webhook Secret (opcional)', type: 'password', required: false, secret: true },
    ],
  },
  {
    provider_key: 'notion',
    display_name: 'Notion',
    category: 'Projetos',
    description: 'Wikis, bases de conhecimento e atas de reunião.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_token', label: 'Internal Integration Secret', type: 'password', required: true, placeholder: 'secret_...', secret: true },
    ],
  },
  {
    provider_key: 'linear',
    display_name: 'Linear',
    category: 'Projetos',
    description: 'Issues e backlog técnico via servidor MCP oficial.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_key', label: 'Linear API Key', type: 'password', required: true, placeholder: 'lin_api_...', secret: true },
      { key: 'default_team_id', label: 'Team ID padrão (opcional)', type: 'text', required: false, placeholder: 'ENG' },
    ],
  },
  {
    provider_key: 'slack',
    display_name: 'Slack',
    category: 'Mensagens',
    description: 'Menções em tempo real via Socket Mode e Web API.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'bot_token', label: 'Bot User OAuth Token', type: 'password', required: true, placeholder: 'xoxb-...', secret: true },
      { key: 'app_token', label: 'App-Level Token (Socket Mode)', type: 'password', required: false, placeholder: 'xapp-...', secret: true },
    ],
  },
  {
    provider_key: 'google_maps',
    display_name: 'Google Maps',
    category: 'Mapas',
    description: 'Tempo de deslocamento em tempo real e alertas de saída.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_key', label: 'Google Maps Routes API Key', type: 'password', required: true, placeholder: 'AIza...', secret: true },
      { key: 'home_address', label: 'Endereço Casa (opcional)', type: 'text', required: false },
      { key: 'work_address', label: 'Endereço Trabalho (opcional)', type: 'text', required: false },
    ],
  },
  {
    provider_key: 'microsoft',
    display_name: 'Microsoft 365 (Outlook)',
    category: 'Agenda',
    description: 'Calendário corporativo e e-mails via Microsoft Graph.',
    auth_method: 'oauth2',
    available: true,
    connected: false,
  },
  {
    provider_key: 'trello',
    display_name: 'Trello',
    category: 'Projetos',
    description: 'Quadros, listas e cartões Kanban.',
    auth_method: 'secrets',
    available: true,
    connected: false,
    fields: [
      { key: 'api_key', label: 'Trello API Key', type: 'password', required: true, secret: true },
      { key: 'api_token', label: 'Trello Token', type: 'password', required: true, secret: true },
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
