export { getDesktopDeviceName } from './client';
export { fileUriToBase64 } from './system/fileUtils';
export { WhatsAppApi } from './integrations/whatsappApi';
export { WhatsAppAuthApi } from './integrations/whatsappAuthApi';
export { WhatsAppContextApi } from './integrations/whatsappContextApi';
export { GmailApi } from './integrations/gmailApi';
export { P2PMeetingsApi } from './calendar/p2pMeetingsApi';
export { NotificationsApi } from './notifications/notificationsApi';
export { AiProvidersApi } from './aiProvidersApi';
export { CollaborationsApi } from './collaborationsApi';

export type { ConnectAiProviderInput, TestAiProviderResponse } from './aiProvidersApi';
export type { WhatsAppIntegrationStatus, WhatsAppMatchedContact } from './integrations/whatsappApi';
export type { RequestWhatsAppOTPResponse, VerifyWhatsAppOTPResponse, LinkPhoneResponse } from './integrations/whatsappAuthApi';
export type { WhatsAppContextScope, WhatsAppContextSettings, WhatsAppContextPreview, WhatsAppDirectory } from './integrations/whatsappContextApi';
export type { GmailStatusResponse, GmailScanResult, GmailDraftInput, GmailDraftResponse, GmailSendResponse } from './integrations/gmailApi';
export type { P2PMeetingInvite, ContactMatchResult, P2PMutualSlot, SendP2PInviteInput } from './calendar/p2pMeetingsApi';
export type {
  ConnectionTier,
  CollabSummary,
  NetworkProfile,
  PublicProfile,
  ConnectionView,
  OpaqueFreeSlot,
  Negotiation,
  SpaceMemberRole,
  SpaceMember,
  Space,
} from '../../features/collaborations/types/collaboration';
