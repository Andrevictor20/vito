import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { v5Radii } from '../../../../theme/tokens';
import { formatBRL } from '../../utils/financeHelpers';

export interface UpcomingFinanceItem {
  id: string;
  title: string;
  dateLabel: string;
  amount: number;
}

interface FinanceUpcomingWeekCardProps {
  items: UpcomingFinanceItem[];
  isPrivacyHidden: boolean;
  onOpenAgenda: () => void;
}

export const FinanceUpcomingWeekCard: React.FC<FinanceUpcomingWeekCardProps> = ({
  items,
  isPrivacyHidden,
  onOpenAgenda,
}) => {
  const { colors } = useTheme();

  return (
    <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <ProtoUiIcon name="event" size={16} color={colors.muted} />
          <Text style={[styles.title, { color: colors.ink }]}>Próximos 7 dias • Agenda</Text>
        </View>
        <TouchableOpacity onPress={onOpenAgenda} accessibilityRole="button">
          <Text style={[styles.link, { color: colors.blue }]}>Ver na Agenda</Text>
        </TouchableOpacity>
      </View>

      {items.length === 0 ? (
        <Text style={[styles.empty, { color: colors.muted }]}>
          Nenhum vencimento ou assinatura prevista para os próximos 7 dias.
        </Text>
      ) : (
        items.slice(0, 4).map((item, idx) => (
          <View
            key={item.id}
            style={[
              styles.row,
              idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
            ]}
          >
            <View style={styles.rowLeft}>
              <Text style={[styles.itemTitle, { color: colors.ink }]} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={[styles.itemDate, { color: colors.muted }]}>{item.dateLabel}</Text>
            </View>
            <Text style={[styles.amount, { color: colors.ink }]}>
              {isPrivacyHidden ? '••••' : formatBRL(item.amount)}
            </Text>
          </View>
        ))
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: 14,
    gap: 8,
    marginTop: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: v5Radii.card,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  link: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 12.5, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, gap: 10 },
  rowLeft: { flex: 1 },
  itemTitle: { fontFamily: 'Inter_500Medium', fontSize: 13.5 },
  itemDate: { fontFamily: 'Inter_400Regular', fontSize: 12 },
  amount: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
});
