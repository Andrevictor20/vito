import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import { plano05Api } from '../../services/plano05Api';

export interface UndoActionToastProps {
  actionId: string | null;
  message: string;
  durationMs?: number;
  onDismiss: () => void;
  onUndone?: (resultMessage: string) => void;
}

/**
 * Barra discreta de Desfazer (10s) acima da dock — Plano 05 (OTA-safe).
 * Aciona POST /api/v1/actions/{id}/undo de forma idempotente com feedback háptico.
 */
export const UndoActionToast: React.FC<UndoActionToastProps> = ({
  actionId,
  message,
  durationMs = 10000,
  onDismiss,
  onUndone,
}) => {
  const { colors } = useTheme();
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(durationMs / 1000));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!actionId) return;
    setSecondsLeft(Math.ceil(durationMs / 1000));
    const startedAt = Date.now();
    const tick = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((durationMs - (Date.now() - startedAt)) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        clearInterval(tick);
        onDismiss();
      }
    }, 250);
    return () => clearInterval(tick);
  }, [actionId, durationMs, onDismiss]);

  if (!actionId) return null;

  const handleUndo = async () => {
    if (busy) return;
    setBusy(true);
    hapticFeedback.medium();
    try {
      const res = await plano05Api.undoAction(actionId);
      onUndone?.(res.message || 'Ação desfeita.');
    } catch {
      onUndone?.('Não consegui desfazer essa ação agora.');
    } finally {
      setBusy(false);
      onDismiss();
    }
  };

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.container,
        { backgroundColor: colors.ink },
      ]}
    >
      <Text style={[styles.message, { color: colors.bg }]} numberOfLines={2}>
        {message}
      </Text>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`Desfazer ação (${secondsLeft}s)`}
        disabled={busy}
        onPress={handleUndo}
        style={[styles.button, { borderColor: colors.bg }]}
      >
        <Text style={[styles.buttonText, { color: colors.bg }]}>
          {busy ? '...' : `Desfazer (${secondsLeft}s)`}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 92,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    elevation: 6,
  },
  message: {
    flex: 1,
    fontFamily: 'Inter_500Medium', fontSize: 13,
    fontWeight: '500',
  },
  button: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  buttonText: {
    fontFamily: 'Inter_700Bold', fontSize: 12,
    fontWeight: '700',
  },
});
