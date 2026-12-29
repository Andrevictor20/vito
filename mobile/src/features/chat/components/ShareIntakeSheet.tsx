import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import {
  classifyShareIntake,
  type ShareIntakePayload,
  type ShareIntakeSuggestion,
} from '../utils/shareIntakeClassifier';

export interface ShareIntakeSheetProps {
  visible: boolean;
  payload: ShareIntakePayload | null;
  onClose: () => void;
  onSelectAction: (suggestion: ShareIntakeSuggestion, payload: ShareIntakePayload) => void;
}

/**
 * Mini-Sheet instantâneo ("Compartilhar com o Vito") — Plano 05.
 * Feature-guarded para funcionar tanto com Share Sheet nativo (APK/IPA) quanto acionamento manual/OTA.
 */
export const ShareIntakeSheet: React.FC<ShareIntakeSheetProps> = ({
  visible,
  payload,
  onClose,
  onSelectAction,
}) => {
  const { colors } = useTheme();
  const suggestions = useMemo(() => (payload ? classifyShareIntake(payload) : []), [payload]);

  if (!payload) return null;

  const preview = payload.fileName || payload.url || payload.text || 'Conteúdo compartilhado';

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Compartilhar com o Vito">
      <Text style={[styles.preview, { color: colors.muted }]} numberOfLines={2}>
        {preview}
      </Text>
      <View style={styles.list}>
        {suggestions.map((sug, idx) => {
          const isPrimary = idx === 0;
          return (
            <TouchableOpacity
              key={sug.kind}
              accessibilityRole="button"
              onPress={() => {
                hapticFeedback.light();
                onSelectAction(sug, payload);
                onClose();
              }}
              style={[
                styles.option,
                isPrimary
                  ? { backgroundColor: colors.ink }
                  : { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
              ]}
            >
              <Text
                style={[
                  styles.optionLabel,
                  { color: isPrimary ? colors.bg : colors.ink },
                ]}
              >
                {sug.label}
              </Text>
              {isPrimary ? (
                <Text style={[styles.badge, { color: colors.bg }]}>Sugerido</Text>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  preview: { fontFamily: 'Inter_400Regular', fontSize: 13, marginBottom: 14, lineHeight: 18 },
  list: { gap: 10, paddingBottom: 8 },
  option: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  badge: { fontFamily: 'Inter_700Bold', fontSize: 11, fontWeight: '700', opacity: 0.8 },
});
