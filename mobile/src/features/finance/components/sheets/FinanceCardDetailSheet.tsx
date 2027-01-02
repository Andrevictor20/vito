import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { VitoSheet } from '../../../../components/ui/VitoSheet';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { v5Radii } from '../../../../theme/tokens';
import { dataSync } from '../../../../services/dataSync';
import type { FinanceAccount } from '../../types/finance';
import { financeV3Api } from '../../services/financeV3Api';
import { formatCardDisplayName } from '../../utils/transactionHygiene';
import {
  fmtMoneyInt,
  fmtMoneyNum,
  formatRelativeSync,
  getCardLast4,
} from '../../utils/financeProtoFormat';
import {
  FinanceOriginNote,
  FinanceSheetKV,
  PayCardVisual,
} from '../lens/FinanceProtoPrimitives';

export interface FinanceCardDetailSheetProps {
  visible: boolean;
  card: FinanceAccount | null;
  isPrivacyHidden: boolean;
  onClose: () => void;
  onViewCardTransactions?: (card: FinanceAccount) => void;
  onSyncNow?: () => void;
  onManageConsent?: () => void;
}

export const FinanceCardDetailSheet: React.FC<FinanceCardDetailSheetProps> = ({
  visible,
  card,
  isPrivacyHidden,
  onClose,
  onViewCardTransactions,
  onSyncNow,
  onManageConsent,
}) => {
  const { colors } = useTheme();
  const [editingDates, setEditingDates] = useState(false);
  const [closingInput, setClosingInput] = useState('');
  const [dueInput, setDueInput] = useState('');
  const [savingDates, setSavingDates] = useState(false);
  const [dateFeedback, setDateFeedback] = useState('');

  useEffect(() => {
    if (!visible || !card) return;
    setEditingDates(false);
    setClosingInput(card.closing_day ? String(card.closing_day) : '');
    setDueInput(card.due_day ? String(card.due_day) : '');
    setDateFeedback('');
  }, [visible, card]);

  if (!card) return null;

  const bill = Math.abs(card.balance || 0);
  const limit = card.credit_limit ?? 0;
  const available =
    typeof card.available_credit_limit === 'number'
      ? card.available_credit_limit
      : Math.max(0, limit - bill);
  const pct = limit > 0 ? Math.round((bill / limit) * 100) : 0;
  const parsedClosing = Number.parseInt(closingInput, 10);
  const parsedDue = Number.parseInt(dueInput, 10);
  const effectiveClosing =
    Number.isFinite(parsedClosing) && parsedClosing >= 1 && parsedClosing <= 31 ? parsedClosing : card.closing_day;
  const effectiveDue =
    Number.isFinite(parsedDue) && parsedDue >= 1 && parsedDue <= 31 ? parsedDue : card.due_day;
  const bestDay = effectiveClosing ? (effectiveClosing >= 31 ? 1 : effectiveClosing + 1) : null;
  const displayName = formatCardDisplayName(card);
  const last4 = getCardLast4(card);
  const closingDue = `${effectiveClosing ? `Dia ${effectiveClosing}` : '—'} · ${effectiveDue ? `Dia ${effectiveDue}` : '—'}`;
  const syncText = formatRelativeSync(card.updated_at);

  const handleSaveDates = async () => {
    const cDay = Number.parseInt(closingInput.trim(), 10);
    const dDay = Number.parseInt(dueInput.trim(), 10);
    if ((closingInput.trim() && (Number.isNaN(cDay) || cDay < 1 || cDay > 31)) || (dueInput.trim() && (Number.isNaN(dDay) || dDay < 1 || dDay > 31))) {
      setDateFeedback('Informe dias válidos entre 1 e 31.');
      return;
    }
    setSavingDates(true);
    setDateFeedback('');
    try {
      await financeV3Api.updateCardPrefs(card.id, {
        closing_day: Number.isFinite(cDay) ? cDay : 0,
        due_day: Number.isFinite(dDay) ? dDay : 0,
      });
      dataSync.notify('refresh_finance');
      dataSync.notify('refresh_events');
      setEditingDates(false);
      setDateFeedback('Datas atualizadas e sincronizadas na Agenda.');
    } catch {
      setDateFeedback('Não foi possível salvar as datas agora.');
    } finally {
      setSavingDates(false);
    }
  };

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={displayName}
      subtitle={`${card.institution_name || 'Cartão de crédito'} · •••• ${last4} · via Pluggy`}
    >
      <View style={styles.container}>
        <PayCardVisual card={card} isPrivacyHidden={isPrivacyHidden} />

        <View style={styles.kvGroup}>
          <FinanceSheetKV isFirst label="Fatura atual" value={fmtMoneyNum(bill, isPrivacyHidden)} />
          <FinanceSheetKV
            label="Limite total"
            value={limit > 0 ? fmtMoneyInt(limit, isPrivacyHidden) : '—'}
          />
          <FinanceSheetKV
            label="Usado · disponível"
            value={limit > 0 ? `${pct}% · ${fmtMoneyInt(available, isPrivacyHidden)} livres` : '—'}
          />
          <FinanceSheetKV label="Fecha · vence" value={closingDue} />
          <FinanceSheetKV
            label="Melhor dia de compra"
            value={bestDay ? `Dia ${bestDay}` : '—'}
            valueColor={bestDay ? colors.acc : colors.ink}
          />
          <FinanceSheetKV label="Última sincronização" value={syncText} />
        </View>

        <View style={[styles.datesCard, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline }]}>
          <View style={styles.datesHeader}>
            <Text style={[styles.datesTitle, { color: colors.ink }]}>Datas na Agenda</Text>
            <Pressable
              onPress={() => setEditingDates((v) => !v)}
              accessibilityRole="button"
              style={styles.datesToggle}
            >
              <Text style={[styles.datesToggleText, { color: colors.acc }]}>
                {editingDates ? 'Cancelar' : 'Ajustar dias'}
              </Text>
            </Pressable>
          </View>
          {editingDates ? (
            <View style={styles.datesForm}>
              <View style={styles.datesInputsRow}>
                <View style={styles.dateField}>
                  <Text style={[styles.dateLabel, { color: colors.muted }]}>Fechamento (1-31)</Text>
                  <TextInput
                    value={closingInput}
                    onChangeText={(t) => setClosingInput(t.replace(/[^\d]/g, '').slice(0, 2))}
                    keyboardType="number-pad"
                    placeholder="Ex: 5"
                    placeholderTextColor={colors.muted}
                    style={[styles.dateInput, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.bg }]}
                  />
                </View>
                <View style={styles.dateField}>
                  <Text style={[styles.dateLabel, { color: colors.muted }]}>Vencimento (1-31)</Text>
                  <TextInput
                    value={dueInput}
                    onChangeText={(t) => setDueInput(t.replace(/[^\d]/g, '').slice(0, 2))}
                    keyboardType="number-pad"
                    placeholder="Ex: 12"
                    placeholderTextColor={colors.muted}
                    style={[styles.dateInput, { color: colors.ink, borderColor: colors.hairline, backgroundColor: colors.bg }]}
                  />
                </View>
              </View>
              <Pressable
                onPress={() => void handleSaveDates()}
                disabled={savingDates}
                accessibilityRole="button"
                style={[styles.btnSaveDates, { backgroundColor: colors.ink }]}
              >
                {savingDates ? (
                  <ActivityIndicator size="small" color={colors.bg} />
                ) : (
                  <Text style={[styles.btnSaveDatesText, { color: colors.bg }]}>Salvar datas na Agenda</Text>
                )}
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.datesHint, { color: colors.muted }]}>
              Fechamento, melhor dia de compra e vencimento aparecem automaticamente na Agenda do Vito.
            </Text>
          )}
          {dateFeedback ? (
            <Text style={[styles.datesFeedback, { color: colors.acc }]}>{dateFeedback}</Text>
          ) : null}
        </View>

        <FinanceOriginNote
          text="Fatura e limite vêm do banco pelo Pluggy. Se o banco não informar as datas, ajuste acima para projetar na Agenda."
        />

        <View style={styles.actions}>
          {onViewCardTransactions ? (
            <Pressable
              onPress={() => {
                onClose();
                onViewCardTransactions(card);
              }}
              accessibilityRole="button"
              style={[styles.btnDark, { backgroundColor: colors.ink }]}
            >
              <Text style={[styles.btnDarkText, { color: colors.bg }]}>Ver lançamentos deste cartão</Text>
            </Pressable>
          ) : null}

          {onSyncNow ? (
            <Pressable
              onPress={() => {
                onClose();
                onSyncNow();
              }}
              accessibilityRole="button"
              style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <ProtoUiIcon name="refresh" size={18} color={colors.ink} />
              <Text style={[styles.btnSoftText, { color: colors.ink }]}>Sincronizar agora</Text>
            </Pressable>
          ) : null}

          {onManageConsent ? (
            <Pressable
              onPress={() => {
                onClose();
                onManageConsent();
              }}
              accessibilityRole="button"
              style={[styles.btnSoft, { backgroundColor: colors.surfaceContainerHigh }]}
            >
              <Text style={[styles.btnSoftText, { color: colors.ink }]}>Gerenciar consentimento</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  container: { gap: 14, paddingBottom: 14 },
  kvGroup: { marginTop: 2 },
  datesCard: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 8 },
  datesHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  datesTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  datesToggle: { paddingVertical: 2, paddingHorizontal: 4 },
  datesToggleText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  datesHint: { fontFamily: 'Inter_400Regular', fontSize: 12.5, lineHeight: 17 },
  datesFeedback: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  datesForm: { gap: 10 },
  datesInputsRow: { flexDirection: 'row', gap: 10 },
  dateField: { flex: 1, gap: 4 },
  dateLabel: { fontFamily: 'Inter_500Medium', fontSize: 12 },
  dateInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
  },
  btnSaveDates: { minHeight: 42, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnSaveDatesText: { fontFamily: 'Inter_600SemiBold', fontSize: 13.5 },
  actions: { gap: 10, marginTop: 4 },
  btnDark: { minHeight: 52, borderRadius: v5Radii.pill, alignItems: 'center', justifyContent: 'center' },
  btnDarkText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
  btnSoft: {
    minHeight: 50,
    borderRadius: v5Radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSoftText: { fontFamily: 'Inter_600SemiBold', fontSize: 15, fontWeight: '600' },
});
