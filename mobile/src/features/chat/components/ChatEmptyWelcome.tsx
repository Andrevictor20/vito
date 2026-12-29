import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { useAuth } from '../../../context/AuthContext';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { useOptionalHomeDataContext } from '../../../navigation/HomeDataProvider';
import { navigateToTab } from '../../../navigation/navigationRef';
import { hapticFeedback } from '../../../theme/motion';
import { PressableScale } from '../../../theme/vitoMotion';
import type { ThemeColors } from '../../../theme/tokens/palette';
import { VitoMascot } from '../../../components/common/VitoMascot';
import { buildContextualIdeaCards } from '../utils/chatIdeasDeckMotion';
import { useWelcomeStatus } from '../hooks/useWelcomeStatus';
import type { UIBlockRecord } from './blocks/BlockRenderer';

const HERO_CYCLE_STATES = [
  'gentleman',
  'happy',
  'curious',
  'dance',
  'blink',
  'surprised',
  'sleeping',
  'idle',
] as const;
type HeroMascotState = (typeof HERO_CYCLE_STATES)[number];

interface TodayRow {
  id: string;
  icon: ProtoUiIconName;
  color: string;
  title: string;
  subtitle: string;
  prompt: string;
}

export interface ChatEmptyWelcomeProps {
  welcomeGreeting?: string;
  userName?: string;
  loading?: boolean;
  onSelectIdea?: (prompt: string) => void;
  onOpenMascotStudio?: () => void;
  onOpenPlans?: () => void;
  pendingActionsCount?: number;
  onOpenPendingActions?: () => void;
  attentionPulseText?: string;
  attentionBlocks?: UIBlockRecord[];
  attentionUpdatedAgo?: string;
  onAttentionBlockAction?: (blockId: string, action: 'approve' | 'dismiss' | 'select', optionId?: string) => void;
}

function resolveCardMeta(id: string, colors: ThemeColors): { icon: ProtoUiIconName; color: string } {
  switch (id) {
    case 'agenda':
      return { icon: 'calendar-today', color: colors.blue };
    case 'tasks':
      return { icon: 'check-circle-outline', color: colors.acc };
    case 'finance':
      return { icon: 'credit-card', color: colors.fin };
    case 'routines':
      return { icon: 'repeat', color: colors.teal };
    case 'emails':
      return { icon: 'mail', color: colors.blue };
    case 'whatsapp':
      return { icon: 'notifications', color: colors.purple };
    case 'briefing':
      return { icon: 'auto-awesome', color: colors.orange };
    default:
      return { icon: 'auto-awesome', color: colors.muted };
  }
}

function formatEventTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function parseDueMs(dueDate?: string): number | null {
  if (!dueDate) return null;
  const raw = dueDate.length === 10 ? `${dueDate}T23:59:59` : dueDate;
  const ms = new Date(raw).getTime();
  return Number.isNaN(ms) ? null : ms;
}

