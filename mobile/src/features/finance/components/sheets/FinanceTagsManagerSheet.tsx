import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { api } from '../../../../services/api';
import type { FinanceTag } from '../../types/finance';

interface FinanceTagsManagerSheetProps {
  visible: boolean;
  onClose: () => void;
}

export const FinanceTagsManagerSheet: React.FC<FinanceTagsManagerSheetProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useTheme();
  const [tags, setTags] = useState<FinanceTag[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [travelMode, setTravelMode] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [saving, setSaving] = useState(false);

  const loadTags = () => {
    setLoading(true);
    void api.finance
      .listTags()
      .then(setTags)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (visible) loadTags();
  }, [visible]);

  const handleSave = async () => {
    const clean = name.trim().replace(/^#/, '');
    if (!clean) return;
    setSaving(true);
    try {
      await api.finance.upsertTag({
        name: clean,
        is_active: true,
        auto_start_date: travelMode && startDate.trim() ? startDate.trim() : undefined,
        auto_end_date: travelMode && endDate.trim() ? endDate.trim() : undefined,
      });
      setName('');
      setTravelMode(false);
      setStartDate('');
      setEndDate('');
      loadTags();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tagId: string) => {
    await api.finance.deleteTag(tagId).catch(() => {});
    setTags((prev) => prev.filter((t) => t.id !== tagId));
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Tags & Modo Viagem"
      subtitle="Auto-marca lançamentos por período de viagem ou projeto"
    >
      <View style={styles.content}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Nome da tag (ex.: gramado, reforma)"
          placeholderTextColor={colors.muted}
          style={[styles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
        />

        <View style={[styles.switchRow, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.ink }]}>Ativar Modo Viagem (auto-tag)</Text>
            <Text style={[styles.sub, { color: colors.muted }]}>Usa data início e fim no formato AAAA-MM-DD</Text>
          </View>
          <Switch value={travelMode} onValueChange={setTravelMode} />
        </View>

        {travelMode && (
          <View style={styles.datesRow}>
            <TextInput
              value={startDate}
              onChangeText={setStartDate}
              placeholder="Início (2026-12-20)"
              placeholderTextColor={colors.muted}
              style={[styles.input, { flex: 1, color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
            />
            <TextInput
              value={endDate}
              onChangeText={setEndDate}
              placeholder="Fim (2026-12-28)"
              placeholderTextColor={colors.muted}
              style={[styles.input, { flex: 1, color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.surf }]}
            />
          </View>
        )}

        <TouchableOpacity
          style={[styles.saveBtn, { backgroundColor: colors.ink }]}
          onPress={() => void handleSave()}
          disabled={saving || !name.trim()}
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.bg} />
          ) : (
            <Text style={[styles.saveBtnText, { color: colors.bg }]}>Criar / Salvar tag</Text>
          )}
        </TouchableOpacity>

        <ScrollView style={{ maxHeight: 200 }}>
          {loading ? (
            <ActivityIndicator size="small" color={colors.ink} style={{ marginTop: 12 }} />
          ) : tags.length === 0 ? (
            <Text style={[styles.sub, { color: colors.muted, marginTop: 8 }]}>
              Nenhuma tag cadastrada ainda.
            </Text>
          ) : (
            tags.map((tg) => (
              <View key={tg.id || tg.name} style={[styles.tagItem, { borderBottomColor: colors.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>#{tg.name}</Text>
                  {!!(tg.auto_start_date || tg.auto_end_date) && (
                    <Text style={[styles.sub, { color: colors.muted }]}>
                      Auto-tag: {tg.auto_start_date || '…'} → {tg.auto_end_date || '…'}
                    </Text>
                  )}
                </View>
                {tg.id && (
                  <TouchableOpacity onPress={() => void handleDelete(tg.id!)}>
                    <ProtoUiIcon name="delete-outline" size={18} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: 10 },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 12.5, marginTop: 2 },
  input: { height: 42, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
  datesRow: { flexDirection: 'row', gap: 8 },
  saveBtn: { height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  saveBtnText: { fontFamily: 'Inter_700Bold', fontSize: 14, fontWeight: '700' },
  tagItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1 },
});
