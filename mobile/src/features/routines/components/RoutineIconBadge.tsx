import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';

export interface RoutineIconBadgeProps {
  icon?: string | null;
  color?: string | null;
  category?: string | null;
  size?: number;
  bare?: boolean;
}

const CATEGORY_ICON_FALLBACK: Array<[RegExp, { icon: string; tone: string }]> = [
  [/finan|gasto|cobr|boleto|fatura|conta/i, { icon: 'account-balance-wallet', tone: 'fin' }],
  [/voo|viagem|passag/i, { icon: 'flight', tone: 'blue' }],
  [/pre[çc]o|oferta|promo/i, { icon: 'local-offer', tone: 'acc' }],
  [/edital|concurso|estudo/i, { icon: 'gavel', tone: 'purple' }],
  [/comunica|whats|mail|follow|mensag/i, { icon: 'mail', tone: 'orange' }],
  [/projeto|trello|prazo|rotina|agenda|sair/i, { icon: 'event', tone: 'teal' }],
  [/not[íi]cia|resumo|relat/i, { icon: 'newspaper', tone: 'blue' }],
];

function resolveTone(
  colorKey: string | null | undefined,
  colors: ReturnType<typeof useTheme>['colors'],
): { fg: string; bg: string } {
  switch ((colorKey || '').toLowerCase().trim()) {
    case 'fin':
    case 'amber':
      return { fg: colors.fin, bg: colors.finBg };
    case 'red':
    case 'coral':
      return { fg: colors.red, bg: colors.redBg };
    case 'orange':
      return { fg: colors.orange, bg: colors.orangeBg };
    case 'teal':
    case 'mint':
      return { fg: colors.teal, bg: colors.tealBg };
    case 'purple':
    case 'violet':
      return { fg: colors.purple, bg: colors.purpleBg };
    case 'acc':
    case 'green':
    case 'emerald':
      return { fg: colors.acc, bg: colors.greenBg };
    case 'blue':
    case 'sky':
    case 'indigo':
    default:
      return { fg: colors.blue, bg: colors.blueBg };
  }
}

const ICON_ALIASES: Record<string, string> = {
  tag: 'local-offer',
  clock: 'schedule',
  trophy: 'emoji-events',
  plane: 'flight',
  news: 'newspaper',
  mail: 'mail',
  wallet: 'account-balance-wallet',
  bill: 'receipt-long',
  receipt: 'receipt-long',
  calendar: 'event',
  kanban: 'view-kanban',
  bell: 'notifications',
  bolt: 'bolt',
  target: 'track-changes',
  map: 'place',
  car: 'directions-car',
  search: 'search',
  gavel: 'gavel',
  'message-circle': 'chat',
  'message-square': 'chat',
  'mail-open': 'mail',
  inbox: 'inbox',
};

export function resolveRoutineVisual(
  icon?: string | null,
  color?: string | null,
  category?: string | null,
): { iconName: string; toneKey: string } {
  const matched = category
    ? CATEGORY_ICON_FALLBACK.find(([re]) => re.test(category))?.[1]
    : undefined;
  const rawIcon = (icon || '').trim().toLowerCase();
  const mappedIcon = ICON_ALIASES[rawIcon] || (icon || '').trim();
  const iconName =
    mappedIcon && mappedIcon !== 'smart-toy'
      ? mappedIcon
      : matched?.icon || 'auto-awesome';
  const toneKey = (color || '').trim() || matched?.tone || 'blue';
  return { iconName, toneKey };
}

/** Selo editorial minimalista para cards, cabeçalhos e notificações de Rotinas (DS v5). */
export const RoutineIconBadge: React.FC<RoutineIconBadgeProps> = ({
  icon,
  color,
  category,
  size = 44,
  bare = false,
}) => {
  const { colors } = useTheme();
  const { iconName, toneKey } = resolveRoutineVisual(icon, color, category);
  const tone = resolveTone(toneKey, colors);
  const borderRadius = bare ? 0 : Math.round(size * 0.318);
  const iconSize = bare ? Math.round(size * 0.82) : Math.round(size * 0.455);

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: bare ? 'transparent' : tone.bg,
          borderColor: bare ? 'transparent' : colors.hairline,
          borderWidth: bare ? 0 : 1,
        },
      ]}
    >
      <ProtoUiIcon name={iconName} size={iconSize} color={tone.fg} />
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
});
