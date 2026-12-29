import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import type { ChatCardInputSchema } from '../../../../types';

interface ElicitationSchemaFieldsProps {
  schema?: ChatCardInputSchema;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
}

export const ElicitationSchemaFields: React.FC<ElicitationSchemaFieldsProps> = ({
  schema,
  values,
  onChange,
}) => {
  const { colors } = useTheme();
  const entries = Object.entries(schema?.properties || {});
  const requiredKeys = schema?.required || [];
  if (entries.length === 0) return null;

  return (
    <View style={styles.wrap}>
      {entries.map(([key, prop]) => (
        <View key={key} style={styles.field}>
          <Text style={[styles.label, { color: colors.ink }]}>
            {prop.title || key}
            {requiredKeys.includes(key) ? ' *' : ''}
          </Text>
          {prop.enum && prop.enum.length > 0 ? (
            <View style={styles.enumRow}>
              {prop.enum.map((opt) => {
                const selected = values[key] === opt;
                return (
                  <TouchableOpacity
                    key={opt}
                    style={[
                      styles.enumChip,
                      {
                        backgroundColor: selected ? colors.ink : colors.bg,
                        borderColor: selected ? colors.ink : colors.hairline,
                      },
                    ]}
                    onPress={() => onChange(key, opt)}
                  >
                    <Text style={{ fontFamily: 'Inter_400Regular', fontSize: 12, color: selected ? colors.bg : colors.ink }}>{opt}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <TextInput
              style={[styles.input, { backgroundColor: colors.bg, borderColor: colors.hairline, color: colors.ink }]}
              value={values[key] || ''}
              onChangeText={(txt) => onChange(key, txt)}
              placeholder={prop.description || prop.title || key}
              placeholderTextColor={colors.muted}
            />
          )}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  field: { gap: 4 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  input: { height: 40, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, fontFamily: 'Inter_400Regular', fontSize: 13 },
  enumRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  enumChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
});
