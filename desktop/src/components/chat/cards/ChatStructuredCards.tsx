import React from 'react';
import { ChatMessage, ChatWhatsAppMessage, ChatGmailMessage } from '../../../types';
import { EventInlineCard } from './EventInlineCard';
import { TodoInlineCard } from './TodoInlineCard';
import { WhatsAppMessageCard } from './WhatsAppMessageCard';
import { GmailMessageCard } from './GmailMessageCard';
import { GmailInboxCard } from './GmailInboxInlineCard';
import { RouteMapInlineCard } from './RouteMapInlineCard';
import { IntegrationPreviewCard, type FutureIntegrationProvider } from './IntegrationPreviewCard';
import { DestructiveConfirmationCard } from './DestructiveConfirmationCard';
import { ActionConfirmationCard } from './ActionConfirmationCard';
import { BookingInlineCard } from './BookingInlineCard';
import { ConflictInlineCard, ConflictInfo, TimeSlot } from './ConflictInlineCard';
import { MeetingInlineCard } from './MeetingInlineCard';
import { PendingInlineCard } from './PendingInlineCard';
import { TriggerInlineCard } from './TriggerInlineCard';
import { FinanceSummaryCard } from './FinanceSummaryCard';
import { SpendingLimitAlertCard } from './SpendingLimitAlertCard';
import { WorkspaceResourceCard } from './WorkspaceResourceCard';
import { ArtifactInlineCard } from './ArtifactInlineCard';
import { AppActionInlineCard } from './AppActionInlineCard';
import { SmoothCardEntrance } from './SmoothCardEntrance';

export interface ChatStructuredCardsProps {
  message: ChatMessage;
  onNavigateTab?: (tab: string) => void;
  onConfirmAction?: (pendingID: string) => void;
  onResolveConfirmation?: (
    messageId: string,
    pendingId: string,
    reject: boolean,
    inputs?: Record<string, unknown>
  ) => Promise<void> | void;
  onConfirmWhatsApp?: (updated: ChatWhatsAppMessage) => void;
  onConfirmEmail?: (updated: ChatGmailMessage) => void;
  onSelectSlot?: (slot: TimeSlot) => void;
  disabled?: boolean;
}

const KNOWN_INTEGRATION_PROVIDERS = new Set<FutureIntegrationProvider>([
  'google_maps',
  'trello',
  'outlook',
  'slack',
  'notion',
  'google_drive',
  'linear',
  'telegram',
  'github',
  'gmail',
  'fathom',
  'googleslides',
  'composio',
  'connected_app',
]);

function resolveIntegrationProvider(raw?: string): FutureIntegrationProvider {
  const key = (raw || '').trim().toLowerCase() as FutureIntegrationProvider;
  return KNOWN_INTEGRATION_PROVIDERS.has(key) ? key : 'connected_app';
}

/**
 * Renderizador de cards estruturados das respostas do Vito no Desktop.
 * Envolve os cartões com SmoothCardEntrance para transição fluida.
 */
