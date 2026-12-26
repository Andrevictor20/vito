import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { RoutineChatResponse, Routines2Api } from '../services/routines2Api';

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
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const send = async (msg: string) => {
    const clean = msg.trim();
    if (!clean || loading) return;
    setLoading(true);
    setReply(null);
    setErrorMsg(null);
    try {
      const api = new Routines2Api(client);
      const res = await api.sendAdjustment(routineId, clean);
      setReply(res.reply);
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Ajustar esta rotina</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar">
              <ProtoUiIcon name="close" size={20} color="#18181B" />
            </TouchableOpacity>
          </View>

          <View style={styles.chipsRow}>
            {chips.map((c) => (
              <TouchableOpacity
                key={c}
                style={styles.chip}
                onPress={() => void send(c)}
              >
                <Text style={styles.chipText}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {reply ? (
            <View style={styles.replyBox}>
              <Text style={styles.replyText}>{reply}</Text>
            </View>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Pedir ajuste nesta rotina..."
              placeholderTextColor="#71717A"
              value={text}
              onChangeText={setText}
              onSubmitEditing={() => void send(text)}
            />
            <TouchableOpacity
              style={styles.sendBtn}
              onPress={() => void send(text)}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <ProtoUiIcon name="send" size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '600', color: '#18181B' },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: '#F4F4F5', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 13, color: '#18181B' },
  replyBox: { backgroundColor: '#ECFDF5', borderRadius: 12, padding: 12 },
  replyText: { fontSize: 13, color: '#065F46' },
  errorBox: { backgroundColor: '#FEF2F2', borderRadius: 12, padding: 12 },
  errorText: { fontSize: 13, color: '#991B1B' },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#18181B',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
