import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { RoutineContractCard } from '../../../routines/components/RoutineContractCard';
import { useTheme } from '../../../../context/ThemeContext';

export type UIBlockType =
  | 'action_proposal'
  | 'routine_alert'
  | 'routine_contract'
  | 'integration_connect'
  | 'choice_prompt'
  | 'finance_chart'
  | 'finance_simulation'
  | 'finance_edited'
  | 'schedule_summary'
  | 'connection_invite'
  | 'feed_card'
  | 'space_update';

export type UIBlockStatus =
  | 'pending'
  | 'executing'
  | 'completed'
  | 'dismissed'
  | 'expired'
  | 'failed';

export interface UIBlockRecord {
  id: string;
  block_type: UIBlockType;
  status: UIBlockStatus;
  resolved_via?: string;
  data: {
    title?: string;
    subtitle?: string;
    summary_text?: string;
    masked_value?: string;
    primary_label?: string;
    secondary_label?: string;
    options?: Array<{ id: string; label: string }>;
    before_label?: string;
    after_label?: string;
    undo_action_id?: string;
  };
}

export interface BlockRendererProps {
  block: UIBlockRecord;
  compact?: boolean;
  isPrivacyHidden?: boolean;
  onAction: (blockId: string, action: 'approve' | 'dismiss' | 'select', optionId?: string) => void;
}

export const BlockRenderer: React.FC<BlockRendererProps> = ({
  block,
  compact = false,
  isPrivacyHidden = false,
  onAction,
}) => {
  const { colors } = useTheme();
  const isPending = block.status === 'pending';
  const title = block.data.title ?? 'Ação pendente';
  const subtitle =
    compact && block.block_type === 'finance_chart' && isPrivacyHidden
      ? block.data.masked_value ?? 'R$ ••••,••'
      : block.data.subtitle;

  const handlePress = (action: 'approve' | 'dismiss' | 'select', optionId?: string) => {
    if (!isPending) return;
    if (action === 'approve' || action === 'select') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else {
      void Haptics.selectionAsync();
    }
    onAction(block.id, action, optionId);
  };

  if (block.block_type === 'routine_contract' && !compact) {
    return (
      <View testID={`uiblock-${block.id}`}>
        <RoutineContractCard
          contract={{
            block_type: 'routine_contract',
            title: title,
            flow_label: block.data.primary_label ?? 'Rotina inteligente',
            schedule_label: block.data.secondary_label ?? '08:30',
            only_on_change: true,
            dry_run_summary: block.data.summary_text ?? subtitle ?? 'Simulação pronta para ativação.',
            compiled_spec: {},
            baseline_snapshot: {},
          }}
          onActivate={() => handlePress('approve')}
          onAdjust={() => handlePress('dismiss')}
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        compact && styles.cardCompact,
        { backgroundColor: colors.bg, borderColor: colors.line },
      ]}
      testID={`uiblock-${block.id}`}
    >
      <View style={styles.headerRow}>
        <Text
          style={[styles.title, compact && styles.titleCompact, { color: colors.ink }]}
          numberOfLines={compact ? 1 : 2}
        >
          {title}
        </Text>
        {!isPending && (
          <Text style={[styles.statusTag, { color: colors.muted, borderColor: colors.line }]}>
            {block.status === 'completed' ? 'Concluído' : block.status === 'dismissed' ? 'Dispensado' : block.status}
          </Text>
        )}
      </View>

      {subtitle ? (
        <Text
          style={[styles.subtitle, compact && styles.subtitleCompact, { color: colors.muted }]}
          numberOfLines={compact ? 1 : 3}
        >
          {subtitle}
        </Text>
      ) : null}

      {compact && block.block_type === 'finance_chart' && isPrivacyHidden ? (
        <Text style={[styles.subtitle, compact && styles.subtitleCompact, { color: colors.muted }]}>
          Modo privacidade · valores ocultos
        </Text>
      ) : null}

      {compact && block.block_type === 'schedule_summary' && block.data.summary_text ? (
        <Text
          style={[styles.subtitle, compact && styles.subtitleCompact, { color: colors.muted }]}
          numberOfLines={2}
        >
          {block.data.summary_text}
        </Text>
      ) : null}

      {isPending && block.block_type === 'choice_prompt' && block.data.options?.length ? (
        <View style={styles.actionsRow}>
          {block.data.options.map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.secondaryPill, { backgroundColor: colors.bg, borderColor: colors.line }]}
              onPress={() => handlePress('select', opt.id)}
              accessibilityRole="button"
            >
              <Text style={[styles.secondaryPillText, { color: colors.ink }]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {block.block_type === 'finance_simulation' ? (
        <Text style={[styles.subtitle, compact && styles.subtitleCompact, { color: colors.muted }]}>
          {isPrivacyHidden
            ? block.data.masked_value ?? 'Disponível hoje → Depois (valores ocultos)'
            : `${block.data.before_label ?? 'Antes'} → ${block.data.after_label ?? 'Depois'}`}
        </Text>
      ) : null}

      {block.block_type === 'finance_edited' ? (
        <View style={styles.actionsRow}>
          <Text style={[styles.subtitle, compact && styles.subtitleCompact, { color: colors.muted }]}>
            ✓ Editado{block.data.before_label && block.data.after_label ? `: ${block.data.before_label} → ${block.data.after_label}` : ''}
          </Text>
          {isPending ? (
            <TouchableOpacity
              style={[styles.secondaryPill, { backgroundColor: colors.bg, borderColor: colors.line }]}
              onPress={() => handlePress('dismiss')}
              accessibilityRole="button"
            >
              <Text style={[styles.secondaryPillText, { color: colors.ink }]}>Desfazer</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {isPending && block.block_type !== 'choice_prompt' && block.block_type !== 'finance_edited' ? (
        <View style={styles.actionsRow}>
          <TouchableOpacity
            style={[styles.primaryPill, { backgroundColor: colors.ink }]}
            onPress={() => handlePress('approve')}
            accessibilityRole="button"
          >
            <Text style={[styles.primaryPillText, { color: colors.bg }]}>
              {block.data.primary_label ?? 'Aprovar'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.secondaryPill, { backgroundColor: colors.bg, borderColor: colors.line }]}
            onPress={() => handlePress('dismiss')}
            accessibilityRole="button"
          >
            <Text style={[styles.secondaryPillText, { color: colors.ink }]}>
              {block.data.secondary_label ?? 'Cancelar'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  cardCompact: {
    padding: 10,
    borderRadius: 12,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold', fontSize: 14,
    fontWeight: '600',
  },
  titleCompact: {
    fontFamily: 'Inter_400Regular', fontSize: 13,
  },
  subtitle: {
    fontFamily: 'Inter_400Regular', fontSize: 13,
    lineHeight: 18,
  },
  subtitleCompact: {
    fontFamily: 'Inter_400Regular', fontSize: 12,
    lineHeight: 16,
  },
  statusTag: {
    fontFamily: 'Inter_600SemiBold', fontSize: 11,
    fontWeight: '600',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  primaryPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  primaryPillText: {
    fontFamily: 'Inter_600SemiBold', fontSize: 12,
    fontWeight: '600',
  },
  secondaryPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryPillText: {
    fontFamily: 'Inter_500Medium', fontSize: 12,
    fontWeight: '500',
  },
});
