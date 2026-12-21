import { ApiClient } from '../../../services/api/client';

export interface WhatsAppIntegrationStatus {
  id?: string;
  status: 'disconnected' | 'connecting' | 'connected';
  phone?: string;
  pairing_code?: string;
  trigger_alias?: string;
  last_connected_at?: string;
}

export interface WhatsAppMatchedContact {
  user_id: string;
  name: string;
  phone?: string;
  email?: string;
}

export class WhatsAppApi {
  constructor(private client: ApiClient) {}

  async getStatus(): Promise<WhatsAppIntegrationStatus> {
    return this.client.request<WhatsAppIntegrationStatus>('/api/v1/integrations/whatsapp/status');
  }

  async requestPairingCode(phone: string): Promise<{ pairing_code: string; status: string }> {
    return this.client.request<{ pairing_code: string; status: string }>('/api/v1/integrations/whatsapp/pairing-code', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    });
  }

  async disconnect(): Promise<{ message: string; status: string }> {
    return this.client.request<{ message: string; status: string }>('/api/v1/integrations/whatsapp/disconnect', {
      method: 'DELETE',
    });
  }

  async getContacts(): Promise<{ contacts: WhatsAppMatchedContact[]; count: number }> {
    return this.client.request<{ contacts: WhatsAppMatchedContact[]; count: number }>('/api/v1/integrations/whatsapp/contacts');
  }

  async getTriggerSettings(): Promise<{ trigger_alias: string; fallback: string }> {
    return this.client.request<{ trigger_alias: string; fallback: string }>('/api/v1/integrations/whatsapp/trigger-settings');
  }

  async updateTriggerSettings(alias: string): Promise<{ trigger_alias: string; fallback: string }> {
    return this.client.request<{ trigger_alias: string; fallback: string }>('/api/v1/integrations/whatsapp/trigger-settings', {
      method: 'PUT',
      body: JSON.stringify({ trigger_alias: alias }),
    });
  }
}
