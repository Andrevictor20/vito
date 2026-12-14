import React from 'react';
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
import { DestructiveConfirmationCard } from './DestructiveConfirmationCard';
import { ActionConfirmationCard } from './ActionConfirmationCard';
import { FinanceSummaryCard, SpendingLimitAlertCard } from './FinanceInlineCards';
import { WorkspaceResourceCard } from './WorkspaceResourceCard';
import { IntegrationPreviewCard } from './IntegrationPreviewCard';
import { ActionFeedbackInlineCard, isActionFeedbackCardType } from './ActionFeedbackInlineCard';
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
 * Filtra cards extras do turno evitando duplicar entidades já renderizadas nos campos tipados da mensagem.
 */
export function selectExtraFeedbackCards(message: ChatMessage): ChatCardPayload[] {
  const renderedIds = new Set<string>(
    [
      message.event?.id,
      message.todo?.id,
      message.trigger?.id,
      message.booking?.id,
      message.meeting?.id,
      message.pending?.id,
    ].filter((id): id is string => Boolean(id))
  );

  const seenCardKeys = new Set<string>();
  return (message.cards || []).filter((card) => {
    const type = card.type || '';
    if (!isActionFeedbackCardType(type) && type !== 'integration') {
      return false;
    }
    if (card.id && renderedIds.has(card.id)) {
      return false;
    }
    if (type === 'event' && message.event && !card.id) return false;
    if (type === 'todo' && message.todo && !card.id) return false;
    if ((type === 'bot' || type === 'trigger') && message.trigger && !card.id) return false;

    const dedupKey = card.id ? `${type}:${card.id}` : `${type}:${card.title || ''}:${card.subtitle || ''}`;
    if (seenCardKeys.has(dedupKey)) return false;
    seenCardKeys.add(dedupKey);
    return true;
  });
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
      {extraFeedbackCards.map((card, idx) =>
        card.type === 'integration' ? (
          <SmoothCardEntrance key={card.id || `int-${idx}`}>
            <IntegrationPreviewCard
              data={{
                provider: card.action_value || 'connected_app',
                title: card.title || 'Ação concluída',
                subtitle: card.subtitle || '',
                statusLabel: 'CONCLUÍDO',
                primaryAction: {
                  label: card.action_label || 'Abrir integrações',
                  accessibilityLabel: card.action_label || 'Abrir integrações',
                  onPress: () => {
                    hapticFeedback.selection();
                    navigateToIntegrations();
                  },
                },
              }}
            />
          </SmoothCardEntrance>
        ) : (
          <SmoothCardEntrance key={card.id || `fb-${card.type || 'card'}-${idx}`}>
            <ActionFeedbackInlineCard card={card} />
          </SmoothCardEntrance>
        )
      )}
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
