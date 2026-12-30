import React, { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { ApiClient } from '../../../services/api/client';
import { RoutineChatResponse, Routines2Api } from '../services/routinesApi';

export interface RoutineAdjustSheetProps {
  client: ApiClient;
  visible: boolean;
  routineId: string;
  chips: string[];
  onClose: () => void;
  onApplied: (res: RoutineChatResponse) => void;
}

export function RoutineAdjustSheet({
  client,
  visible,
  routineId,
  chips,
  onClose,
  onApplied,
}: RoutineAdjustSheetProps) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [mutations, setMutations] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const send = async (msg: string) => {
    const clean = msg.trim();
    if (!clean || loading) return;
    setLoading(true);
    setReply(null);
    setMutations([]);
    setErrorMsg(null);
    try {
      const api = new Routines2Api(client);
      const res = await api.sendAdjustment(routineId, clean);
      setReply(res.reply);
      setMutations(Array.isArray(res.mutations) ? res.mutations : []);
      setText('');
      onApplied(res);
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Não foi possível aplicar o ajuste agora.';
      setErrorMsg(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <VitoSheet visible={visible} onClose={onClose} title="Ajustar esta rotina">
      <View style={styles.content}>
        <View style={styles.chipsRow}>
          {chips.map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.chip, { backgroundColor: colors.surf }]}
              onPress={() => void send(c)}
            >
              <Text style={[styles.chipText, { color: colors.ink }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {reply ? (
          <View style={[styles.replyBox, { backgroundColor: colors.successContainer }]}>
            <Text style={[styles.replyText, { color: colors.onSuccessContainer }]}>{reply}</Text>
            {mutations.length > 0 && (
              <View style={styles.mutationsList}>
                {mutations.map((m, idx) => (
                  <Text
                    key={`${m}-${idx}`}
                    style={[styles.mutationText, { color: colors.onSuccessContainer }]}
                  >
                    • {m}
                  </Text>
                ))}
              </View>
            )}
          </View>
        ) : null}

        {errorMsg ? (
          <View style={[styles.errorBox, { backgroundColor: colors.errorContainer }]}>
            <Text style={[styles.errorText, { color: colors.onErrorContainer }]}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <TextInput
            style={[styles.input, { borderColor: colors.line, color: colors.ink }]}
            placeholder="Pedir ajuste nesta rotina..."
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void send(text)}
          />
          <TouchableOpacity
            style={[styles.sendBtn, { backgroundColor: colors.ink }]}
            onPress={() => void send(text)}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={colors.bg} />
            ) : (
              <ProtoUiIcon name="send" size={16} color={colors.bg} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  replyBox: { borderRadius: 12, padding: 12, gap: 6 },
  replyText: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  mutationsList: { gap: 2, marginTop: 2 },
  mutationText: { fontFamily: 'Inter_500Medium', fontSize: 12 },
  errorBox: { borderRadius: 12, padding: 12 },
  errorText: { fontFamily: 'Inter_400Regular', fontSize: 13 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: 'Inter_400Regular', fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
