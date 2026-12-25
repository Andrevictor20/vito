import React from 'react';
import { Linking } from 'react-native';
import { ChatCardPayload, ChatMessage, TimeSlot } from '../../../../types';
import { navigateToIntegrations } from '../../../../navigation/navigationRef';
import { hapticFeedback } from '../../../../theme/motion';
import { EventInlineCard } from './EventInlineCard';
import { ConflictInlineCard } from './ConflictInlineCard';
import { TodoInlineCard } from './TodoInlineCard';
import { PendingInlineCard } from './PendingInlineCard';
import { TriggerInlineCard } from './TriggerInlineCard';
import { BookingInlineCard } from './BookingInlineCard';
import { MeetingInlineCard } from './MeetingInlineCard';
import { WhatsAppMessageInlineCard } from './WhatsAppMessageInlineCard';
import { GmailMessageInlineCard } from './GmailMessageInlineCard';
import { GmailInboxInlineCard } from './GmailInboxInlineCard';
import { DestructiveConfirmationCard } from './DestructiveConfirmationCard';
import { ActionConfirmationCard } from './ActionConfirmationCard';
import { FinanceSummaryCard, SpendingLimitAlertCard } from './FinanceInlineCards';
import { WorkspaceResourceCard } from './WorkspaceResourceCard';
import { IntegrationPreviewCard } from './IntegrationPreviewCard';
import { ActionFeedbackInlineCard } from './ActionFeedbackInlineCard';
import { RouteMapInlineCard } from './RouteMapInlineCard';
import { ArtifactInlineCard } from './ArtifactInlineCard';
import { AppActionInlineCard } from './AppActionInlineCard';
import { selectExtraFeedbackCards } from '../../utils/chatCards';
import { SmoothCardEntrance } from './SmoothCardEntrance';

export interface ChatStructuredCardsProps {
  message: ChatMessage;
  onSelectSlot?: (slot: TimeSlot, message: ChatMessage) => void;
  onConfirmAction?: (confirmPrompt: string) => void;
  onResolveConfirmation?: (messageId: string, pendingId: string, reject: boolean, inputs?: Record<string, unknown>) => Promise<void> | void;
  onToggleTodo?: (todoId: string) => void;
  disabled?: boolean;
}

/**
 * Renderizador modular de cards estruturados da resposta do Vito no chat,
 * envolvendo cada card ativo com SmoothCardEntrance para transição suave de opacidade e translateY.
 */
