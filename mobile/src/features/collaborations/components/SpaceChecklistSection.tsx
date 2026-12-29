import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { styles } from './SpaceDetailModal.styles';
import type { EditingEntryTarget } from './SpaceEditEntrySheet';

export interface SpaceChecklistItem {
  id: string;
  title: string;
  done?: boolean;
  assignee?: string;
}

interface SpaceChecklistSectionProps {
  items: SpaceChecklistItem[];
  isCompleted: boolean;
  onToggleItem: (item: SpaceChecklistItem) => void;
  onEditItem: (target: EditingEntryTarget) => void;
}

/**
 * Lista de itens de plano/viagem/meta com checkbox quadrado M3 e edição inline.
 */
export const SpaceChecklistSection: React.FC<SpaceChecklistSectionProps> = ({
  items,
  isCompleted,
  onToggleItem,
  onEditItem,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.section}>
      {items.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum item ainda. Adicione o primeiro abaixo.
          </Text>
        </View>
      ) : (
        items.map((item, idx) => (
          <View
            key={item.id}
            style={[
              styles.checkCard,
              idx > 0 && [styles.checkDivider, { borderTopColor: colors.hairline }],
            ]}
          >
            <TouchableOpacity
              onPress={() => onToggleItem(item)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: Boolean(item.done) }}
              accessibilityLabel={item.done ? `Reabrir ${item.title}` : `Concluir ${item.title}`}
              style={[
                styles.m3CheckBox,
                {
                  borderColor: item.done ? colors.acc : colors.outline,
                  backgroundColor: item.done ? colors.acc : 'transparent',
                },
              ]}
            >
              {item.done && <ProtoUiIcon name="check" size={14} color={colors.onSuccess} />}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                !isCompleted && onEditItem({ mode: 'item', id: item.id, label: item.title })
              }
              style={styles.checkLabelTouch}
            >
              <Text
                style={[
                  styles.checkTitle,
                  { color: item.done ? colors.muted : colors.ink },
                  item.done && styles.strike,
                ]}
              >
                {item.title}
              </Text>
            </TouchableOpacity>
          </View>
        ))
      )}
    </View>
  );
};
