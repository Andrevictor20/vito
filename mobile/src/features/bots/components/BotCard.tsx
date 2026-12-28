import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { concentricRadius, v5Radii } from '../../../theme/tokens';
import { hapticFeedback } from '../../../theme/motion';
import { APP_CATALOG_META } from '../data/botsCatalogFallback';
import { Bot, BotPendingApproval, PendingResolutionDecision } from '../types/bots';
import { formatRoutineCategoryPt, formatTimeAgoPt, isAlwaysAskAction } from '../utils/botsHelpers';
import { extractAppKey } from '../utils/botsNormalizers';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { RoutineIconBadge } from './RoutineIconBadge';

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

export const BotCard: React.FC<BotCardProps> = React.memo(({
  bot,
  onPress,
  onToggle,
  onResolvePending,
  resolvingId,
}) => {
  const { colors } = useTheme();
  const isActive = bot.status === 'active';
  const firstPending = bot.pending?.[0];
  const canAlwaysAllow = firstPending
    ? !isAlwaysAskAction(firstPending.action_key, firstPending.always_ask)
    : false;
  const rawAppKeys = Array.isArray(bot.apps)
    ? bot.apps.map(extractAppKey).filter((k) => k.length > 0)
    : [];
  const appKeys = (rawAppKeys.length > 0 ? rawAppKeys : ['vito']).slice(0, 4);
  const actionsCount = bot.actions?.length ?? 0;

  return (
    <View
      style={[
        styles.cardWrap,
        {
          backgroundColor: colors.bg,
          borderColor: colors.line,
          opacity: isActive ? 1 : 0.78,
        },
      ]}
    >
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => onPress(bot)}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={`Rotina ${bot.title}`}
      >
        <View style={styles.topRow}>
          <RoutineIconBadge
            size={44}
            icon={bot.icon}
            color={bot.color}
            category={bot.category}
          />

          <View style={styles.infoCol}>
            <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
              {bot.title}
            </Text>
            <View style={styles.metaRow}>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: isActive ? colors.acc : colors.muted },
                ]}
              />
              <Text style={[styles.meta, { color: colors.muted }]} numberOfLines={1}>
                {formatRoutineCategoryPt(bot.category)} · {bot.trigger_label || 'Sob demanda'}
              </Text>
            </View>
          </View>

          <View style={styles.switchWrap}>
            <VitoSwitch
              value={isActive}
              onValueChange={() => onToggle(bot)}
            />
          </View>
        </View>

        {!!bot.last_line ? (
          <Text style={[styles.resultText, { color: colors.ink }]} numberOfLines={2}>
            {bot.last_line}
          </Text>
        ) : (
          <Text style={[styles.goal, { color: colors.muted }]} numberOfLines={2}>
            {bot.goal}
          </Text>
        )}

        {firstPending && (
          <View style={[styles.pendBox, { backgroundColor: colors.orangeBg }]}>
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
                style={[styles.pendBtn, { backgroundColor: colors.bg }]}
                onPress={() => {
                  void hapticFeedback.light();
                  onResolvePending(bot.id, firstPending, 'deny');
                }}
                disabled={resolvingId === firstPending.confirmation_id}
              >
                <Text style={[styles.pendBtnText, { color: colors.red }]}>Recusar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.pendBtn, { backgroundColor: colors.ink }]}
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
                  style={[styles.pendBtn, { backgroundColor: colors.bg }]}
                  onPress={() => onResolvePending(bot.id, firstPending, 'always_allow')}
                  disabled={resolvingId === firstPending.confirmation_id}
                >
                  <Text style={[styles.pendBtnText, { color: colors.acc }]}>Sempre permitir</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {!!(bot.last_structured?.price?.best_display || bot.last_structured?.commute?.leave_at) && (
          <View style={styles.highlightRow}>
            {!!bot.last_structured?.price?.best_display && (
              <View style={[styles.highlightPill, { backgroundColor: colors.greenBg }]}>
                <ProtoUiIcon name="shopping-bag" size={12} color={colors.acc} />
                <Text style={[styles.highlightText, { color: colors.acc }]} numberOfLines={1}>
                  Menor preço: {bot.last_structured.price.best_display}
                  {bot.last_structured.price.best_store ? ` · ${bot.last_structured.price.best_store}` : ''}
                </Text>
              </View>
            )}
            {!!bot.last_structured?.commute?.leave_at && (
              <View style={[styles.highlightPill, { backgroundColor: colors.blueBg }]}>
                <ProtoUiIcon name="schedule" size={12} color={colors.blue} />
                <Text style={[styles.highlightText, { color: colors.blue }]} numberOfLines={1}>
                  Sair às {bot.last_structured.commute.leave_at}
                </Text>
              </View>
            )}
          </View>
        )}

        <View style={[styles.footer, { borderTopColor: colors.line }]}>
          <View style={styles.appStack}>
            {appKeys
              .filter((k) => k !== 'vito')
              .slice(0, 3)
              .map((appKey, idx) => {
                const meta = APP_CATALOG_META[appKey] ?? {
                  name: appKey,
                  color: colors.muted,
                  short: appKey.slice(0, 2).toUpperCase(),
                  icon: 'extension',
                };
                return (
                  <View
                    key={`${appKey}-${idx}`}
                    style={[styles.channelBadge, { backgroundColor: colors.surfaceContainer }]}
                  >
                    <ProtoUiIcon name={meta.icon} size={11} color={meta.color} />
                    <Text style={[styles.channelBadgeText, { color: colors.ink }]} numberOfLines={1}>
                      {meta.name}
                    </Text>
                  </View>
                );
              })}
            <Text style={[styles.timeAgo, { color: colors.muted }]}>
              {bot.last_run_at ? `Checado ${formatTimeAgoPt(bot.last_run_at).toLowerCase()}` : 'Aguardando 1ª checagem'}
            </Text>
            {bot.quiet && (
              <View style={[styles.channelBadge, { backgroundColor: colors.surfaceContainer }]}>
                <ProtoUiIcon name="notifications-off" size={10} color={colors.muted} />
                <Text style={[styles.channelBadgeText, { color: colors.muted }]}>Silencioso</Text>
              </View>
            )}
          </View>

          <View style={styles.actionsBadge}>
            <Text style={[styles.actionsText, { color: colors.muted }]}>
              {actionsCount} {actionsCount === 1 ? 'ação' : 'ações'}
            </Text>
            <ProtoUiIcon name="chevron-right" size={16} color={colors.muted} />
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );
});

