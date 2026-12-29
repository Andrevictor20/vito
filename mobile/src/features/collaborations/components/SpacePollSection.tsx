import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import type { SpaceMember } from '../services/collaborationsApi';
import { styles } from './SpaceDetailModal.styles';
import type { EditingEntryTarget } from './SpaceEditEntrySheet';

interface SpacePollSectionProps {
  options: string[];
  votes: Record<string, string[]>;
  totalVotes: number;
  isCompleted: boolean;
  myMemberId?: string;
  memberById: Map<string, SpaceMember>;
  leaderOpt: { opt: string; count: number };
  onVote: (opt: string) => void;
  onEditOption: (target: EditingEntryTarget) => void;
  onConfirmWinner: () => void;
}

/**
 * Seção de votação ao vivo com preenchimento proporcional e avatares dos votantes (.vote-opt).
 */
export const SpacePollSection: React.FC<SpacePollSectionProps> = ({
  options,
  votes,
  totalVotes,
  isCompleted,
  myMemberId,
  memberById,
  leaderOpt,
  onVote,
  onEditOption,
  onConfirmWinner,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.section}>
      <View style={styles.kickerRow}>
        <Text style={[styles.kickerText, { color: colors.muted }]}>Votação</Text>
        <Text style={[styles.kickerMeta, { color: colors.muted }]}>
          {isCompleted ? 'Encerrada' : 'Aberta'} · {totalVotes} voto(s)
        </Text>
      </View>

      {options.map((opt) => {
        const voterIds = votes[opt] ?? [];
        const pct = totalVotes > 0 ? Math.round((voterIds.length / totalVotes) * 100) : 0;
        const isMine = Boolean(myMemberId && voterIds.includes(myMemberId));
        return (
          <View key={opt} style={styles.voteRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => onVote(opt)}
              style={[
                styles.voteOptCard,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderWidth: isMine ? 2 : 0,
                  borderColor: isMine ? colors.primary : 'transparent',
                },
              ]}
            >
              {pct > 0 && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.voteFillBar,
                    {
                      width: `${pct}%`,
                      backgroundColor: colors.purpleBg,
                      opacity: isMine ? 0.9 : 0.65,
                    },
                  ]}
                />
              )}
              <View style={styles.voteTopLine}>
                <Text style={[styles.voteLabel, { color: colors.ink }]}>{opt}</Text>
                {isMine && <Text style={[styles.mineTag, { color: colors.ink }]}>Seu voto</Text>}
                <Text style={[styles.votePct, { color: colors.muted }]}>
                  {voterIds.length} voto(s) · {pct}%
                </Text>
              </View>
              {voterIds.length > 0 && (
                <View style={styles.voterRow}>
                  <View style={styles.voterStack}>
                    {voterIds.slice(0, 3).map((vid, vIdx) => {
                      const m = memberById.get(vid);
                      const ini =
                        vid === myMemberId
                          ? 'EU'
                          : ((m?.guest_name || 'V').trim()[0] || 'V').toUpperCase();
                      return (
                        <View
                          key={`${opt}-v-${vid}`}
                          style={[
                            styles.voterAv,
                            {
                              backgroundColor:
                                vid === myMemberId ? colors.primary : colors.surfaceContainerHighest,
                              borderColor: colors.surfaceContainer,
                              marginLeft: vIdx === 0 ? 0 : -6,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.voterAvText,
                              { color: vid === myMemberId ? colors.onPrimary : colors.ink },
                            ]}
                          >
                            {ini}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <Text style={[styles.voterText, { color: colors.muted }]}>
                    {isMine ? 'Você votou' : `${voterIds.length} voto(s)`}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
            {!isCompleted && (
              <TouchableOpacity
                onPress={() =>
                  onEditOption({
                    mode: 'option',
                    id: opt,
                    label: opt,
                    votesCount: voterIds.length,
                  })
                }
                style={styles.miniEditBtn}
                accessibilityLabel={`Editar opção ${opt}`}
              >
                <ProtoUiIcon name="edit" size={17} color={colors.muted} />
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {!isCompleted && leaderOpt.count > 0 && (
        <TouchableOpacity
          onPress={onConfirmWinner}
          style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
            Confirmar "{leaderOpt.opt}" → Agendar
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};
