export * from './bot';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar_url?: string;
  ai_autonomy_mode?: 'assisted' | 'proactive';
  created_at?: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token?: string;
  session_id?: string;
  user: User;
}

export interface SessionDevice {
  id: string;
  device_name: string;
  ip_address: string;
  last_used_at: string;
  created_at: string;
  is_current: boolean;
}

export interface CalendarEvent {
  id: string;
  user_id?: string;
  title: string;
  description?: string;
  location?: string;
  start_at: string;
  end_at: string;
  all_day?: boolean;
  color?: string;
  category?: string;
  source?: 'vito' | 'google' | 'apple';
}

export interface Subtask {
  id: string;
  todo_id?: string;
  title: string;
  completed: boolean;
}

export interface Todo {
  id: string;
  user_id?: string;
  title: string;
  description?: string;
  completed?: boolean;
  status: 'pending' | 'completed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category?: string;
  due_date?: string;
  remind_at?: string;
  subtasks?: Subtask[];
  created_at?: string;
  updated_at?: string;
}

export interface TriggerReport {
  id?: string;
  summary: string;
  relevance?: number;
  tested_at?: string;
  paragraphs?: string[];
  why_relevant?: string;
  condition_met?: boolean;
  findings?: string[];
  created_at?: string;
}

export interface Trigger {
  id: string;
  user_id?: string;
  title: string;
  category: string;
  query?: string;
  frequency: string;
  status: 'active' | 'paused' | 'triggered' | 'failed';
  scheduled_time?: string;
  last_checked_at?: string;
  next_check_at?: string;
  last_evaluated_at?: string;
  last_report?: TriggerReport;
  created_at?: string;
  updated_at?: string;
}

export interface TriggerLog {
  id: string;
  trigger_id: string;
  triggered_at: string;
  message: string;
  payload?: string;
  is_read?: boolean;
}

export interface BookingType {
  id: string;
  user_id?: string;
  slug: string;
  title: string;
  description?: string;
  duration_minutes: number;
  buffer_minutes?: number;
  days_of_week?: string;
  start_hour?: string;
  end_hour?: string;
  is_active: boolean;
  public_url?: string;
  short_url?: string;
  created_at?: string;
}

export interface BookingAppointment {
  id: string;
  booking_type_id: string;
  user_id: string;
  guest_name: string;
  guest_email: string;
  guest_notes?: string;
  start_at: string;
  end_at: string;
  status: 'confirmed' | 'cancelled';
  event_id?: string;
  created_at: string;
}

export interface MeetingSlot {
  id: string;
  meeting_id?: string;
  start_at: string;
  end_at: string;
  votes_count?: number;
  is_winner?: boolean;
}

export interface Meeting {
  id: string;
  user_id?: string;
  title: string;
  description?: string;
  duration_minutes: number;
  mode: 'one_on_one' | 'group_consensus';
  status: 'open' | 'confirmed' | 'expired' | 'cancelled';
  short_url?: string;
  public_url?: string;
  confirmed_slot_id?: string;
  confirmed_slot_start?: string;
  confirmed_slot_end?: string;
  slots_count?: number;
  slots?: MeetingSlot[];
  participants_count?: number;
  created_at?: string;
}

export interface ChatWhatsAppMessage {
  id?: string;
  recipient_name: string;
  recipient_phone?: string;
  recipient_photo?: string;
  message: string;
  status?: 'draft' | 'ready' | 'sent' | 'cancelled';
  sent_at?: string;
}

export interface ChatGmailMessage {
  id?: string;
  recipient_name?: string;
  recipient_email: string;
  subject: string;
  body: string;
  status?: 'draft' | 'ready' | 'sent' | 'cancelled';
  sent_at?: string;
}

export interface ChatCardInputSchemaProperty {
  type?: string;
  title?: string;
  description?: string;
  enum?: string[];
}