const styles = StyleSheet.create({
  cardWrap: {
    marginBottom: 10,
    borderRadius: v5Radii.card,
    borderWidth: StyleSheet.hairlineWidth,
  },
  card: {
    padding: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  title: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 16,
    fontWeight: '600',
  },
  meta: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    fontWeight: '400',
    flex: 1,
    fontVariant: ['tabular-nums'],
  },
  goal: {
    fontFamily: 'Geist',
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 10,
  },
  resultText: {
    fontFamily: 'Geist',
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 10,
  },
  channelBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  channelBadgeText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 10.5,
    fontWeight: '500',
  },
  switchWrap: {
    marginLeft: 4,
  },
  pendBox: {
    marginTop: 12,
    borderRadius: concentricRadius(v5Radii.card, 8),
    padding: 12,
    gap: 6,
  },
  pendHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pendTitle: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  pendSummary: {
    fontFamily: 'Geist',
    fontSize: 12.5,
    lineHeight: 17,
  },
  pendActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  pendBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  pendBtnText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12,
    fontWeight: '500',
  },
  highlightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  highlightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  highlightText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 11.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  footer: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  appStack: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    flexWrap: 'wrap',
    gap: 2,
  },
  timeAgo: {
    fontFamily: 'Geist',
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  actionsBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionsText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
