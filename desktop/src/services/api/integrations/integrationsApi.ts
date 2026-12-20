import { ApiClient } from '../client';
import {
  WhatsAppStatus,
  WhatsAppMatchedContact,
  GmailStatus,
  GmailDraftInput,
  GmailDraftResponse,
  GmailSendResponse,
  AISettings,
  MorningBriefingSettings,
  IntegrationProviderSpec,
  IntegrationAccountRecord,
  MCPServerRecord,
  ComposioCatalogResponse,
} from '../../../types';

export class IntegrationsApi {
  constructor(private client: ApiClient) {}

  // --- WhatsApp ---
  async getWhatsAppStatus(): Promise<WhatsAppStatus> {
    return this.client.request<WhatsAppStatus>('/api/v1/integrations/whatsapp/status');
  }

  async requestWhatsAppPairingCode(phone: string): Promise<{ pairing_code: string; status: string }> {
    return this.client.request('/api/v1/integrations/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async disconnectWhatsApp(): Promise<{ message: string; status: string }> {
    return this.client.request('/api/v1/integrations/whatsapp/disconnect', {
      method: 'DELETE',
    });
  }

  async getWhatsAppContacts(): Promise<{ contacts: WhatsAppMatchedContact[]; count: number }> {
    const res = await this.client.request<any>('/api/v1/integrations/whatsapp/contacts');
    return {
      contacts: res.contacts || [],
      count: res.count || (res.contacts ? res.contacts.length : 0),
    };
  }

  async importWhatsAppContactNames(names: { phone: string; name: string }[]): Promise<{ imported: number }> {
    return this.client.request('/api/v1/integrations/whatsapp/contact-names', {
      method: 'POST',
      body: JSON.stringify({ contacts: names }),
    });
  }

  // --- Gmail ---
  async getGmailStatus(): Promise<GmailStatus> {
    return this.client.request<GmailStatus>('/api/v1/integrations/gmail/status');
  }

  async scanGmail(params?: { days?: number; limit?: number }): Promise<any> {
    return this.client.request('/api/v1/integrations/gmail/scan', {
      method: 'POST',
      body: JSON.stringify(params || {}),
    });
  }

  async disconnectGmail(): Promise<{ message: string }> {
    return this.client.request('/api/v1/integrations/gmail/disconnect', {
      method: 'DELETE',
    });
  }

  // --- Google Docs, Sheets & Drive (Workspace) ---
  async getWorkspaceStatus(): Promise<{ connected: boolean; email?: string }> {
    return this.client.request('/api/v1/integrations/workspace/status');
  }

  async disconnectWorkspace(): Promise<{ message: string }> {
    return this.client.request('/api/v1/integrations/workspace/disconnect', {
      method: 'DELETE',
    });
  }

  async getWorkspaceAuthUrl(redirectScheme: string): Promise<{ url: string }> {
    const q = encodeURIComponent(redirectScheme);
    return this.client.request(`/api/v1/auth/google/start?mode=workspace&json=true&redirect_scheme=${q}`);
  }

  async createGmailDraft(draft: GmailDraftInput): Promise<GmailDraftResponse> {
    return this.client.request<GmailDraftResponse>('/api/v1/integrations/gmail/draft', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
  }

  async sendGmailEmail(email: GmailDraftInput): Promise<GmailSendResponse> {
    return this.client.request<GmailSendResponse>('/api/v1/integrations/gmail/send', {
      method: 'POST',
      body: JSON.stringify(email),
    });
  }

  // --- AI Settings & Morning Briefing ---
  async getAISettings(): Promise<AISettings> {
    const res = await this.client.request<any>('/api/v1/users/ai-settings');
    return res.settings || res;
  }

  async updateAISettings(data: Partial<AISettings>): Promise<AISettings> {
    return this.client.request<AISettings>('/api/v1/users/ai-settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getBriefingSettings(): Promise<MorningBriefingSettings> {
    const res = await this.client.request<any>('/api/v1/users/briefing');
    return res.settings || res;
  }

  async updateBriefingSettings(data: Partial<MorningBriefingSettings>): Promise<MorningBriefingSettings> {
    return this.client.request<MorningBriefingSettings>('/api/v1/users/briefing', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // --- Notifications ---
  async getNotificationStatus(): Promise<{ registered: boolean; device_count: number }> {
    return this.client.request('/api/v1/notifications/status');
  }

  async registerDeviceToken(token: string, platform = 'web'): Promise<{ status: string }> {
    return this.client.request('/api/v1/notifications/device-token', {
      method: 'POST',
      body: JSON.stringify({ token, platform }),
    });
  }

  async testNotification(priority = 'default', title?: string, body?: string): Promise<any> {
    return this.client.request('/api/v1/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ priority, title, body }),
    });
  }

  // --- Unified Integrations Vault & MCP (Plano 08 - Bloco 0) ---
  async listIntegrationProviders(): Promise<IntegrationProviderSpec[]> {
    const res = await this.client.request<{ providers?: IntegrationProviderSpec[] }>('/api/v1/integrations/providers');
    return res?.providers || [];
  }

  async listIntegrationAccounts(): Promise<IntegrationAccountRecord[]> {
    const res = await this.client.request<{ accounts?: IntegrationAccountRecord[] }>('/api/v1/integrations/accounts');
    return res?.accounts || [];
  }

  async connectIntegrationAccount(payload: {
    provider_key: string;
    label?: string;
    secrets: Record<string, string>;
    metadata?: Record<string, unknown>;
  }): Promise<{ account: IntegrationAccountRecord }> {
    return this.client.request('/api/v1/integrations/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async disconnectIntegrationAccount(id: string): Promise<{ deleted: boolean }> {
    return this.client.request(`/api/v1/integrations/accounts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async testIntegrationAccount(id: string): Promise<{ status: string }> {
    return this.client.request(`/api/v1/integrations/accounts/${encodeURIComponent(id)}/test`, {
      method: 'POST',
    });
  }

  async startIntegrationOAuth(providerKey: string, redirectUri?: string): Promise<{ url: string }> {
    const q = redirectUri ? `?redirect_uri=${encodeURIComponent(redirectUri)}` : '';
    return this.client.request(`/api/v1/integrations/oauth/${encodeURIComponent(providerKey)}/start${q}`);
  }

  async listMCPServers(): Promise<MCPServerRecord[]> {
    const res = await this.client.request<{ servers?: MCPServerRecord[] }>('/api/v1/integrations/mcp-servers');
    return res?.servers || [];
  }

  async registerMCPServer(payload: {
    slug: string;
    display_name: string;
    url: string;
    auth_header?: string;
  }): Promise<{ server: MCPServerRecord }> {
    return this.client.request('/api/v1/integrations/mcp-servers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deleteMCPServer(id: string): Promise<{ deleted: boolean }> {
    return this.client.request(`/api/v1/integrations/mcp-servers/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  }

  async connectTelegram(botToken: string, ownerChatId?: string): Promise<{
    account_id: string;
    bot_username: string;
    bot_name: string;
    webhook_url: string;
    paired: boolean;
    owner_chat_id?: string;
    pairing_code?: string;
    deep_link?: string;
  }> {
    const body = ownerChatId?.trim()
      ? { bot_token: botToken, owner_chat_id: ownerChatId.trim() }
      : { bot_token: botToken };
    return this.client.request('/api/v1/integrations/telegram/connect', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async getTelegramStatus(): Promise<{
    connected: boolean;
    paired: boolean;
    bot_username?: string;
    bot_name?: string;
    owner_chat_id?: string;
    webhook_url?: string;
    webhook_ok: boolean;
    webhook_error?: string;
    deep_link?: string;
    account_id?: string;
  }> {
    return this.client.request('/api/v1/integrations/telegram/status');
  }

  async registerTelegramWebhook(webhookUrl?: string): Promise<{ registered: boolean }> {
    return this.client.request('/api/v1/integrations/telegram/webhook/register', {
      method: 'POST',
      body: JSON.stringify(webhookUrl ? { webhook_url: webhookUrl } : {}),
    });
  }

  async getComposioCatalog(): Promise<ComposioCatalogResponse> {
    return this.client.request<ComposioCatalogResponse>('/api/v1/integrations/composio/catalog');
  }

  async connectComposioApp(slug: string, alias?: string): Promise<{ slug: string; redirect_url: string; connected_account_id: string; expires_at?: string }> {
    const trimmed = alias?.trim();
    return this.client.request('/api/v1/integrations/composio/connect', {
      method: 'POST',
      body: JSON.stringify(trimmed ? { slug, alias: trimmed } : { slug }),
    });
  }

  async disconnectComposioApp(accountID: string): Promise<{ disconnected: boolean }> {
    return this.client.request(`/api/v1/integrations/composio/accounts/${encodeURIComponent(accountID)}`, {
      method: 'DELETE',
    });
  }
}
