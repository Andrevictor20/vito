import React from 'react';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { tabNavigationBus } from '../../../../services/dataSync';
import { hapticFeedback } from '../../../../theme/motion';
import type { ChatCardPayload } from '../../../../types';
import type { MainTabType } from '../../../../utils/navigation/pagerNavigation';
import { BaseInlineCard } from './BaseInlineCard';

export type ActionFeedbackCardType = 'finance' | 'bot' | 'trigger' | 'todo' | 'event';

interface FeedbackCardStyleSpec {
  icon: ProtoUiIconName;
  eyebrow: string;
  defaultTitle: string;
  actionLabel: string;
  targetTab: MainTabType;
  colorKey: 'fin' | 'orange' | 'acc' | 'blue';
}

const FEEDBACK_SPECS: Record<ActionFeedbackCardType, FeedbackCardStyleSpec> = {
  finance: {
    icon: 'account-balance-wallet',
    eyebrow: 'FINANÇAS · REGISTRADO',
    defaultTitle: 'Movimentação financeira registrada',
    actionLabel: 'Ver finanças',
    targetTab: 'finance',
    colorKey: 'fin',
  },
  bot: {
    icon: 'auto-awesome',
    eyebrow: 'ROTINAS · ATIVA',
    defaultTitle: 'Rotina configurada',
    actionLabel: 'Ver rotinas',
    targetTab: 'triggers',
    colorKey: 'orange',
  },
  trigger: {
    icon: 'auto-awesome',
    eyebrow: 'ROTINAS · ATIVA',
    defaultTitle: 'Rotina configurada',
    actionLabel: 'Ver rotinas',
    targetTab: 'triggers',
    colorKey: 'orange',
  },
  todo: {
    icon: 'check-box',
    eyebrow: 'TAREFA · ADICIONADA',
    defaultTitle: 'Tarefa criada',
    actionLabel: 'Ver tarefas',
    targetTab: 'tasks',
    colorKey: 'acc',
  },
  event: {
    icon: 'calendar-today',
    eyebrow: 'AGENDA · ADICIONADO',
    defaultTitle: 'Compromisso agendado',
    actionLabel: 'Abrir agenda',
    targetTab: 'calendar',
    colorKey: 'blue',
  },
};

export function isActionFeedbackCardType(type?: string): type is ActionFeedbackCardType {
  return type === 'finance' || type === 'bot' || type === 'trigger' || type === 'todo' || type === 'event';
}

export const ActionFeedbackInlineCard: React.FC<{ card: ChatCardPayload }> = ({ card }) => {
  const { colors } = useTheme();
  const cardType = isActionFeedbackCardType(card.type) ? card.type : 'todo';
  const spec = FEEDBACK_SPECS[cardType];

  const palette = {
    fin: { fg: colors.fin, bg: colors.finBg },
    orange: { fg: colors.orange, bg: colors.orangeBg },
    acc: { fg: colors.acc, bg: colors.greenBg },
    blue: { fg: colors.blue, bg: colors.blueBg },
  }[spec.colorKey];

  return (
    <BaseInlineCard
      icon={<ProtoUiIcon name={spec.icon} size={20} color={palette.fg} />}
      chipBg={palette.bg}
      eyebrow={spec.eyebrow}
      eyebrowColor={palette.fg}
      title={card.title || spec.defaultTitle}
      titleLines={2}
      subtitle={card.subtitle || ''}
      primaryAction={{
        label: card.action_label || spec.actionLabel,
        accessibilityLabel: card.action_label || spec.actionLabel,
        onPress: () => {
          hapticFeedback.selection();
          tabNavigationBus.notify(spec.targetTab);
        },
      }}
    />
  );
};