export const ChatStructuredCards: React.FC<ChatStructuredCardsProps> = ({
  message,
  onSelectSlot,
  onConfirmAction,
  onResolveConfirmation,
  onToggleTodo,
  disabled = false,
}) => {
  const confirmCard = message.cards?.find((c) => c.type === 'confirm' || c.type === 'confirmation');
  const financeSummaryCard = message.cards?.find((c) => c.type === 'finance_summary') as
    | (ChatCardPayload & { data?: Record<string, unknown> })
    | undefined;
  const limitAlertCard = message.cards?.find((c) => c.type === 'spending_limit_alert') as
    | (ChatCardPayload & { data?: Record<string, unknown> })
    | undefined;
  const workspaceCards = (message.cards || []).filter(
    (c) => c.type === 'gdocs' || c.type === 'gsheets' || c.type === 'image'
  );
  const routeMapCards = (message.cards || []).filter((c) => c.type === 'route_map');
  const gmailInboxCards = (message.cards || []).filter((c) => c.type === 'gmail_inbox');
  const artifactCards = (message.cards || []).filter((c) => c.type === 'artifact');
  const appActionCards = (message.cards || []).filter((c) => c.type === 'app_action');
  const extraFeedbackCards = selectExtraFeedbackCards(message);
  const pendingConfId = message.pending_confirmation_id || confirmCard?.id || '';
  const showActionConfirm =
    Boolean(message.requires_confirmation || confirmCard) &&
    Boolean(pendingConfId) &&
    !message.pending_confirmation &&
    !message.whatsapp_message &&
    !message.gmail_message;

  return (
    <>
      {message.event && (
        <SmoothCardEntrance>
          <EventInlineCard event={message.event} />
        </SmoothCardEntrance>
      )}
      {message.conflict?.has_conflict && (
        <SmoothCardEntrance>
          <ConflictInlineCard
            conflict={message.conflict}
            onSelectSlot={(slot) => onSelectSlot?.(slot, message)}
          />
        </SmoothCardEntrance>
      )}
      {message.todo && (
        <SmoothCardEntrance>
          <TodoInlineCard todo={message.todo} onToggle={onToggleTodo} />
        </SmoothCardEntrance>
      )}
      {message.pending && (
        <SmoothCardEntrance>
          <PendingInlineCard pending={message.pending} />
        </SmoothCardEntrance>
      )}
      {message.trigger && (
        <SmoothCardEntrance>
          <TriggerInlineCard trigger={message.trigger} />
        </SmoothCardEntrance>
      )}
      {message.booking && (
        <SmoothCardEntrance>
          <BookingInlineCard booking={message.booking} />
        </SmoothCardEntrance>
      )}
      {message.meeting && (
        <SmoothCardEntrance>
          <MeetingInlineCard meeting={message.meeting} />
        </SmoothCardEntrance>
      )}
      {message.whatsapp_message && (
        <SmoothCardEntrance>
          <WhatsAppMessageInlineCard
            messageData={message.whatsapp_message}
            pendingConfirmationId={pendingConfId || undefined}
            confirmationStatus={message.confirmationStatus}
            onResolveConfirmation={
              onResolveConfirmation ? (id, reject) => onResolveConfirmation(message.id, id, reject) : undefined
            }
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}
      {message.gmail_message && (
        <SmoothCardEntrance>
          <GmailMessageInlineCard
            messageData={message.gmail_message}
            pendingConfirmationId={pendingConfId || undefined}
            confirmationStatus={message.confirmationStatus}
            onResolveConfirmation={
              onResolveConfirmation ? (id, reject) => onResolveConfirmation(message.id, id, reject) : undefined
            }
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}
      {financeSummaryCard && (
        <SmoothCardEntrance>
          <FinanceSummaryCard title={financeSummaryCard.title} data={financeSummaryCard.data} />
        </SmoothCardEntrance>
      )}
      {limitAlertCard && (
        <SmoothCardEntrance>
          <SpendingLimitAlertCard title={limitAlertCard.title} data={limitAlertCard.data} />
        </SmoothCardEntrance>
      )}
      {workspaceCards.map((wc, idx) => (
        <SmoothCardEntrance key={wc.id || `ws-${idx}`}>
          <WorkspaceResourceCard card={wc} />
        </SmoothCardEntrance>
      ))}
      {gmailInboxCards.map((gc, idx) => (
        <SmoothCardEntrance key={gc.id || `gmail-inbox-${idx}`}>
          <GmailInboxInlineCard card={gc} />
        </SmoothCardEntrance>
      ))}
      {routeMapCards.map((rc, idx) => (
        <SmoothCardEntrance key={rc.id || `rm-${idx}`}>
          <RouteMapInlineCard card={rc} />
        </SmoothCardEntrance>
      ))}
      {artifactCards.map((ac, idx) => (
        <SmoothCardEntrance key={ac.id || `art-${idx}`}>
          <ArtifactInlineCard card={ac} />
        </SmoothCardEntrance>
      ))}
      {extraFeedbackCards.map((card, idx) => {
        if (card.type === 'integration') {
          const cardData = (card.data || {}) as Record<string, unknown>;
          const provider =
            typeof cardData.provider === 'string' && cardData.provider.trim()
              ? cardData.provider.trim()
              : card.action_value || 'connected_app';
          const label = typeof cardData.label === 'string' ? cardData.label.trim() : undefined;
          const statusLabel =
            typeof cardData.status_label === 'string' && cardData.status_label.trim()
              ? cardData.status_label.trim()
              : 'CONCLUÍDO';
          const metaPills = Array.isArray(cardData.meta_pills)
            ? cardData.meta_pills.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
            : undefined;
          const externalUrl =
            typeof cardData.url === 'string' && /^https?:\/\//i.test(cardData.url.trim())
              ? cardData.url.trim()
              : undefined;
          return (
            <SmoothCardEntrance key={card.id || `int-${idx}`}>
              <IntegrationPreviewCard
                data={{
                  provider,
                  label,
                  title: card.title || 'Ação concluída',
                  subtitle: card.subtitle || '',
                  statusLabel,
                  metaPills,
                  primaryAction: {
                    label: card.action_label || (externalUrl ? 'Abrir link' : 'Abrir integrações'),
                    accessibilityLabel: card.action_label || 'Abrir integrações',
                    onPress: () => {
                      hapticFeedback.selection();
                      if (externalUrl) {
                        void Linking.openURL(externalUrl);
                      } else {
                        navigateToIntegrations();
                      }
                    },
                  },
                }}
              />
            </SmoothCardEntrance>
          );
        }
        return (
          <SmoothCardEntrance key={card.id || `fb-${card.type || 'card'}-${idx}`}>
            <ActionFeedbackInlineCard card={card} />
          </SmoothCardEntrance>
        );
      })}
      {appActionCards.map((card, idx) => (
        <SmoothCardEntrance key={card.id || `app-action-${idx}`}>
          <AppActionInlineCard
            card={card}
            messageTimestamp={message.timestamp ? String(message.timestamp) : undefined}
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
      {message.pending_confirmation && (
        <SmoothCardEntrance>
          <DestructiveConfirmationCard
            confirmation={message.pending_confirmation}
            onConfirm={onConfirmAction}
            disabled={disabled}
          />
        </SmoothCardEntrance>
      )}
    </>
  );
};
