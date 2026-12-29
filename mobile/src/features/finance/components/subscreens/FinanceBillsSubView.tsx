import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useTheme } from '../../../../context/ThemeContext';
import { tabularNumbers } from '../../../../theme/tokens';
import { StaggerItem } from '../../../../theme/vitoMotion';
import { api } from '../../../../services/api';
import { dataSync } from '../../../../services/dataSync';
import { formatBRL, maskBRL } from '../../utils/financeHelpers';
import type { FinancePayableBill } from '../../types/finance';
import { subScreenStyles as styles } from './financeSubScreenStyles';

interface FinanceBillsSubViewProps {
  isPrivacyHidden: boolean;
  onOpenCalendarSync?: () => void;
}

export const FinanceBillsSubView: React.FC<FinanceBillsSubViewProps> = ({
  isPrivacyHidden,
  onOpenCalendarSync,
}) => {
  const { colors } = useTheme();
  const [bills, setBills] = useState<FinancePayableBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [copiedId, setCopiedId] = useState('');

  const load = async () => {
    try {
      const list = await api.finance.listPayableBills('ALL');
      setBills(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async () => {
    const amt = Number(amountText.replace(',', '.')) || 0;
    if (!title.trim() || amt <= 0 || !dueDate.trim()) return;
    await api.finance.upsertPayableBill({
      title: title.trim(),
      amount: amt,
      due_date: dueDate.trim(),
      source: 'MANUAL',
    });
    setTitle('');
    setAmountText('');
    setAdding(false);
    dataSync.notify('refresh_finance');
    dataSync.notify('refresh_events');
    await load();
  };

  const handleMarkPaid = async (id: string) => {
    await api.finance.markPayableBillPaid(id);
    dataSync.notify('refresh_finance');
    dataSync.notify('refresh_events');
    await load();
  };

  const handleCopyCode = async (bill: FinancePayableBill) => {
    const code = bill.barcode_line || bill.pix_copy_paste;
    if (!code) return;
    await Clipboard.setStringAsync(code);
    setCopiedId(bill.id || '');
    setTimeout(() => setCopiedId(''), 2000);
  };

  if (loading) {
    return (
      <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
        <ActivityIndicator size="small" color={colors.ink} />
      </View>
    );
  }

  const pending = bills.filter((b) => b.status === 'PENDING' || b.status === 'OVERDUE');
  const paid = bills.filter((b) => b.status === 'PAID');

  return (
    <View>
      <View style={localStyles.topActions}>
        <TouchableOpacity
          style={[localStyles.pillBtn, { backgroundColor: colors.ink }]}
          onPress={() => setAdding((v) => !v)}
        >
          <Text style={[localStyles.pillText, { color: colors.bg }]}>
            {adding ? 'Fechar' : '+ Novo boleto'}
          </Text>
        </TouchableOpacity>
        {onOpenCalendarSync && (
          <TouchableOpacity
            style={[localStyles.pillBtn, { backgroundColor: colors.surf, borderWidth: 1, borderColor: colors.hairline }]}
            onPress={onOpenCalendarSync}
          >
            <Text style={[localStyles.pillText, { color: colors.ink }]}>Sincronizar na Agenda</Text>
          </TouchableOpacity>
        )}
      </View>

      {adding && (
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline, gap: 8 }]}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Título (ex.: Condomínio, Energia)"
            placeholderTextColor={colors.muted}
            style={[localStyles.input, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.bg }]}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              keyboardType="decimal-pad"
              placeholder="Valor (R$)"
              placeholderTextColor={colors.muted}
              style={[localStyles.input, { flex: 1, color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.bg }]}
            />
            <TextInput
              value={dueDate}
              onChangeText={setDueDate}
              placeholder="AAAA-MM-DD"
              placeholderTextColor={colors.muted}
              style={[localStyles.input, { flex: 1, color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.bg }]}
            />
          </View>
          <TouchableOpacity
            style={[styles.primaryPillBtn, { backgroundColor: colors.ink, marginTop: 4 }]}
            onPress={() => void handleCreate()}
          >
            <Text style={[styles.primaryPillBtnText, { color: colors.bg }]}>Salvar boleto</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.secHeader}>
        <Text style={[styles.secTitle, { color: colors.ink }]}>A pagar ({pending.length})</Text>
      </View>

      {pending.length === 0 ? (
        <View style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
          <Text style={[styles.emptyText, { color: colors.muted }]}>
            Nenhum boleto pendente no momento.
          </Text>
        </View>
      ) : (
        pending.map((b, idx) => (
          <StaggerItem key={b.id || idx} index={idx} style={[styles.card2, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowTitle, { color: colors.ink }]}>{b.title}</Text>
                <Text style={[styles.rowMeta, { color: b.status === 'OVERDUE' ? colors.red : colors.muted }]}>
                  Vence em {b.due_date} · {b.source || 'MANUAL'}
                </Text>
              </View>
              <Text style={[styles.rowAmount, tabularNumbers, { color: colors.ink }]}>
                {maskBRL(isPrivacyHidden, formatBRL(b.amount))}
              </Text>
            </View>
            <View style={localStyles.cardActions}>
              {(b.barcode_line || b.pix_copy_paste) && (
                <TouchableOpacity
                  style={[localStyles.actionChip, { borderColor: colors.hairline }]}
                  onPress={() => void handleCopyCode(b)}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600', color: colors.ink }}>
                    {copiedId === b.id ? 'Copiado!' : 'Copiar código'}
                  </Text>
                </TouchableOpacity>
              )}
              {b.id && (
                <TouchableOpacity
                  style={[localStyles.actionChip, { backgroundColor: colors.greenBg, borderColor: colors.greenBg }]}
                  onPress={() => void handleMarkPaid(b.id!)}
                >
                  <Text style={{ fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600', color: colors.acc }}>Marcar como pago</Text>
                </TouchableOpacity>
              )}
            </View>
          </StaggerItem>
        ))
      )}

      {paid.length > 0 && (
        <>
          <View style={styles.secHeader}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Pagos ({paid.length})</Text>
          </View>
          <View style={[styles.card2Flush, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            {paid.slice(0, 8).map((b, idx) => (
              <View key={b.id || idx} style={[styles.txRow, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <View style={styles.rowBody}>
                  <Text style={[styles.rowTitle, { color: colors.ink }]}>{b.title}</Text>
                  <Text style={[styles.rowMeta, { color: colors.acc }]}>Pago · {b.due_date}</Text>
                </View>
                <Text style={[styles.rowAmount, tabularNumbers, { color: colors.muted }]}>
                  {maskBRL(isPrivacyHidden, formatBRL(b.amount))}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  topActions: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  pillBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  pillText: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  input: { height: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, fontFamily: 'Inter_400Regular', fontSize: 13.5 },
  cardActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
});
