import type { AiReasoningEffort } from './ai';
import type { BookingType, CalendarEvent, Meeting, PendingItem, Todo, Trigger } from './plans';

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
