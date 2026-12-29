import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';

interface WhatsAppTriggerAliasEditorProps {
  showToast: (msg: string) => void;
}

/** Permite configurar o @alias de chamamento do Vito no WhatsApp (com @vito como fallback). */
export const WhatsAppTriggerAliasEditor: React.FC<WhatsAppTriggerAliasEditorProps> = ({
  showToast,
}) => {
  const { colors } = useTheme();
  const [alias, setAlias] = useState('vito');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api.whatsapp
      .getTriggerSettings()
      .then((res) => {
        if (alive && res?.trigger_alias) setAlias(res.trigger_alias);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const cleaned = alias.trim().replace(/^[@/!]+/, '').toLowerCase() || 'vito';
      const res = await api.whatsapp.updateTriggerSettings(cleaned);
      setAlias(res.trigger_alias);
      showToast(`Chamamento atualizado para @${res.trigger_alias} (@vito continua ativo)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Alias inválido. Use letras, números, _, . ou -.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.line, backgroundColor: colors.bg }]}>
      <Text style={[styles.label, { color: colors.ink }]}>Palavra de chamamento no WhatsApp</Text>
      <Text style={[styles.hint, { color: colors.muted }]}>
        Ex.: @assistente, @v ou @bob. O comando @vito continua funcionando como alternativa.
      </Text>
      <View style={styles.row}>
        <View style={[styles.inputWrap, { borderColor: colors.line, backgroundColor: colors.surf }]}>
          <Text style={[styles.prefix, { color: colors.muted }]}>@</Text>
          <TextInput
            value={alias}
            onChangeText={(t) => setAlias(t.replace(/^[@/!\s]+/, ''))}
            placeholder="vito"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={24}
            style={[styles.input, { color: colors.ink }]}
          />
        </View>
        <TouchableOpacity
          onPress={() => void handleSave()}
          disabled={saving}
          style={[styles.btn, { backgroundColor: colors.ink, opacity: saving ? 0.6 : 1 }]}
        >
          <Text style={[styles.btnText, { color: colors.bg }]}>{saving ? '...' : 'Salvar'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginTop: 12,
    marginBottom: 8,
    gap: 6,
  },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 11.5, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 40,
  },
  prefix: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', marginRight: 2 },
  input: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14, paddingVertical: 0 },
  btn: {
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