export const ChatEmptyWelcome: React.FC<ChatEmptyWelcomeProps> = ({
  welcomeGreeting,
  userName,
  loading = false,
  onSelectIdea,
  onOpenMascotStudio,
  onOpenPlans,
  pendingActionsCount = 0,
  onOpenPendingActions,
  attentionBlocks,
}) => {
  const { colors } = useTheme();
  const { skin } = useMascotSkin();
  const { user } = useAuth();
  const home = useOptionalHomeDataContext();
  const welcomeStatus = useWelcomeStatus(user?.id);
  const [heroIndex, setHeroIndex] = useState(0);
  const [reactActive, setReactActive] = useState(false);

  useEffect(() => {
    if (!reactActive) return;
    const t = setTimeout(() => setReactActive(false), 1800);
    return () => clearTimeout(t);
  }, [reactActive]);

  const greeting = useMemo(() => {
    const rawFirstName = (userName || '').trim().split(/\s+/)[0];
    if (!rawFirstName) return welcomeGreeting || 'Oi.';
    return `Oi, ${rawFirstName.toLowerCase()}.`;
  }, [userName, welcomeGreeting]);

  const pendingBlocksCount = useMemo(
    () => (attentionBlocks ?? []).filter((block) => block.status === 'pending').length,
    [attentionBlocks]
  );
  const waitingCount = Math.max(pendingActionsCount, pendingBlocksCount);

  const overdueTodosCount = useMemo(() => {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    return (home?.todos ?? []).filter((t) => {
      if (t.status === 'completed') return false;
      const ms = parseDueMs(t.due_date);
      return ms !== null && ms < dayStart.getTime();
    }).length;
  }, [home?.todos]);

  const hasUrgent = overdueTodosCount > 0 || waitingCount > 0;
  const statusParts: string[] = [];
  if (overdueTodosCount > 0) {
    statusParts.push(overdueTodosCount === 1 ? '1 atrasada' : `${overdueTodosCount} atrasadas`);
  }
  if (waitingCount > 0) {
    statusParts.push(`${waitingCount} esperando`);
  }
  if (welcomeStatus.collaborationsActive > 0 && hasUrgent) {
    statusParts.push(`${welcomeStatus.collaborationsActive} colabs`);
  }
  const statusText = hasUrgent
    ? statusParts.join(' · ')
    : `Tudo em dia · ${welcomeStatus.routinesActive} rotinas ativas`;

  const contextualCards = useMemo(() => {
    const dayEvents = home?.dayEvents ?? [];
    const todos = home?.todos ?? [];
    const pendingTodos = todos.filter((t) => t.status !== 'completed');
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const overdueTodos = pendingTodos.filter((t) => {
      const ms = parseDueMs(t.due_date);
      return ms !== null && ms < dayStart.getTime();
    });
    const nowMs = Date.now();
    const upcomingToday = dayEvents
      .filter((ev) => {
        const ms = new Date(ev.start_at).getTime();
        return !Number.isNaN(ms) && ms >= nowMs - 15 * 60_000;
      })
      .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime())[0] ?? dayEvents[0];
    const nextEventTime = upcomingToday?.start_at ? formatEventTime(upcomingToday.start_at) : undefined;

    return buildContextualIdeaCards({
      dayEventsCount: dayEvents.length,
      nextEventTitle: upcomingToday?.title,
      nextEventTime,
      pendingTodosCount: pendingTodos.length,
      overdueTodosCount: overdueTodos.length,
      pendingActionsCount: waitingCount,
    });
  }, [home?.dayEvents, home?.todos, waitingCount]);

  const todayRows = useMemo<TodayRow[]>(() => {
    const rows: TodayRow[] = [];

    const sortedEvents = [...(home?.dayEvents ?? [])].sort(
      (a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
    );
    const nextEvent = sortedEvents[0];
    if (nextEvent) {
      const timeLabel = formatEventTime(nextEvent.start_at);
      rows.push({
        id: `event-${nextEvent.id}`,
        icon: 'calendar-today',
        color: colors.blue,
        title: nextEvent.title,
        subtitle: `${timeLabel ? `Hoje às ${timeLabel}` : 'Hoje'}${nextEvent.location ? ` · ${nextEvent.location}` : ''}`,
        prompt: `Me ajuda a me preparar para ${nextEvent.title}`,
      });
    }

    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const pendingTodos = (home?.todos ?? []).filter((t) => t.status !== 'completed');
    const overdueTodo = pendingTodos.find((t) => {
      const ms = parseDueMs(t.due_date);
      return ms !== null && ms < dayStart.getTime();
    });
    const dueTodayTodo = pendingTodos.find((t) => {
      const ms = parseDueMs(t.due_date);
      return ms !== null && ms >= dayStart.getTime() && ms < dayStart.getTime() + 86_400_000;
    });
    const focusTodo = overdueTodo ?? dueTodayTodo;
    if (focusTodo) {
      rows.push({
        id: `todo-${focusTodo.id}`,
        icon: 'check-circle-outline',
        color: overdueTodo ? colors.orange : colors.acc,
        title: focusTodo.title,
        subtitle: overdueTodo ? 'Atrasada' : 'Para hoje',
        prompt: `Me ajuda com a tarefa: ${focusTodo.title}`,
      });
    }

    for (const card of contextualCards) {
      if (rows.length >= 5) break;
      if (card.id === 'agenda' && nextEvent) continue;
      if (card.id === 'tasks' && focusTodo) continue;
      if (rows.some((row) => row.id === card.id)) continue;
      const meta = resolveCardMeta(card.id, colors);
      const routinesSubtitle = card.id === 'routines' && welcomeStatus.routinesActive > 0
        ? `${welcomeStatus.routinesActive} ${welcomeStatus.routinesActive === 1 ? 'rotina ativa' : 'rotinas ativas'} · acompanhando por você`
        : card.subtitle;
      rows.push({
        id: card.id,
        icon: meta.icon,
        color: meta.color,
        title: card.title,
        subtitle: routinesSubtitle,
        prompt: card.prompt,
      });
    }

    return rows;
  }, [home?.dayEvents, home?.todos, contextualCards, welcomeStatus.routinesActive, colors]);

  const handleCycleHero = () => {
    hapticFeedback.light();
    setHeroIndex((prev) => (prev + 1) % HERO_CYCLE_STATES.length);
    setReactActive(true);
  };

  const handleOpenPlans = () => {
    if (onOpenPlans) {
      onOpenPlans();
      return;
    }
    navigateToTab('calendar');
  };

  const currentHeroState: HeroMascotState = reactActive
    ? HERO_CYCLE_STATES[heroIndex]
    : hasUrgent
      ? 'idle'
      : 'sleeping';
  const mascotStateProp = loading ? 'thinking' : currentHeroState;
  const canOpenPending = waitingCount > 0 && !!onOpenPendingActions;

  return (
    <View style={styles.container}>
      <View style={styles.heroRow}>
        <PressableScale
          style={styles.mascotBtn}
          onPress={handleCycleHero}
          onLongPress={onOpenMascotStudio}
          accessibilityRole="button"
          accessibilityLabel="Interagir com o mascote Vito"
          accessibilityHint="Segure para Personalizar meu Vito"
          testID="chero-rig"
        >
          <VitoMascot
            size={56}
            animated
            skin={skin}
            state={mascotStateProp}
            interactiveParts={false}
          />
        </PressableScale>

        <View style={styles.heroText}>
          <Text
            style={[styles.greeting, { color: colors.ink }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {greeting}
          </Text>
          <PressableScale
            style={styles.statusPill}
            onPress={canOpenPending ? onOpenPendingActions : undefined}
            disabled={!canOpenPending}
            accessibilityRole={canOpenPending ? 'button' : undefined}
            accessibilityLabel={
              waitingCount > 0
                ? `${waitingCount} ${waitingCount === 1 ? 'ação' : 'ações'} aguardando você`
                : statusText
            }
          >
            <View style={[styles.statusDot, { backgroundColor: hasUrgent ? colors.orange : colors.statusOnline }]} />
            <Text
              style={[styles.statusText, { color: colors.muted }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
            >
              {statusText}
            </Text>
          </PressableScale>
        </View>
      </View>

      <View style={styles.sectionRow}>
        <Text style={[styles.sectionTitle, { color: colors.muted }]}>Para hoje</Text>
        <PressableScale
          onPress={handleOpenPlans}
          accessibilityRole="button"
          accessibilityLabel="Ver tudo em Planos"
          hitSlop={8}
          style={styles.viewAllBtn}
        >
          <Text style={[styles.sectionTitle, { color: colors.muted }]}>Ver tudo</Text>
        </PressableScale>
      </View>

      <View>
        {todayRows.map((row, index) => (
          <PressableScale
            key={row.id}
            disabled={loading || !onSelectIdea}
            onPress={() => onSelectIdea?.(row.prompt)}
            style={[
              styles.todayRow,
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${row.title}. ${row.subtitle}`}
          >
            <ProtoUiIcon name={row.icon} size={22} color={row.color} />
            <View style={styles.todayRowText}>
              <Text style={[styles.todayRowTitle, { color: colors.ink }]} numberOfLines={1}>
                {row.title}
              </Text>
              <Text style={[styles.todayRowSub, { color: colors.muted }]} numberOfLines={1}>
                {row.subtitle}
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { width: '100%', paddingHorizontal: 2, paddingTop: 10 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  mascotBtn: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  heroText: { flex: 1, minWidth: 0 },
  greeting: { fontFamily: 'Inter_500Medium', fontSize: 24, lineHeight: 29, letterSpacing: -0.48 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, minHeight: 22, alignSelf: 'flex-start', maxWidth: '100%' },
  statusDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 20, flexShrink: 1 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, marginTop: 14 },
  sectionTitle: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 19, letterSpacing: 0 },
  viewAllBtn: { paddingLeft: 12, minHeight: 32, justifyContent: 'center' },
  todayRow: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 11, minHeight: 58 },
  todayRowText: { flex: 1, minWidth: 0 },
  todayRowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21 },
  todayRowSub: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, marginTop: 2 },
});
