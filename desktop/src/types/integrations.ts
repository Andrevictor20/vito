export interface IntegrationProviderFieldSpec {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'select';
  required: boolean;
  placeholder?: string;
  help?: string;
  secret?: boolean;
  options?: string[];
}

export interface IntegrationProviderSpec {
  provider_key: string;
  display_name: string;
  category: string;
  description: string;
  auth_method: 'oauth2' | 'secrets' | 'mcp_oauth' | 'mcp_remote';
  fields?: IntegrationProviderFieldSpec[];
  instructions?: string[];
  available: boolean;
  connected?: boolean;
  account_id?: string;
  account_label?: string;
  health_status?: string;
  metadata?: Record<string, unknown>;
}

export interface IntegrationAccountRecord {
  id: string;
  provider_key: string;
  auth_method: string;
  label: string;
  health_status: string;
  is_active: boolean;
}

export interface MCPServerRecord {
  id: string;
  slug: string;
  display_name: string;
  url: string;
  is_active: boolean;
}

export interface ComposioAccountSummary {
  id: string;
  alias?: string;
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

export interface WhatsAppStatus {
  connected: boolean;
  status: string;
  phone?: string;
  instance_name?: string;
}

export interface GmailStatus {
  connected: boolean;
  email?: string;
  last_scanned_at?: string;
}

export interface GmailDraftInput {
  to: string;
  subject: string;
  body: string;
}

export interface GmailDraftResponse {
  draft_id: string;
  message_id?: string;
}

export interface GmailSendResponse {
  message_id: string;
  thread_id?: string;
}

export interface WhatsAppMatchedContact {
  phone: string;
  name?: string;
  push_name?: string;
  is_saved: boolean;
}
