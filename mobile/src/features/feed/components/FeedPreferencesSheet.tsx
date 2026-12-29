import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { VitoSwitch } from '../../../components/ui/VitoSwitch';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { FeedItem, FeedPreference } from '../types/feed';

export interface FeedPreferencesSheetProps {
  visible: boolean;
  preferences: FeedPreference[];
  snoozedItems?: FeedItem[];
  onClose: () => void;
  onToggleMute: (topic: string, muted: boolean) => void;
  onUnsnooze?: (id: string) => void;
}

function humanPreferenceLabel(pref: FeedPreference): string {
  if (pref.muted) return 'Silenciado';
  if (pref.weight >= 1.25) return 'Priorizado';
  if (pref.weight <= 0.8) return 'Resumo diário';
  return 'Normal';
}

export function FeedPreferencesSheet({
  visible,
  preferences,
  snoozedItems = [],
  onClose,
  onToggleMute,
  onUnsnooze,
}: FeedPreferencesSheetProps) {
  const { colors } = useTheme();

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Ajustes de notificação"
      subtitle="O que o Vito prioriza e silencia no feed"
    >
      <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>Tópicos aprendidos</Text>
        {preferences.length === 0 ? (
          <Text style={[styles.empty, { color: colors.muted }]}>
            Segure em uma notificação ou peça no chat para o Vito silenciar ou agrupar assuntos.
          </Text>
        ) : (
          preferences.map((pref) => (
            <View key={pref.topic} style={[styles.row, { borderBottomColor: colors.hairline }]}>
              <View style={styles.rowText}>
                <Text style={[styles.topic, { color: colors.ink }]}>{pref.topic}</Text>
                <Text style={[styles.weight, { color: colors.muted }]}>
                  {humanPreferenceLabel(pref)}
                </Text>
              </View>
              <VitoSwitch
                value={!pref.muted}
                onValueChange={(enabled) => onToggleMute(pref.topic, !enabled)}
                accessibilityLabel={`Ativar tópico ${pref.topic}`}
              />
            </View>
          ))
        )}
        {snoozedItems.length > 0 && (
          <View style={styles.snoozedSection}>
            <Text style={[styles.sectionLabel, { color: colors.muted }]}>
              Pausados ({snoozedItems.length})
            </Text>
            {snoozedItems.map((it) => (
              <View key={it.id} style={[styles.row, { borderBottomColor: colors.hairline }]}>
                <View style={styles.rowText}>
                  <Text style={[styles.topic, { color: colors.ink }]} numberOfLines={1}>
                    {it.title}
                  </Text>
                  <Text style={[styles.weight, { color: colors.muted }]}>
                    Pausado temporariamente
                  </Text>
                </View>
                {onUnsnooze && (
                  <TouchableOpacity
                    style={[styles.reactivateBtn, { backgroundColor: colors.surfaceContainerHigh }]}
                    onPress={() => onUnsnooze(it.id)}
                  >
                    <Text style={[styles.reactivateText, { color: colors.ink }]}>Reativar</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </VitoSheet>
  );
}

const styles = StyleSheet.create({
  list: { maxHeight: 420, marginBottom: 4 },
  sectionLabel: {
    fontFamily: tokens.typography.family.semibold,
    fontSize: 13,
    marginBottom: 6,
  },
  empty: { fontFamily: tokens.typography.family.regular, fontSize: 14, lineHeight: 20, paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  rowText: { flex: 1 },
  topic: { fontFamily: tokens.typography.family.medium, fontSize: 15, textTransform: 'capitalize' },
  weight: { fontFamily: tokens.typography.family.regular, fontSize: 12, marginTop: 2 },
  snoozedSection: { marginTop: 20 },
  reactivateBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  reactivateText: { fontFamily: tokens.typography.family.semibold, fontSize: 12 },
});