export const ChatStructuredCards: React.FC<ChatStructuredCardsProps> = ({
  message,
  onNavigateTab,
  onConfirmAction,
  onResolveConfirmation,
  onConfirmWhatsApp,
  onConfirmEmail,
  onSelectSlot,
  disabled = false,
}) => {
  const pendingConf = message.pending_confirmation;
  const conflict = message.conflict as ConflictInfo | undefined;
  const pendingItem = message.pending;
  const confirmCard = message.cards?.find((c) => c.type === 'confirm' || c.type === 'confirmation');
  const financeSummaryCard = message.cards?.find((c) => c.type === 'finance_summary');
  const limitAlertCard = message.cards?.find((c) => c.type === 'spending_limit_alert');
  const workspaceCards = (message.cards || []).filter(
    (c) => c.type === 'gdocs' || c.type === 'gsheets' || c.type === 'image'
  );
  const gmailInboxCards = (message.cards || []).filter((c) => c.type === 'gmail_inbox');
  const routeMapCards = (message.cards || []).filter((c) => c.type === 'route_map');
  const integrationCards = (message.cards || []).filter((c) => c.type === 'integration');
  const artifactCards = (message.cards || []).filter((c) => c.type === 'artifact');
  const appActionCards = (message.cards || []).filter((c) => c.type === 'app_action');
  const pendingConfId = message.pending_confirmation_id || confirmCard?.id || '';
  const showActionConfirm =
    Boolean(message.requires_confirmation || confirmCard) &&
    Boolean(pendingConfId) &&
    !pendingConf &&
    !message.whatsapp_message &&
    !message.gmail_message;

  return (
    <div className="space-y-2">
      {message.event && (
        <SmoothCardEntrance>
          <EventInlineCard event={message.event} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {conflict?.has_conflict && (
        <SmoothCardEntrance>
          <ConflictInlineCard
            conflict={conflict}
            onSelectSlot={onSelectSlot}
            onNavigateTab={onNavigateTab}
          />
        </SmoothCardEntrance>
      )}

      {message.todo && (
        <SmoothCardEntrance>
          <TodoInlineCard todo={message.todo} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {pendingItem && (
        <SmoothCardEntrance>
          <PendingInlineCard pending={pendingItem} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {message.trigger && (
        <SmoothCardEntrance>
          <TriggerInlineCard trigger={message.trigger} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {message.booking && (
        <SmoothCardEntrance>
          <BookingInlineCard booking={message.booking} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {message.meeting && (
        <SmoothCardEntrance>
          <MeetingInlineCard meeting={message.meeting} onNavigateTab={onNavigateTab} />
        </SmoothCardEntrance>
      )}

      {message.whatsapp_message && (
        <SmoothCardEntrance>
          <WhatsAppMessageCard
            messageData={message.whatsapp_message}
            onConfirmSend={onConfirmWhatsApp}
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}

      {message.gmail_message && (
        <SmoothCardEntrance>
          <GmailMessageCard
            messageData={message.gmail_message}
            onConfirmSend={onConfirmEmail}
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}

      {financeSummaryCard && (
        <SmoothCardEntrance>
          <FinanceSummaryCard
            title={financeSummaryCard.title}
            data={financeSummaryCard.data}
            onNavigateTab={onNavigateTab}
          />
        </SmoothCardEntrance>
      )}
      {limitAlertCard && (
        <SmoothCardEntrance>
          <SpendingLimitAlertCard
            title={limitAlertCard.title}
            data={limitAlertCard.data}
            onNavigateTab={onNavigateTab}
          />
        </SmoothCardEntrance>
      )}
      {workspaceCards.map((wc, idx) => (
        <SmoothCardEntrance key={wc.id || `ws-${idx}`}>
          <WorkspaceResourceCard card={wc} />
        </SmoothCardEntrance>
      ))}
      {gmailInboxCards.map((gc, idx) => (
        <SmoothCardEntrance key={gc.id || `gmail-inbox-${idx}`}>
          <GmailInboxCard card={gc} />
        </SmoothCardEntrance>
      ))}
      {routeMapCards.map((rc, idx) => (
        <SmoothCardEntrance key={rc.id || `rm-${idx}`}>
          <RouteMapInlineCard card={rc} />
        </SmoothCardEntrance>
      ))}
      {integrationCards.map((ic, idx) => (
        <SmoothCardEntrance key={ic.id || `int-${idx}`}>
          <IntegrationPreviewCard
            data={{
              provider: resolveIntegrationProvider(ic.action_value),
              title: ic.title || 'Ação concluída',
              subtitle: ic.subtitle || '',
              statusLabel: 'CONCLUÍDO',
              primaryLabel: onNavigateTab ? ic.action_label || 'Abrir integrações' : undefined,
              onPrimaryAction: onNavigateTab ? () => onNavigateTab('settings') : undefined,
            }}
          />
        </SmoothCardEntrance>
      ))}
      {artifactCards.map((ac, idx) => (
        <SmoothCardEntrance key={ac.id || `art-${idx}`}>
          <ArtifactInlineCard card={ac} />
        </SmoothCardEntrance>
      ))}
      {appActionCards.map((card, idx) => (
        <SmoothCardEntrance key={card.id || `app-action-${idx}`}>
          <AppActionInlineCard
            card={card}
            messageTimestamp={message.created_at}
            onNavigate={onNavigateTab}
          />
        </SmoothCardEntrance>
      ))}
      {showActionConfirm && (
        <SmoothCardEntrance>
          <ActionConfirmationCard
            pendingId={pendingConfId}
            card={confirmCard}
            status={message.confirmationStatus}
            disabled={disabled}
            onResolve={(id, reject, inputs) => onResolveConfirmation?.(message.id, id, reject, inputs)}
          />
        </SmoothCardEntrance>
      )}

      {pendingConf && (
        <SmoothCardEntrance>
          <DestructiveConfirmationCard
            confirmation={pendingConf}
            onConfirm={onConfirmAction}
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}
    </div>
  );
};
