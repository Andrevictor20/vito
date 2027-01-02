import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { getSoftShadow } from '../../../theme/surfaces';
import { hapticFeedback } from '../../../theme/motion';
import { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/routines';
import { formatRoutineCategoryPt, formatTimeAgoPt, isAlwaysAskAction } from '../utils/routineHelpers';
import { resolveHonestStatusBadge } from '../utils/routinesOnda1Helpers';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { RoutineIconBadge } from './RoutineIconBadge';
import { RoutineMiniVisual } from './results/RoutineMiniVisual';

export interface BotCardProps {
  bot: Bot;
  onPress: (bot: Bot) => void;
  onToggle: (bot: Bot) => void;
  onResolvePending: (
    botId: string,
    pending: BotPendingApproval,
    decision: PendingResolutionDecision
  ) => void;
  resolvingId?: string | null;
}

function resolveBotHero(bot: Bot): { big: string; sub?: string } | null {
  const structured = bot.last_structured;
  if (structured?.price?.best_display) {
    return {
      big: structured.price.best_display,
      sub: structured.price.best_store
        ? `Menor preço · ${structured.price.best_store}`
        : 'Menor preço',
    };
  }
  if (structured?.commute?.leave_at) {
    return {
      big: structured.commute.leave_at,
      sub: structured.commute.summary || 'Horário de sair',
    };
  }
  if (structured?.finance?.headline_value) {
    return {
      big: structured.finance.headline_value,
      sub: structured.finance.headline_label,
    };
  }
  const line = bot.last_line?.trim();
  if (!line) return null;
  const progress = line.match(/^(\d+\s*(?:de|\/)\s*\d+\s+[A-Za-zÀ-ÿ]+)/i);
  if (progress) {
    const rest = line.slice(progress[0].length).trim();
    return { big: progress[0], sub: rest || undefined };
  }
  return null;
}

export function formatActionsSummaryProof(bot: Bot): string | null {
  const verified = bot.runs?.[0]?.verified?.[0];
  if (typeof verified === 'string' && verified.trim()) {
    return verified.trim();
  }
  const summary = bot.actions_summary;
  if (typeof summary === 'string') {
    const trimmed = summary.trim();
    return trimmed || null;
  }
  if (summary && typeof summary === 'object') {
    const total = typeof summary.total === 'number' ? summary.total : 0;
    if (total <= 0) return null;
    const locked = typeof summary.locked === 'number' ? summary.locked : 0;
    return `${total} ${total === 1 ? 'ação' : 'ações'}${locked > 0 ? ` · ${locked} bloqueada(s)` : ''}`;
  }
  return null;
}

function hasContextualVisual(bot: Bot): boolean {
  const hay = `${bot.title} ${bot.category} ${bot.last_line ?? ''}`.toLowerCase();
  if (/(hidrata|água|agua|copos)/.test(hay)) return true;
  if (/(trajeto|rota|sair|trânsito|transito)/.test(hay)) return true;
  if (bot.last_structured?.commute?.leave_at) return true;
  if (/(preço|preco|monitor|poco|compras)/.test(hay) && (bot.last_structured?.price?.best_display || /R\$\s*\d/i.test(`${bot.last_line ?? ''} ${bot.goal ?? ''}`))) return true;
  if (/(gasto|finan|orçament|orcament)/.test(hay) && (bot.last_structured?.finance?.headline_value || /R\$\s*\d/i.test(`${bot.last_line ?? ''} ${bot.goal ?? ''}`))) return true;
  return false;
}

export const BotCard: React.FC<BotCardProps> = React.memo(({
  bot,
  onPress,
  onToggle,
  onResolvePending,
  resolvingId,
}) => {
  const { colors, isDark } = useTheme();
  const isActive = bot.status === 'active';
  const firstPending = bot.pending?.[0];
  const canAlwaysAllow = firstPending
    ? !isAlwaysAskAction(firstPending.action_key, firstPending.always_ask)
    : false;

  const contextual = hasContextualVisual(bot);
  const hero = contextual ? null : resolveBotHero(bot);
  const badge = resolveHonestStatusBadge(bot);
  const badgeColor =
    badge.tone === 'error'
      ? colors.red
      : badge.tone === 'warn'
        ? colors.orange
        : badge.tone === 'ok'
          ? colors.accents.emerald
          : colors.muted;
  const lastRun = bot.last_run_at ? formatTimeAgoPt(bot.last_run_at).toLowerCase() : null;
  const lastLabel = lastRun
    ? `${bot.last_line ? 'Último aviso' : 'Checada'} ${lastRun}`
    : 'Aguardando 1ª checagem';
  const proof = formatActionsSummaryProof(bot);
  const footerText = proof
    ? `${proof} · ${lastLabel}`
    : `${badge.label} · ${lastLabel}${bot.quiet ? ' · Silencioso' : ''}`;

  return (
    <View
      style={[
        styles.cardWrap,
        getSoftShadow(isDark, 'card'),
        {
          backgroundColor: colors.surfaceContainerLow,
          borderColor: colors.line,
          opacity: isActive ? 1 : 0.78,
        },
      ]}
    >
      <View style={styles.card}>
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => onPress(bot)}
          accessibilityRole="button"
          accessibilityLabel={`Rotina ${bot.title}`}
        >
          <View style={styles.topRow}>
            <RoutineIconBadge
              size={30}
              icon={bot.icon}
              color={bot.color}
              category={bot.category}
            />

            <View style={styles.infoCol}>
              <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
                {bot.title}
              </Text>
              <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
                {formatRoutineCategoryPt(bot.category)} · {bot.trigger_label || 'Sob demanda'}
              </Text>
            </View>

            <View
              style={[
                styles.statusPill,
                { backgroundColor: withHexAlpha(badgeColor, 0.14) },
              ]}
            >
              <Text style={[styles.statusPillText, { color: badgeColor }]} numberOfLines={1}>
                {badge.label}
              </Text>
            </View>
          </View>

          {contextual ? (
            <RoutineMiniVisual bot={bot} />
          ) : hero ? (
            <View style={styles.heroRow}>
              <Text style={[styles.heroBig, { color: colors.ink }]} numberOfLines={1}>
                {hero.big}
              </Text>
              {!!hero.sub && (
                <Text style={[styles.heroSub, { color: colors.muted }]} numberOfLines={2}>
                  {hero.sub}
                </Text>
              )}
            </View>
          ) : !!bot.last_line ? (
            <Text style={[styles.resultText, { color: colors.ink }]} numberOfLines={2}>
              {bot.last_line}
            </Text>
          ) : (
            <Text style={[styles.goal, { color: colors.muted }]} numberOfLines={2}>
              {bot.goal}
            </Text>
          )}
        </TouchableOpacity>

        {firstPending && (
          <View style={[styles.pendBox, { borderTopColor: colors.hairline }]}>
            <View style={styles.pendHeader}>
              <ProtoUiIcon name="pan-tool" size={14} color={colors.orange} />
              <Text style={[styles.pendTitle, { color: colors.ink }]} numberOfLines={1}>
                {firstPending.title || firstPending.label || 'Aguardando aprovação'}
              </Text>
            </View>
            <Text style={[styles.pendSummary, { color: colors.muted }]} numberOfLines={2}>
              {firstPending.summary}
            </Text>
            <View style={styles.pendActions}>
              <TouchableOpacity
                style={styles.pendBtn}
                onPress={() => {
                  void hapticFeedback.light();
                  onResolvePending(bot.id, firstPending, 'deny');
                }}
                disabled={resolvingId === firstPending.confirmation_id}
              >
                <Text style={[styles.pendBtnText, { color: colors.red }]}>Recusar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.pendBtn, styles.pendBtnPrimary, { backgroundColor: colors.ink }]}
                onPress={() => {
                  void hapticFeedback.medium();
                  onResolvePending(bot.id, firstPending, 'allow_once');
                }}
                disabled={resolvingId === firstPending.confirmation_id}
              >
                <Text style={[styles.pendBtnText, { color: colors.bg }]}>Aprovar</Text>
              </TouchableOpacity>

              {canAlwaysAllow && (
                <TouchableOpacity
                  style={styles.pendBtn}
                  onPress={() => onResolvePending(bot.id, firstPending, 'always_allow')}
                  disabled={resolvingId === firstPending.confirmation_id}
                >
                  <Text style={[styles.pendBtnText, { color: colors.acc }]}>Sempre permitir</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => onPress(bot)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir rotina ${bot.title}`}
        >
          <View style={styles.footer}>
            <Text style={[styles.footerText, { color: colors.muted }]} numberOfLines={1}>
              {footerText}
            </Text>
            <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  cardWrap: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
  },
  card: {
    gap: 0,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '600',
  },
  meta: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    marginLeft: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    maxWidth: 140,
  },
  statusPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11.5,
    fontWeight: '600',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  heroBig: {
    fontFamily: 'Inter_500Medium',
    fontSize: 28,
    lineHeight: 31,
    fontWeight: '500',
    letterSpacing: -0.56,
    fontVariant: ['tabular-nums'],
  },
  heroSub: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    lineHeight: 20,
    flexShrink: 1,
  },
  goal: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 9,
  },
  resultText: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 9,
  },
  pendBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  pendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pendTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  pendSummary: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  pendActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 16,
    marginTop: 2,
  },
  pendBtn: {
    paddingVertical: 6,
  },
  pendBtnPrimary: {
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  pendBtnText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  footer: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
});

export const AgentRoutineCard = BotCard;