export interface ChatCardInputSchema {
  type?: string;
  required?: string[];
  properties?: Record<string, ChatCardInputSchemaProperty>;
}

export interface ChatCardPayload {
  id?: string;
  type?: string;
  title?: string;
  subtitle?: string;
  action_label?: string;
  action_value?: string;
  confirm?: boolean;
  dismiss?: boolean;
  data?: Record<string, unknown>;
  input_schema?: ChatCardInputSchema;
}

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

export interface ChatMessage {
  id: string;
  sender: 'user' | 'vito';
  text: string;
  timestamp: string;
  role?: 'user' | 'assistant' | 'system';
  content?: string;
  created_at?: string;
  model_used?: string;
  fallback_notice?: string;
  action_performed?: string;
  event?: CalendarEvent;
  todo?: Todo;
  trigger?: Trigger;
  pending?: PendingItem;
  booking?: BookingType;
  meeting?: Meeting;
  conflict?: {
    has_conflict: boolean;
    conflicting_title?: string;
    conflicting_event_id?: string;
    suggested_slots?: Array<{ start_at: string; end_at: string; label: string }>;
  };
  requires_confirmation?: boolean;
  pending_confirmation_id?: string;
  cards?: ChatCardPayload[];
  confirmationStatus?: 'pending' | 'confirmed' | 'cancelled';
  pending_confirmation?: any;
  whatsapp_message?: ChatWhatsAppMessage;
  gmail_message?: ChatGmailMessage;
}

export interface ConversationSession {
  id: string;
  title: string;
  preview: string;
  timestamp: string;
  messages?: ChatMessage[];
  active?: boolean;
  pinned?: boolean;
  model_pref?: string;
  effort_pref?: AiReasoningEffort | '';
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

export interface PendingItem {
  id: string;
  user_id?: string;
  title: string;
  description?: string;
  source: string;
  status: 'pending' | 'scheduled' | 'completed' | 'dismissed';
  category?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  due_date?: string;
  scheduled_date?: string;
  created_at?: string;
  updated_at?: string;
}

export interface AISettings {
  autonomy_mode: 'assisted' | 'proactive';
  auto_focus_blocks?: boolean;
  personality_tone?: string;
  persona_style?: 'balanced' | 'direct' | 'warm' | 'professional' | 'relaxed' | string;
  preferred_voice?: string;
  default_model?: string;
  default_effort?: AiReasoningEffort;
  mascot_skin_json?: string;
}

export type AiProviderKey =
  | 'srv'
  | 'anthropic'
  | 'google'
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'custom';

export type AiProviderStatus = 'ok' | 'invalid' | 'disconnected';
export type AiReasoningEffort = 'auto' | 'low' | 'med' | 'high';

export interface AiModelItem {
  id: string;
  name: string;
  note?: string;
  reasoning?: boolean;
  supports_tools?: boolean;
  supports_vision?: boolean;
  quality_tier?: number;
  max_context?: number;
}

export interface AiProviderInfo {
  provider_key: AiProviderKey;
  name: string;
  company: string;
  status: AiProviderStatus;
  fixed?: boolean;
  connected?: boolean;
  key_last4?: string;
  base_url?: string;
  model_count?: number;
  verified_at?: string;
  models?: AiModelItem[];
}

export interface AiModelGroup {
  provider_key: AiProviderKey;
  provider_name: string;
  status?: AiProviderStatus;
  models: AiModelItem[];
}

export interface AiPreferences {
  default_model: string;
  default_effort: AiReasoningEffort;
}

export interface ThreadModelPref {
  model_pref: string;
  effort_pref: AiReasoningEffort | '';
}

export interface MorningBriefingSettings {
  enabled: boolean;
  delivery_time: string;
  whatsapp_enabled?: boolean;
  push_enabled?: boolean;
}

export interface WhatsAppMatchedContact {
  phone: string;
  name?: string;
  push_name?: string;
  is_saved: boolean;
}
